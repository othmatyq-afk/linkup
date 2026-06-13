/* The authenticated app shell: nav rail, sidebar, and the main pane. */

import { el, esc, avatarHtml, listTime, debounce } from '../utils.js';
import { I } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';
import { renderChat, teardownChat } from './chat.js';
import { renderFriends } from './friends.js';
import { renderProfile } from './profile.js';
import { renderSettings } from './settings.js';
import { renderNotifications } from './notifications.js';
import { setPresence } from '../realtime.js';

let shellEl = null;
let unsubscribers = [];

export async function renderApp(root, sub) {
  if (!store.get('user')) { location.hash = '#/login'; return; }

  if (!shellEl) {
    buildShell(root);
    await loadInitialData();
  } else if (root !== shellEl.parentElement) {
    root.innerHTML = '';
    root.appendChild(shellEl);
  }

  routePane(sub);
}

export function destroyApp() {
  unsubscribers.forEach((fn) => fn());
  unsubscribers = [];
  teardownChat();
  shellEl = null;
}

/* ------------------------------ Shell ------------------------------ */

function buildShell(root) {
  root.innerHTML = '';
  shellEl = el(`
    <div class="app-shell" data-mobile-pane="list">
      <div class="conn-banner" role="status">${I.wifiOff} Reconnecting…</div>

      <nav class="nav-rail" aria-label="Primary">
        <a class="rail-logo" href="#/app" aria-label="LinkUp home">${I.logo}</a>
        <button class="rail-btn" data-nav="chats" aria-label="Chats" title="Chats">${I.chat}</button>
        <button class="rail-btn" data-nav="friends" aria-label="Friends" title="Friends">${I.users}<span class="badge" data-req-badge hidden>0</span></button>
        <button class="rail-btn" data-nav="notifications" aria-label="Notifications" title="Notifications">${I.bell}<span class="badge" data-notif-badge hidden>0</span></button>
        <button class="rail-btn" data-nav="settings" aria-label="Settings" title="Settings">${I.settings}</button>
        <div class="rail-spacer"></div>
        <button class="rail-avatar-btn" data-nav="profile" aria-label="Your profile" title="Profile"></button>
      </nav>

      <aside class="sidebar" data-sidebar></aside>

      <section class="main-pane chat-pane" data-main></section>

      <nav class="bottom-nav" aria-label="Primary">
        <button class="bn-btn" data-nav="chats">${I.chat}<span>Chats</span></button>
        <button class="bn-btn" data-nav="friends">${I.users}<span>Friends</span><span class="badge" data-req-badge-m hidden>0</span></button>
        <button class="bn-btn" data-nav="notifications">${I.bell}<span>Activity</span><span class="badge" data-notif-badge-m hidden>0</span></button>
        <button class="bn-btn" data-nav="profile">${I.user}<span>You</span></button>
      </nav>
    </div>
  `);
  root.appendChild(shellEl);

  // Nav handlers
  shellEl.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dest = btn.dataset.nav;
      location.hash = dest === 'chats' ? '#/app' : `#/app/${dest}`;
    });
  });

  renderSidebarShell();

  // Connection banner
  unsubscribers.push(store.on('change:connected', (connected) => {
    shellEl.querySelector('.conn-banner').classList.toggle('show', !connected);
  }));

  // Badges
  const updateBadges = () => {
    const reqCount = store.get('requests').incoming.length;
    const notifCount = store.get('notifications').filter((n) => !n.read).length;
    for (const sel of ['[data-req-badge]', '[data-req-badge-m]']) {
      const b = shellEl.querySelector(sel);
      b.hidden = reqCount === 0;
      b.textContent = reqCount > 9 ? '9+' : reqCount;
    }
    for (const sel of ['[data-notif-badge]', '[data-notif-badge-m]']) {
      const b = shellEl.querySelector(sel);
      b.hidden = notifCount === 0;
      b.textContent = notifCount > 9 ? '9+' : notifCount;
    }
  };
  unsubscribers.push(store.on('change:requests', updateBadges));
  unsubscribers.push(store.on('change:notifications', updateBadges));
  updateBadges();

  // Profile avatar in rail
  const renderRailAvatar = () => {
    const u = store.get('user');
    shellEl.querySelector('[data-nav="profile"].rail-avatar-btn').innerHTML =
      avatarHtml(u, { size: 40, status: u.status === 'invisible' ? 'offline' : u.status });
  };
  unsubscribers.push(store.on('change:user', renderRailAvatar));
  renderRailAvatar();

  // Document title with unread count
  const updateTitle = () => {
    const total = store.totalUnread();
    document.title = total > 0 ? `(${total}) LinkUp` : 'LinkUp';
  };
  unsubscribers.push(store.on('change:conversations', updateTitle));
}

function setActiveNav(name) {
  shellEl.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === name);
  });
}

async function loadInitialData() {
  try {
    const [convs, friends, requests, notifs] = await Promise.all([
      api.conversations(),
      api.friends(),
      api.friendRequests(),
      api.notifications(),
    ]);
    store.set('conversations', convs.conversations);
    store.set('friends', friends.friends);
    store.set('requests', requests);
    store.set('notifications', notifs.notifications);
    store.sortConversations();
  } catch (err) {
    toast({ type: 'error', title: 'Could not load your data', message: err.message });
  }
}

/* ----------------------------- Routing ----------------------------- */

function routePane(sub) {
  const main = shellEl.querySelector('[data-main]');
  const parts = (sub || '').split('/').filter(Boolean); // e.g. ['chat','12'] or ['friends']

  // Reset main pane class
  main.className = 'main-pane';
  teardownChat();

  if (!parts.length || parts[0] === 'chat') {
    setActiveNav('chats');
    main.classList.add('chat-pane');
    const convId = parts[0] === 'chat' ? Number(parts[1]) : null;
    shellEl.dataset.mobilePane = convId ? 'chat' : 'list';
    renderChat(main, convId);
    highlightConversation(convId);
  } else {
    main.classList.add('panel-view');
    shellEl.dataset.mobilePane = 'chat'; // show main pane on mobile
    const view = parts[0];
    setActiveNav(view);
    if (view === 'friends') renderFriends(main);
    else if (view === 'profile') renderProfile(main);
    else if (view === 'settings') renderSettings(main);
    else if (view === 'notifications') renderNotifications(main);
    else { location.hash = '#/app'; return; }
  }
}

/* --------------------------- Sidebar --------------------------- */

let searchMode = false;

function renderSidebarShell() {
  const sidebar = shellEl.querySelector('[data-sidebar]');
  sidebar.innerHTML = `
    <div class="sidebar-head">
      <div class="sh-row">
        <h1>Chats</h1>
        <button class="icon-btn" data-new-chat aria-label="New chat" title="Start a chat">${I.plus}</button>
      </div>
      <div class="search-box" data-search-box>
        ${I.search.replace('<svg', '<svg class="lead"')}
        <input class="input" type="search" placeholder="Search messages and friends" aria-label="Search" data-search-input>
        <button class="clear-btn" data-clear aria-label="Clear search">${I.x}</button>
      </div>
    </div>
    <div class="conv-list" data-conv-list></div>
  `;

  const input = sidebar.querySelector('[data-search-input]');
  const box = sidebar.querySelector('[data-search-box]');
  const clear = sidebar.querySelector('[data-clear]');

  const runSearch = debounce(async (q) => {
    if (q.length < 2) { searchMode = false; renderConversationList(); return; }
    searchMode = true;
    try {
      const res = await api.search(q);
      renderSearchResults(res, q);
    } catch { /* ignore */ }
  }, 220);

  input.addEventListener('input', () => {
    box.classList.toggle('has-value', input.value.length > 0);
    runSearch(input.value.trim());
  });
  clear.addEventListener('click', () => {
    input.value = '';
    box.classList.remove('has-value');
    searchMode = false;
    renderConversationList();
    input.focus();
  });

  sidebar.querySelector('[data-new-chat]').addEventListener('click', () => {
    location.hash = '#/app/friends';
  });

  // Re-render list on data changes
  unsubscribers.push(store.on('change:conversations', () => { if (!searchMode) renderConversationList(); }));
  unsubscribers.push(store.on('typing:updated', () => { if (!searchMode) renderConversationList(); }));
  renderConversationList();
}

function renderConversationList() {
  const list = shellEl?.querySelector('[data-conv-list]');
  if (!list) return;
  const convs = store.get('conversations').filter((c) => !c.archived && c.other);

  if (!convs.length) {
    list.innerHTML = `
      <div class="empty-state" style="padding-top:60px">
        <div class="empty-icon">${I.chat}</div>
        <h3>No conversations yet</h3>
        <p>Add a friend with their LinkUp ID, then start chatting.</p>
        <button class="btn btn-primary btn-sm" onclick="location.hash='#/app/friends'" style="margin-top:8px">${I.userPlus} Add a friend</button>
      </div>`;
    return;
  }

  const activeId = store.get('activeConversationId');
  list.innerHTML = '';
  convs.forEach((conv) => {
    list.appendChild(conversationItem(conv, conv.id === activeId));
  });
}

function conversationItem(conv, active) {
  const other = conv.other;
  const typing = store.isTyping(conv.id);
  const unread = !conv.muted && conv.unread > 0;
  const node = el(`
    <button class="conv-item ${active ? 'active' : ''} ${unread ? 'unread' : ''}" data-conv="${conv.id}">
      ${avatarHtml(other, { size: 48, status: other.status })}
      <div class="conv-main">
        <div class="conv-top">
          <span class="conv-name">${esc(other.displayName)}</span>
          <span class="conv-time">${conv.lastMessage ? listTime(conv.lastMessageAt) : ''}</span>
        </div>
        <div class="conv-bottom">
          <span class="conv-preview">${previewText(conv, typing)}</span>
          ${unread
            ? `<span class="badge">${conv.unread > 99 ? '99+' : conv.unread}</span>`
            : (conv.muted ? `<span class="conv-receipt" style="opacity:.5">${I.volumeX}</span>` : receiptIcon(conv))}
        </div>
      </div>
    </button>
  `);
  node.addEventListener('click', () => { location.hash = `#/app/chat/${conv.id}`; });
  return node;
}

function previewText(conv, typing) {
  if (typing) return `<span class="typing-label">typing…</span>`;
  const m = conv.lastMessage;
  if (!m) return `<span style="color:var(--text-3)">Say hi 👋</span>`;
  const me = store.get('user');
  const mine = m.senderId === me.id;
  let body;
  if (m.deleted) body = '<em>Message deleted</em>';
  else if (m.type === 'image') body = `${I.image} Photo`;
  else if (m.type === 'file') body = `${I.file} ${esc(m.attachment?.name || 'File')}`;
  else if (m.type === 'voice') body = `${I.mic} Voice message`;
  else body = esc(m.content);
  return (mine ? 'You: ' : '') + body;
}

function receiptIcon(conv) {
  const m = conv.lastMessage;
  const me = store.get('user');
  if (!m || m.senderId !== me.id || m.type === 'system') return '';
  const read = (conv.theirLastReadId || 0) >= m.id;
  const delivered = (conv.theirLastDeliveredId || 0) >= m.id;
  if (read) return `<span class="conv-receipt read">${I.checkCheck}</span>`;
  if (delivered) return `<span class="conv-receipt">${I.checkCheck}</span>`;
  return `<span class="conv-receipt">${I.check}</span>`;
}

function renderSearchResults(res, q) {
  const list = shellEl.querySelector('[data-conv-list]');
  const hasFriends = res.friends.length > 0;
  const hasMsgs = res.messages.length > 0;

  if (!hasFriends && !hasMsgs) {
    list.innerHTML = `
      <div class="empty-state" style="padding-top:50px">
        <div class="empty-icon">${I.search}</div>
        <h3>No results</h3>
        <p>Nothing matches "${esc(q)}". Try a different search.</p>
      </div>`;
    return;
  }

  list.innerHTML = '';
  if (hasFriends) {
    list.appendChild(el(`<div class="conv-section-label">Friends</div>`));
    res.friends.forEach((f) => {
      const node = el(`
        <button class="conv-item" data-friend="${f.id}">
          ${avatarHtml(f, { size: 44, status: f.status })}
          <div class="conv-main">
            <div class="conv-name">${esc(f.displayName)}</div>
            <div class="conv-preview">@${esc(f.username)}</div>
          </div>
        </button>`);
      node.addEventListener('click', async () => {
        try {
          const { conversation } = await api.openConversation(f.id);
          store.upsertConversation(conversation);
          location.hash = `#/app/chat/${conversation.id}`;
        } catch (err) { toast({ type: 'error', title: 'Could not open chat', message: err.message }); }
      });
      list.appendChild(node);
    });
  }
  if (hasMsgs) {
    list.appendChild(el(`<div class="conv-section-label">Messages</div>`));
    res.messages.forEach((m) => {
      const conv = store.conversationById(m.conversationId);
      const snippet = highlight(m.content, q);
      const node = el(`
        <button class="sr-msg-item" data-msg="${m.id}">
          <div class="sr-body">
            <div class="sr-top">
              <span>${esc(conv?.other?.displayName || m.senderName)}</span>
              <span>${listTime(m.createdAt)}</span>
            </div>
            <div class="sr-snippet">${snippet}</div>
          </div>
        </button>`);
      node.addEventListener('click', () => {
        location.hash = `#/app/chat/${m.conversationId}`;
      });
      list.appendChild(node);
    });
  }
}

function highlight(text, q) {
  const escaped = esc(text);
  const safeQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped.replace(new RegExp(`(${safeQ})`, 'ig'), '<mark>$1</mark>');
}

function highlightConversation(convId) {
  store.set('activeConversationId', convId ? Number(convId) : null);
  if (!searchMode) renderConversationList();
}

/* Update presence when tab visibility / unload changes */
document.addEventListener('visibilitychange', () => {
  if (!store.get('user')) return;
  if (document.visibilityState === 'visible' && store.get('user').status === 'away') {
    // user came back; restore handled by their chosen status
  }
});
