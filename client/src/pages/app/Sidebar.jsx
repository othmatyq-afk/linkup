import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store.js';
import { api } from '../../lib/api.js';
import { toast } from '../../lib/toast.js';
import { Icon } from '../../lib/icons.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { listTime, debounce } from '../../lib/utils.js';

function Highlight({ text, q }) {
  if (!q) return <>{text}</>;
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = String(text).split(new RegExp(`(${safe})`, 'ig'));
  return <>{parts.map((p, i) => (p.toLowerCase() === q.toLowerCase() ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>))}</>;
}

function MessagePreview({ conv, typing }) {
  const user = useStore((s) => s.user);
  if (typing) return <span className="typing-label">typing…</span>;
  const m = conv.lastMessage;
  if (!m) return <span style={{ color: 'var(--text-3)' }}>Say hi 👋</span>;
  const mine = m.senderId === user?.id;
  let body;
  if (m.deleted) body = <em>Message deleted</em>;
  else if (m.type === 'image') body = <><Icon name="image" /> Photo</>;
  else if (m.type === 'file') body = <><Icon name="file" /> {m.attachment?.name || 'File'}</>;
  else if (m.type === 'voice') body = <><Icon name="mic" /> Voice message</>;
  else body = m.content;
  return <>{mine ? 'You: ' : ''}{body}</>;
}

function Receipt({ conv }) {
  const user = useStore((s) => s.user);
  const m = conv.lastMessage;
  if (!m || m.senderId !== user?.id || m.type === 'system') return null;
  const read = (conv.theirLastReadId || 0) >= m.id;
  const delivered = (conv.theirLastDeliveredId || 0) >= m.id;
  if (read) return <span className="conv-receipt read"><Icon name="checkCheck" /></span>;
  if (delivered) return <span className="conv-receipt"><Icon name="checkCheck" /></span>;
  return <span className="conv-receipt"><Icon name="check" /></span>;
}

function ConversationItem({ conv, active }) {
  const navigate = useNavigate();
  const typingMap = useStore((s) => s.typing[conv.id]);
  const isTyping = typingMap && Object.values(typingMap).some((ts) => Date.now() - ts < 6000);
  const unread = !conv.muted && conv.unread > 0;
  return (
    <button className={`conv-item ${active ? 'active' : ''} ${unread ? 'unread' : ''}`}
      onClick={() => navigate(`/app/chat/${conv.id}`)}>
      <Avatar user={conv.other} size={48} status={conv.other.status} />
      <div className="conv-main">
        <div className="conv-top">
          <span className="conv-name">{conv.other.displayName}</span>
          <span className="conv-time">{conv.lastMessage ? listTime(conv.lastMessageAt) : ''}</span>
        </div>
        <div className="conv-bottom">
          <span className="conv-preview"><MessagePreview conv={conv} typing={isTyping} /></span>
          {unread
            ? <span className="badge">{conv.unread > 99 ? '99+' : conv.unread}</span>
            : (conv.muted ? <span className="conv-receipt" style={{ opacity: 0.5 }}><Icon name="volumeX" /></span> : <Receipt conv={conv} />)}
        </div>
      </div>
    </button>
  );
}

export function Sidebar() {
  const navigate = useNavigate();
  const conversations = useStore((s) => s.conversations);
  const activeId = useStore((s) => s.activeConversationId);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null); // { friends, messages } | null

  const runSearch = useMemo(() => debounce(async (q) => {
    if (q.length < 2) { setResults(null); return; }
    try { setResults(await api.search(q)); } catch { /* ignore */ }
  }, 220), []);

  useEffect(() => () => runSearch.cancel?.(), [runSearch]);

  const onSearch = (e) => {
    const v = e.target.value;
    setQuery(v);
    runSearch(v.trim());
  };
  const clearSearch = () => { setQuery(''); setResults(null); };

  const visibleConvs = conversations.filter((c) => !c.archived && c.other);
  const searching = query.trim().length >= 2 && results;

  async function openFriendChat(friendId) {
    try {
      const { conversation } = await api.openConversation(friendId);
      useStore.getState().upsertConversation(conversation);
      navigate(`/app/chat/${conversation.id}`);
    } catch (err) {
      toast({ type: 'error', title: 'Could not open chat', message: err.message });
    }
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <div className="sh-row">
          <h1>Chats</h1>
          <button className="icon-btn" onClick={() => navigate('/app/friends')} aria-label="New chat" title="Start a chat">
            <Icon name="plus" />
          </button>
        </div>
        <div className={`search-box ${query ? 'has-value' : ''}`}>
          <Icon name="search" className="lead" />
          <input className="input" type="search" placeholder="Search messages and friends"
            aria-label="Search" value={query} onChange={onSearch} />
          <button className="clear-btn" onClick={clearSearch} aria-label="Clear search"><Icon name="x" /></button>
        </div>
      </div>

      <div className="conv-list">
        {searching ? (
          <SearchResults results={results} q={query.trim()} onOpenFriend={openFriendChat} navigate={navigate} />
        ) : visibleConvs.length === 0 ? (
          <div className="empty-state" style={{ paddingTop: 60 }}>
            <div className="empty-icon"><Icon name="chat" /></div>
            <h3>No conversations yet</h3>
            <p>Add a friend with their LinkUp ID, then start chatting.</p>
            <button className="btn btn-primary btn-sm" style={{ marginTop: 8 }} onClick={() => navigate('/app/friends')}>
              <Icon name="userPlus" /> Add a friend
            </button>
          </div>
        ) : (
          visibleConvs.map((conv) => (
            <ConversationItem key={conv.id} conv={conv} active={conv.id === activeId} />
          ))
        )}
      </div>
    </aside>
  );
}

function SearchResults({ results, q, onOpenFriend, navigate }) {
  const conversations = useStore((s) => s.conversations);
  const hasFriends = results.friends.length > 0;
  const hasMsgs = results.messages.length > 0;

  if (!hasFriends && !hasMsgs) {
    return (
      <div className="empty-state" style={{ paddingTop: 50 }}>
        <div className="empty-icon"><Icon name="search" /></div>
        <h3>No results</h3>
        <p>Nothing matches "{q}". Try a different search.</p>
      </div>
    );
  }
  return (
    <>
      {hasFriends && <div className="conv-section-label">Friends</div>}
      {results.friends.map((f) => (
        <button key={f.id} className="conv-item" onClick={() => onOpenFriend(f.id)}>
          <Avatar user={f} size={44} status={f.status} />
          <div className="conv-main">
            <div className="conv-name">{f.displayName}</div>
            <div className="conv-preview">@{f.username}</div>
          </div>
        </button>
      ))}
      {hasMsgs && <div className="conv-section-label">Messages</div>}
      {results.messages.map((m) => {
        const conv = conversations.find((c) => c.id === m.conversationId);
        return (
          <button key={m.id} className="sr-msg-item" onClick={() => navigate(`/app/chat/${m.conversationId}`)}>
            <div className="sr-body">
              <div className="sr-top">
                <span>{conv?.other?.displayName || m.senderName}</span>
                <span>{listTime(m.createdAt)}</span>
              </div>
              <div className="sr-snippet"><Highlight text={m.content} q={q} /></div>
            </div>
          </button>
        );
      })}
    </>
  );
}
