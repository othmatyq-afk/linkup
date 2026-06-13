'use strict';

const { Server } = require('socket.io');
const {
  db, q, publicUser, shapeMessage, friendIdsOf, areFriends,
} = require('./db');
const { verifyToken } = require('./auth');
const { MAX_MESSAGE_LENGTH } = require('./config');

/**
 * Real-time layer. One Socket.IO connection per tab; users join a personal
 * room (`user:<id>`) so any of their devices receive every event.
 *
 * Presence model: a user is "connected" while >= 1 socket is open. Their
 * visible status is their chosen status (online/away/dnd) while connected,
 * "offline" otherwise. "invisible" always reads as offline to others.
 */
function createRealtime(httpServer) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 1e6,
    cors: { origin: false },
  });

  /** userId -> Set<socketId> */
  const connections = new Map();

  io.use((socket, next) => {
    const userId = verifyToken(socket.handshake.auth?.token || '');
    if (!userId || !q.userById.get(userId)) {
      return next(new Error('UNAUTHORIZED'));
    }
    socket.userId = userId;
    next();
  });

  function isConnected(userId) {
    return connections.has(userId);
  }

  function effectiveStatus(userId, chosenStatus) {
    if (!isConnected(userId)) return 'offline';
    if (chosenStatus === 'invisible') return 'offline';
    return chosenStatus || 'online';
  }

  function emitToUser(userId, event, payload) {
    io.to(`user:${userId}`).emit(event, payload);
  }

  function broadcastPresence(userId) {
    const row = q.userById.get(userId);
    if (!row) return;
    const payload = {
      userId,
      status: effectiveStatus(userId, row.status),
      customStatus: row.custom_status,
      lastSeenAt: row.last_seen_at,
    };
    for (const friendId of friendIdsOf(userId)) {
      emitToUser(friendId, 'presence:update', payload);
    }
    emitToUser(userId, 'presence:update', payload);
  }

  function broadcastProfileUpdate(user) {
    const payload = {
      user: {
        id: user.id,
        publicId: user.publicId,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio,
        avatar: user.avatar,
        avatarHue: user.avatarHue,
        status: effectiveStatus(user.id, user.status),
        customStatus: user.customStatus,
      },
    };
    for (const friendId of friendIdsOf(user.id)) {
      emitToUser(friendId, 'user:updated', payload);
    }
    emitToUser(user.id, 'user:updated', payload);
  }

  /** Persist a notification and push it live. */
  function notify(userId, type, data) {
    const result = db.prepare(
      'INSERT INTO notifications (user_id, type, data) VALUES (?, ?, ?)'
    ).run(userId, type, JSON.stringify(data));
    emitToUser(userId, 'notification:new', {
      id: Number(result.lastInsertRowid),
      type,
      data,
      read: false,
      createdAt: new Date().toISOString(),
    });
  }

  /** Mark all messages delivered to a user who just came online. */
  function markDeliveredAll(userId) {
    const rows = db.prepare(`
      SELECT cm.conversation_id, MAX(m.id) AS max_id
      FROM conversation_members cm
      JOIN messages m ON m.conversation_id = cm.conversation_id
      WHERE cm.user_id = ? AND m.id > cm.last_delivered_id
      GROUP BY cm.conversation_id
    `).all(userId);

    for (const row of rows) {
      db.prepare(`
        UPDATE conversation_members SET last_delivered_id = ?
        WHERE conversation_id = ? AND user_id = ?
      `).run(row.max_id, row.conversation_id, userId);
      for (const member of q.conversationMembers.all(row.conversation_id)) {
        if (member.user_id !== userId) {
          emitToUser(member.user_id, 'receipt:update', {
            conversationId: row.conversation_id,
            userId,
            deliveredId: row.max_id,
          });
        }
      }
    }
  }

  function markRead(conversationId, userId) {
    const last = db.prepare(`
      SELECT MAX(id) AS max_id FROM messages WHERE conversation_id = ?
    `).get(conversationId);
    if (!last || !last.max_id) return;
    db.prepare(`
      UPDATE conversation_members
      SET last_read_id = ?, last_delivered_id = MAX(last_delivered_id, ?)
      WHERE conversation_id = ? AND user_id = ?
    `).run(last.max_id, last.max_id, conversationId, userId);
    for (const member of q.conversationMembers.all(conversationId)) {
      emitToUser(member.user_id, 'receipt:update', {
        conversationId,
        userId,
        deliveredId: last.max_id,
        readId: last.max_id,
      });
    }
  }

  function handleAccountDeleted(userId, friendIds) {
    for (const friendId of friendIds) {
      emitToUser(friendId, 'friend:removed', { userId, deleted: true });
    }
    for (const socketId of connections.get(userId) || []) {
      io.sockets.sockets.get(socketId)?.disconnect(true);
    }
  }

  io.on('connection', (socket) => {
    const userId = socket.userId;
    socket.join(`user:${userId}`);

    const firstConnection = !connections.has(userId);
    if (firstConnection) connections.set(userId, new Set());
    connections.get(userId).add(socket.id);

    if (firstConnection) {
      broadcastPresence(userId);
      markDeliveredAll(userId);
    }

    /* ----------------------------- Messaging ----------------------------- */

    socket.on('message:send', (payload, ack) => {
      try {
        const { conversationId, type = 'text', content = '', attachment, replyToId, tempId } = payload || {};
        const convId = Number(conversationId);
        const member = Number.isInteger(convId) && q.conversationMember.get(convId, userId);
        if (!member) return ack?.({ error: 'Conversation not found.' });

        const cleanType = ['text', 'image', 'file', 'voice'].includes(type) ? type : 'text';
        const cleanContent = String(content || '').slice(0, MAX_MESSAGE_LENGTH).trim();
        if (cleanType === 'text' && !cleanContent) {
          return ack?.({ error: 'Message is empty.' });
        }
        if (cleanType !== 'text' && (!attachment || typeof attachment.url !== 'string'
          || !attachment.url.startsWith('/uploads/'))) {
          return ack?.({ error: 'Invalid attachment.' });
        }

        let replyTo = null;
        if (replyToId) {
          const replyRow = q.messageById.get(Number(replyToId));
          if (replyRow && replyRow.conversation_id === convId) replyTo = replyRow.id;
        }

        const safeAttachment = cleanType === 'text' ? null : JSON.stringify({
          url: String(attachment.url).slice(0, 300),
          name: String(attachment.name || 'file').slice(0, 120),
          size: Number(attachment.size) || 0,
          mime: String(attachment.mime || '').slice(0, 100),
          duration: Number(attachment.duration) || undefined,
          width: Number(attachment.width) || undefined,
          height: Number(attachment.height) || undefined,
        });

        const result = db.prepare(`
          INSERT INTO messages (conversation_id, sender_id, type, content, attachment, reply_to_id)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(convId, userId, cleanType, cleanContent, safeAttachment, replyTo);
        const messageId = Number(result.lastInsertRowid);

        db.prepare(`
          UPDATE conversations SET last_message_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?
        `).run(convId);
        /* Sender has obviously seen their own message. */
        db.prepare(`
          UPDATE conversation_members
          SET last_read_id = MAX(last_read_id, ?), last_delivered_id = MAX(last_delivered_id, ?)
          WHERE conversation_id = ? AND user_id = ?
        `).run(messageId, messageId, convId, userId);

        const message = shapeMessage(q.messageById.get(messageId));
        const senderRow = q.userById.get(userId);

        for (const m of q.conversationMembers.all(convId)) {
          if (m.user_id === userId) {
            emitToUser(m.user_id, 'message:new', { message, tempId });
            continue;
          }
          /* Mark delivered immediately for connected recipients. */
          let delivered = false;
          if (isConnected(m.user_id)) {
            db.prepare(`
              UPDATE conversation_members SET last_delivered_id = MAX(last_delivered_id, ?)
              WHERE conversation_id = ? AND user_id = ?
            `).run(messageId, convId, m.user_id);
            delivered = true;
          }
          emitToUser(m.user_id, 'message:new', {
            message,
            sender: publicUser(senderRow),
          });
          if (delivered) {
            emitToUser(userId, 'receipt:update', {
              conversationId: convId,
              userId: m.user_id,
              deliveredId: messageId,
            });
          }
        }

        ack?.({ ok: true, message });
      } catch (err) {
        console.error('message:send failed', err);
        ack?.({ error: 'Something went wrong sending the message.' });
      }
    });

    socket.on('messages:read', ({ conversationId } = {}) => {
      const convId = Number(conversationId);
      if (!Number.isInteger(convId)) return;
      if (!q.conversationMember.get(convId, userId)) return;
      markRead(convId, userId);
    });

    /* ------------------------------ Typing ------------------------------ */

    socket.on('typing', ({ conversationId, isTyping } = {}) => {
      const convId = Number(conversationId);
      if (!Number.isInteger(convId)) return;
      if (!q.conversationMember.get(convId, userId)) return;
      for (const m of q.conversationMembers.all(convId)) {
        if (m.user_id !== userId) {
          emitToUser(m.user_id, 'typing', {
            conversationId: convId,
            userId,
            isTyping: !!isTyping,
          });
        }
      }
    });

    /* ----------------------------- Presence ----------------------------- */

    socket.on('presence:set', ({ status } = {}) => {
      if (!['online', 'away', 'dnd', 'invisible'].includes(status)) return;
      db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, userId);
      broadcastPresence(userId);
    });

    /* ------------------------------ Calls ------------------------------ */
    /* Signaling relay only — media flows peer-to-peer via WebRTC.         */

    socket.on('call:invite', ({ toUserId, conversationId, offer, video } = {}, ack) => {
      const targetId = Number(toUserId);
      if (!Number.isInteger(targetId) || !areFriends(userId, targetId)) {
        return ack?.({ error: 'not_friends' });
      }
      if (!isConnected(targetId)) return ack?.({ error: 'offline' });
      const me = q.userById.get(userId);
      emitToUser(targetId, 'call:incoming', {
        fromUser: publicUser(me),
        offer,
        video: !!video,
        conversationId: Number(conversationId),
      });
      ack?.({ ok: true });
    });

    socket.on('call:accept', ({ toUserId, answer } = {}) => {
      const targetId = Number(toUserId);
      if (Number.isInteger(targetId)) emitToUser(targetId, 'call:accepted', { answer, fromUserId: userId });
    });

    socket.on('call:reject', ({ toUserId, reason } = {}) => {
      const targetId = Number(toUserId);
      if (Number.isInteger(targetId)) emitToUser(targetId, 'call:rejected', { reason, fromUserId: userId });
    });

    socket.on('call:cancel', ({ toUserId } = {}) => {
      const targetId = Number(toUserId);
      if (Number.isInteger(targetId)) emitToUser(targetId, 'call:cancelled', { fromUserId: userId });
    });

    socket.on('call:ice', ({ toUserId, candidate } = {}) => {
      const targetId = Number(toUserId);
      if (Number.isInteger(targetId) && candidate) {
        emitToUser(targetId, 'call:ice', { candidate, fromUserId: userId });
      }
    });

    socket.on('call:end', ({ toUserId } = {}) => {
      const targetId = Number(toUserId);
      if (Number.isInteger(targetId)) emitToUser(targetId, 'call:ended', { fromUserId: userId });
    });

    socket.on('disconnect', () => {
      const set = connections.get(userId);
      if (!set) return;
      set.delete(socket.id);
      if (set.size === 0) {
        connections.delete(userId);
        db.prepare(`
          UPDATE users SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?
        `).run(userId);
        broadcastPresence(userId);
      }
    });
  });

  return {
    io,
    isConnected,
    effectiveStatus,
    emitToUser,
    notify,
    markRead,
    broadcastProfileUpdate,
    handleAccountDeleted,
  };
}

module.exports = { createRealtime };
