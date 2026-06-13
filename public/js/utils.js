/* Shared helpers — escaping, formatting, avatar rendering. */

export function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Escape, then turn URLs into safe links. */
export function richText(str) {
  const escaped = esc(str);
  return escaped.replace(
    /\bhttps?:\/\/[^\s<>"']+/g,
    (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
  );
}

export function el(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/* ---------------- Time formatting ---------------- */

export function timeShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

/** Compact "list" timestamp: 14:02 / Yesterday / Mon / 12 Mar */
export function listTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((startOfDay(now) - startOfDay(d)) / 86400000);
  if (diffDays === 0) return timeShort(iso);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function startOfDay(d) {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

export function lastSeenLabel(iso) {
  if (!iso) return 'Offline';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Last seen just now';
  if (mins < 60) return `Last seen ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Last seen ${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Last seen yesterday';
  if (days < 7) return `Last seen ${days}d ago`;
  return `Last seen ${new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

export function fileSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

export function formatDuration(secs) {
  const s = Math.max(0, Math.round(secs || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* ---------------- Avatar ---------------- */

export function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';
}

const STATUS_LABEL = { online: 'Online', away: 'Away', dnd: 'Do not disturb', offline: 'Offline' };

/**
 * Render an avatar element. `user` needs displayName, avatar, avatarHue.
 * opts: { size: 24|32|40|48|64|96, status: 'online'|...|null }
 */
export function avatarHtml(user, { size = 40, status = null } = {}) {
  const hue = Number(user?.avatarHue ?? 245);
  const grad = `linear-gradient(135deg, hsl(${hue} 72% 56%), hsl(${(hue + 45) % 360} 72% 48%))`;
  const dot = status
    ? `<span class="status-dot ${esc(status)}" title="${STATUS_LABEL[status] || ''}"></span>`
    : '';
  const inner = user?.avatar
    ? `<img src="${esc(user.avatar)}" alt="" loading="lazy">`
    : `<span class="initials">${esc(initials(user?.displayName || user?.username))}</span>`;
  return `<span class="avatar av-${size}" style="--av-grad:${grad}" aria-hidden="true">${inner}${dot}</span>`;
}

export const statusLabel = (s) => STATUS_LABEL[s] || 'Offline';

/** Detect messages that are only emoji (1-3 chars) for jumbo rendering. */
export function isEmojiOnly(text) {
  if (!text || text.length > 16) return false;
  const stripped = text.replace(
    /[\p{Emoji_Presentation}\p{Extended_Pictographic}‍️\s]/gu, ''
  );
  if (stripped.length > 0) return false;
  const count = [...new Intl.Segmenter().segment(text.trim())].length;
  return count > 0 && count <= 3;
}

export function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  return Promise.resolve();
}

/** Subtle UI sound via WebAudio (no asset needed). */
let audioCtx = null;
export function playPop(kind = 'in') {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    osc.frequency.setValueAtTime(kind === 'in' ? 660 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'in' ? 880 : 660, now + 0.08);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.2);
  } catch { /* audio is best-effort */ }
}
