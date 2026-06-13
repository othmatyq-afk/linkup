/* Settings: appearance, notifications, privacy, account. */

import { el, esc } from '../utils.js';
import { I } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';
import { confirmModal, openModal } from '../modal.js';
import { applyTheme, applyMotion } from '../theme.js';

const TOGGLES = [
  { key: 'sounds', label: 'Message & call sounds', desc: 'Play a sound for new messages and calls.', default: true },
  { key: 'desktopNotifications', label: 'Desktop notifications', desc: 'Show a notification when the app is in the background.', default: false, needsPermission: true },
  { key: 'readReceipts', label: 'Read receipts', desc: 'Let friends see when you\'ve read their messages. If off, you won\'t see theirs either.', default: true },
  { key: 'typingIndicator', label: 'Typing indicators', desc: 'Show friends when you\'re typing.', default: true },
  { key: 'enterToSend', label: 'Press Enter to send', desc: 'Off uses Enter for a new line; send with the button.', default: true },
];

export function renderSettings(root) {
  const u = store.get('user');
  const theme = localStorage.getItem('linkup_theme') || 'system';
  const reduceMotion = localStorage.getItem('linkup_motion') === 'reduce';

  root.innerHTML = `
    <div class="panel-inner">
      <h1 class="panel-title">Settings</h1>
      <p class="panel-sub">Customize LinkUp to work the way you do.</p>

      <div class="card">
        <h3>Appearance</h3>
        <div class="card-sub">Choose your theme and motion preferences.</div>
        <div class="setting-row">
          <div><div class="s-label">Theme</div><div class="s-desc">Switch between light, dark, or match your system.</div></div>
          <div class="segmented" data-theme-seg>
            <button data-theme="light" class="${theme === 'light' ? 'active' : ''}">${I.sun} Light</button>
            <button data-theme="dark" class="${theme === 'dark' ? 'active' : ''}">${I.moon} Dark</button>
            <button data-theme="system" class="${theme === 'system' ? 'active' : ''}">${I.monitor} Auto</button>
          </div>
        </div>
        <div class="setting-row">
          <div><div class="s-label">Reduce motion</div><div class="s-desc">Minimize animations and transitions.</div></div>
          <label class="switch">
            <input type="checkbox" data-motion ${reduceMotion ? 'checked' : ''} aria-label="Reduce motion">
            <span class="track"></span><span class="thumb"></span>
          </label>
        </div>
      </div>

      <div class="card">
        <h3>Notifications & privacy</h3>
        <div class="card-sub">Control sounds, alerts and what others can see.</div>
        <div data-toggles></div>
      </div>

      <div class="card">
        <h3>Account</h3>
        <div class="card-sub">Manage your email, password and session.</div>
        <div class="setting-row">
          <div><div class="s-label">Email</div><div class="s-desc">${esc(u.email)}</div></div>
        </div>
        <div class="setting-row">
          <div><div class="s-label">Password</div><div class="s-desc">Change the password you use to sign in.</div></div>
          <button class="btn btn-secondary btn-sm" data-change-pw>${I.lock} Change</button>
        </div>
        <div class="setting-row">
          <div><div class="s-label">Sign out</div><div class="s-desc">Sign out of LinkUp on this device.</div></div>
          <button class="btn btn-secondary btn-sm" data-logout>${I.logout} Sign out</button>
        </div>
      </div>

      <div class="card danger-zone">
        <h3 style="color:var(--danger)">Danger zone</h3>
        <div class="card-sub">Permanently delete your account and all of your data.</div>
        <div class="setting-row">
          <div><div class="s-label">Delete account</div><div class="s-desc">This cannot be undone. All messages, friends and your LinkUp ID will be lost.</div></div>
          <button class="btn btn-danger btn-sm" data-delete>${I.trash} Delete</button>
        </div>
      </div>

      <p style="text-align:center;color:var(--text-3);font-size:13px;margin-top:24px">LinkUp v1.0 · Made for people who'd rather be talking.</p>
    </div>
  `;

  // Theme
  root.querySelectorAll('[data-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.theme;
      localStorage.setItem('linkup_theme', t);
      applyTheme(t);
      root.querySelectorAll('[data-theme]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  // Motion
  root.querySelector('[data-motion]').addEventListener('change', (e) => {
    const reduce = e.target.checked;
    localStorage.setItem('linkup_motion', reduce ? 'reduce' : 'auto');
    applyMotion(reduce);
  });

  // Toggles
  const togglesBox = root.querySelector('[data-toggles]');
  TOGGLES.forEach((t, i) => {
    const value = store.setting(t.key, t.default);
    const row = el(`
      <div class="setting-row">
        <div><div class="s-label">${t.label}</div><div class="s-desc">${t.desc}</div></div>
        <label class="switch">
          <input type="checkbox" ${value ? 'checked' : ''} aria-label="${esc(t.label)}">
          <span class="track"></span><span class="thumb"></span>
        </label>
      </div>`);
    const input = row.querySelector('input');
    input.addEventListener('change', async () => {
      if (t.needsPermission && input.checked && 'Notification' in window) {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          input.checked = false;
          toast({ type: 'error', title: 'Notifications blocked', message: 'Enable them in your browser settings.' });
          return;
        }
      }
      await saveSetting(t.key, input.checked);
    });
    togglesBox.appendChild(row);
  });

  // Account actions
  root.querySelector('[data-change-pw]').addEventListener('click', openChangePassword);
  root.querySelector('[data-logout]').addEventListener('click', async () => {
    const ok = await confirmModal({ title: 'Sign out?', message: 'You can sign back in anytime.', confirmLabel: 'Sign out' });
    if (ok) store.logout();
  });
  root.querySelector('[data-delete]').addEventListener('click', openDeleteAccount);
}

async function saveSetting(key, value) {
  const prev = store.get('user').settings || {};
  store.setUser({ ...store.get('user'), settings: { ...prev, [key]: value } });
  try {
    await api.updateSettings({ [key]: value });
  } catch {
    store.setUser({ ...store.get('user'), settings: prev });
    toast({ type: 'error', title: 'Could not save setting' });
  }
}

function openChangePassword() {
  openModal({
    content: `
      <div class="modal-head"><h3>Change password</h3><button class="icon-btn small" data-x aria-label="Close">${I.x}</button></div>
      <form data-form>
        <div class="field" data-field="currentPassword">
          <label for="cp-cur">Current password</label>
          <input id="cp-cur" class="input" type="password" autocomplete="current-password" autofocus>
          <div class="error-text">${I.alert}<span></span></div>
        </div>
        <div class="field" data-field="newPassword">
          <label for="cp-new">New password</label>
          <input id="cp-new" class="input" type="password" autocomplete="new-password" placeholder="At least 8 characters">
          <div class="error-text">${I.alert}<span></span></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" data-cancel>Cancel</button>
          <button type="submit" class="btn btn-primary" data-save><span class="btn-label-hide">Update</span><span class="btn-spinner spinner"></span></button>
        </div>
      </form>`,
    setup(modal, close) {
      modal.querySelector('[data-x]').onclick = close;
      modal.querySelector('[data-cancel]').onclick = close;
      modal.querySelector('[data-form]').addEventListener('submit', async (e) => {
        e.preventDefault();
        modal.querySelectorAll('.has-error').forEach((f) => f.classList.remove('has-error'));
        const btn = modal.querySelector('[data-save]');
        const currentPassword = modal.querySelector('#cp-cur').value;
        const newPassword = modal.querySelector('#cp-new').value;
        if (newPassword.length < 8) {
          const f = modal.querySelector('[data-field="newPassword"]');
          f.classList.add('has-error');
          f.querySelector('.error-text span').textContent = 'At least 8 characters.';
          return;
        }
        btn.classList.add('loading');
        try {
          await api.changePassword({ currentPassword, newPassword });
          close();
          toast({ type: 'success', title: 'Password updated' });
        } catch (err) {
          btn.classList.remove('loading');
          const fields = err.fields || {};
          for (const [k, v] of Object.entries(fields)) {
            const f = modal.querySelector(`[data-field="${k}"]`);
            if (f) { f.classList.add('has-error'); f.querySelector('.error-text span').textContent = v; }
          }
          if (!Object.keys(fields).length) toast({ type: 'error', title: 'Could not update', message: err.message });
        }
      });
    },
  });
}

function openDeleteAccount() {
  openModal({
    content: `
      <div class="modal-head"><h3 style="color:var(--danger)">Delete account</h3><button class="icon-btn small" data-x aria-label="Close">${I.x}</button></div>
      <p class="modal-sub">This permanently deletes your account, messages, and friendships. This <strong>cannot be undone</strong>. Enter your password to confirm.</p>
      <form data-form>
        <div class="field" data-field="password">
          <label for="del-pw">Password</label>
          <input id="del-pw" class="input" type="password" autocomplete="current-password" autofocus>
          <div class="error-text">${I.alert}<span></span></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" data-cancel>Cancel</button>
          <button type="submit" class="btn btn-danger-solid" data-del><span class="btn-label-hide">Delete forever</span><span class="btn-spinner spinner"></span></button>
        </div>
      </form>`,
    setup(modal, close) {
      modal.querySelector('[data-x]').onclick = close;
      modal.querySelector('[data-cancel]').onclick = close;
      modal.querySelector('[data-form]').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = modal.querySelector('[data-del]');
        const password = modal.querySelector('#del-pw').value;
        if (!password) return;
        btn.classList.add('loading');
        try {
          await api.deleteAccount({ password });
          close();
          toast({ type: 'info', title: 'Account deleted', message: 'We\'re sorry to see you go.' });
          store.logout();
        } catch (err) {
          btn.classList.remove('loading');
          const f = modal.querySelector('[data-field="password"]');
          f.classList.add('has-error');
          f.querySelector('.error-text span').textContent = err.fields?.password || err.message;
        }
      });
    },
  });
}
