import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { Icon } from '../lib/icons.jsx';
import { Avatar } from './Avatar.jsx';
import { api } from '../lib/api.js';
import { useStore } from '../store.js';
import { toast } from '../lib/toast.js';
import { confirm } from './Modal.jsx';
import { startCall } from '../lib/call.js';
import { navigateTo } from '../lib/navigation.js';
import { statusLabel, lastSeenLabel, copyText } from '../lib/utils.js';

const useSheet = create((set) => ({
  data: null, // { user, conv }
  open: (user, conv) => set({ data: { user, conv } }),
  close: () => set({ data: null }),
}));

export const openProfileSheet = (user, conv) => useSheet.getState().open(user, conv);

async function callFriend(user, video) {
  if (user.status === 'offline' || user.status === 'invisible') {
    toast({ type: 'info', title: `${user.displayName} is offline` });
    return;
  }
  const S = useStore.getState();
  let conv = S.conversations.find((c) => c.other?.id === user.id);
  if (!conv) {
    try {
      const res = await api.openConversation(user.id);
      conv = res.conversation;
      S.upsertConversation(conv);
    } catch { toast({ type: 'error', title: 'Could not start call' }); return; }
  }
  startCall(conv, { video });
}

export function ProfileSheetHost() {
  const data = useSheet((s) => s.data);
  const close = useSheet((s) => s.close);

  useEffect(() => {
    if (!data) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [data, close]);

  const root = document.getElementById('overlay-root');
  if (!data || !root) return null;
  const { user } = data;
  const online = user.status && user.status !== 'offline' && user.status !== 'invisible';
  const hue = user.avatarHue ?? 245;

  const message = async () => {
    close();
    try {
      const { conversation } = await api.openConversation(user.id);
      useStore.getState().upsertConversation(conversation);
      navigateTo(`/app/chat/${conversation.id}`);
    } catch (err) { toast({ type: 'error', title: 'Could not open chat', message: err.message }); }
  };
  const remove = async () => {
    const ok = await confirm({
      title: `Remove ${user.displayName}?`,
      message: 'You will no longer be able to message or call each other until you reconnect.',
      confirmLabel: 'Remove', danger: true,
    });
    if (!ok) return;
    try {
      await api.removeFriend(user.id);
      const S = useStore.getState();
      S.setFriends(S.friends.filter((f) => f.id !== user.id));
      toast({ type: 'success', title: 'Friend removed' });
      close();
    } catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
  };

  return createPortal(
    <div className="profile-sheet-backdrop" role="dialog" aria-modal="true"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 910, background: 'rgba(4,5,12,.6)',
        backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex',
        justifyContent: 'flex-end', animation: 'fadeIn .2s ease-out both' }}>
      <style>{'@keyframes sheetIn{from{transform:translateX(40px);opacity:.4}to{transform:none;opacity:1}}'}</style>
      <div className="profile-sheet" style={{ width: 'min(380px,100%)', height: '100%', background: 'var(--bg-1)',
        borderLeft: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-3)', overflowY: 'auto',
        animation: 'sheetIn .28s var(--ease) both' }}>
        <div style={{ position: 'relative', height: 120,
          background: `linear-gradient(135deg,hsl(${hue} 60% 40%),hsl(${(hue + 45) % 360} 60% 32%))` }}>
          <button className="icon-btn" onClick={close} aria-label="Close"
            style={{ position: 'absolute', top: 12, right: 12, color: '#fff', background: 'rgba(0,0,0,.25)' }}>
            <Icon name="x" />
          </button>
        </div>
        <div style={{ padding: '0 22px 24px', marginTop: -44 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
            <Avatar user={user} size={96} status={user.status} />
          </div>
          <h2 style={{ fontSize: 22, marginTop: 14 }}>{user.displayName}</h2>
          <p style={{ color: 'var(--text-3)', fontSize: 14 }}>@{user.username}</p>
          <div className="chip" style={{ marginTop: 10 }}>
            <span className={`status-dot ${online ? user.status : 'offline'}`}
              style={{ position: 'static', width: 9, height: 9, minWidth: 9, minHeight: 9, border: 0 }} />
            {online ? statusLabel(user.status) : lastSeenLabel(user.lastSeenAt)}
          </div>

          {user.bio && (
            <div style={{ marginTop: 18 }}>
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--text-3)', marginBottom: 6 }}>About</div>
              <p style={{ fontSize: 14.5, color: 'var(--text-2)', lineHeight: 1.6 }}>{user.bio}</p>
            </div>
          )}

          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--text-3)', marginBottom: 6 }}>LinkUp ID</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <code style={{ fontFamily: 'ui-monospace,monospace', color: 'var(--accent)', background: 'var(--bg-3)', padding: '6px 10px', borderRadius: 8, fontSize: 13.5 }}>{user.publicId}</code>
              <button className="icon-btn small" aria-label="Copy ID"
                onClick={() => { copyText(user.publicId); toast({ type: 'success', title: 'ID copied' }); }}>
                <Icon name="copy" />
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 22 }}>
            <button className="btn btn-secondary" onClick={() => { close(); callFriend(user, false); }}><Icon name="phone" /> Call</button>
            <button className="btn btn-secondary" onClick={() => { close(); callFriend(user, true); }}><Icon name="video" /> Video</button>
          </div>
          <button className="btn btn-primary btn-block" style={{ marginTop: 10 }} onClick={message}><Icon name="chat" /> Message</button>
          <button className="btn btn-danger btn-block" style={{ marginTop: 10 }} onClick={remove}><Icon name="userX" /> Remove friend</button>
        </div>
      </div>
    </div>,
    root,
  );
}
