/* ============================================================
   LinkUp — app bootstrap & hash router.
   ============================================================ */

import { store } from './store.js';
import { api } from './api.js';
import { connectRealtime, disconnectRealtime } from './realtime.js';
import { initThemeFromStorage } from './theme.js';
import { renderLanding } from './views/landing.js';
import { renderLogin, renderRegister } from './views/auth.js';
import { renderOnboarding } from './views/onboarding.js';
import { renderApp, destroyApp } from './views/app.js';
import { playIntro, shouldPlayIntro } from './intro.js';

const root = document.getElementById('root');

const PUBLIC_ROUTES = ['', '/', '/login', '/register'];
let currentTop = null; // which top-level view is mounted: 'landing' | 'auth' | 'app' | 'onboarding'
let booted = false;
let introPlayed = false;

initThemeFromStorage();

function navigate(hash) {
  if (location.hash === hash) handleRoute();
  else location.hash = hash;
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path] = raw.split('?');
  return path;
}

async function handleRoute() {
  const path = parseHash();
  const authed = !!store.get('token');

  // Auth guards
  if (path.startsWith('/app') && !authed) return navigate('#/login');
  if (path === '/onboarding' && !authed) return navigate('#/login');
  if ((path === '/login' || path === '/register') && authed) return navigate('#/app');
  if ((path === '/' || path === '') && authed) return navigate('#/app');

  // App section
  if (path.startsWith('/app')) {
    if (currentTop !== 'app') { teardownTop(); currentTop = 'app'; }
    const sub = path.replace(/^\/app\/?/, '');
    await renderApp(root, sub);
    return;
  }

  // Non-app sections tear down the app shell
  if (currentTop === 'app') { destroyApp(); }

  if (path === '/login') { teardownTop(); currentTop = 'auth'; renderLogin(root, navigate); }
  else if (path === '/register') { teardownTop(); currentTop = 'auth'; renderRegister(root, navigate); }
  else if (path === '/onboarding') { teardownTop(); currentTop = 'onboarding'; renderOnboarding(root, navigate); }
  else {
    // Landing — play the cinematic intro on first visit of the session.
    teardownTop();
    currentTop = 'landing';
    if (!introPlayed && shouldPlayIntro()) {
      introPlayed = true;
      renderLanding(root);
      await playIntro(document.getElementById('overlay-root'));
    } else {
      introPlayed = true;
      renderLanding(root);
    }
  }
}

function teardownTop() {
  // Landing/auth/onboarding are stateless re-renders; nothing persistent to clean.
}

/* ----------------------------- Boot ----------------------------- */

async function boot() {
  removeSplash();

  if (store.get('token')) {
    try {
      const { user } = await api.me();
      store.setUser(user);
      connectRealtime();
    } catch {
      // invalid/expired token cleared by api layer on 401
    }
  }

  booted = true;
  handleRoute();
}

function removeSplash() {
  const splash = document.querySelector('.boot-splash');
  if (splash) {
    splash.style.transition = 'opacity .3s ease';
    splash.style.opacity = '0';
    setTimeout(() => splash.remove(), 300);
  }
}

// React to login/logout
store.on('change:user', (user) => {
  if (user && booted && !store._connected) {
    connectRealtime();
    store._connected = true;
  }
});
store.on('logout', () => {
  store._connected = false;
  disconnectRealtime();
  destroyApp();
});

window.addEventListener('hashchange', handleRoute);

boot();
