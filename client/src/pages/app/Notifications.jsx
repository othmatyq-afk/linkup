import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../lib/icons.jsx';
import { api } from '../../lib/api.js';
import { useStore } from '../../store.js';
import { Avatar } from '../../components/Avatar.jsx';
import { lastSeenLabel } from '../../lib/utils.js';

export default function Notifications() {
  const navigate = useNavigate();
  const notifs = useStore((s) => s.notifications);

  // Mark read shortly after viewing.
  useEffect(() => {
    const t = setTimeout(async () => {
      const S = useStore.getState();
      if (S.notifications.some((n) => !n.read)) {
        S.setNotifications(S.notifications.map((n) => ({ ...n, read: true })));
        try { await api.markNotificationsRead(); } catch { /* ignore */ }
      }
    }, 1200);
    return () => clearTimeout(t);
  }, []);

  const markAllRead = async () => {
    const S = useStore.getState();
    S.setNotifications(S.notifications.map((n) => ({ ...n, read: true })));
    try { await api.markNotificationsRead(); } catch { /* ignore */ }
  };
  const clearAll = async () => {
    useStore.getState().setNotifications([]);
    try { await api.clearNotifications(); } catch { /* ignore */ }
  };

  return (
    <section className="main-pane panel-view">
      <div className="panel-inner">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 className="panel-title">Activity</h1>
            <p className="panel-sub" style={{ marginBottom: 0 }}>Friend requests and updates.</p>
          </div>
          {notifs.length > 0 && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-ghost btn-sm" onClick={markAllRead}><Icon name="check" /> Mark all read</button>
              <button className="btn btn-ghost btn-sm" onClick={clearAll}><Icon name="trash" /> Clear</button>
            </div>
          )}
        </div>

        <div style={{ marginTop: 22 }}>
          {notifs.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Icon name="bell" /></div>
              <h3>You're all caught up</h3>
              <p>Friend requests and other activity will show up here.</p>
            </div>
          ) : (
            <div className="card" style={{ padding: 10 }}>
              {notifs.map((n, i) => <NotifRow key={n.id || i} n={n} navigate={navigate} />)}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function NotifRow({ n, navigate }) {
  let person = null;
  let body = <>New activity</>;
  let onClick = null;

  if (n.type === 'friend_request') {
    person = n.data.from || {};
    body = <><strong>{person.displayName || 'Someone'}</strong> sent you a friend request</>;
    onClick = () => navigate('/app/friends');
  } else if (n.type === 'friend_accepted') {
    person = n.data.by || {};
    body = <><strong>{person.displayName || 'Someone'}</strong> accepted your friend request</>;
    onClick = () => navigate(n.data.conversationId ? `/app/chat/${n.data.conversationId}` : '/app/friends');
  }

  return (
    <div className={`notif-item ${n.read ? '' : 'unread'}`}
      role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
      style={onClick ? { cursor: 'pointer' } : undefined}
      onClick={onClick || undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter') onClick(); } : undefined}>
      {person
        ? <Avatar user={person} size={44} />
        : <div style={{ width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--bg-3)', color: 'var(--brand-1)', flex: 'none' }}><Icon name="bell" /></div>}
      <div className="n-body">
        {body}
        <div className="n-time">{lastSeenLabel(n.createdAt).replace('Last seen ', '')}</div>
      </div>
      {!n.read && <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--brand-1)', flex: 'none', marginTop: 6 }} />}
    </div>
  );
}
