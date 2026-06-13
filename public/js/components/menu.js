/* Lightweight context/dropdown menu anchored to a trigger element. */

import { el } from '../utils.js';

export function openMenu(anchor, items) {
  closeMenu();
  const rect = anchor.getBoundingClientRect();
  const menu = el(`<div class="popover-menu" role="menu"></div>`);
  menu.style.cssText = `
    position: fixed; z-index: 950; min-width: 210px;
    background: var(--bg-2); border: 1px solid var(--border-strong);
    border-radius: 14px; box-shadow: var(--shadow-3); padding: 6px;
    animation: popIn .16s var(--ease) both;
  `;

  items.forEach((item) => {
    if (item.separator) {
      menu.appendChild(el(`<div style="height:1px;background:var(--border);margin:6px 4px"></div>`));
      return;
    }
    const btn = el(`
      <button role="menuitem" style="
        display:flex;align-items:center;gap:11px;width:100%;padding:10px 12px;
        border-radius:9px;font-size:14px;font-weight:500;text-align:left;
        color:${item.danger ? 'var(--danger)' : 'var(--text-1)'};transition:background .12s">
        <span style="width:18px;height:18px;display:inline-flex;flex:none">${item.icon || ''}</span>
        <span>${item.label}</span>
      </button>`);
    btn.querySelectorAll('svg').forEach((s) => { s.style.width = '18px'; s.style.height = '18px'; });
    btn.addEventListener('mouseenter', () => { btn.style.background = 'var(--bg-hover)'; });
    btn.addEventListener('mouseleave', () => { btn.style.background = ''; });
    btn.addEventListener('click', () => { closeMenu(); item.onClick?.(); });
    menu.appendChild(btn);
  });

  document.body.appendChild(menu);

  // Position: prefer below-left of anchor, flip if overflowing
  const mw = menu.offsetWidth;
  const mh = menu.offsetHeight;
  let left = rect.right - mw;
  let top = rect.bottom + 6;
  if (left < 8) left = 8;
  if (top + mh > window.innerHeight - 8) top = rect.top - mh - 6;
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;

  setTimeout(() => {
    const onDoc = (e) => { if (!menu.contains(e.target)) closeMenu(); };
    const onEsc = (e) => { if (e.key === 'Escape') closeMenu(); };
    menu._cleanup = () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
  }, 0);
}

export function closeMenu() {
  const existing = document.querySelector('.popover-menu');
  if (existing) { existing._cleanup?.(); existing.remove(); }
}
