/* Tiny toast bus — usable from components and plain modules (socket handlers). */

let seq = 0;
let toasts = [];
const listeners = new Set();

function emit() {
  for (const l of listeners) l(toasts);
}

export function subscribeToasts(fn) {
  listeners.add(fn);
  fn(toasts);
  return () => listeners.delete(fn);
}

export function toast({ type = 'info', title, message, duration, onClick } = {}) {
  const id = ++seq;
  toasts = [...toasts, { id, type, title, message, onClick }].slice(-4);
  emit();
  const ttl = duration ?? (type === 'error' ? 5000 : 3500);
  if (ttl) setTimeout(() => dismissToast(id), ttl);
  return id;
}

export function dismissToast(id) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}
