import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../lib/icons.jsx';
import { api, ApiError } from '../lib/api.js';
import { useStore } from '../store.js';
import { toast } from '../lib/toast.js';
import { AuthSide } from '../components/AuthSide.jsx';

export default function Login() {
  const navigate = useNavigate();
  const setSession = useStore((s) => s.setSession);
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    setErrors({});
    setBanner('');

    const next = {};
    if (!form.identifier.trim()) next.identifier = 'Enter your email or username.';
    if (!form.password) next.password = 'Enter your password.';
    if (Object.keys(next).length) { setErrors(next); return; }

    setLoading(true);
    try {
      const res = await api.login({ identifier: form.identifier.trim(), password: form.password });
      setSession(res.token, res.user);
      toast({ type: 'success', title: `Welcome back, ${res.user.displayName.split(' ')[0]}!` });
      navigate(res.user.onboarded ? '/app' : '/onboarding');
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
          <h1 className="auth-title">Welcome back</h1>
          <p className="auth-sub">Sign in to pick up where you left off.</p>

          <form noValidate onSubmit={onSubmit}>
            <div className={`form-error ${banner ? 'show' : ''}`} role="alert">
              <Icon name="alert" /><span>{banner}</span>
            </div>

            <div className={`field ${errors.identifier ? 'has-error' : ''}`}>
              <label htmlFor="login-id">Email or username</label>
              <input id="login-id" className="input" type="text" autoComplete="username"
                placeholder="you@example.com" autoFocus
                value={form.identifier} onChange={set('identifier')} />
              <div className="error-text"><Icon name="alert" /><span>{errors.identifier}</span></div>
            </div>

            <div className={`field ${errors.password ? 'has-error' : ''}`}>
              <label htmlFor="login-pw">Password</label>
              <div className="input-wrap">
                <input id="login-pw" className="input" type={showPw ? 'text' : 'password'}
                  autoComplete="current-password" placeholder="••••••••"
                  value={form.password} onChange={set('password')} />
                <button type="button" className="icon-btn small input-trail"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPw((v) => !v)}>
                  <Icon name={showPw ? 'eyeOff' : 'eye'} />
                </button>
              </div>
              <div className="error-text"><Icon name="alert" /><span>{errors.password}</span></div>
            </div>

            <button type="submit" className={`btn btn-primary btn-block btn-lg ${loading ? 'loading' : ''}`}>
              <span className="btn-label-hide">Sign in</span>
              <span className="btn-spinner spinner" />
            </button>
          </form>

          <p className="auth-alt">New to LinkUp? <Link to="/register">Create an account</Link></p>
        </div>
      </main>
    </div>
  );
}
