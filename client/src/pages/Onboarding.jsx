import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../lib/icons.jsx';
import { api } from '../lib/api.js';
import { useStore } from '../store.js';
import { toast } from '../lib/toast.js';
import { copyText } from '../lib/utils.js';
import { Avatar } from '../components/Avatar.jsx';

const STEPS = ['welcome', 'profile', 'id', 'ready'];
const HUES = [245, 280, 320, 350, 20, 45, 160, 190, 210];

export default function Onboarding() {
  const navigate = useNavigate();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);

  const [step, setStep] = useState(0);
  const [hue, setHue] = useState(user?.avatarHue ?? 245);
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(user?.avatar || null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  if (!user) { navigate('/login'); return null; }

  const previewUser = { displayName, avatar: avatarPreview, avatarHue: hue };

  function pickHue(h) {
    setHue(h);
    setAvatarFile(null);
    setAvatarPreview(null);
  }

  function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ type: 'error', title: 'Image too large', message: 'Max size is 5 MB.' });
      return;
    }
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function saveProfile() {
    if (!displayName.trim()) { toast({ type: 'error', title: 'Add a display name' }); return; }
    setSaving(true);
    try {
      await api.updateMe({ displayName: displayName.trim(), bio: bio.trim(), avatarHue: hue });
      if (avatarFile) {
        const res = await api.uploadAvatar(avatarFile);
        setUser(res.user);
        setAvatarPreview(res.user.avatar);
      } else {
        const me = await api.me();
        setUser(me.user);
      }
      setStep(2);
    } catch (err) {
      toast({ type: 'error', title: 'Could not save', message: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function finish() {
    setSaving(true);
    try {
      await api.updateMe({ onboarded: true });
      setUser({ ...useStore.getState().user, onboarded: true });
      navigate('/app/friends');
      toast({ type: 'info', title: 'Add a friend to get started', message: 'Enter their LinkUp ID below.' });
    } catch (err) {
      setSaving(false);
      toast({ type: 'error', title: 'Could not continue', message: err.message });
    }
  }

  return (
    <div className="onboarding">
      <div className="ob-card">
        <div className="ob-progress">
          {STEPS.map((_, i) => (
            <i key={i} className={i < step ? 'done' : i === step ? 'active' : ''} />
          ))}
        </div>

        <div className="ob-step">
          {STEPS[step] === 'welcome' && (
            <>
              <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
                <div style={{ width: 88, height: 88, margin: '0 auto 20px' }}><Icon name="logo" /></div>
                <h2>Welcome to LinkUp, {displayName.split(' ')[0]} 👋</h2>
                <p className="ob-sub">Let's set up your profile and get you your unique ID. This takes about 30 seconds.</p>
              </div>
              <div className="ob-actions">
                <span />
                <button className="btn btn-primary" onClick={() => setStep(1)}>Let's go <Icon name="arrowRight" /></button>
              </div>
            </>
          )}

          {STEPS[step] === 'profile' && (
            <>
              <h2>Make it yours</h2>
              <p className="ob-sub">Pick an avatar color and tell people a little about you.</p>

              <div className="avatar-picker">
                <div><Avatar user={previewUser} size={96} /></div>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: 8 }}>Avatar color</label>
                  <div className="hue-swatches">
                    {HUES.map((h) => (
                      <button key={h} className={`hue-swatch ${h === hue && !avatarPreview ? 'selected' : ''}`}
                        style={{ background: `linear-gradient(135deg, hsl(${h} 72% 56%), hsl(${(h + 45) % 360} 72% 48%))` }}
                        aria-label={`Avatar color ${h}`} onClick={() => pickHue(h)} />
                    ))}
                  </div>
                  <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={() => fileRef.current?.click()}>
                    <Icon name="camera" /> Upload photo
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
                </div>
              </div>

              <div className="field">
                <label htmlFor="ob-name">Display name</label>
                <input id="ob-name" className="input" maxLength={40}
                  value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              </div>

              <div className="field">
                <label htmlFor="ob-bio">Bio <span style={{ color: 'var(--text-3)', fontWeight: 400 }}>(optional)</span></label>
                <textarea id="ob-bio" className="input" maxLength={240}
                  placeholder="Coffee enthusiast. Always down to chat."
                  value={bio} onChange={(e) => setBio(e.target.value)} />
                <div className="char-count"><span>{bio.length}</span>/240</div>
              </div>

              <div className="ob-actions">
                <button className="btn btn-ghost" onClick={() => setStep(0)}><Icon name="arrowLeft" /> Back</button>
                <button className={`btn btn-primary ${saving ? 'loading' : ''}`} onClick={saveProfile}>
                  <span className="btn-label-hide">Continue <Icon name="arrowRight" /></span>
                  <span className="btn-spinner spinner" />
                </button>
              </div>
            </>
          )}

          {STEPS[step] === 'id' && (
            <>
              <h2>This is your LinkUp ID 🎉</h2>
              <p className="ob-sub">Share it with friends so they can add you. You can always find it again in your profile.</p>

              <div className="id-card">
                <div className="id-label">Your unique ID</div>
                <div className="id-value">{user.publicId}</div>
                <button className="btn btn-primary" onClick={async () => {
                  await copyText(user.publicId);
                  toast({ type: 'success', title: 'ID copied to clipboard' });
                }}><Icon name="copy" /> Copy ID</button>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'var(--bg-3)', borderRadius: 12, padding: 14, marginTop: 16, color: 'var(--text-2)', fontSize: 13.5 }}>
                <Icon name="shield" />
                <span>Only people you share this ID with can send you a friend request. No phone number required.</span>
              </div>

              <div className="ob-actions">
                <button className="btn btn-ghost" onClick={() => setStep(1)}><Icon name="arrowLeft" /> Back</button>
                <button className="btn btn-primary" onClick={() => setStep(3)}>Continue <Icon name="arrowRight" /></button>
              </div>
            </>
          )}

          {STEPS[step] === 'ready' && (
            <>
              <div style={{ textAlign: 'center', padding: '8px 0' }}>
                <div style={{ width: 96, height: 96, margin: '0 auto 20px', borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'linear-gradient(135deg,rgba(52,211,153,.2),rgba(34,211,238,.2))', border: '1px solid rgba(52,211,153,.4)', color: 'var(--success)' }}>
                  <span style={{ width: 48, height: 48 }}><Icon name="check" /></span>
                </div>
                <h2>You're all set!</h2>
                <p className="ob-sub">Add your first friend with their LinkUp ID and start chatting — or share your own ID to get connected.</p>
              </div>
              <button className={`btn btn-primary btn-block btn-lg ${saving ? 'loading' : ''}`} onClick={finish}>
                <span className="btn-label-hide">Enter LinkUp <Icon name="arrowRight" /></span>
                <span className="btn-spinner spinner" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
