import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { Icon } from '../lib/icons.jsx';

/* A stack of modals; each entry renders via render(close). */
let seq = 0;
const useModalStore = create((set) => ({
  modals: [],
  push: (m) => set((s) => ({ modals: [...s.modals, m] })),
  remove: (id) => set((s) => ({ modals: s.modals.filter((m) => m.id !== id) })),
}));

/** openModal((close) => <ReactNode/>, { dismissable }). Returns close(). */
export function openModal(render, { dismissable = true } = {}) {
  const id = ++seq;
  const close = () => useModalStore.getState().remove(id);
  useModalStore.getState().push({ id, render, dismissable, close });
  return close;
}

/** Confirmation dialog. Resolves true/false. */
export function confirm({ title, message, confirmLabel = 'Confirm', danger = false, requireText = null }) {
  return new Promise((resolve) => {
    const close = openModal((done) => (
      <ConfirmDialog
        title={title}
        message={message}
        confirmLabel={confirmLabel}
        danger={danger}
        requireText={requireText}
        onResolve={(v) => { done(); resolve(v); }}
      />
    ));
    // ensure resolve(false) if dismissed via Escape/backdrop
    void close;
  });
}

function ConfirmDialog({ title, message, confirmLabel, danger, requireText, onResolve }) {
  const [text, setText] = useState('');
  const ok = !requireText || text.trim() === requireText;
  return (
    <>
      <div className="modal-head">
        <h3>{title}</h3>
        <button className="icon-btn small" aria-label="Close" onClick={() => onResolve(false)}>
          <Icon name="x" />
        </button>
      </div>
      <p className="modal-sub">{message}</p>
      {requireText && (
        <div className="field">
          <label htmlFor="cf-text">Type <strong>{requireText}</strong> to confirm</label>
          <input id="cf-text" className="input" autoComplete="off" autoFocus
            value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      )}
      <div className="modal-actions">
        <button className="btn btn-secondary" onClick={() => onResolve(false)}>Cancel</button>
        <button className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`}
          disabled={!ok} onClick={() => onResolve(true)}>
          {confirmLabel}
        </button>
      </div>
    </>
  );
}

/** One modal's backdrop + focus trap + Escape/backdrop dismiss. */
function ModalShell({ entry }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && entry.dismissable) entry.close();
      if (e.key === 'Tab') {
        const f = ref.current?.querySelectorAll(
          'button:not([disabled]), [href], input, textarea, select, [tabindex]:not([tabindex="-1"])',
        );
        if (!f || !f.length) return;
        const first = f[0]; const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
        else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => {
      const node = ref.current;
      (node?.querySelector('[autofocus]') || node?.querySelector('input, textarea, button'))?.focus();
    }, 30);
    return () => { document.removeEventListener('keydown', onKey); clearTimeout(t); };
  }, [entry]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => { if (e.target === e.currentTarget && entry.dismissable) entry.close(); }}
    >
      <div className="modal" ref={ref}>
        {entry.render(entry.close)}
      </div>
    </div>
  );
}

export function ModalHost() {
  const modals = useModalStore((s) => s.modals);
  const root = document.getElementById('overlay-root');
  if (!root) return null;
  return createPortal(modals.map((m) => <ModalShell key={m.id} entry={m} />), root);
}
