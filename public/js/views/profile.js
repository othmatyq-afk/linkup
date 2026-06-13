/* Profile management: avatar, name, bio, status, ID. */

import { el, esc, avatarHtml, copyText } from '../utils.js';
import { I } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';
import { setPresence } from '../realtime.js';

const STATUS_OPTS = [
  { id: 'online', label: 'Online', desc: 'Available to chat', color: 'var(--st-online)' },
  { id: 'away', label: 'Away', desc: 'Not at the keyboard', color: 'var(--st-away)' },
  { id: 'dnd', label: 'Do not disturb', desc: 'Mute notifications', color: 'var(--st-dnd)' },
  { id: 'invisible', label: 'Invisible', desc: 'Appear offline to others', color: 'var(--st-offline)' },
];

let unsub = [];

export function renderProfile(root) {
  unsub.forEach((fn) => fn());
  unsub = [];

  const render = () => {
    const u = store.get('user');
    root.innerHTML = `
      <div class="panel-inner">
        <h1 class="panel-title">Profile</h1>
        <p class="panel-sub">This is how you appear to your friends.</p>

        <div class="card">
          <div class="profile-hero">
            <div class="ph-avatar-wrap">
              ${avatarHtml(u, { size: 96, status: u.status === 'invisible' ? 'offline' : u.status })}
              <button class="ph-avatar-edit" data-avatar-edit aria-label="Change avatar" title="Change photo">${I.camera}</button>
              <input type="file" accept="image/*" hidden data-avatar-input>
            </div>
            <div class="ph-text">
              <h2>${esc(u.displayName)}</h2>
              <div class="ph-username">@${esc(u.username)}</div>
              ${u.avatar ? `<button class="btn btn-ghost btn-sm" data-remove-avatar style="margin-top:8px;padding-left:8px">${I.trash} Remove photo</button>` : ''}
            </div>
          </div>

          <form data-profile-form>
            <div class="field">
              <label for="pf-name">Display name</label>
              <input id="pf-name" class="input" value="${esc(u.displayName)}" maxlength="40">
            </div>
            <div class="field">
              <label for="pf-bio">Bio</label>
              <textarea id="pf-bio" class="input" maxlength="240" placeholder="Tell people a little about yourself">${esc(u.bio || '')}</textarea>
              <div class="char-count"><span data-bio-count>${(u.bio || '').length}</span>/240</div>
            </div>
            <div class="field">
              <label for="pf-custom">Custom status</label>
              <input id="pf-custom" class="input" value="${esc(u.customStatus || '')}" maxlength="60" placeholder="✨ What's on your mind?">
            </div>
            <button class="btn btn-primary" type="submit" data-save>
              <span class="btn-label-hide">Save changes</span>
              <span class="btn-spinner spinner"></span>
            </button>
          </form>
        </div>

        <div class="card">
          <h3>Availability</h3>
          <div class="card-sub">Choose how you appear to others.</div>
          <div class="status-options" data-status-opts></div>
        </div>

        <div class="card">
          <h3>Your LinkUp ID</h3>
          <div class="card-sub">Share this with friends so they can add you.</div>
          <div class="id-card" style="margin-bottom:0">
            <div class="id-label">Unique ID</div>
            <div class="id-value">${esc(u.publicId)}</div>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
              <button class="btn btn-primary" data-copy-id>${I.copy} Copy</button>
              <button class="btn btn-secondary" data-share-id>${I.globe} Share invite</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Avatar
    const avatarInput = root.querySelector('[data-avatar-input]');
    root.querySelector('[data-avatar-edit]').addEventListener('click', () => avatarInput.click());
    avatarInput.addEventListener('change', async () => {
      const file = avatarInput.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) { toast({ type: 'error', title: 'Image too large', message: 'Max 5 MB.' }); return; }
      try {
        const res = await api.uploadAvatar(file);
        store.setUser(res.user);
        toast({ type: 'success', title: 'Photo updated' });
      } catch (err) { toast({ type: 'error', title: 'Upload failed', message: err.message }); }
    });
    root.querySelector('[data-remove-avatar]')?.addEventListener('click', async () => {
      try { const res = await api.removeAvatar(); store.setUser(res.user); toast({ type: 'info', title: 'Photo removed' }); }
      catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
    });

    // Bio counter
    const bio = root.querySelector('#pf-bio');
    bio.addEventListener('input', () => { root.querySelector('[data-bio-count]').textContent = bio.value.length; });

    // Save profile
    root.querySelector('[data-profile-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = root.querySelector('[data-save]');
      const displayName = root.querySelector('#pf-name').value.trim();
      const bioVal = bio.value.trim();
      const customStatus = root.querySelector('#pf-custom').value.trim();
      if (!displayName) { toast({ type: 'error', title: 'Display name required' }); return; }
      btn.classList.add('loading');
      try {
        const res = await api.updateMe({ displayName, bio: bioVal, customStatus });
        store.setUser(res.user);
        toast({ type: 'success', title: 'Profile saved' });
      } catch (err) {
        toast({ type: 'error', title: 'Could not save', message: err.message });
      } finally { btn.classList.remove('loading'); }
    });

    // Status options
    const optsBox = root.querySelector('[data-status-opts]');
    STATUS_OPTS.forEach((opt) => {
      const selected = u.status === opt.id;
      const node = el(`
        <button class="status-opt ${selected ? 'selected' : ''}" data-status="${opt.id}">
          <span class="so-dot" style="background:${opt.color}"></span>
          <div style="flex:1">
            <div class="so-label">${opt.label}</div>
            <div class="so-desc">${opt.desc}</div>
          </div>
          ${selected ? I.check.replace('<svg', '<svg style="color:var(--brand-1);width:18px;height:18px"') : ''}
        </button>`);
      node.addEventListener('click', async () => {
        try {
          const res = await api.updateMe({ status: opt.id });
          store.setUser(res.user);
          setPresence(opt.id);
        } catch (err) { toast({ type: 'error', title: 'Could not update status', message: err.message }); }
      });
      optsBox.appendChild(node);
    });

    // ID actions
    root.querySelector('[data-copy-id]').addEventListener('click', async () => {
      await copyText(u.publicId);
      toast({ type: 'success', title: 'ID copied to clipboard' });
    });
    root.querySelector('[data-share-id]').addEventListener('click', async () => {
      const text = `Add me on LinkUp! My ID is ${u.publicId}`;
      if (navigator.share) { try { await navigator.share({ title: 'Add me on LinkUp', text }); } catch { /* cancelled */ } }
      else { await copyText(text); toast({ type: 'success', title: 'Invite copied' }); }
    });
  };

  render();
  unsub.push(store.on('change:user', render));
}
