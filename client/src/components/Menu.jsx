import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { Icon } from '../lib/icons.jsx';

const useMenu = create((set) => ({
  menu: null, // { rect, items }
  open: (rect, items) => set({ menu: { rect, items } }),
  close: () => set({ menu: null }),
}));

/** openMenu(anchorElement, items). items: {label, icon, danger, onClick} | {separator:true} */
export const openMenu = (anchorEl, items) =>
  useMenu.getState().open(anchorEl.getBoundingClientRect(), items);

export function MenuHost() {
  const menu = useMenu((s) => s.menu);
  const close = useMenu((s) => s.close);
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });

  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const { rect } = menu;
    const mw = ref.current.offsetWidth;
    const mh = ref.current.offsetHeight;
    let left = rect.right - mw;
    let top = rect.bottom + 6;
    if (left < 8) left = 8;
    if (top + mh > window.innerHeight - 8) top = rect.top - mh - 6;
    setPos({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [menu]);

  useEffect(() => {
    if (!menu) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const onEsc = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu, close]);

  if (!menu) return null;

  return createPortal(
    <div className="popover-menu" role="menu" ref={ref}
      style={{ position: 'fixed', zIndex: 950, minWidth: 210, left: pos.left, top: pos.top,
        background: 'var(--bg-2)', border: '1px solid var(--border-strong)', borderRadius: 14,
        boxShadow: 'var(--shadow-3)', padding: 6, animation: 'popIn .16s var(--ease) both' }}>
      {menu.items.map((item, i) => item.separator ? (
        <div key={i} style={{ height: 1, background: 'var(--border)', margin: '6px 4px' }} />
      ) : (
        <button key={i} role="menuitem" className="menu-item"
          style={{ display: 'flex', alignItems: 'center', gap: 11, width: '100%', padding: '10px 12px',
            borderRadius: 9, fontSize: 14, fontWeight: 500, textAlign: 'left',
            color: item.danger ? 'var(--danger)' : 'var(--text-1)' }}
          onClick={() => { close(); item.onClick?.(); }}>
          <span style={{ width: 18, height: 18, display: 'inline-flex', flex: 'none' }}>
            {item.icon && <Icon name={item.icon} />}
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}
