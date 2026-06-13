/* Central app state (Zustand). Mirrors the server's real-time model.
   Non-component code (api, socket) can read/write via useStore.getState(). */

import { create } from 'zustand';

const TOKEN_KEY = 'linkup_token';

function sortConvs(list) {
  return list.sort((a, b) => {
    const ta = a.lastMessageAt || a.createdAt || '';
    const tb = b.lastMessageAt || b.createdAt || '';
    return tb.localeCompare(ta);
  });
}

const emptyBucket = () => ({ list: [], hasMore: false, loaded: false });

export const useStore = create((set, get) => ({
  token: localStorage.getItem(TOKEN_KEY) || null,
  user: null,

  conversations: [],
  messages: {}, // convId -> { list, hasMore, loaded }
  typing: {}, // convId -> { userId: timestamp }
  friends: [],
  requests: { incoming: [], outgoing: [] },
  notifications: [],
  connected: false,
  activeConversationId: null,

  /* ---------- session ---------- */
  setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    set({ token, user });
  },
  setUser(user) {
    set({ user });
  },
  patchUser(patch) {
    set((st) => ({ user: st.user ? { ...st.user, ...patch } : st.user }));
  },
  logout() {
    localStorage.removeItem(TOKEN_KEY);
    set({
      token: null, user: null, conversations: [], messages: {}, typing: {},
      friends: [], requests: { incoming: [], outgoing: [] }, notifications: [],
      activeConversationId: null, connected: false,
    });
  },

  /* ---------- settings convenience ---------- */
  setting(key, fallback) {
    const s = get().user?.settings || {};
    return s[key] !== undefined ? s[key] : fallback;
  },

  /* ---------- conversations ---------- */
  setConversations(list) {
    set({ conversations: sortConvs(list.slice()) });
  },
  upsertConversation(conv) {
    set((st) => {
      const idx = st.conversations.findIndex((c) => c.id === conv.id);
      let list;
      if (idx >= 0) {
        list = st.conversations.slice();
        list[idx] = { ...list[idx], ...conv };
      } else {
        list = [conv, ...st.conversations];
      }
      return { conversations: sortConvs(list) };
    });
  },
  patchConversation(id, patch) {
    set((st) => {
      const idx = st.conversations.findIndex((c) => c.id === Number(id));
      if (idx < 0) return {};
      const list = st.conversations.slice();
      const next = typeof patch === 'function' ? patch(list[idx]) : patch;
      list[idx] = { ...list[idx], ...next };
      return { conversations: sortConvs(list) };
    });
  },
  conversationById(id) {
    return get().conversations.find((c) => c.id === Number(id)) || null;
  },
  totalUnread() {
    return get().conversations.reduce((sum, c) => sum + (c.muted ? 0 : c.unread || 0), 0);
  },

  /* ---------- messages ---------- */
  messagesFor(convId) {
    return get().messages[convId] || emptyBucket();
  },
  setBucket(convId, bucket) {
    set((st) => ({ messages: { ...st.messages, [convId]: bucket } }));
  },
  addMessage(convId, message) {
    set((st) => {
      const bucket = st.messages[convId] || emptyBucket();
      const list = bucket.list.slice();
      const i = list.findIndex((m) => m.id === message.id);
      if (i >= 0) list[i] = message;
      else list.push(message);
      return { messages: { ...st.messages, [convId]: { ...bucket, list } } };
    });
  },
  replaceMessage(convId, tempId, message) {
    set((st) => {
      const bucket = st.messages[convId] || emptyBucket();
      const list = bucket.list.slice();
      const i = list.findIndex((m) => m.tempId === tempId);
      if (i >= 0) list[i] = message;
      else list.push(message);
      return { messages: { ...st.messages, [convId]: { ...bucket, list } } };
    });
  },
  prependMessages(convId, older, hasMore) {
    set((st) => {
      const bucket = st.messages[convId] || emptyBucket();
      return {
        messages: {
          ...st.messages,
          [convId]: { list: [...older, ...bucket.list], hasMore, loaded: true },
        },
      };
    });
  },

  /* ---------- typing ---------- */
  setTyping(convId, userId, isTyping) {
    set((st) => {
      const typing = { ...st.typing };
      const users = { ...(typing[convId] || {}) };
      if (isTyping) users[userId] = Date.now();
      else delete users[userId];
      typing[convId] = users;
      return { typing };
    });
  },
  isTyping(convId) {
    const t = get().typing[convId] || {};
    const now = Date.now();
    return Object.values(t).some((ts) => now - ts < 6000);
  },

  /* ---------- collections ---------- */
  setFriends(friends) { set({ friends }); },
  setRequests(requests) { set({ requests }); },
  setNotifications(notifications) { set({ notifications }); },
  setConnected(connected) { set({ connected }); },
  setActiveConversation(id) { set({ activeConversationId: id }); },
}));

/* Expire stale typing indicators (in case a stop event is lost). */
setInterval(() => {
  const { typing, setTyping } = useStore.getState();
  const now = Date.now();
  for (const [convId, users] of Object.entries(typing)) {
    for (const [uid, ts] of Object.entries(users)) {
      if (now - ts > 6000) setTyping(Number(convId), Number(uid), false);
    }
  }
}, 2000);

/* Convenience accessors for non-React modules. */
export const getToken = () => useStore.getState().token;
export const logout = () => useStore.getState().logout();
