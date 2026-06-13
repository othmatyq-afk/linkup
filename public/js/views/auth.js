/* Login & Registration pages. */

import { el, esc } from '../utils.js';
import { I } from '../icons.js';
import { api, ApiError } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';

const SIDE = `
  <aside class="auth-side">
    <a class="brand" href="#/">${I.logo} LinkUp</a>
    <div class="auth-quote">
      <h2>Conversations that feel alive.</h2>
      <p>Real-time messaging, voice &amp; video calls, and a unique ID that's yours alone. Welcome to the new way to stay close.</p>
      <div class="mini-mock">
        <div class="mock-bubble in" style="opacity:1;animation:none">Hey! Just got my LinkUp ID 🎉</div>
        <div class="mock-bubble out" style="opacity:1;animation:none">Adding you right now — call in 5?</div>
        <div class="mock-bubble in" style="opacity:1;animation:none">📞 perfect</div>
      </div>
    </div>
    <p class="footer-note">© ${new Date().getFullYear()} LinkUp — built for people who'd rather be talking.</p>
  </aside>
`;

function fieldError(form, name, msg) {
  const field = form.querySelector(`[data-field="${name}"]`);
  if (!field) return;
  field.classList.add('has-error');
  const errEl = field.querySelector('.error-text span');
  if (errEl) errEl.textContent = msg;
}

function clearErrors(form) {
  form.querySelectorAll('.has-error').forEach((f) => f.classList.remove('has-error'));
  const banner = form.querySelector('.form-error');
  if (banner) banner.classList.remove('show');
}

function showBanner(form, msg) {
  const banner = form.querySelector('.form-error');
  banner.querySelector('span').textContent = msg;
  banner.classList.add('show');
}

/* ----------------------------- Login ----------------------------- */

export function renderLogin(root, navigate) {
  root.innerHTML = '';
  const page = el(`
    <div class="auth-layout">
      ${SIDE}
      <main class="auth-main">
        <div class="auth-card">
          <h1 class="auth-title">Welcome back</h1>
          <p class="auth-sub">Sign in to pick up where you left off.</p>

          <form novalidate>
            <div class="form-error" role="alert">${I.alert}<span></span></div>

            <div class="field" data-field="identifier">
              <label for="login-id">Email or username</label>
              <input id="login-id" name="identifier" class="input" type="text"
                autocomplete="username" placeholder="you@example.com" autofocus>
              <div class="error-text">${I.alert}<span></span></div>
            </div>

            <div class="field" data-field="password">
              <label for="login-pw">Password</label>
              <div class="input-wrap">
                <input id="login-pw" name="password" class="input" type="password"
                  autocomplete="current-password" placeholder="••••••••">
                <button type="button" class="icon-btn small input-trail" data-toggle-pw aria-label="Show password">${I.eye}</button>
              </div>
              <div class="error-text">${I.alert}<span></span></div>
            </div>

            <button type="submit" class="btn btn-primary btn-block btn-lg">
              <span class="btn-label-hide">Sign in</span>
              <span class="btn-spinner spinner"></span>
            </button>
          </form>

          <p class="auth-alt">New to LinkUp? <a href="#/register">Create an account</a></p>
        </div>
      </main>
    </div>
  `);
  root.appendChild(page);

  const form = page.querySelector('form');
  wirePasswordToggle(form);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = form.querySelector('button[type="submit"]');
    const data = Object.fromEntries(new FormData(form));

    if (!data.identifier?.trim()) return fieldError(form, 'identifier', 'Enter your email or username.');
    if (!data.password) return fieldError(form, 'password', 'Enter your password.');

    btn.classList.add('loading');
    try {
      const res = await api.login({ identifier: data.identifier.trim(), password: data.password });
      store.setSession(res.token, res.user);
      toast({ type: 'success', title: `Welcome back, ${res.user.displayName.split(' ')[0]}!` });
      navigate(res.user.onboarded ? '#/app' : '#/onboarding');
    } catch (err) {
      btn.classList.remove('loading');
      if (err instanceof ApiError && err.code === 'INVALID_CREDENTIALS') {
        showBanner(form, err.message);
      } else if (err instanceof ApiError && err.fields) {
        for (const [k, v] of Object.entries(err.fields)) fieldError(form, k, v);
      } else {
        showBanner(form, err.message || 'Something went wrong. Try again.');
      }
    }
  });
}

/* --------------------------- Register --------------------------- */

export function renderRegister(root, navigate) {
  root.innerHTML = '';
  const page = el(`
    <div class="auth-layout">
      ${SIDE}
      <main class="auth-main">
        <div class="auth-card">
          <h1 class="auth-title">Create your account</h1>
          <p class="auth-sub">Get your unique LinkUp ID in seconds — it's free.</p>

          <form novalidate>
            <div class="form-error" role="alert">${I.alert}<span></span></div>

            <div class="field" data-field="displayName">
              <label for="reg-name">Display name</label>
              <input id="reg-name" name="displayName" class="input" type="text"
                autocomplete="name" placeholder="Alex Rivera" autofocus>
              <div class="error-text">${I.alert}<span></span></div>
            </div>

            <div class="field" data-field="username">
              <label for="reg-username">Username</label>
              <input id="reg-username" name="username" class="input" type="text"
                autocomplete="username" placeholder="alexrivera" spellcheck="false">
              <div class="hint">Letters, numbers, dots and underscores. This is how friends find you.</div>
              <div class="error-text">${I.alert}<span></span></div>
            </div>

            <div class="field" data-field="email">
              <label for="reg-email">Email</label>
              <input id="reg-email" name="email" class="input" type="email"
                autocomplete="email" placeholder="you@example.com" spellcheck="false">
              <div class="error-text">${I.alert}<span></span></div>
            </div>

            <div class="field" data-field="password">
              <label for="reg-pw">Password</label>
              <div class="input-wrap">
                <input id="reg-pw" name="password" class="input" type="password"
                  autocomplete="new-password" placeholder="At least 8 characters">
                <button type="button" class="icon-btn small input-trail" data-toggle-pw aria-label="Show password">${I.eye}</button>
              </div>
              <div class="pw-strength" aria-hidden="true"><i></i><i></i><i></i></div>
              <div class="error-text">${I.alert}<span></span></div>
            </div>

            <button type="submit" class="btn btn-primary btn-block btn-lg">
              <span class="btn-label-hide">Create account</span>
              <span class="btn-spinner spinner"></span>
            </button>
          </form>

          <p class="auth-alt">Already have an account? <a href="#/login">Sign in</a></p>
        </div>
      </main>
    </div>
  `);
  root.appendChild(page);

  const form = page.querySelector('form');
  wirePasswordToggle(form);

  // Password strength meter
  const pw = form.querySelector('#reg-pw');
  const bars = form.querySelectorAll('.pw-strength i');
  pw.addEventListener('input', () => {
    const v = pw.value;
    let score = 0;
    if (v.length >= 8) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v) || /[^A-Za-z0-9]/.test(v)) score++;
    if (v.length >= 12) score = Math.max(score, 3);
    bars.forEach((b, i) => {
      b.className = '';
      if (i < score) b.classList.add(`on-${score}`);
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = form.querySelector('button[type="submit"]');
    const data = Object.fromEntries(new FormData(form));

    let bad = false;
    if (!data.displayName?.trim()) { fieldError(form, 'displayName', 'Tell us your name.'); bad = true; }
    if (!data.username?.trim()) { fieldError(form, 'username', 'Pick a username.'); bad = true; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email || '')) { fieldError(form, 'email', 'Enter a valid email.'); bad = true; }
    if ((data.password || '').length < 8) { fieldError(form, 'password', 'At least 8 characters.'); bad = true; }
    if (bad) return;

    btn.classList.add('loading');
    try {
      const res = await api.register({
        displayName: data.displayName.trim(),
        username: data.username.trim(),
        email: data.email.trim(),
        password: data.password,
      });
      store.setSession(res.token, res.user);
      navigate('#/onboarding');
    } catch (err) {
      btn.classList.remove('loading');
      if (err instanceof ApiError && err.fields) {
        for (const [k, v] of Object.entries(err.fields)) fieldError(form, k, v);
      } else {
        showBanner(form, err.message || 'Something went wrong. Try again.');
      }
    }
  });
}

function wirePasswordToggle(form) {
  form.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = btn.closest('.input-wrap').querySelector('input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? I.eyeOff : I.eye;
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });
}
