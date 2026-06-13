/* Full-screen image viewer. */

import { el, esc } from '../utils.js';
import { I } from '../icons.js';

export function openLightbox(url, name) {
  const existing = document.querySelector('.lightbox');
  if (existing) existing.remove();

  const box = el(`
    <div class="lightbox" role="dialog" aria-modal="true" aria-label="Image viewer">
      <a class="lb-dl" href="${esc(url)}" download="${esc(name || 'image')}" aria-label="Download image" title="Download">${I.download}</a>
      <button class="lb-close" aria-label="Close">${I.x}</button>
      <img src="${esc(url)}" alt="${esc(name || 'Image')}">
    </div>
  `);

  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  function onKey(e) { if (e.key === 'Escape') close(); }

  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  box.querySelector('.lb-close').addEventListener('click', close);
  box.querySelector('.lb-dl').addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('keydown', onKey);

  document.getElementById('overlay-root').appendChild(box);
}
