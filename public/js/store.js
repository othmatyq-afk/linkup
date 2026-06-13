/* Central state store with a tiny pub/sub. Views subscribe to keys. */

const state = {
  token: localStorage.getItem('linkup_token') || null,
  user: null,

  conversations: [], // shaped conversations, sorted by recency
  messages: {}, // convId -> { list: [], hasMore: bool, loaded: bool }
  typing: {}, // convId -> { userId: timestamp }
  friends: [],
  requests: { incoming: [], outgoing: [] },
  notifications: [],
  connected: false,

  activeConversationId: null,
};

const listeners = new Map(); // event -> Set<fn>

function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event)?.delete(fn);
}

function emit(event, payload) {
  for (const fn of listeners.get(event) || []) {
    try { fn(payload); } catch (err) { console.error(`listener for ${event} failed`, err); }
  }
}

export const store = {
  on,
  emit,
  get: (key) => state[key],

  set(key, value) {
    state[key] = value;
    emit(`change:${key}`, value);
  },

  /* ---------- session ---------- */

  setSession(token, user) {
    state.token = token;
    state.user = user;
    localStorage.setItem('linkup_token', token);
    emit('change:user', user);
  },

  setUser(user) {
    state.user = user;
    emit('change:user', user);
  },

  logout() {
    localStorage.removeItem('linkup_token');
    Object.assign(state, {
      token: null,
      user: null,
      conversations: [],
      messages: {},
      typing: {},
      friends: [],
      requests: { incoming: [], outgoing: [] },
      notifications: [],
      activeConversationId: null,
    });
    emit('logout');
    location.hash = '#/';
  },

  /* ---------- settings convenience ---------- */

  setting(key, fallback) {
    const s = state.user?.settings || {};
    return s[key] !== undefined ? s[key] : fallback;
  },

  /* ---------- conversations ---------- */

  upsertConversation(conv) {
    const idx = state.conversations.findIndex((c) => c.id === conv.id);
    if (idx >= 0) state.conversations[idx] = { ...state.conversations[idx], ...conv };
    else state.conversations.unshift(conv);
    this.sortConversations();
  },

  sortConversations() {
    state.conversations.sort((a, b) => {
      const ta = a.lastMessageAt || a.createdAt || '';
      const tb = b.lastMessageAt || b.createdAt || '';
      return tb.localeCompare(ta);
    });
    emit('change:conversations', state.conversations);
  },

  conversationById(id) {
    return state.conversations.find((c) => c.id === Number(id)) || null;
  },

  totalUnread() {
    return state.conversations.reduce((sum, c) => sum + (c.muted ? 0 : c.unread || 0), 0);
  },

  /* ---------- messages ---------- */

  messagesFor(convId) {
    if (!state.messages[convId]) {
      state.messages[convId] = { list: [], hasMore: false, loaded: false };
    }
    return state.messages[convId];
  },

  addMessage(convId, message) {
    const bucket = this.messagesFor(convId);
    const existing = bucket.list.findIndex((m) => m.id === message.id);
    if (existing >= 0) bucket.list[existing] = message;
    else bucket.list.push(message);
    emit('messages:updated', { conversationId: convId });
  },

  replaceMessage(convId, tempId, message) {
    const bucket = this.messagesFor(convId);
    const idx = bucket.list.findIndex((m) => m.tempId === tempId);
    if (idx >= 0) bucket.list[idx] = message;
    else bucket.list.push(message);
    emit('messages:updated', { conversationId: convId });
  },

  /* ---------- typing ---------- */

  setTyping(convId, userId, isTyping) {
    if (!state.typing[convId]) state.typing[convId] = {};
    if (isTyping) state.typing[convId][userId] = Date.now();
    else delete state.typing[convId][userId];
    emit('typing:updated', { conversationId: convId });
  },

  isTyping(convId) {
    const t = state.typing[convId] || {};
    const now = Date.now();
    return Object.values(t).some((ts) => now - ts < 6000);
  },
};

/* Expire stale typing indicators (in case a stop event is lost). */
setInterval(() => {
  const now = Date.now();
  for (const [convId, users] of Object.entries(state.typing)) {
    let changed = false;
    for (const [uid, ts] of Object.entries(users)) {
      if (now - ts > 6000) { delete users[uid]; changed = true; }
    }
    if (changed) emit('typing:updated', { conversationId: Number(convId) });
  }
}, 2000);
