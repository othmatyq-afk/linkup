'use strict';

const express = require('express');
const {
  db, q, publicUser, shapeMessage, areFriends, findDm, createDm,
} = require('../db');
const { requireAuth } = require('../auth');
const { MESSAGE_PAGE_SIZE } = require('../config');

const router = express.Router();
router.use(requireAuth);

/** Shape one conversation for the requesting user. */
function shapeConversation(req, conv, userId) {
  const realtime = req.app.get('realtime');
  const members = q.conversationMembers.all(conv.id);
  const mine = members.find((m) => m.user_id === userId);
  const theirs = members.find((m) => m.user_id !== userId);
  const otherRow = theirs ? q.userById.get(theirs.user_id) : null;

  const lastMsgRow = db.prepare(`
    SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1
  `).get(conv.id);

  const unread = db.prepare(`
    SELECT COUNT(*) AS n FROM messages
    WHERE conversation_id = ? AND id > ? AND sender_id != ? AND deleted = 0
  `).get(conv.id, mine ? mine.last_read_id : 0, userId).n;

  const other = otherRow ? publicUser(otherRow) : null;
  if (other) other.status = realtime.effectiveStatus(otherRow.id, otherRow.status);

  return {
    id: conv.id,
    type: conv.type,
    createdAt: conv.created_at,
    lastMessageAt: conv.last_message_at,
    other,
    lastMessage: shapeMessage(lastMsgRow),
    unread,
    muted: mine ? !!mine.muted : false,
    archived: mine ? !!mine.archived : false,
    myLastReadId: mine ? mine.last_read_id : 0,
    theirLastReadId: theirs ? theirs.last_read_id : 0,
    theirLastDeliveredId: theirs ? theirs.last_delivered_id : 0,
    isFriend: other ? areFriends(userId, other.id) : false,
  };
}

router.get('/', (req, res) => {
  const convs = db.prepare(`
    SELECT c.* FROM conversations c
    JOIN conversation_members m ON m.conversation_id = c.id
    WHERE m.user_id = ?
    ORDER BY COALESCE(c.last_message_at, c.created_at) DESC
  `).all(req.user.id);

  res.json({ conversations: convs.map((c) => shapeConversation(req, c, req.user.id)) });
});

/* Open (or create) a DM with a friend. */
router.post('/', (req, res) => {
  const otherId = Number((req.body || {}).userId);
  if (!Number.isInteger(otherId) || otherId === req.user.id) {
    return res.status(400).json({ error: 'VALIDATION', message: 'Invalid user.' });
  }
  const other = q.userById.get(otherId);
  if (!other) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'User not found.' });
  }
  if (!areFriends(req.user.id, otherId)) {
    return res.status(403).json({
      error: 'NOT_FRIENDS',
      message: 'Add this user as a friend before starting a chat.',
    });
  }
  let conv = findDm(req.user.id, otherId);
  if (!conv) conv = createDm(req.user.id, otherId);
  res.json({ conversation: shapeConversation(req, conv, req.user.id) });
});

function memberGuard(req, res) {
  const convId = Number(req.params.id);
  const member = Number.isInteger(convId) && q.conversationMember.get(convId, req.user.id);
  if (!member) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Conversation not found.' });
    return null;
  }
  return convId;
}

router.get('/:id', (req, res) => {
  const convId = memberGuard(req, res);
  if (!convId) return;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  res.json({ conversation: shapeConversation(req, conv, req.user.id) });
});

/* Paginated message history: newest first, use ?before=<id> to go back. */
router.get('/:id/messages', (req, res) => {
  const convId = memberGuard(req, res);
  if (!convId) return;

  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const limit = Math.min(Number(req.query.limit) || MESSAGE_PAGE_SIZE, 100);

  const rows = db.prepare(`
    SELECT * FROM messages
    WHERE conversation_id = ? AND id < ?
    ORDER BY id DESC LIMIT ?
  `).all(convId, before, limit + 1);

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  res.json({ messages: page.map(shapeMessage), hasMore });
});

/* Mark everything in the conversation as read. */
router.post('/:id/read', (req, res) => {
  const convId = memberGuard(req, res);
  if (!convId) return;
  req.app.get('realtime').markRead(convId, req.user.id);
  res.json({ ok: true });
});

router.patch('/:id', (req, res) => {
  const convId = memberGuard(req, res);
  if (!convId) return;
  const { muted, archived } = req.body || {};
  if (muted !== undefined) {
    db.prepare(`
      UPDATE conversation_members SET muted = ? WHERE conversation_id = ? AND user_id = ?
    `).run(muted ? 1 : 0, convId, req.user.id);
  }
  if (archived !== undefined) {
    db.prepare(`
      UPDATE conversation_members SET archived = ? WHERE conversation_id = ? AND user_id = ?
    `).run(archived ? 1 : 0, convId, req.user.id);
  }
  res.json({ ok: true });
});

/* Delete a message you sent (soft delete, visible as "message deleted"). */
router.delete('/:id/messages/:messageId', (req, res) => {
  const convId = memberGuard(req, res);
  if (!convId) return;
  const msg = q.messageById.get(Number(req.params.messageId));
  if (!msg || msg.conversation_id !== convId || msg.sender_id !== req.user.id) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Message not found.' });
  }
  db.prepare('UPDATE messages SET deleted = 1 WHERE id = ?').run(msg.id);
  const shaped = shapeMessage(q.messageById.get(msg.id));
  const realtime = req.app.get('realtime');
  for (const m of q.conversationMembers.all(convId)) {
    realtime.emitToUser(m.user_id, 'message:deleted', { conversationId: convId, message: shaped });
  }
  res.json({ ok: true });
});

module.exports = router;
module.exports.shapeConversation = shapeConversation;
