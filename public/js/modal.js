/* Modal dialogs — focus-trapped, Escape/backdrop dismissable. */

import { el } from './utils.js';
import { I } from './icons.js';

/**
 * Open a modal. content: HTML string. Returns { node, close }.
 * setup(modalEl, close) wires events after mount.
 */
export function openModal({ content, setup, dismissable = true }) {
  const root = document.getElementById('overlay-root');
  const backdrop = el(`<div class="modal-backdrop" role="dialog" aria-modal="true">
    <div class="modal">${content}</div>
  </div>`);
  const modal = backdrop.querySelector('.modal');
  const previouslyFocused = document.activeElement;

  function close() {
    backdrop.classList.add('leaving');
    setTimeout(() => {
      backdrop.remove();
      previouslyFocused?.focus?.();
    }, 150);
    document.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Escape' && dismissable) close();
    if (e.key === 'Tab') {
      const focusables = modal.querySelectorAll(
        'button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  }

  if (dismissable) {
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) close();
    });
  }
  document.addEventListener('keydown', onKey);

  root.appendChild(backdrop);
  setup?.(modal, close);
  (modal.querySelector('[autofocus]') || modal.querySelector('input, textarea, button'))?.focus();
  return { node: modal, close };
}

/** Confirmation dialog. Resolves true/false. */
export function confirmModal({
  title, message, confirmLabel = 'Confirm', danger = false, requireText = null,
}) {
  return new Promise((resolve) => {
    openModal({
      content: `
        <div class="modal-head">
          <h3>${title}</h3>
          <button class="icon-btn small" data-x aria-label="Close">${I.x}</button>
        </div>
        <p class="modal-sub">${message}</p>
        ${requireText ? `
          <div class="field">
            <label for="cf-text">Type <strong>${requireText}</strong> to confirm</label>
            <input id="cf-text" class="input" autocomplete="off" autofocus>
          </div>` : ''}
        <div class="modal-actions">
          <button class="btn btn-secondary" data-cancel>Cancel</button>
          <button class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-ok ${requireText ? 'disabled' : ''}>
            ${confirmLabel}
          </button>
        </div>
      `,
      setup(modal, close) {
        const ok = modal.querySelector('[data-ok]');
        modal.querySelector('[data-cancel]').onclick = () => { close(); resolve(false); };
        modal.querySelector('[data-x]').onclick = () => { close(); resolve(false); };
        ok.onclick = () => { close(); resolve(true); };
        if (requireText) {
          const input = modal.querySelector('#cf-text');
          input.addEventListener('input', () => {
            ok.disabled = input.value.trim() !== requireText;
          });
        }
      },
    });
  });
}
