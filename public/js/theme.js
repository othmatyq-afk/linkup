/* Theme + motion preferences, persisted to localStorage. */

let mql = null;

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') {
    if (!mql) mql = window.matchMedia('(prefers-color-scheme: light)');
    const setFromSystem = () => {
      root.setAttribute('data-theme', mql.matches ? 'light' : 'dark');
    };
    setFromSystem();
    mql.onchange = (localStorage.getItem('linkup_theme') || 'system') === 'system' ? setFromSystem : null;
  } else {
    root.setAttribute('data-theme', theme);
  }
  // Sync the browser UI color
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = root.getAttribute('data-theme') === 'light' ? '#f7f8fc' : '#0b0c15';
}

export function applyMotion(reduce) {
  document.documentElement.setAttribute('data-reduce-motion', reduce ? 'true' : 'false');
}

export function initThemeFromStorage() {
  applyTheme(localStorage.getItem('linkup_theme') || 'system');
  applyMotion(localStorage.getItem('linkup_motion') === 'reduce');
}
