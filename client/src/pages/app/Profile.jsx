import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../lib/icons.jsx';
import { api } from '../../lib/api.js';
import { useStore } from '../../store.js';
import { toast } from '../../lib/toast.js';
import { setPresence } from '../../lib/socket.js';
import { Avatar } from '../../components/Avatar.jsx';
import { copyText } from '../../lib/utils.js';

const STATUS_OPTS = [
  { id: 'online', label: 'Online', desc: 'Available to chat', color: 'var(--st-online)' },
  { id: 'away', label: 'Away', desc: 'Not at the keyboard', color: 'var(--st-away)' },
  { id: 'dnd', label: 'Do not disturb', desc: 'Mute notifications', color: 'var(--st-dnd)' },
  { id: 'invisible', label: 'Invisible', desc: 'Appear offline to others', color: 'var(--st-offline)' },
];

export default function Profile() {
  const u = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const [displayName, setDisplayName] = useState(u.displayName);
  const [bio, setBio] = useState(u.bio || '');
  const [customStatus, setCustomStatus] = useState(u.customStatus || '');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  // Keep local fields in sync if the user object changes elsewhere.
  useEffect(() => {
    setDisplayName(u.displayName);
    setBio(u.bio || '');
    setCustomStatus(u.customStatus || '');
  }, [u.displayName, u.bio, u.customStatus]);

  async function onAvatar(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast({ type: 'error', title: 'Image too large', message: 'Max 5 MB.' }); return; }
    try { const res = await api.uploadAvatar(file); setUser(res.user); toast({ type: 'success', title: 'Photo updated' }); }
    catch (err) { toast({ type: 'error', title: 'Upload failed', message: err.message }); }
  }
  async function removeAvatar() {
    try { const res = await api.removeAvatar(); setUser(res.user); toast({ type: 'info', title: 'Photo removed' }); }
    catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
  }
  async function save(e) {
    e.preventDefault();
    if (!displayName.trim()) { toast({ type: 'error', title: 'Display name required' }); return; }
    setSaving(true);
    try {
      const res = await api.updateMe({ displayName: displayName.trim(), bio: bio.trim(), customStatus: customStatus.trim() });
      setUser(res.user);
      toast({ type: 'success', title: 'Profile saved' });
    } catch (err) { toast({ type: 'error', title: 'Could not save', message: err.message }); }
    finally { setSaving(false); }
  }
  async function pickStatus(id) {
    try { const res = await api.updateMe({ status: id }); setUser(res.user); setPresence(id); }
    catch (err) { toast({ type: 'error', title: 'Could not update status', message: err.message }); }
  }
  async function shareId() {
    const text = `Add me on LinkUp! My ID is ${u.publicId}`;
    if (navigator.share) { try { await navigator.share({ title: 'Add me on LinkUp', text }); } catch { /* cancelled */ } }
    else { await copyText(text); toast({ type: 'success', title: 'Invite copied' }); }
  }

  return (
    <section className="main-pane panel-view">
      <div className="panel-inner">
        <h1 className="panel-title">Profile</h1>
        <p className="panel-sub">This is how you appear to your friends.</p>

        <div className="card">
          <div className="profile-hero">
            <div className="ph-avatar-wrap">
              <Avatar user={u} size={96} status={u.status === 'invisible' ? 'offline' : u.status} />
              <button className="ph-avatar-edit" aria-label="Change avatar" title="Change photo" onClick={() => fileRef.current?.click()}><Icon name="camera" /></button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={onAvatar} />
            </div>
            <div className="ph-text">
              <h2>{u.displayName}</h2>
              <div className="ph-username">@{u.username}</div>
              {u.avatar && <button className="btn btn-ghost btn-sm" style={{ marginTop: 8, paddingLeft: 8 }} onClick={removeAvatar}><Icon name="trash" /> Remove photo</button>}
            </div>
          </div>

          <form onSubmit={save}>
            <div className="field">
              <label htmlFor="pf-name">Display name</label>
              <input id="pf-name" className="input" maxLength={40} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pf-bio">Bio</label>
              <textarea id="pf-bio" className="input" maxLength={240} placeholder="Tell people a little about yourself" value={bio} onChange={(e) => setBio(e.target.value)} />
              <div className="char-count"><span>{bio.length}</span>/240</div>
            </div>
            <div className="field">
              <label htmlFor="pf-custom">Custom status</label>
              <input id="pf-custom" className="input" maxLength={60} placeholder="✨ What's on your mind?" value={customStatus} onChange={(e) => setCustomStatus(e.target.value)} />
            </div>
            <button className={`btn btn-primary ${saving ? 'loading' : ''}`} type="submit">
              <span className="btn-label-hide">Save changes</span>
              <span className="btn-spinner spinner" />
            </button>
          </form>
        </div>

        <div className="card">
          <h3>Availability</h3>
          <div className="card-sub">Choose how you appear to others.</div>
          <div className="status-options">
            {STATUS_OPTS.map((opt) => {
              const selected = u.status === opt.id;
              return (
                <button key={opt.id} className={`status-opt ${selected ? 'selected' : ''}`} onClick={() => pickStatus(opt.id)}>
                  <span className="so-dot" style={{ background: opt.color }} />
                  <div style={{ flex: 1 }}>
                    <div className="so-label">{opt.label}</div>
                    <div className="so-desc">{opt.desc}</div>
                  </div>
                  {selected && <span style={{ color: 'var(--brand-1)', width: 18, height: 18 }}><Icon name="check" /></span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="card">
          <h3>Your LinkUp ID</h3>
          <div className="card-sub">Share this with friends so they can add you.</div>
          <div className="id-card" style={{ marginBottom: 0 }}>
            <div className="id-label">Unique ID</div>
            <div className="id-value">{u.publicId}</div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => { copyText(u.publicId); toast({ type: 'success', title: 'ID copied to clipboard' }); }}><Icon name="copy" /> Copy</button>
              <button className="btn btn-secondary" onClick={shareId}><Icon name="globe" /> Share invite</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
