import { useState } from 'react';
import { Icon } from '../../lib/icons.jsx';
import { api } from '../../lib/api.js';
import { useStore } from '../../store.js';
import { toast } from '../../lib/toast.js';
import { confirm, openModal } from '../../components/Modal.jsx';
import { applyTheme, applyMotion } from '../../lib/theme.js';

const TOGGLES = [
  { key: 'sounds', label: 'Message & call sounds', desc: 'Play a sound for new messages and calls.', default: true },
  { key: 'desktopNotifications', label: 'Desktop notifications', desc: 'Show a notification when the app is in the background.', default: false, needsPermission: true },
  { key: 'readReceipts', label: 'Read receipts', desc: "Let friends see when you've read their messages. If off, you won't see theirs either.", default: true },
  { key: 'typingIndicator', label: 'Typing indicators', desc: "Show friends when you're typing.", default: true },
  { key: 'enterToSend', label: 'Press Enter to send', desc: 'Off uses Enter for a new line; send with the button.', default: true },
];

async function saveSetting(key, value) {
  const S = useStore.getState();
  const prev = S.user.settings || {};
  S.setUser({ ...S.user, settings: { ...prev, [key]: value } });
  try { await api.updateSettings({ [key]: value }); }
  catch { S.setUser({ ...S.user, settings: prev }); toast({ type: 'error', title: 'Could not save setting' }); }
}

export default function Settings() {
  const u = useStore((s) => s.user);
  const logout = useStore((s) => s.logout);
  const settings = useStore((s) => s.user?.settings) || {};
  const [theme, setTheme] = useState(localStorage.getItem('linkup_theme') || 'system');
  const [reduceMotion, setReduceMotion] = useState(localStorage.getItem('linkup_motion') === 'reduce');

  const chooseTheme = (t) => { setTheme(t); localStorage.setItem('linkup_theme', t); applyTheme(t); };
  const toggleMotion = (e) => {
    const reduce = e.target.checked;
    setReduceMotion(reduce);
    localStorage.setItem('linkup_motion', reduce ? 'reduce' : 'auto');
    applyMotion(reduce);
  };

  const [, force] = useState(0);
  async function onToggle(t, checked) {
    if (t.needsPermission && checked && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast({ type: 'error', title: 'Notifications blocked', message: 'Enable them in your browser settings.' });
        force((n) => n + 1); // revert checkbox
        return;
      }
    }
    await saveSetting(t.key, checked);
  }

  async function signOut() {
    const ok = await confirm({ title: 'Sign out?', message: 'You can sign back in anytime.', confirmLabel: 'Sign out' });
    if (ok) logout();
  }

  return (
    <section className="main-pane panel-view">
      <div className="panel-inner">
        <h1 className="panel-title">Settings</h1>
        <p className="panel-sub">Customize LinkUp to work the way you do.</p>

        <div className="card">
          <h3>Appearance</h3>
          <div className="card-sub">Choose your theme and motion preferences.</div>
          <div className="setting-row">
            <div><div className="s-label">Theme</div><div className="s-desc">Switch between light, dark, or match your system.</div></div>
            <div className="segmented">
              <button className={theme === 'light' ? 'active' : ''} onClick={() => chooseTheme('light')}><Icon name="sun" /> Light</button>
              <button className={theme === 'dark' ? 'active' : ''} onClick={() => chooseTheme('dark')}><Icon name="moon" /> Dark</button>
              <button className={theme === 'system' ? 'active' : ''} onClick={() => chooseTheme('system')}><Icon name="monitor" /> Auto</button>
            </div>
          </div>
          <div className="setting-row">
            <div><div className="s-label">Reduce motion</div><div className="s-desc">Minimize animations and transitions.</div></div>
            <label className="switch">
              <input type="checkbox" checked={reduceMotion} onChange={toggleMotion} aria-label="Reduce motion" />
              <span className="track" /><span className="thumb" />
            </label>
          </div>
        </div>

        <div className="card">
          <h3>Notifications &amp; privacy</h3>
          <div className="card-sub">Control sounds, alerts and what others can see.</div>
          {TOGGLES.map((t) => {
            const value = settings[t.key] !== undefined ? settings[t.key] : t.default;
            return (
              <div className="setting-row" key={t.key}>
                <div><div className="s-label">{t.label}</div><div className="s-desc">{t.desc}</div></div>
                <label className="switch">
                  <input type="checkbox" checked={!!value} aria-label={t.label}
                    onChange={(e) => onToggle(t, e.target.checked)} />
                  <span className="track" /><span className="thumb" />
                </label>
              </div>
            );
          })}
        </div>

        <div className="card">
          <h3>Account</h3>
          <div className="card-sub">Manage your email, password and session.</div>
          <div className="setting-row">
            <div><div className="s-label">Email</div><div className="s-desc">{u.email}</div></div>
          </div>
          <div className="setting-row">
            <div><div className="s-label">Password</div><div className="s-desc">Change the password you use to sign in.</div></div>
            <button className="btn btn-secondary btn-sm" onClick={openChangePassword}><Icon name="lock" /> Change</button>
          </div>
          <div className="setting-row">
            <div><div className="s-label">Sign out</div><div className="s-desc">Sign out of LinkUp on this device.</div></div>
            <button className="btn btn-secondary btn-sm" onClick={signOut}><Icon name="logout" /> Sign out</button>
          </div>
        </div>

        <div className="card danger-zone">
          <h3 style={{ color: 'var(--danger)' }}>Danger zone</h3>
          <div className="card-sub">Permanently delete your account and all of your data.</div>
          <div className="setting-row">
            <div><div className="s-label">Delete account</div><div className="s-desc">This cannot be undone. All messages, friends and your LinkUp ID will be lost.</div></div>
            <button className="btn btn-danger btn-sm" onClick={openDeleteAccount}><Icon name="trash" /> Delete</button>
          </div>
        </div>

        <p style={{ textAlign: 'center', color: 'var(--text-3)', fontSize: 13, marginTop: 24 }}>
          LinkUp v1.0 · Made for people who'd rather be talking.
        </p>
      </div>
    </section>
  );
}

function openChangePassword() {
  openModal((close) => <ChangePassword close={close} />);
}
function ChangePassword({ close }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setErrors({});
    if (next.length < 8) { setErrors({ newPassword: 'At least 8 characters.' }); return; }
    setSaving(true);
    try {
      await api.changePassword({ currentPassword: cur, newPassword: next });
      close();
      toast({ type: 'success', title: 'Password updated' });
    } catch (err) {
      setSaving(false);
      if (err.fields) setErrors(err.fields);
      else toast({ type: 'error', title: 'Could not update', message: err.message });
    }
  }
  return (
    <>
      <div className="modal-head"><h3>Change password</h3><button className="icon-btn small" aria-label="Close" onClick={close}><Icon name="x" /></button></div>
      <form onSubmit={submit}>
        <div className={`field ${errors.currentPassword ? 'has-error' : ''}`}>
          <label htmlFor="cp-cur">Current password</label>
          <input id="cp-cur" className="input" type="password" autoComplete="current-password" autoFocus value={cur} onChange={(e) => setCur(e.target.value)} />
          <div className="error-text"><Icon name="alert" /><span>{errors.currentPassword}</span></div>
        </div>
        <div className={`field ${errors.newPassword ? 'has-error' : ''}`}>
          <label htmlFor="cp-new">New password</label>
          <input id="cp-new" className="input" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={next} onChange={(e) => setNext(e.target.value)} />
          <div className="error-text"><Icon name="alert" /><span>{errors.newPassword}</span></div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={close}>Cancel</button>
          <button type="submit" className={`btn btn-primary ${saving ? 'loading' : ''}`}>
            <span className="btn-label-hide">Update</span><span className="btn-spinner spinner" />
          </button>
        </div>
      </form>
    </>
  );
}

function openDeleteAccount() {
  openModal((close) => <DeleteAccount close={close} />);
}
function DeleteAccount({ close }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (!password) return;
    setSaving(true);
    try {
      await api.deleteAccount({ password });
      close();
      toast({ type: 'info', title: 'Account deleted', message: "We're sorry to see you go." });
      useStore.getState().logout();
    } catch (err) {
      setSaving(false);
      setError(err.fields?.password || err.message);
    }
  }
  return (
    <>
      <div className="modal-head"><h3 style={{ color: 'var(--danger)' }}>Delete account</h3><button className="icon-btn small" aria-label="Close" onClick={close}><Icon name="x" /></button></div>
      <p className="modal-sub">This permanently deletes your account, messages, and friendships. This <strong>cannot be undone</strong>. Enter your password to confirm.</p>
      <form onSubmit={submit}>
        <div className={`field ${error ? 'has-error' : ''}`}>
          <label htmlFor="del-pw">Password</label>
          <input id="del-pw" className="input" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="error-text"><Icon name="alert" /><span>{error}</span></div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={close}>Cancel</button>
          <button type="submit" className={`btn btn-danger-solid ${saving ? 'loading' : ''}`}>
            <span className="btn-label-hide">Delete forever</span><span className="btn-spinner spinner" />
          </button>
        </div>
      </form>
    </>
  );
}
