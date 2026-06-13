import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useStore } from '../../store.js';
import { api } from '../../lib/api.js';
import { toast } from '../../lib/toast.js';
import { confirm } from '../../components/Modal.jsx';
import { openMenu } from '../../components/Menu.jsx';
import { openProfileSheet } from '../../components/ProfileSheet.jsx';
import { emitRead, getSocket } from '../../lib/socket.js';
import { startCall } from '../../lib/call.js';
import { Icon } from '../../lib/icons.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { copyText, dayLabel, lastSeenLabel, statusLabel } from '../../lib/utils.js';
import { MessageRow, ConversationStart } from './Message.jsx';
import { Composer } from './Composer.jsx';

export default function ChatView() {
  const { id } = useParams();
  const convId = id ? Number(id) : null;
  if (!convId) return <Placeholder />;
  return <Conversation key={convId} convId={convId} />;
}

function Placeholder({ message }) {
  const navigate = useNavigate();
  return (
    <section className="main-pane chat-pane">
      <div className="chat-placeholder">
        <div className="ph-art"><Icon name="chat" /></div>
        <h2>{message || 'Your messages'}</h2>
        <p>{message ? 'Pick another conversation from the list.' : 'Select a conversation or add a friend to start a new one.'}</p>
        <button className="btn btn-secondary btn-sm" style={{ marginTop: 6 }} onClick={() => navigate('/app/friends')}>
          <Icon name="userPlus" /> Add a friend
        </button>
      </div>
    </section>
  );
}

function Conversation({ convId }) {
  const navigate = useNavigate();
  const me = useStore((s) => s.user);
  const conv = useStore((s) => s.conversations.find((c) => c.id === convId));
  const bucket = useStore((s) => s.messages[convId]);
  const typingMap = useStore((s) => s.typing[convId]);

  const [notFound, setNotFound] = useState(false);
  const [pendingReply, setPendingReply] = useState(null);
  const [showPill, setShowPill] = useState(false);

  const scrollRef = useRef(null);
  const nearBottomRef = useRef(true);
  const loadingOlderRef = useRef(false);
  const triedConvFetch = useRef(false);

  const isTyping = typingMap && Object.values(typingMap).some((ts) => Date.now() - ts < 6000);

  // Activate / deactivate this conversation.
  useEffect(() => {
    useStore.getState().setActiveConversation(convId);
    return () => useStore.getState().setActiveConversation(null);
  }, [convId]);

  // Fetch conversation if we don't have it yet.
  useEffect(() => {
    if (conv || triedConvFetch.current) return;
    triedConvFetch.current = true;
    api.conversation(convId)
      .then((res) => useStore.getState().upsertConversation(res.conversation))
      .catch(() => setNotFound(true));
  }, [conv, convId]);

  // Load messages once.
  useEffect(() => {
    if (!conv || (bucket && bucket.loaded)) return;
    api.messages(convId)
      .then((res) => useStore.getState().setBucket(convId, { list: res.messages, hasMore: res.hasMore, loaded: true }))
      .catch((err) => toast({ type: 'error', title: 'Could not load messages', message: err.message }));
  }, [conv, convId, bucket]);

  // Mark read once the conversation is available (depend on a boolean, not the
  // conv object, so clearing unread doesn't re-trigger this effect).
  const hasConv = !!conv;
  useEffect(() => { if (hasConv) emitRead(convId); }, [convId, hasConv]);

  const scrollToBottom = useCallback((smooth) => {
    const el = scrollRef.current;
    if (!el) return;
    el.classList.toggle('no-smooth', !smooth);
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
      nearBottomRef.current = true;
      setShowPill(false);
    });
  }, []);

  // Auto-scroll to bottom when new messages arrive and we're near the bottom.
  const msgCount = bucket?.list.length || 0;
  useLayoutEffect(() => {
    if (nearBottomRef.current) scrollToBottom(false);
  }, [msgCount, isTyping, scrollToBottom]);

  // Mark read when new unread arrives while viewing near bottom (depend on the
  // primitive unread count, not the conv object).
  const unread = conv?.unread || 0;
  useEffect(() => {
    if (unread > 0 && nearBottomRef.current) emitRead(convId);
  }, [convId, unread, msgCount]);

  async function maybeLoadOlder() {
    if (loadingOlderRef.current || !bucket?.hasMore || !bucket.list.length) return;
    loadingOlderRef.current = true;
    const el = scrollRef.current;
    const prevHeight = el.scrollHeight;
    try {
      const oldest = bucket.list[0].id;
      const res = await api.messages(convId, oldest);
      useStore.getState().prependMessages(convId, res.messages, res.hasMore);
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - prevHeight; });
    } catch { /* ignore */ } finally {
      loadingOlderRef.current = false;
    }
  }

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = dist < 120;
    setShowPill(!nearBottomRef.current);
    if (nearBottomRef.current && conv?.unread > 0) emitRead(convId);
    if (el.scrollTop < 60) maybeLoadOlder();
  }

  const findReply = useCallback((mid) => (bucket?.list || []).find((m) => m.id === mid) || null, [bucket]);

  const onReply = useCallback((m) => setPendingReply(m), []);
  const onCopy = useCallback((m) => { copyText(m.content); toast({ type: 'success', title: 'Copied' }); }, []);
  const onDelete = useCallback(async (m) => {
    const ok = await confirm({
      title: 'Delete message?',
      message: 'This message will be removed for everyone in the conversation.',
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    try { await api.deleteMessage(convId, m.id); }
    catch (err) { toast({ type: 'error', title: 'Could not delete', message: err.message }); }
  }, [convId]);

  function tryStartCall(video) {
    if (!conv.isFriend) { toast({ type: 'error', title: 'Not friends', message: 'You can only call your friends.' }); return; }
    if (conv.other.status === 'offline') {
      toast({ type: 'info', title: `${conv.other.displayName} is offline`, message: "They won't receive the call right now." });
      return;
    }
    startCall(conv, { video });
  }

  function openConvMenu(e) {
    openMenu(e.currentTarget, [
      {
        label: conv.muted ? 'Unmute notifications' : 'Mute notifications',
        icon: conv.muted ? 'volume' : 'volumeX',
        onClick: async () => {
          try {
            const newMuted = !conv.muted;
            await api.updateMe; // noop guard parity
            await fetch(`/api/conversations/${conv.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useStore.getState().token}` },
              body: JSON.stringify({ muted: newMuted }),
            });
            useStore.getState().patchConversation(conv.id, { muted: newMuted });
            toast({ type: 'success', title: newMuted ? 'Muted' : 'Unmuted' });
          } catch { toast({ type: 'error', title: 'Could not update' }); }
        },
      },
      { label: 'View profile', icon: 'user', onClick: () => openProfileSheet(conv.other, conv) },
      {
        label: 'Remove friend', icon: 'userX', danger: true,
        onClick: async () => {
          const ok = await confirm({
            title: `Remove ${conv.other.displayName}?`,
            message: 'You will no longer be able to message or call each other until you reconnect.',
            confirmLabel: 'Remove', danger: true,
          });
          if (!ok) return;
          try {
            await api.removeFriend(conv.other.id);
            const S = useStore.getState();
            S.setFriends(S.friends.filter((f) => f.id !== conv.other.id));
            S.patchConversation(conv.id, { isFriend: false });
            toast({ type: 'success', title: 'Friend removed' });
          } catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
        },
      },
    ]);
  }

  if (notFound) return <Placeholder message="This conversation could not be found." />;
  if (!conv) return <section className="main-pane chat-pane"><ChatSkeleton /></section>;

  const other = conv.other;
  const subClass = isTyping ? 'ch-sub typing' : (other.status && other.status !== 'offline' ? 'ch-sub online' : 'ch-sub');
  const subText = isTyping ? 'typing…' : (other.status && other.status !== 'offline' ? statusLabel(other.status) : lastSeenLabel(other.lastSeenAt));

  // Build grouped rows.
  const rows = [];
  let lastDay = null; let lastSender = null; let lastTime = 0;
  (bucket?.list || []).forEach((m) => {
    const day = new Date(m.createdAt).toDateString();
    if (day !== lastDay) { rows.push({ type: 'day', key: `d${m.createdAt}`, label: dayLabel(m.createdAt) }); lastDay = day; lastSender = null; }
    const t = new Date(m.createdAt).getTime();
    const grouped = m.senderId === lastSender && (t - lastTime) < 5 * 60 * 1000;
    rows.push({ type: 'msg', key: m.tempId || m.id, m, grouped });
    lastSender = m.senderId; lastTime = t;
  });

  return (
    <section className="main-pane chat-pane">
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
        <header className="chat-header">
          <button className="icon-btn back-btn" aria-label="Back to chats" onClick={() => navigate('/app')}><Icon name="arrowLeft" /></button>
          <div className="ch-info" role="button" tabIndex={0} onClick={() => openProfileSheet(other, conv)}
            onKeyDown={(e) => { if (e.key === 'Enter') openProfileSheet(other, conv); }}>
            <Avatar user={other} size={44} status={other.status} />
            <div className="ch-text">
              <div className="ch-name">{other.displayName}</div>
              <div className={subClass}>{subText}</div>
            </div>
          </div>
          <button className="icon-btn" aria-label="Voice call" title="Voice call" onClick={() => tryStartCall(false)}><Icon name="phone" /></button>
          <button className="icon-btn" aria-label="Video call" title="Video call" onClick={() => tryStartCall(true)}><Icon name="video" /></button>
          <button className="icon-btn" aria-label="Conversation options" title="Options" onClick={openConvMenu}><Icon name="moreV" /></button>
        </header>

        <div className="msgs-scroll" ref={scrollRef} onScroll={onScroll}>
          <div>
            {bucket?.hasMore
              ? <div className="load-more-row"><span className="spinner" style={{ color: 'var(--text-3)' }} /></div>
              : bucket?.list.length ? <ConversationStart conv={conv} /> : null}

            {rows.map((r) => r.type === 'day'
              ? <div className="day-divider" key={r.key}>{r.label}</div>
              : <MessageRow key={r.key} m={r.m} conv={conv} me={me} grouped={r.grouped}
                  onReply={onReply} onCopy={onCopy} onDelete={onDelete} findReply={findReply} />)}

            {isTyping && (
              <div className="typing-row">
                <div className="msg-avatar"><Avatar user={other} size={32} /></div>
                <div className="bubble"><span className="typing-dots"><i /><i /><i /></span></div>
              </div>
            )}
          </div>
        </div>

        {showPill && (
          <button className="scroll-pill" onClick={() => { scrollToBottom(true); emitRead(convId); }}>
            <Icon name="arrowDown" /> <span>New messages</span>
          </button>
        )}

        <Composer conv={conv} me={me} pendingReply={pendingReply}
          onClearReply={() => setPendingReply(null)} onSent={() => scrollToBottom(true)} />
      </div>
    </section>
  );
}

function ChatSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="chat-header">
        <div className="skeleton" style={{ width: 44, height: 44, borderRadius: '50%' }} />
        <div style={{ flex: 1 }}>
          <div className="skeleton" style={{ width: 140, height: 16, marginBottom: 6 }} />
          <div className="skeleton" style={{ width: 80, height: 12 }} />
        </div>
      </header>
      <div className="msgs-scroll">
        {Array.from({ length: 6 }, (_, i) => (
          <div className={`msg-row ${i % 3 === 0 ? 'mine' : ''}`} key={i} style={{ marginTop: 10 }}>
            <div className="skeleton" style={{ width: `${120 + (i * 37) % 180}px`, height: 38, borderRadius: 18 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
