import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { Icon } from '../lib/icons.jsx';

const useLightbox = create((set) => ({
  data: null,
  open: (url, name) => set({ data: { url, name } }),
  close: () => set({ data: null }),
}));

export const openLightbox = (url, name) => useLightbox.getState().open(url, name);

export function LightboxHost() {
  const data = useLightbox((s) => s.data);
  const close = useLightbox((s) => s.close);

  useEffect(() => {
    if (!data) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [data, close]);

  const root = document.getElementById('overlay-root');
  if (!data || !root) return null;

  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Image viewer"
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <a className="lb-dl" href={data.url} download={data.name || 'image'}
        onClick={(e) => e.stopPropagation()} title="Download"><Icon name="download" /></a>
      <button className="lb-close" onClick={close} aria-label="Close"><Icon name="x" /></button>
      <img src={data.url} alt={data.name || 'Image'} />
    </div>,
    root,
  );
}
