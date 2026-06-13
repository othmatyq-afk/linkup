/* Notifications / activity feed. */

import { el, esc, avatarHtml, lastSeenLabel } from '../utils.js';
import { I } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';

let unsub = [];

export function renderNotifications(root) {
  unsub.forEach((fn) => fn());
  unsub = [];

  const render = () => {
    const notifs = store.get('notifications');
    root.innerHTML = `
      <div class="panel-inner">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div>
            <h1 class="panel-title">Activity</h1>
            <p class="panel-sub" style="margin-bottom:0">Friend requests and updates.</p>
          </div>
          ${notifs.length ? `<div style="display:flex;gap:8px">
            <button class="btn btn-ghost btn-sm" data-mark-read>${I.check} Mark all read</button>
            <button class="btn btn-ghost btn-sm" data-clear>${I.trash} Clear</button>
          </div>` : ''}
        </div>
        <div style="margin-top:22px" data-list></div>
      </div>`;

    const list = root.querySelector('[data-list]');
    if (!notifs.length) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${I.bell}</div>
          <h3>You're all caught up</h3>
          <p>Friend requests and other activity will show up here.</p>
        </div>`;
      return;
    }

    const card = el(`<div class="card" style="padding:10px"></div>`);
    notifs.forEach((n) => card.appendChild(notifRow(n)));
    list.appendChild(card);

    root.querySelector('[data-mark-read]')?.addEventListener('click', async () => {
      store.set('notifications', notifs.map((n) => ({ ...n, read: true })));
      try { await api.markNotificationsRead(); } catch { /* ignore */ }
    });
    root.querySelector('[data-clear]')?.addEventListener('click', async () => {
      store.set('notifications', []);
      try { await api.clearNotifications(); } catch { /* ignore */ }
    });
  };

  render();
  unsub.push(store.on('change:notifications', render));

  // Mark read shortly after viewing
  setTimeout(async () => {
    const notifs = store.get('notifications');
    if (notifs.some((n) => !n.read)) {
      store.set('notifications', notifs.map((n) => ({ ...n, read: true })));
      try { await api.markNotificationsRead(); } catch { /* ignore */ }
    }
  }, 1200);
}

function notifRow(n) {
  let icon = I.bell;
  let body = 'New activity';
  let onClick = null;

  if (n.type === 'friend_request') {
    const from = n.data.from || {};
    icon = avatarHtml(from, { size: 44 });
    body = `<strong>${esc(from.displayName || 'Someone')}</strong> sent you a friend request`;
    onClick = () => { location.hash = '#/app/friends'; };
  } else if (n.type === 'friend_accepted') {
    const by = n.data.by || {};
    icon = avatarHtml(by, { size: 44 });
    body = `<strong>${esc(by.displayName || 'Someone')}</strong> accepted your friend request`;
    onClick = () => {
      if (n.data.conversationId) location.hash = `#/app/chat/${n.data.conversationId}`;
      else location.hash = '#/app/friends';
    };
  }

  const isAvatar = icon.startsWith('<span');
  const row = el(`
    <div class="notif-item ${n.read ? '' : 'unread'}" ${onClick ? 'role="button" tabindex="0" style="cursor:pointer"' : ''}>
      ${isAvatar ? icon : `<div style="width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:var(--bg-3);color:var(--brand-1);flex:none">${icon}</div>`}
      <div class="n-body">
        ${body}
        <div class="n-time">${lastSeenLabel(n.createdAt).replace('Last seen ', '')}</div>
      </div>
      ${n.read ? '' : '<span style="width:9px;height:9px;border-radius:50%;background:var(--brand-1);flex:none;margin-top:6px"></span>'}
    </div>`);

  if (onClick) {
    row.addEventListener('click', onClick);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter') onClick(); });
  }
  return row;
}
