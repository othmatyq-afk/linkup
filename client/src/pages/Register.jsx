import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../lib/icons.jsx';
import { api, ApiError } from '../lib/api.js';
import { useStore } from '../store.js';
import { AuthSide } from '../components/AuthSide.jsx';

function strength(v) {
  let score = 0;
  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
  if (/\d/.test(v) || /[^A-Za-z0-9]/.test(v)) score++;
  if (v.length >= 12) score = Math.max(score, 3);
  return score;
}

export default function Register() {
  const navigate = useNavigate();
  const setSession = useStore((s) => s.setSession);
  const [form, setForm] = useState({ displayName: '', username: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  const score = useMemo(() => strength(form.password), [form.password]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    setErrors({});
    setBanner('');

    const next = {};
    if (!form.displayName.trim()) next.displayName = 'Tell us your name.';
    if (!form.username.trim()) next.username = 'Pick a username.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email)) next.email = 'Enter a valid email.';
    if (form.password.length < 8) next.password = 'At least 8 characters.';
    if (Object.keys(next).length) { setErrors(next); return; }

    setLoading(true);
    try {
      const res = await api.register({
        displayName: form.displayName.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      setSession(res.token, res.user);
      navigate('/onboarding');
    } catch (err) {
      setLoading(false);
      if (err instanceof ApiError && err.fields) setErrors(err.fields);
      else setBanner(err.message || 'Something went wrong. Try again.');
    }
  }

  return (
    <div className="auth-layout">
      <AuthSide />
      <main className="auth-main">
        <div className="auth-card">
          <h1 className="auth-title">Create your account</h1>
          <p className="auth-sub">Get your unique LinkUp ID in seconds — it's free.</p>

          <form noValidate onSubmit={onSubmit}>
            <div className={`form-error ${banner ? 'show' : ''}`} role="alert">
              <Icon name="alert" /><span>{banner}</span>
            </div>

            <div className={`field ${errors.displayName ? 'has-error' : ''}`}>
              <label htmlFor="reg-name">Display name</label>
              <input id="reg-name" className="input" type="text" autoComplete="name"
                placeholder="Alex Rivera" autoFocus
                value={form.displayName} onChange={set('displayName')} />
              <div className="error-text"><Icon name="alert" /><span>{errors.displayName}</span></div>
            </div>

            <div className={`field ${errors.username ? 'has-error' : ''}`}>
              <label htmlFor="reg-username">Username</label>
              <input id="reg-username" className="input" type="text" autoComplete="username"
                placeholder="alexrivera" spellCheck="false"
                value={form.username} onChange={set('username')} />
              <div className="hint">Letters, numbers, dots and underscores. This is how friends find you.</div>
              <div className="error-text"><Icon name="alert" /><span>{errors.username}</span></div>
            </div>

            <div className={`field ${errors.email ? 'has-error' : ''}`}>
              <label htmlFor="reg-email">Email</label>
              <input id="reg-email" className="input" type="email" autoComplete="email"
                placeholder="you@example.com" spellCheck="false"
                value={form.email} onChange={set('email')} />
              <div className="error-text"><Icon name="alert" /><span>{errors.email}</span></div>
            </div>

            <div className={`field ${errors.password ? 'has-error' : ''}`}>
              <label htmlFor="reg-pw">Password</label>
              <div className="input-wrap">
                <input id="reg-pw" className="input" type={showPw ? 'text' : 'password'}
                  autoComplete="new-password" placeholder="At least 8 characters"
                  value={form.password} onChange={set('password')} />
                <button type="button" className="icon-btn small input-trail"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPw((v) => !v)}>
                  <Icon name={showPw ? 'eyeOff' : 'eye'} />
                </button>
              </div>
              <div className="pw-strength" aria-hidden="true">
                <i className={score >= 1 ? `on-${score}` : ''} />
                <i className={score >= 2 ? `on-${score}` : ''} />
                <i className={score >= 3 ? `on-${score}` : ''} />
              </div>
              <div className="error-text"><Icon name="alert" /><span>{errors.password}</span></div>
            </div>

            <button type="submit" className={`btn btn-primary btn-block btn-lg ${loading ? 'loading' : ''}`}>
              <span className="btn-label-hide">Create account</span>
              <span className="btn-spinner spinner" />
            </button>
          </form>

          <p className="auth-alt">Already have an account? <Link to="/login">Sign in</Link></p>
        </div>
      </main>
    </div>
  );
}
