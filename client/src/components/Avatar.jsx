import { initials, avatarGradient, statusLabel } from '../lib/utils.js';

/** Gradient avatar with optional photo + status dot. */
export function Avatar({ user, size = 40, status = null }) {
  return (
    <span
      className={`avatar av-${size}`}
      style={{ '--av-grad': avatarGradient(user?.avatarHue) }}
      aria-hidden="true"
    >
      {user?.avatar
        ? <img src={user.avatar} alt="" loading="lazy" />
        : <span className="initials">{initials(user?.displayName || user?.username)}</span>}
      {status && <span className={`status-dot ${status}`} title={statusLabel(status)} />}
    </span>
  );
}
