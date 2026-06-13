/* Slide-over profile card for a friend (viewed from chat / friends list). */

import { el, esc, avatarHtml, statusLabel, lastSeenLabel } from '../utils.js';
import { I } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';
import { confirmModal } from '../modal.js';
import { startCall } from '../call.js';

export function openProfileSheet(user, conv) {
  const existing = document.querySelector('.profile-sheet-backdrop');
  if (existing) existing.remove();

  const online = user.status && user.status !== 'offline' && user.status !== 'invisible';
  const backdrop = el(`
    <div class="profile-sheet-backdrop" role="dialog" aria-modal="true" style="
      position:fixed;inset:0;z-index:910;background:rgba(4,5,12,.6);
      backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
      display:flex;justify-content:flex-end;animation:fadeIn .2s ease-out both">
      <div class="profile-sheet" style="
        width:min(380px,100%);height:100%;background:var(--bg-1);
        border-left:1px solid var(--border-strong);box-shadow:var(--shadow-3);
        overflow-y:auto;animation:sheetIn .28s var(--ease) both">
        <div style="position:relative;height:120px;background:linear-gradient(135deg,hsl(${user.avatarHue ?? 245} 60% 40%),hsl(${((user.avatarHue ?? 245) + 45) % 360} 60% 32%))">
          <button class="icon-btn" data-close aria-label="Close" style="position:absolute;top:12px;right:12px;color:#fff;background:rgba(0,0,0,.25)">${I.x}</button>
        </div>
        <div style="padding:0 22px 24px;margin-top:-44px">
          <div style="display:flex;align-items:flex-end;gap:14px">
            ${avatarHtml(user, { size: 96, status: user.status })}
          </div>
          <h2 style="font-size:22px;margin-top:14px">${esc(user.displayName)}</h2>
          <p style="color:var(--text-3);font-size:14px">@${esc(user.username)}</p>
          <div class="chip ${online ? '' : ''}" style="margin-top:10px">
            <span class="status-dot ${online ? user.status : 'offline'}" style="position:static;width:9px;height:9px;min-width:9px;min-height:9px;border:0"></span>
            ${online ? statusLabel(user.status) : lastSeenLabel(user.lastSeenAt)}
          </div>

          ${user.bio ? `<div style="margin-top:18px"><div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text-3);margin-bottom:6px">About</div><p style="font-size:14.5px;color:var(--text-2);line-height:1.6">${esc(user.bio)}</p></div>` : ''}

          <div style="margin-top:18px"><div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text-3);margin-bottom:6px">LinkUp ID</div>
            <div style="display:flex;align-items:center;gap:8px">
              <code style="font-family:ui-monospace,monospace;color:var(--accent);background:var(--bg-3);padding:6px 10px;border-radius:8px;font-size:13.5px">${esc(user.publicId)}</code>
              <button class="icon-btn small" data-copy-id aria-label="Copy ID">${I.copy}</button>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:22px">
            <button class="btn btn-secondary" data-voice>${I.mic} Call</button>
            <button class="btn btn-secondary" data-video>${I.camera} Video</button>
          </div>
          <button class="btn btn-primary btn-block" data-message style="margin-top:10px">${I.chat} Message</button>
          <button class="btn btn-danger btn-block" data-remove style="margin-top:10px">${I.userX} Remove friend</button>
        </div>
      </div>
    </div>
  `);

  // animation keyframes (inject once)
  if (!document.getElementById('sheet-kf')) {
    const style = document.createElement('style');
    style.id = 'sheet-kf';
    style.textContent = '@keyframes sheetIn{from{transform:translateX(40px);opacity:.4}to{transform:none;opacity:1}}';
    document.head.appendChild(style);
  }

  const close = () => {
    backdrop.style.animation = 'fadeOut .16s ease-in both';
    setTimeout(() => backdrop.remove(), 150);
    document.removeEventListener('keydown', onKey);
  };
  function onKey(e) { if (e.key === 'Escape') close(); }
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
  document.addEventListener('keydown', onKey);

  backdrop.querySelector('[data-close]').addEventListener('click', close);
  backdrop.querySelector('[data-copy-id]').addEventListener('click', () => {
    navigator.clipboard?.writeText(user.publicId);
    toast({ type: 'success', title: 'ID copied' });
  });
  backdrop.querySelector('[data-message]').addEventListener('click', async () => {
    close();
    try {
      const { conversation } = await api.openConversation(user.id);
      store.upsertConversation(conversation);
      location.hash = `#/app/chat/${conversation.id}`;
    } catch (err) { toast({ type: 'error', title: 'Could not open chat', message: err.message }); }
  });
  backdrop.querySelector('[data-voice]').addEventListener('click', () => {
    close();
    callFriend(user, false);
  });
  backdrop.querySelector('[data-video]').addEventListener('click', () => {
    close();
    callFriend(user, true);
  });
  backdrop.querySelector('[data-remove]').addEventListener('click', async () => {
    const ok = await confirmModal({
      title: `Remove ${user.displayName}?`,
      message: 'You will no longer be able to message or call each other until you reconnect.',
      confirmLabel: 'Remove', danger: true,
    });
    if (!ok) return;
    try {
      await api.removeFriend(user.id);
      store.set('friends', store.get('friends').filter((f) => f.id !== user.id));
      toast({ type: 'success', title: 'Friend removed' });
      close();
    } catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
  });

  document.getElementById('overlay-root').appendChild(backdrop);
}

async function callFriend(user, video) {
  if (user.status === 'offline' || user.status === 'invisible') {
    toast({ type: 'info', title: `${user.displayName} is offline` });
    return;
  }
  let conv = store.get('conversations').find((c) => c.other?.id === user.id);
  if (!conv) {
    try {
      const res = await api.openConversation(user.id);
      conv = res.conversation;
      store.upsertConversation(conv);
    } catch { toast({ type: 'error', title: 'Could not start call' }); return; }
  }
  startCall(conv, { video });
}
