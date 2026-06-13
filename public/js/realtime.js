/* Socket.IO client — keeps the store in sync with server events. */

import { store } from './store.js';
import { api } from './api.js';
import { toast } from './toast.js';
import { playPop } from './utils.js';
import { initCalls } from './call.js';

let socket = null;

export function connectRealtime() {
  if (socket) return socket;
  const token = store.get('token');
  if (!token) return null;

  socket = io({ auth: { token } });
  initCalls(socket);

  socket.on('connect', () => {
    store.set('connected', true);
  });

  socket.on('disconnect', () => {
    store.set('connected', false);
  });

  socket.on('connect_error', (err) => {
    store.set('connected', false);
    if (err.message === 'UNAUTHORIZED') store.logout();
  });

  /* ---------------- messages ---------------- */

  socket.on('message:new', async ({ message, tempId, sender }) => {
    const convId = message.conversationId;
    let conv = store.conversationById(convId);

    // A message in a conversation we don't know about yet (e.g. brand new DM).
    if (!conv) {
      try {
        const { conversation } = await api.conversation(convId);
        store.upsertConversation(conversation);
        conv = conversation;
      } catch { return; }
    }

    const isMine = message.senderId === store.get('user')?.id;
    if (tempId && isMine) {
      store.replaceMessage(convId, tempId, message);
    } else {
      store.addMessage(convId, message);
    }

    conv.lastMessage = message;
    conv.lastMessageAt = message.createdAt;

    const isActive = store.get('activeConversationId') === convId
      && document.visibilityState === 'visible';

    if (!isMine) {
      store.setTyping(convId, message.senderId, false);
      if (isActive) {
        // Viewing the conversation — mark read immediately (if receipts enabled).
        if (store.setting('readReceipts', true)) {
          socket.emit('messages:read', { conversationId: convId });
        } else {
          conv.unread = 0;
        }
      } else {
        conv.unread = (conv.unread || 0) + 1;
        notifyMessage(conv, message, sender);
      }
      if (store.setting('sounds', true) && !conv.muted) playPop('in');
    }

    store.sortConversations();
  });

  socket.on('message:deleted', ({ conversationId, message }) => {
    store.addMessage(conversationId, message);
    const conv = store.conversationById(conversationId);
    if (conv?.lastMessage?.id === message.id) {
      conv.lastMessage = message;
      store.sortConversations();
    }
  });

  socket.on('receipt:update', ({ conversationId, userId, deliveredId, readId }) => {
    const conv = store.conversationById(conversationId);
    if (!conv) return;
    const me = store.get('user');
    if (userId === me.id) {
      if (readId) conv.unread = 0;
      if (readId) conv.myLastReadId = Math.max(conv.myLastReadId || 0, readId);
    } else {
      if (deliveredId) conv.theirLastDeliveredId = Math.max(conv.theirLastDeliveredId || 0, deliveredId);
      if (readId) conv.theirLastReadId = Math.max(conv.theirLastReadId || 0, readId);
    }
    store.emit('receipts:updated', { conversationId });
    store.emit('change:conversations', store.get('conversations'));
  });

  /* ---------------- typing ---------------- */

  socket.on('typing', ({ conversationId, userId, isTyping }) => {
    store.setTyping(conversationId, userId, isTyping);
  });

  /* ---------------- presence & profiles ---------------- */

  socket.on('presence:update', ({ userId, status, lastSeenAt }) => {
    let changed = false;
    for (const conv of store.get('conversations')) {
      if (conv.other?.id === userId) {
        conv.other.status = status;
        if (lastSeenAt) conv.other.lastSeenAt = lastSeenAt;
        changed = true;
      }
    }
    for (const friend of store.get('friends')) {
      if (friend.id === userId) {
        friend.status = status;
        if (lastSeenAt) friend.lastSeenAt = lastSeenAt;
        changed = true;
      }
    }
    const me = store.get('user');
    if (me && userId === me.id && status !== 'offline' && me.status !== status) {
      // Another of our devices changed status.
      me.status = status;
      store.emit('change:user', me);
      changed = false;
    }
    if (changed) {
      store.emit('presence:updated', { userId, status });
      store.emit('change:conversations', store.get('conversations'));
      store.emit('change:friends', store.get('friends'));
    }
  });

  socket.on('user:updated', ({ user }) => {
    const me = store.get('user');
    if (me && user.id === me.id) {
      store.setUser({ ...me, ...user, settings: me.settings, email: me.email });
      return;
    }
    for (const conv of store.get('conversations')) {
      if (conv.other?.id === user.id) conv.other = { ...conv.other, ...user };
    }
    store.set('friends', store.get('friends').map(
      (f) => (f.id === user.id ? { ...f, ...user } : f)
    ));
    store.emit('change:conversations', store.get('conversations'));
  });

  /* ---------------- friends ---------------- */

  socket.on('friend:accepted', async ({ user, conversationId }) => {
    const friends = store.get('friends');
    if (!friends.some((f) => f.id === user.id)) {
      store.set('friends', [...friends, user]);
    }
    const requests = store.get('requests');
    store.set('requests', {
      ...requests,
      outgoing: requests.outgoing.filter((r) => r.user.id !== user.id),
    });
    if (conversationId && !store.conversationById(conversationId)) {
      try {
        const { conversation } = await api.conversation(conversationId);
        store.upsertConversation(conversation);
      } catch { /* noop */ }
    }
  });

  socket.on('friend:removed', ({ userId }) => {
    store.set('friends', store.get('friends').filter((f) => f.id !== userId));
    for (const conv of store.get('conversations')) {
      if (conv.other?.id === userId) conv.isFriend = false;
    }
    store.emit('change:conversations', store.get('conversations'));
  });

  /* ---------------- notifications ---------------- */

  socket.on('notification:new', (notif) => {
    store.set('notifications', [notif, ...store.get('notifications')]);

    if (notif.type === 'friend_request') {
      const from = notif.data.from;
      toast({
        type: 'info',
        title: 'New friend request',
        message: `${from.displayName} wants to connect`,
        onClick: () => { location.hash = '#/app/friends'; },
      });
      // refresh request list
      api.friendRequests().then((r) => store.set('requests', r)).catch(() => {});
      desktopNotify('New friend request', `${from.displayName} wants to connect on LinkUp`);
    } else if (notif.type === 'friend_accepted') {
      const by = notif.data.by;
      toast({
        type: 'success',
        title: 'Request accepted',
        message: `You and ${by.displayName} are now friends`,
        onClick: () => {
          if (notif.data.conversationId) location.hash = `#/app/chat/${notif.data.conversationId}`;
        },
      });
    }
    if (store.setting('sounds', true)) playPop('in');
  });

  return socket;
}

export function getSocket() {
  return socket;
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}

export function emitTyping(conversationId, isTyping) {
  if (store.setting('typingIndicator', true)) {
    socket?.emit('typing', { conversationId, isTyping });
  }
}

export function emitRead(conversationId) {
  const conv = store.conversationById(conversationId);
  if (conv) {
    conv.unread = 0;
    store.emit('change:conversations', store.get('conversations'));
  }
  if (store.setting('readReceipts', true)) {
    socket?.emit('messages:read', { conversationId });
  }
}

export function setPresence(status) {
  socket?.emit('presence:set', { status });
}

/** Send with optimistic UI; returns a promise resolving to the saved message. */
export function sendMessage(payload) {
  return new Promise((resolve, reject) => {
    if (!socket?.connected) {
      reject(new Error('You are offline. Reconnecting…'));
      return;
    }
    socket.emit('message:send', payload, (res) => {
      if (res?.ok) resolve(res.message);
      else reject(new Error(res?.error || 'Failed to send'));
    });
    setTimeout(() => reject(new Error('Timed out sending the message.')), 10_000);
  });
}

function notifyMessage(conv, message, sender) {
  if (conv.muted) return;
  if (!store.setting('desktopNotifications', false)) return;
  if (document.visibilityState === 'visible') return;
  const name = sender?.displayName || conv.other?.displayName || 'New message';
  const body = message.type === 'text'
    ? message.content.slice(0, 120)
    : { image: '📷 Photo', file: '📎 File', voice: '🎤 Voice message' }[message.type] || 'New message';
  desktopNotify(name, body, () => {
    location.hash = `#/app/chat/${conv.id}`;
  });
}

function desktopNotify(title, body, onclick) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return;
  try {
    const n = new Notification(title, { body, icon: '/favicon.ico' });
    if (onclick) n.onclick = () => { window.focus(); onclick(); n.close(); };
  } catch { /* notification blocked */ }
}
