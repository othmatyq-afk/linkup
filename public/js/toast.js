/* Toast notifications. */

import { el, esc } from './utils.js';
import { I } from './icons.js';

const ICONS = { success: I.check, error: I.alert, info: I.info };

export function toast({ type = 'info', title, message = '', duration = 4200, onClick }) {
  const root = document.getElementById('toast-root');
  const node = el(`
    <div class="toast ${esc(type)} ${onClick ? 'clickable' : ''}" role="status">
      <div class="toast-icon">${ICONS[type] || ICONS.info}</div>
      <div class="toast-body">
        <div class="toast-title">${esc(title)}</div>
        ${message ? `<div class="toast-msg">${esc(message)}</div>` : ''}
      </div>
      <button class="toast-close" aria-label="Dismiss">${I.x}</button>
    </div>
  `);

  const remove = () => {
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 180);
  };

  node.querySelector('.toast-close').addEventListener('click', (e) => {
    e.stopPropagation();
    remove();
  });
  if (onClick) {
    node.addEventListener('click', () => { onClick(); remove(); });
  }

  root.appendChild(node);
  while (root.children.length > 4) root.firstElementChild.remove();
  if (duration) setTimeout(remove, duration);
  return remove;
}
