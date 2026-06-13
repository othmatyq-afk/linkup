import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../lib/icons.jsx';
import { api, ApiError } from '../../lib/api.js';
import { useStore } from '../../store.js';
import { toast } from '../../lib/toast.js';
import { confirm } from '../../components/Modal.jsx';
import { openMenu } from '../../components/Menu.jsx';
import { openProfileSheet } from '../../components/ProfileSheet.jsx';
import { startCall } from '../../lib/call.js';
import { Avatar } from '../../components/Avatar.jsx';
import { statusLabel, lastSeenLabel, copyText, debounce } from '../../lib/utils.js';

async function ensureConv(f) {
  const S = useStore.getState();
  let conv = S.conversations.find((c) => c.other?.id === f.id);
  if (!conv) {
    try {
      const res = await api.openConversation(f.id);
      conv = res.conversation;
      S.upsertConversation(conv);
    } catch (err) { toast({ type: 'error', title: 'Could not start', message: err.message }); return null; }
  }
  return conv;
}

export default function Friends() {
  const navigate = useNavigate();
  const me = useStore((s) => s.user);
  const friends = useStore((s) => s.friends);
  const requests = useStore((s) => s.requests);

  const [tab, setTab] = useState('all');
  const [idValue, setIdValue] = useState('');
  const [lookup, setLookup] = useState(null); // { user, isSelf } | 'none' | null
  const [adding, setAdding] = useState(false);

  const runLookup = useMemo(() => debounce(async (id) => {
    if (id.length < 11) { setLookup(null); return; }
    try {
      const res = await api.lookup(id);
      setLookup({ user: res.user, isSelf: res.isSelf });
    } catch { setLookup('none'); }
  }, 350), []);

  function onIdChange(e) {
    let v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (v.startsWith('LU')) v = v.slice(2);
    let formatted = 'LU';
    if (v.length) formatted += `-${v.slice(0, 4)}`;
    if (v.length > 4) formatted += `-${v.slice(4, 8)}`;
    const value = v.length ? formatted : '';
    setIdValue(value);
    runLookup(value);
  }

  async function openChat(f) {
    const conv = await ensureConv(f);
    if (conv) navigate(`/app/chat/${conv.id}`);
  }

  async function submitAdd(e) {
    e.preventDefault();
    const id = idValue.trim();
    if (!id || id.length < 11) { toast({ type: 'error', title: 'Enter a complete LinkUp ID' }); return; }
    setAdding(true);
    try {
      const res = await api.sendFriendRequest({ publicId: id });
      const S = useStore.getState();
      if (res.friend) {
        S.setFriends([...S.friends.filter((f) => f.id !== res.friend.id), res.friend]);
        toast({ type: 'success', title: `You're now friends with ${res.friend.displayName}!` });
      } else {
        toast({ type: 'success', title: 'Request sent', message: `${res.request.user.displayName} will see your request.` });
        S.setRequests({ ...S.requests, outgoing: [res.request, ...S.requests.outgoing] });
      }
      setIdValue('');
      setLookup(null);
      api.friendRequests().then((r) => S.setRequests(r)).catch(() => {});
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not send request';
      toast({ type: 'error', title: 'Could not add friend', message: msg });
    } finally {
      setAdding(false);
    }
  }

  async function shareId() {
    const text = `Add me on LinkUp! My ID is ${me.publicId}`;
    if (navigator.share) { try { await navigator.share({ title: 'Add me on LinkUp', text }); } catch { /* cancelled */ } }
    else { await copyText(text); toast({ type: 'success', title: 'Copied invite to clipboard' }); }
  }

  const sortedFriends = useMemo(() => [...friends].sort((a, b) => {
    const ao = a.status && a.status !== 'offline' ? 0 : 1;
    const bo = b.status && b.status !== 'offline' ? 0 : 1;
    if (ao !== bo) return ao - bo;
    return a.displayName.localeCompare(b.displayName);
  }), [friends]);
  const onlineCount = sortedFriends.filter((f) => f.status && f.status !== 'offline').length;

  return (
    <section className="main-pane panel-view">
      <div className="panel-inner">
        <h1 className="panel-title">Friends</h1>
        <p className="panel-sub">Connect with people using their unique LinkUp ID.</p>

        <div className="add-friend-card">
          <h3>Add a friend</h3>
          <p>Enter a LinkUp ID to send a connection request.</p>
          <form className="add-friend-form" onSubmit={submitAdd}>
            <input className="input" placeholder="LU-XXXX-XXXX" maxLength={13} aria-label="LinkUp ID"
              autoComplete="off" spellCheck="false" value={idValue} onChange={onIdChange} />
            <button className={`btn btn-primary ${adding ? 'loading' : ''}`} type="submit">
              <span className="btn-label-hide"><Icon name="userPlus" /> Add</span>
              <span className="btn-spinner spinner" />
            </button>
          </form>

          {lookup && lookup !== 'none' && (
            <div className="lookup-result">
              <div className="person-row" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
                <Avatar user={lookup.user} size={44} status={lookup.user.status} />
                <div className="p-main">
                  <div className="p-name">{lookup.user.displayName} {lookup.isSelf && <span className="chip" style={{ padding: '1px 8px' }}>That's you</span>}</div>
                  <div className="p-sub">@{lookup.user.username}</div>
                </div>
                <span style={{ color: 'var(--success)', width: 20, height: 20 }}><Icon name="check" /></span>
              </div>
            </div>
          )}
          {lookup === 'none' && (
            <div className="lookup-result">
              <p style={{ color: 'var(--text-3)', fontSize: 13.5, padding: '8px 2px' }}><Icon name="search" /> No user found with that ID yet…</p>
            </div>
          )}

          <div className="my-id-row">
            <Icon name="shield" /> Your ID: <code className="mono-id">{me.publicId}</code>
            <button className="btn btn-ghost btn-sm" onClick={() => { copyText(me.publicId); toast({ type: 'success', title: 'ID copied to clipboard' }); }}><Icon name="copy" /> Copy</button>
            <button className="btn btn-ghost btn-sm" onClick={shareId}><Icon name="globe" /> Share</button>
          </div>
        </div>

        <div className="tabs" role="tablist">
          <button className={`tab-btn ${tab === 'all' ? 'active' : ''}`} role="tab" onClick={() => setTab('all')}>
            <Icon name="users" /> All friends <span className="chip" style={{ padding: '1px 8px', minWidth: 'auto' }}>{friends.length}</span>
          </button>
          <button className={`tab-btn ${tab === 'requests' ? 'active' : ''}`} role="tab" onClick={() => setTab('requests')}>
            <Icon name="bell" /> Requests {requests.incoming.length > 0 && <span className="badge">{requests.incoming.length}</span>}
          </button>
        </div>

        {tab === 'all' ? (
          sortedFriends.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Icon name="users" /></div>
              <h3>No friends yet</h3>
              <p>Add someone with their LinkUp ID above to get started. Share your own ID too!</p>
            </div>
          ) : (
            <div className="card" style={{ padding: 10 }}>
              {onlineCount > 0 && <div className="conv-section-label">Online — {onlineCount}</div>}
              {sortedFriends.map((f, i) => {
                const isOffline = !f.status || f.status === 'offline';
                const showDivider = isOffline && onlineCount > 0 && i === onlineCount;
                return (
                  <div key={f.id}>
                    {showDivider && <div className="conv-section-label">Offline — {sortedFriends.length - onlineCount}</div>}
                    <FriendRow f={f} onOpenChat={openChat} />
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <RequestsView requests={requests} />
        )}
      </div>
    </section>
  );
}

function FriendRow({ f, onOpenChat }) {
  const online = f.status && f.status !== 'offline';
  const call = async (video) => { const c = await ensureConv(f); if (c) startCall(c, { video }); };
  const more = (e) => openMenu(e.currentTarget, [
    { label: 'Message', icon: 'chat', onClick: () => onOpenChat(f) },
    { label: 'View profile', icon: 'user', onClick: () => openProfileSheet(f) },
    { label: 'Video call', icon: 'video', onClick: () => call(true) },
    { separator: true },
    {
      label: 'Remove friend', icon: 'userX', danger: true,
      onClick: async () => {
        const ok = await confirm({ title: `Remove ${f.displayName}?`, message: 'You will no longer be able to message or call each other until you reconnect.', confirmLabel: 'Remove', danger: true });
        if (!ok) return;
        try {
          await api.removeFriend(f.id);
          const S = useStore.getState();
          S.setFriends(S.friends.filter((x) => x.id !== f.id));
          toast({ type: 'success', title: 'Friend removed' });
        } catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
      },
    },
  ]);

  return (
    <div className="person-row">
      <Avatar user={f} size={48} status={f.status} />
      <div className="p-main" style={{ cursor: 'pointer' }} onClick={() => openProfileSheet(f)}>
        <div className="p-name">{f.displayName} <span className="p-id">{f.publicId}</span></div>
        <div className="p-sub">{online ? statusLabel(f.status) : lastSeenLabel(f.lastSeenAt)}</div>
      </div>
      <div className="p-actions">
        <button className="icon-btn" aria-label={`Message ${f.displayName}`} title="Message" onClick={() => onOpenChat(f)}><Icon name="chat" /></button>
        <button className="icon-btn" aria-label={`Call ${f.displayName}`} title="Voice call" disabled={!online}
          style={online ? undefined : { opacity: 0.4 }} onClick={() => online && call(false)}><Icon name="phone" /></button>
        <button className="icon-btn" aria-label="More options" onClick={more}><Icon name="moreV" /></button>
      </div>
    </div>
  );
}

function RequestsView({ requests }) {
  const { incoming, outgoing } = requests;
  if (!incoming.length && !outgoing.length) {
    return (
      <div className="empty-state">
        <div className="empty-icon"><Icon name="bell" /></div>
        <h3>No pending requests</h3>
        <p>Friend requests you send or receive will appear here.</p>
      </div>
    );
  }
  return (
    <>
      {incoming.length > 0 && (
        <div className="card">
          <h3>Incoming requests</h3>
          <div className="card-sub">People who want to connect with you</div>
          {incoming.map((req) => <IncomingRow key={req.id} req={req} />)}
        </div>
      )}
      {outgoing.length > 0 && (
        <div className="card">
          <h3>Sent requests</h3>
          <div className="card-sub">Waiting for a response</div>
          {outgoing.map((req) => <OutgoingRow key={req.id} req={req} />)}
        </div>
      )}
    </>
  );
}

function IncomingRow({ req }) {
  const [busy, setBusy] = useState(false);
  const u = req.user;
  const accept = async () => {
    setBusy(true);
    try {
      const res = await api.acceptRequest(req.id);
      const S = useStore.getState();
      S.setFriends([...S.friends.filter((f) => f.id !== res.friend.id), res.friend]);
      S.setRequests({ ...S.requests, incoming: S.requests.incoming.filter((r) => r.id !== req.id) });
      if (res.conversationId) {
        try { const { conversation } = await api.conversation(res.conversationId); S.upsertConversation(conversation); } catch { /* noop */ }
      }
      toast({ type: 'success', title: `You're now friends with ${res.friend.displayName}!` });
    } catch (err) { setBusy(false); toast({ type: 'error', title: 'Could not accept', message: err.message }); }
  };
  const decline = async () => {
    try {
      await api.declineRequest(req.id);
      const S = useStore.getState();
      S.setRequests({ ...S.requests, incoming: S.requests.incoming.filter((r) => r.id !== req.id) });
    } catch (err) { toast({ type: 'error', title: 'Could not decline', message: err.message }); }
  };
  return (
    <div className="person-row">
      <Avatar user={u} size={48} status={u.status} />
      <div className="p-main">
        <div className="p-name">{u.displayName}</div>
        <div className="p-sub">@{u.username} · {u.publicId}</div>
      </div>
      <div className="p-actions">
        <button className={`btn btn-primary btn-sm ${busy ? 'loading' : ''}`} onClick={accept}><Icon name="check" /> Accept</button>
        <button className="icon-btn danger" aria-label="Decline" onClick={decline}><Icon name="x" /></button>
      </div>
    </div>
  );
}

function OutgoingRow({ req }) {
  const u = req.user;
  const cancel = async () => {
    try {
      await api.cancelRequest(req.id);
      const S = useStore.getState();
      S.setRequests({ ...S.requests, outgoing: S.requests.outgoing.filter((r) => r.id !== req.id) });
      toast({ type: 'info', title: 'Request cancelled' });
    } catch (err) { toast({ type: 'error', title: 'Could not cancel', message: err.message }); }
  };
  return (
    <div className="person-row">
      <Avatar user={u} size={48} status={u.status} />
      <div className="p-main">
        <div className="p-name">{u.displayName}</div>
        <div className="p-sub">@{u.username} · Pending…</div>
      </div>
      <div className="p-actions">
        <button className="btn btn-secondary btn-sm" onClick={cancel}>Cancel</button>
      </div>
    </div>
  );
}
