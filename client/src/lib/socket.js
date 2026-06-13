/* Socket.IO client — keeps the Zustand store in sync with server events. */

import { io } from 'socket.io-client';
import { useStore } from '../store.js';
import { api } from './api.js';
import { toast } from './toast.js';
import { playPop } from './utils.js';
import { navigateTo } from './navigation.js';
import { initCalls } from './call.js';
import { API_BASE } from './api.js';

let socket = null;

export function connectRealtime() {
  if (socket) return socket;
  const st = useStore.getState();
  const token = st.token;
  if (!token) return null;

  socket = API_BASE ? io(API_BASE, { auth: { token } }) : io({ auth: { token } });
  initCalls(socket);

  socket.on('connect', () => useStore.getState().setConnected(true));
  socket.on('disconnect', () => useStore.getState().setConnected(false));
  socket.on('connect_error', (err) => {
    useStore.getState().setConnected(false);
    if (err.message === 'UNAUTHORIZED') useStore.getState().logout();
  });

  /* ---------------- messages ---------------- */
  socket.on('message:new', async ({ message, tempId, sender }) => {
    const S = useStore.getState();
    const convId = message.conversationId;
    let conv = S.conversationById(convId);

    if (!conv) {
      try {
        const { conversation } = await api.conversation(convId);
        S.upsertConversation(conversation);
        conv = conversation;
      } catch { return; }
    }

    const me = S.user;
    const isMine = message.senderId === me?.id;
    if (tempId && isMine) S.replaceMessage(convId, tempId, message);
    else S.addMessage(convId, message);

    const isActive = S.activeConversationId === convId && document.visibilityState === 'visible';
    const patch = { lastMessage: message, lastMessageAt: message.createdAt };

    if (!isMine) {
      S.setTyping(convId, message.senderId, false);
      if (isActive) {
        if (S.setting('readReceipts', true)) socket.emit('messages:read', { conversationId: convId });
        else patch.unread = 0;
      } else {
        patch.unread = (conv.unread || 0) + 1;
        notifyMessage(conv, message, sender);
      }
      if (S.setting('sounds', true) && !conv.muted) playPop('in');
    }
    S.patchConversation(convId, patch);
  });

  socket.on('message:deleted', ({ conversationId, message }) => {
    const S = useStore.getState();
    S.addMessage(conversationId, message);
    const conv = S.conversationById(conversationId);
    if (conv?.lastMessage?.id === message.id) S.patchConversation(conversationId, { lastMessage: message });
  });

  socket.on('receipt:update', ({ conversationId, userId, deliveredId, readId }) => {
    const S = useStore.getState();
    const conv = S.conversationById(conversationId);
    if (!conv) return;
    const me = S.user;
    if (userId === me?.id) {
      const patch = {};
      if (readId) { patch.unread = 0; patch.myLastReadId = Math.max(conv.myLastReadId || 0, readId); }
      S.patchConversation(conversationId, patch);
    } else {
      const patch = {};
      if (deliveredId) patch.theirLastDeliveredId = Math.max(conv.theirLastDeliveredId || 0, deliveredId);
      if (readId) patch.theirLastReadId = Math.max(conv.theirLastReadId || 0, readId);
      S.patchConversation(conversationId, patch);
    }
  });

  /* ---------------- typing ---------------- */
  socket.on('typing', ({ conversationId, userId, isTyping }) => {
    useStore.getState().setTyping(conversationId, userId, isTyping);
  });

  /* ---------------- presence & profiles ---------------- */
  socket.on('presence:update', ({ userId, status, lastSeenAt }) => {
    const S = useStore.getState();
    let changed = false;
    const conversations = S.conversations.map((conv) => {
      if (conv.other?.id === userId) {
        changed = true;
        return { ...conv, other: { ...conv.other, status, ...(lastSeenAt ? { lastSeenAt } : {}) } };
      }
      return conv;
    });
    const friends = S.friends.map((f) => {
      if (f.id === userId) {
        changed = true;
        return { ...f, status, ...(lastSeenAt ? { lastSeenAt } : {}) };
      }
      return f;
    });
    const me = S.user;
    if (me && userId === me.id && status !== 'offline' && me.status !== status) {
      S.patchUser({ status });
    } else if (changed) {
      S.setConversations(conversations);
      S.setFriends(friends);
    }
  });

  socket.on('user:updated', ({ user }) => {
    const S = useStore.getState();
    const me = S.user;
    if (me && user.id === me.id) {
      S.setUser({ ...me, ...user, settings: me.settings, email: me.email });
      return;
    }
    S.setConversations(S.conversations.map((conv) =>
      conv.other?.id === user.id ? { ...conv, other: { ...conv.other, ...user } } : conv));
    S.setFriends(S.friends.map((f) => (f.id === user.id ? { ...f, ...user } : f)));
  });

  /* ---------------- friends ---------------- */
  socket.on('friend:accepted', async ({ user, conversationId }) => {
    const S = useStore.getState();
    if (!S.friends.some((f) => f.id === user.id)) S.setFriends([...S.friends, user]);
    const requests = S.requests;
    S.setRequests({ ...requests, outgoing: requests.outgoing.filter((r) => r.user.id !== user.id) });
    if (conversationId && !S.conversationById(conversationId)) {
      try {
        const { conversation } = await api.conversation(conversationId);
        S.upsertConversation(conversation);
      } catch { /* noop */ }
    }
  });

  socket.on('friend:removed', ({ userId }) => {
    const S = useStore.getState();
    S.setFriends(S.friends.filter((f) => f.id !== userId));
    S.setConversations(S.conversations.map((conv) =>
      conv.other?.id === userId ? { ...conv, isFriend: false } : conv));
  });

  /* ---------------- notifications ---------------- */
  socket.on('notification:new', (notif) => {
    const S = useStore.getState();
    S.setNotifications([notif, ...S.notifications]);

    if (notif.type === 'friend_request') {
      const from = notif.data.from;
      toast({
        type: 'info',
        title: 'New friend request',
        message: `${from.displayName} wants to connect`,
        onClick: () => navigateTo('/app/friends'),
      });
      api.friendRequests().then((r) => S.setRequests(r)).catch(() => {});
      desktopNotify('New friend request', `${from.displayName} wants to connect on LinkUp`);
    } else if (notif.type === 'friend_accepted') {
      const by = notif.data.by;
      toast({
        type: 'success',
        title: 'Request accepted',
        message: `You and ${by.displayName} are now friends`,
        onClick: () => { if (notif.data.conversationId) navigateTo(`/app/chat/${notif.data.conversationId}`); },
      });
    }
    if (S.setting('sounds', true)) playPop('in');
  });

  return socket;
}

export function getSocket() { return socket; }

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}

export function emitTyping(conversationId, isTyping) {
  if (useStore.getState().setting('typingIndicator', true)) {
    socket?.emit('typing', { conversationId, isTyping });
  }
}

export function emitRead(conversationId) {
  const S = useStore.getState();
  const conv = S.conversationById(conversationId);
  // Only mutate state when there's actually something to clear, so callers in
  // effects don't trigger a render loop.
  if (conv && conv.unread) S.patchConversation(conversationId, { unread: 0 });
  if (S.setting('readReceipts', true)) socket?.emit('messages:read', { conversationId });
}

export function setPresence(status) {
  socket?.emit('presence:set', { status });
}

/** Send with optimistic UI; resolves to the saved message. */
export function sendMessage(payload) {
  return new Promise((resolve, reject) => {
    if (!socket?.connected) { reject(new Error('You are offline. Reconnecting…')); return; }
    socket.emit('message:send', payload, (res) => {
      if (res?.ok) resolve(res.message);
      else reject(new Error(res?.error || 'Failed to send'));
    });
    setTimeout(() => reject(new Error('Timed out sending the message.')), 10_000);
  });
}

function notifyMessage(conv, message, sender) {
  const S = useStore.getState();
  if (conv.muted) return;
  if (!S.setting('desktopNotifications', false)) return;
  if (document.visibilityState === 'visible') return;
  const name = sender?.displayName || conv.other?.displayName || 'New message';
  const body = message.type === 'text'
    ? message.content.slice(0, 120)
    : { image: '📷 Photo', file: '📎 File', voice: '🎤 Voice message' }[message.type] || 'New message';
  desktopNotify(name, body, () => navigateTo(`/app/chat/${conv.id}`));
}

function desktopNotify(title, body, onclick) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return;
  try {
    const n = new Notification(title, { body, icon: '/favicon.ico' });
    if (onclick) n.onclick = () => { window.focus(); onclick(); n.close(); };
  } catch { /* blocked */ }
}
