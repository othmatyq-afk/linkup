/* Friends management: friends list, requests (in/out), add by ID. */

import { el, esc, avatarHtml, statusLabel, lastSeenLabel, copyText, debounce } from '../utils.js';
import { I } from '../icons.js';
import { api, ApiError } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';
import { confirmModal } from '../modal.js';
import { openProfileSheet } from '../components/profile-sheet.js';
import { startCall } from '../call.js';

let activeTab = 'all';
let unsub = [];

export function renderFriends(root) {
  unsub.forEach((fn) => fn());
  unsub = [];

  const me = store.get('user');
  root.innerHTML = `
    <div class="panel-inner">
      <h1 class="panel-title">Friends</h1>
      <p class="panel-sub">Connect with people using their unique LinkUp ID.</p>

      <div class="add-friend-card">
        <h3>Add a friend</h3>
        <p>Enter a LinkUp ID to send a connection request.</p>
        <form class="add-friend-form" data-add-form>
          <input class="input" placeholder="LU-XXXX-XXXX" maxlength="13" data-id-input aria-label="LinkUp ID" autocomplete="off" spellcheck="false">
          <button class="btn btn-primary" type="submit" data-add-btn>
            <span class="btn-label-hide">${I.userPlus} Add</span>
            <span class="btn-spinner spinner"></span>
          </button>
        </form>
        <div data-lookup></div>
        <div class="my-id-row">
          ${I.shield} Your ID: <code class="mono-id" data-my-id>${esc(me.publicId)}</code>
          <button class="btn btn-ghost btn-sm" data-copy-id>${I.copy} Copy</button>
          <button class="btn btn-ghost btn-sm" data-share-id>${I.globe} Share</button>
        </div>
      </div>

      <div class="tabs" role="tablist">
        <button class="tab-btn" data-tab="all" role="tab">${I.users} All friends <span class="chip" data-count-all style="padding:1px 8px;min-width:auto">0</span></button>
        <button class="tab-btn" data-tab="requests" role="tab">${I.bell} Requests <span class="badge" data-count-req hidden>0</span></button>
      </div>

      <div data-tab-content></div>
    </div>
  `;

  // Add friend form
  const form = root.querySelector('[data-add-form]');
  const idInput = root.querySelector('[data-id-input]');
  const lookupBox = root.querySelector('[data-lookup]');

  // live uppercase + auto-hyphen formatting
  idInput.addEventListener('input', () => {
    let v = idInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (v.startsWith('LU')) v = v.slice(2);
    let formatted = 'LU';
    if (v.length) formatted += '-' + v.slice(0, 4);
    if (v.length > 4) formatted += '-' + v.slice(4, 8);
    idInput.value = v.length ? formatted : '';
    liveLookup(idInput.value, lookupBox);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[data-add-btn]');
    const id = idInput.value.trim();
    if (!id || id.length < 11) {
      toast({ type: 'error', title: 'Enter a complete LinkUp ID' });
      return;
    }
    btn.classList.add('loading');
    try {
      const res = await api.sendFriendRequest({ publicId: id });
      if (res.friend) {
        // Auto-accepted (mutual)
        store.set('friends', [...store.get('friends').filter((f) => f.id !== res.friend.id), res.friend]);
        toast({ type: 'success', title: `You're now friends with ${res.friend.displayName}!` });
      } else {
        toast({ type: 'success', title: 'Request sent', message: `${res.request.user.displayName} will see your request.` });
        const requests = store.get('requests');
        store.set('requests', { ...requests, outgoing: [res.request, ...requests.outgoing] });
      }
      idInput.value = '';
      lookupBox.innerHTML = '';
      refreshRequests();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not send request';
      toast({ type: 'error', title: 'Could not add friend', message: msg });
    } finally {
      btn.classList.remove('loading');
    }
  });

  root.querySelector('[data-copy-id]').addEventListener('click', async () => {
    await copyText(me.publicId);
    toast({ type: 'success', title: 'ID copied to clipboard' });
  });
  root.querySelector('[data-share-id]').addEventListener('click', async () => {
    const shareData = {
      title: 'Add me on LinkUp',
      text: `Add me on LinkUp! My ID is ${me.publicId}`,
    };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch { /* cancelled */ }
    } else {
      await copyText(shareData.text);
      toast({ type: 'success', title: 'Copied invite to clipboard' });
    }
  });

  // Tabs
  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      renderTabs(root);
    });
  });

  // Re-render on data changes
  unsub.push(store.on('change:friends', () => renderTabs(root)));
  unsub.push(store.on('change:requests', () => renderTabs(root)));
  unsub.push(store.on('presence:updated', () => { if (activeTab === 'all') renderTabs(root); }));

  renderTabs(root);
}

const liveLookup = debounce(async (id, box) => {
  if (id.length < 11) { box.innerHTML = ''; return; }
  try {
    const res = await api.lookup(id);
    const u = res.user;
    box.innerHTML = `
      <div class="lookup-result">
        <div class="person-row" style="background:var(--bg-2);border:1px solid var(--border)">
          ${avatarHtml(u, { size: 44, status: u.status })}
          <div class="p-main">
            <div class="p-name">${esc(u.displayName)} ${res.isSelf ? '<span class="chip" style="padding:1px 8px">That\'s you</span>' : ''}</div>
            <div class="p-sub">@${esc(u.username)}</div>
          </div>
          ${I.check.replace('<svg', '<svg style="color:var(--success);width:20px;height:20px"')}
        </div>
      </div>`;
  } catch {
    box.innerHTML = `<div class="lookup-result"><p style="color:var(--text-3);font-size:13.5px;padding:8px 2px">${I.search} No user found with that ID yet…</p></div>`;
  }
}, 350);

function renderTabs(root) {
  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === activeTab);
  });

  const friends = store.get('friends');
  const requests = store.get('requests');
  root.querySelector('[data-count-all]').textContent = friends.length;
  const reqBadge = root.querySelector('[data-count-req]');
  reqBadge.hidden = requests.incoming.length === 0;
  reqBadge.textContent = requests.incoming.length;

  const content = root.querySelector('[data-tab-content]');
  if (activeTab === 'all') renderFriendsList(content, friends);
  else renderRequests(content, requests);
}

function renderFriendsList(content, friends) {
  if (!friends.length) {
    content.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${I.users}</div>
        <h3>No friends yet</h3>
        <p>Add someone with their LinkUp ID above to get started. Share your own ID too!</p>
      </div>`;
    return;
  }

  // Sort: online first, then alphabetical
  const sorted = [...friends].sort((a, b) => {
    const ao = a.status && a.status !== 'offline' ? 0 : 1;
    const bo = b.status && b.status !== 'offline' ? 0 : 1;
    if (ao !== bo) return ao - bo;
    return a.displayName.localeCompare(b.displayName);
  });

  const online = sorted.filter((f) => f.status && f.status !== 'offline').length;
  content.innerHTML = `<div class="card" style="padding:10px"><div data-list></div></div>`;
  const list = content.querySelector('[data-list]');
  if (online > 0) {
    list.appendChild(el(`<div class="conv-section-label">Online — ${online}</div>`));
  }
  let dividerAdded = false;
  sorted.forEach((f) => {
    const isOffline = !f.status || f.status === 'offline';
    if (isOffline && !dividerAdded && online > 0) {
      list.appendChild(el(`<div class="conv-section-label">Offline — ${sorted.length - online}</div>`));
      dividerAdded = true;
    }
    list.appendChild(friendRow(f));
  });
}

function friendRow(f) {
  const online = f.status && f.status !== 'offline';
  const row = el(`
    <div class="person-row">
      ${avatarHtml(f, { size: 48, status: f.status })}
      <div class="p-main" data-open style="cursor:pointer">
        <div class="p-name">${esc(f.displayName)} <span class="p-id">${esc(f.publicId)}</span></div>
        <div class="p-sub">${online ? statusLabel(f.status) : lastSeenLabel(f.lastSeenAt)}</div>
      </div>
      <div class="p-actions">
        <button class="icon-btn" data-msg aria-label="Message ${esc(f.displayName)}" title="Message">${I.chat}</button>
        <button class="icon-btn" data-call aria-label="Call ${esc(f.displayName)}" title="Voice call" ${online ? '' : 'disabled style="opacity:.4"'}>${I.mic}</button>
        <button class="icon-btn" data-more aria-label="More options">${I.moreV}</button>
      </div>
    </div>`);

  row.querySelector('[data-open]').addEventListener('click', () => openProfileSheet(f));
  row.querySelector('[data-msg]').addEventListener('click', () => openChat(f));
  row.querySelector('[data-call]').addEventListener('click', async () => {
    if (!online) return;
    const conv = await ensureConv(f);
    if (conv) startCall(conv, { video: false });
  });
  row.querySelector('[data-more]').addEventListener('click', (e) => {
    import('../components/menu.js').then(({ openMenu }) => {
      openMenu(e.currentTarget, [
        { label: 'Message', icon: I.chat, onClick: () => openChat(f) },
        { label: 'View profile', icon: I.user, onClick: () => openProfileSheet(f) },
        { label: 'Video call', icon: I.camera, onClick: async () => { const c = await ensureConv(f); if (c) startCall(c, { video: true }); } },
        { separator: true },
        {
          label: 'Remove friend', icon: I.userX, danger: true,
          onClick: async () => {
            const ok = await confirmModal({
              title: `Remove ${f.displayName}?`,
              message: 'You will no longer be able to message or call each other until you reconnect.',
              confirmLabel: 'Remove', danger: true,
            });
            if (!ok) return;
            try {
              await api.removeFriend(f.id);
              store.set('friends', store.get('friends').filter((x) => x.id !== f.id));
              toast({ type: 'success', title: 'Friend removed' });
            } catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
          },
        },
      ]);
    });
  });
  return row;
}

async function ensureConv(f) {
  let conv = store.get('conversations').find((c) => c.other?.id === f.id);
  if (!conv) {
    try {
      const res = await api.openConversation(f.id);
      conv = res.conversation;
      store.upsertConversation(conv);
    } catch (err) { toast({ type: 'error', title: 'Could not start', message: err.message }); return null; }
  }
  return conv;
}

async function openChat(f) {
  const conv = await ensureConv(f);
  if (conv) location.hash = `#/app/chat/${conv.id}`;
}

function renderRequests(content, requests) {
  const { incoming, outgoing } = requests;
  if (!incoming.length && !outgoing.length) {
    content.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${I.bell}</div>
        <h3>No pending requests</h3>
        <p>Friend requests you send or receive will appear here.</p>
      </div>`;
    return;
  }

  content.innerHTML = '';

  if (incoming.length) {
    const card = el(`<div class="card"><h3>Incoming requests</h3><div class="card-sub">People who want to connect with you</div><div data-incoming></div></div>`);
    const box = card.querySelector('[data-incoming]');
    incoming.forEach((req) => box.appendChild(incomingRow(req)));
    content.appendChild(card);
  }

  if (outgoing.length) {
    const card = el(`<div class="card"><h3>Sent requests</h3><div class="card-sub">Waiting for a response</div><div data-outgoing></div></div>`);
    const box = card.querySelector('[data-outgoing]');
    outgoing.forEach((req) => box.appendChild(outgoingRow(req)));
    content.appendChild(card);
  }
}

function incomingRow(req) {
  const u = req.user;
  const row = el(`
    <div class="person-row">
      ${avatarHtml(u, { size: 48, status: u.status })}
      <div class="p-main">
        <div class="p-name">${esc(u.displayName)}</div>
        <div class="p-sub">@${esc(u.username)} · ${esc(u.publicId)}</div>
      </div>
      <div class="p-actions">
        <button class="btn btn-primary btn-sm" data-accept>${I.check} Accept</button>
        <button class="icon-btn danger" data-decline aria-label="Decline">${I.x}</button>
      </div>
    </div>`);

  row.querySelector('[data-accept]').addEventListener('click', async (e) => {
    e.currentTarget.classList.add('loading');
    try {
      const res = await api.acceptRequest(req.id);
      store.set('friends', [...store.get('friends').filter((f) => f.id !== res.friend.id), res.friend]);
      const requests = store.get('requests');
      store.set('requests', { ...requests, incoming: requests.incoming.filter((r) => r.id !== req.id) });
      if (res.conversationId) {
        try { const { conversation } = await api.conversation(res.conversationId); store.upsertConversation(conversation); } catch { /* noop */ }
      }
      toast({ type: 'success', title: `You're now friends with ${res.friend.displayName}!` });
    } catch (err) { toast({ type: 'error', title: 'Could not accept', message: err.message }); }
  });
  row.querySelector('[data-decline]').addEventListener('click', async () => {
    try {
      await api.declineRequest(req.id);
      const requests = store.get('requests');
      store.set('requests', { ...requests, incoming: requests.incoming.filter((r) => r.id !== req.id) });
    } catch (err) { toast({ type: 'error', title: 'Could not decline', message: err.message }); }
  });
  return row;
}

function outgoingRow(req) {
  const u = req.user;
  const row = el(`
    <div class="person-row">
      ${avatarHtml(u, { size: 48, status: u.status })}
      <div class="p-main">
        <div class="p-name">${esc(u.displayName)}</div>
        <div class="p-sub">@${esc(u.username)} · Pending…</div>
      </div>
      <div class="p-actions">
        <button class="btn btn-secondary btn-sm" data-cancel>Cancel</button>
      </div>
    </div>`);
  row.querySelector('[data-cancel]').addEventListener('click', async () => {
    try {
      await api.cancelRequest(req.id);
      const requests = store.get('requests');
      store.set('requests', { ...requests, outgoing: requests.outgoing.filter((r) => r.id !== req.id) });
      toast({ type: 'info', title: 'Request cancelled' });
    } catch (err) { toast({ type: 'error', title: 'Could not cancel', message: err.message }); }
  });
  return row;
}

async function refreshRequests() {
  try {
    const requests = await api.friendRequests();
    store.set('requests', requests);
  } catch { /* ignore */ }
}
