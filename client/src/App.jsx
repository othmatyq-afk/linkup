import { useEffect, useRef, useState } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useStore } from './store.js';
import { api } from './lib/api.js';
import { connectRealtime, disconnectRealtime } from './lib/socket.js';
import { hangupOnLogout } from './lib/call.js';
import { setNavigator } from './lib/navigation.js';
import { Toaster } from './components/Toaster.jsx';
import { ModalHost } from './components/Modal.jsx';
import { CallLayer } from './components/CallLayer.jsx';
import { LightboxHost } from './components/Lightbox.jsx';
import { MenuHost } from './components/Menu.jsx';
import { ProfileSheetHost } from './components/ProfileSheet.jsx';
import { Icon } from './lib/icons.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Onboarding from './pages/Onboarding.jsx';
import AppShell from './pages/AppShell.jsx';

function NavigationBridge() {
  const navigate = useNavigate();
  useEffect(() => setNavigator(navigate), [navigate]);
  return null;
}

function RequireAuth({ children }) {
  const token = useStore((s) => s.token);
  return token ? children : <Navigate to="/login" replace />;
}
function RequireGuest({ children }) {
  const token = useStore((s) => s.token);
  return token ? <Navigate to="/app" replace /> : children;
}

function BootSplash() {
  return (
    <div className="boot-splash" aria-hidden="true">
      <div className="boot-logo"><Icon name="logo" /></div>
    </div>
  );
}

export default function App() {
  const token = useStore((s) => s.token);
  const setUser = useStore((s) => s.setUser);
  const [booting, setBooting] = useState(true);
  const prevToken = useRef(token);

  // Initial boot: validate session, hydrate user, connect socket.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (token) {
        try {
          const { user } = await api.me();
          if (alive) setUser(user);
          connectRealtime();
        } catch { /* 401 clears the token in api layer */ }
      }
      if (alive) setBooting(false);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // React to login / logout transitions.
  useEffect(() => {
    const had = prevToken.current;
    prevToken.current = token;
    if (token && !had) {
      api.me().then(({ user }) => setUser(user)).catch(() => {});
      connectRealtime();
    } else if (!token && had) {
      hangupOnLogout();
      disconnectRealtime();
    }
  }, [token, setUser]);

  if (booting) return <BootSplash />;

  return (
    <>
      <NavigationBridge />
      <Routes>
        <Route path="/" element={token ? <Navigate to="/app" replace /> : <Landing />} />
        <Route path="/login" element={<RequireGuest><Login /></RequireGuest>} />
        <Route path="/register" element={<RequireGuest><Register /></RequireGuest>} />
        <Route path="/onboarding" element={<RequireAuth><Onboarding /></RequireAuth>} />
        <Route path="/app/*" element={<RequireAuth><AppShell /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster />
      <ModalHost />
      <CallLayer />
      <LightboxHost />
      <MenuHost />
      <ProfileSheetHost />
    </>
  );
}
