import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { subscribeToasts, dismissToast } from '../lib/toast.js';
import { Icon } from '../lib/icons.jsx';

const ICONS = { success: 'check', error: 'alert', info: 'info' };

export function Toaster() {
  const [toasts, setToasts] = useState([]);
  useEffect(() => subscribeToasts(setToasts), []);

  const root = document.getElementById('toast-root');
  if (!root) return null;

  return createPortal(
    toasts.map((t) => (
      <div
        key={t.id}
        className={`toast ${t.type} ${t.onClick ? 'clickable' : ''}`}
        role="status"
        onClick={t.onClick ? () => { t.onClick(); dismissToast(t.id); } : undefined}
      >
        <div className="toast-icon"><Icon name={ICONS[t.type] || 'info'} /></div>
        <div className="toast-body">
          {t.title && <div className="toast-title">{t.title}</div>}
          {t.message && <div className="toast-msg">{t.message}</div>}
        </div>
        <button
          className="toast-close"
          aria-label="Dismiss"
          onClick={(e) => { e.stopPropagation(); dismissToast(t.id); }}
        >
          <Icon name="x" />
        </button>
      </div>
    )),
    root,
  );
}
