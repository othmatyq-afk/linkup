import { useEffect, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation, useParams } from 'react-router-dom';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { toast } from '../lib/toast.js';
import { Icon } from '../lib/icons.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { Sidebar } from './app/Sidebar.jsx';
import ChatView from './app/ChatView.jsx';
import Friends from './app/Friends.jsx';
import Profile from './app/Profile.jsx';
import Settings from './app/Settings.jsx';
import Notifications from './app/Notifications.jsx';

function navKeyFromPath(pathname) {
  const sub = pathname.replace(/^\/app\/?/, '');
  if (!sub || sub.startsWith('chat')) return 'chats';
  return sub.split('/')[0];
}

export default function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const loaded = useRef(false);

  const user = useStore((s) => s.user);
  const connected = useStore((s) => s.connected);
  const reqCount = useStore((s) => s.requests.incoming.length);
  const notifCount = useStore((s) => s.notifications.filter((n) => !n.read).length);
  const totalUnread = useStore((s) => s.conversations.reduce((sum, c) => sum + (c.muted ? 0 : c.unread || 0), 0));

  // Load all initial data once.
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    (async () => {
      try {
        const [convs, friends, requests, notifs] = await Promise.all([
          api.conversations(), api.friends(), api.friendRequests(), api.notifications(),
        ]);
        const S = useStore.getState();
        S.setConversations(convs.conversations);
        S.setFriends(friends.friends);
        S.setRequests(requests);
        S.setNotifications(notifs.notifications);
      } catch (err) {
        toast({ type: 'error', title: 'Could not load your data', message: err.message });
      }
    })();
  }, []);

  // Document title with unread count.
  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) LinkUp` : 'LinkUp';
  }, [totalUnread]);

  const navKey = navKeyFromPath(location.pathname);
  const inChat = navKey === 'chats';
  const viewingConversation = /^\/app\/chat\/\d+/.test(location.pathname);
  // Mobile: show the list on the chats index, the main pane otherwise.
  const mobilePane = inChat && !viewingConversation ? 'list' : 'chat';

  const go = (dest) => navigate(dest === 'chats' ? '/app' : `/app/${dest}`);

  const NavButton = ({ dest, icon, label, badge }) => (
    <button className={`rail-btn ${navKey === dest ? 'active' : ''}`} onClick={() => go(dest)}
      aria-label={label} title={label}>
      <Icon name={icon} />
      {badge > 0 && <span className="badge">{badge > 9 ? '9+' : badge}</span>}
    </button>
  );
  const BottomButton = ({ dest, icon, label, badge }) => (
    <button className={`bn-btn ${navKey === dest ? 'active' : ''}`} onClick={() => go(dest)}>
      <Icon name={icon} /><span>{label}</span>
      {badge > 0 && <span className="badge">{badge > 9 ? '9+' : badge}</span>}
    </button>
  );

  const railStatus = user?.status === 'invisible' ? 'offline' : user?.status;

  return (
    <div className="app-shell" data-mobile-pane={mobilePane}>
      <div className={`conn-banner ${connected ? '' : 'show'}`} role="status">
        <Icon name="wifiOff" /> Reconnecting…
      </div>

      <nav className="nav-rail" aria-label="Primary">
        <button className="rail-logo" onClick={() => go('chats')} aria-label="LinkUp home"><Icon name="logo" /></button>
        <NavButton dest="chats" icon="chat" label="Chats" />
        <NavButton dest="friends" icon="users" label="Friends" badge={reqCount} />
        <NavButton dest="notifications" icon="bell" label="Notifications" badge={notifCount} />
        <NavButton dest="settings" icon="settings" label="Settings" />
        <div className="rail-spacer" />
        <button className={`rail-avatar-btn ${navKey === 'profile' ? 'active' : ''}`}
          onClick={() => go('profile')} aria-label="Your profile" title="Profile">
          <Avatar user={user} size={40} status={railStatus} />
        </button>
      </nav>

      <Sidebar />

      <Routes>
        <Route index element={<ChatView />} />
        <Route path="chat/:id" element={<ChatView />} />
        <Route path="friends" element={<Friends />} />
        <Route path="profile" element={<Profile />} />
        <Route path="settings" element={<Settings />} />
        <Route path="notifications" element={<Notifications />} />
      </Routes>

      <nav className="bottom-nav" aria-label="Primary">
        <BottomButton dest="chats" icon="chat" label="Chats" />
        <BottomButton dest="friends" icon="users" label="Friends" badge={reqCount} />
        <BottomButton dest="notifications" icon="bell" label="Activity" badge={notifCount} />
        <BottomButton dest="profile" icon="user" label="You" />
      </nav>
    </div>
  );
}
