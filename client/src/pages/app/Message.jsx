import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../lib/icons.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { RichText } from '../../components/RichText.jsx';
import { openLightbox } from '../../components/Lightbox.jsx';
import { timeShort, fileSize, formatDuration, isEmojiOnly } from '../../lib/utils.js';

function previewOf(m) {
  if (m.deleted) return 'Deleted message';
  if (m.type === 'image') return '📷 Photo';
  if (m.type === 'file') return `📎 ${m.attachment?.name || 'File'}`;
  if (m.type === 'voice') return '🎤 Voice message';
  return m.content;
}

function Receipt({ m, conv }) {
  if (m.pending) return <span className="msg-receipt pending"><Icon name="clock" /></span>;
  if (m.failed) return <span className="msg-receipt failed"><Icon name="alert" /></span>;
  const read = (conv.theirLastReadId || 0) >= m.id;
  const delivered = (conv.theirLastDeliveredId || 0) >= m.id;
  if (read) return <span className="msg-receipt read"><Icon name="checkCheck" /></span>;
  if (delivered) return <span className="msg-receipt"><Icon name="checkCheck" /></span>;
  return <span className="msg-receipt"><Icon name="check" /></span>;
}

function FileCard({ att }) {
  return (
    <div className="file-card">
      <div className="file-icon"><Icon name="file" /></div>
      <div className="file-meta">
        <div className="file-name">{att.name}</div>
        <div className="file-size">{fileSize(att.size)}</div>
      </div>
      <a className="file-dl" href={att.url} download={att.name} aria-label="Download" title="Download"><Icon name="download" /></a>
    </div>
  );
}

function VoiceMessage({ att }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [filled, setFilled] = useState(0);
  const [label, setLabel] = useState(formatDuration(att.duration));
  const bars = 28;

  const heights = useMemo(() => {
    let seed = (att.url || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    return Array.from({ length: bars }, () => {
      seed = (seed * 9301 + 49297) % 233280;
      return 7 + (seed / 233280) * 20;
    });
  }, [att.url]);

  useEffect(() => {
    const audio = new Audio(att.url);
    audioRef.current = audio;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => { setPlaying(false); setFilled(0); setLabel(formatDuration(att.duration)); };
    const onTime = () => {
      const pct = audio.currentTime / (audio.duration || att.duration || 1);
      setFilled(Math.floor(pct * bars));
      setLabel(formatDuration(audio.currentTime));
    };
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('timeupdate', onTime);
    return () => { audio.pause(); audio.src = ''; };
  }, [att.url, att.duration]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) { audio.pause(); return; }
    document.querySelectorAll('audio').forEach((a) => a !== audio && a.pause());
    audio.play();
  };

  return (
    <div className="voice-msg">
      <button className="v-play" onClick={toggle} aria-label="Play voice message">
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <div className="v-wave">
        {heights.map((h, i) => <i key={i} className={i < filled ? 'played' : ''} style={{ height: `${h}px` }} />)}
      </div>
      <span className="v-time">{label}</span>
    </div>
  );
}

export function ConversationStart({ conv }) {
  const other = conv.other;
  return (
    <div style={{ textAlign: 'center', padding: '28px 20px 16px' }}>
      <Avatar user={other} size={64} />
      <h3 style={{ marginTop: 12, fontFamily: 'var(--font-body)', fontSize: 18 }}>{other.displayName}</h3>
      <p style={{ color: 'var(--text-3)', fontSize: 13.5, marginTop: 2 }}>@{other.username} · {other.publicId}</p>
      {other.bio && <p style={{ color: 'var(--text-2)', fontSize: 14, marginTop: 10, maxWidth: 380, marginInline: 'auto' }}>{other.bio}</p>}
      <p style={{ color: 'var(--text-3)', fontSize: 12.5, marginTop: 14 }}>This is the beginning of your conversation.</p>
    </div>
  );
}

export function MessageRow({ m, conv, me, grouped, onReply, onCopy, onDelete, findReply }) {
  const mine = m.senderId === me.id;
  const emojiOnly = m.type === 'text' && !m.deleted && isEmojiOnly(m.content);

  const ref = m.replyToId && !m.deleted ? findReply(m.replyToId) : null;
  const refName = m.replyToId ? (ref ? (ref.senderId === me.id ? 'You' : conv.other.displayName) : 'Unknown') : null;

  const actions = (
    <div className="msg-actions">
      <button className="icon-btn" aria-label="Reply" title="Reply" onClick={() => onReply(m)}><Icon name="reply" /></button>
      {m.type === 'text' && !m.deleted && (
        <button className="icon-btn" aria-label="Copy" title="Copy" onClick={() => onCopy(m)}><Icon name="copy" /></button>
      )}
      {mine && !m.deleted && (
        <button className="icon-btn danger" aria-label="Delete" title="Delete" onClick={() => onDelete(m)}><Icon name="trash" /></button>
      )}
    </div>
  );

  const isImage = m.type === 'image' && !m.deleted;
  const bubble = (
    <div className={`bubble ${emojiOnly ? 'emoji-only' : ''} ${m.deleted ? 'deleted' : ''} ${isImage ? 'media' : ''}`}>
      {m.replyToId && !m.deleted && (
        <span className="reply-ref">
          <span className="rr-name">{refName}</span>
          <span className="rr-text">{ref ? previewOf(ref) : 'Original message'}</span>
        </span>
      )}
      {m.deleted ? (
        <span><Icon name="trash" /> This message was deleted</span>
      ) : m.type === 'text' ? (
        <span className="msg-text"><RichText text={m.content} /></span>
      ) : m.type === 'image' ? (
        <>
          <img className="msg-image" src={m.attachment.url} alt={m.attachment.name || 'Image'} loading="lazy"
            onClick={() => openLightbox(m.attachment.url, m.attachment.name)} />
          {m.content && <div className="caption"><RichText text={m.content} /></div>}
        </>
      ) : m.type === 'file' ? (
        <FileCard att={m.attachment} />
      ) : m.type === 'voice' ? (
        <VoiceMessage att={m.attachment} />
      ) : null}

      {!m.deleted && (
        <span className="msg-meta">
          {timeShort(m.createdAt)}{m.editedAt ? ' · edited' : ''} {mine && <Receipt m={m} conv={conv} />}
        </span>
      )}
    </div>
  );

  return (
    <div className={`msg-row ${mine ? 'mine' : ''} ${grouped ? 'grouped' : ''}`} data-mid={m.id}>
      {!mine && <div className="msg-avatar">{!grouped && <Avatar user={conv.other} size={32} />}</div>}
      {mine ? <>{actions}{bubble}</> : <>{bubble}{actions}</>}
    </div>
  );
}
