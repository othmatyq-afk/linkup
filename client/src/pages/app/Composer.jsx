import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../lib/icons.jsx';
import { api } from '../../lib/api.js';
import { useStore } from '../../store.js';
import { toast } from '../../lib/toast.js';
import { sendMessage, emitTyping } from '../../lib/socket.js';
import { fileSize, formatDuration } from '../../lib/utils.js';
import { EmojiPicker } from '../../components/EmojiPicker.jsx';
import { VoiceRecorder } from '../../lib/recorder.js';

let tempIdCounter = 1;

function previewOf(m) {
  if (m.deleted) return 'Deleted message';
  if (m.type === 'image') return '📷 Photo';
  if (m.type === 'file') return `📎 ${m.attachment?.name || 'File'}`;
  if (m.type === 'voice') return '🎤 Voice message';
  return m.content;
}

export function Composer({ conv, me, pendingReply, onClearReply, onSent }) {
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recTime, setRecTime] = useState('0:00');

  const inputRef = useRef(null);
  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const recorderRef = useRef(null);
  const recTimerRef = useRef(null);
  const typingRef = useRef({ last: 0, timer: null });
  const attachmentRef = useRef(null);
  attachmentRef.current = attachment;

  useEffect(() => {
    if (window.innerWidth > 900) setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const autosize = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  };

  const hasText = text.trim().length > 0;
  const canSend = hasText || (attachment && !attachment.uploading);
  const mode = hasText || attachment ? 'send' : 'voice';

  function onType(e) {
    setText(e.target.value);
    requestAnimationFrame(autosize);
    const now = Date.now();
    const t = typingRef.current;
    if (now - t.last > 2500) { emitTyping(conv.id, true); t.last = now; }
    clearTimeout(t.timer);
    t.timer = setTimeout(() => { emitTyping(conv.id, false); t.last = 0; }, 3000);
  }

  function onKeyDown(e) {
    const enterToSend = useStore.getState().setting('enterToSend', true);
    if (e.key === 'Enter') {
      if (enterToSend && !e.shiftKey) { e.preventDefault(); doSend(); }
      else if (!enterToSend && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSend(); }
    }
  }

  async function doSend() {
    const body = text.trim();
    const att = attachmentRef.current && !attachmentRef.current.uploading ? attachmentRef.current : null;
    if (!body && !att) {
      if (attachmentRef.current?.uploading) toast({ type: 'info', title: 'Still uploading…', message: 'Hang on a moment.' });
      return;
    }
    clearTimeout(typingRef.current.timer);
    emitTyping(conv.id, false);
    typingRef.current.last = 0;

    const replyToId = pendingReply?.id || null;
    setText('');
    setAttachment(null);
    onClearReply?.();
    requestAnimationFrame(autosize);

    await sendComposerMessage(conv, me, body, att, replyToId, onSent);
  }

  async function handleFile(file, kind) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast({ type: 'error', title: 'File too large', message: 'Maximum size is 15 MB.' });
      return;
    }
    const pending = { kind, file, name: file.name, size: file.size, mime: file.type, uploading: true, progress: 0, preview: kind === 'image' ? URL.createObjectURL(file) : null };
    setAttachment(pending);
    try {
      const res = await api.upload(file, kind, (p) => {
        setAttachment((a) => (a ? { ...a, progress: p } : a));
      });
      setAttachment((a) => (a ? { ...a, ...res.attachment, uploading: false } : a));
    } catch (err) {
      setAttachment(null);
      toast({ type: 'error', title: 'Upload failed', message: err.message });
    }
  }

  function insertEmoji(emoji) {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? start;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      autosize();
      if (el) { el.focus(); el.selectionStart = el.selectionEnd = start + emoji.length; }
    });
  }

  /* ----- voice recording ----- */
  async function startRecording() {
    const recorder = new VoiceRecorder();
    let ok = false;
    try { ok = await recorder.start(); } catch { ok = false; }
    if (!ok) {
      toast({ type: 'error', title: 'Microphone unavailable', message: 'Allow mic access to record voice messages.' });
      return;
    }
    recorderRef.current = recorder;
    setRecording(true);
    setRecTime('0:00');
    recTimerRef.current = setInterval(() => {
      setRecTime(formatDuration(recorder.elapsed()));
      if (recorder.elapsed() >= 300) finishRecording();
    }, 200);
  }

  async function finishRecording() {
    clearInterval(recTimerRef.current);
    const recorder = recorderRef.current;
    recorderRef.current = null;
    setRecording(false);
    if (!recorder) return;
    const result = await recorder.stop();
    if (!result || result.duration < 1) { toast({ type: 'info', title: 'Recording too short' }); return; }
    const file = new File([result.blob], `voice-${Date.now()}.webm`, { type: result.blob.type });
    try {
      const res = await api.upload(file, 'voice');
      await sendComposerMessage(conv, me, '', { kind: 'voice', ...res.attachment, duration: Math.round(result.duration) }, null, onSent);
    } catch (err) {
      toast({ type: 'error', title: 'Could not send voice message', message: err.message });
    }
  }

  function cancelRecording() {
    clearInterval(recTimerRef.current);
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecording(false);
  }

  useEffect(() => () => { clearInterval(recTimerRef.current); recorderRef.current?.cancel(); }, []);

  if (!conv.isFriend) {
    return (
      <div className="composer-wrap">
        <div style={{ textAlign: 'center', padding: 14, color: 'var(--text-3)', fontSize: 14 }}>
          {conv.other.displayName} is no longer your friend. Add them again to send messages.
        </div>
      </div>
    );
  }

  return (
    <div className="composer-wrap">
      {pendingReply && (
        <div className="reply-bar">
          <Icon name="reply" />
          <div className="rb-body">
            <div className="rb-name">{pendingReply.senderId === me.id ? 'You' : conv.other.displayName}</div>
            <div className="rb-text">{previewOf(pendingReply)}</div>
          </div>
          <button className="icon-btn small" aria-label="Cancel reply" onClick={onClearReply}><Icon name="x" /></button>
        </div>
      )}

      {attachment && (
        <div className="attach-bar">
          {attachment.kind === 'image'
            ? <img className="ab-thumb" src={attachment.url || attachment.preview} alt="" />
            : <div className="ab-icon"><Icon name="file" /></div>}
          <div className="ab-meta">
            <div className="ab-name">{attachment.name}</div>
            <div className="ab-size">{attachment.uploading ? 'Uploading…' : fileSize(attachment.size)}</div>
            {attachment.uploading && <div className="ab-progress"><i style={{ width: `${Math.round(attachment.progress * 100)}%` }} /></div>}
          </div>
          <button className="icon-btn small" aria-label="Remove attachment" onClick={() => setAttachment(null)}><Icon name="x" /></button>
        </div>
      )}

      {emojiOpen && <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} />}

      {recording ? (
        <div className="composer">
          <button className="icon-btn danger" aria-label="Cancel recording" onClick={cancelRecording}><Icon name="trash" /></button>
          <div className="recording-bar">
            <span className="rec-dot" />
            <span className="rec-time">{recTime}</span>
            <span className="rec-hint">Recording… tap send when done</span>
          </div>
          <button className="send-btn recording" aria-label="Send voice message" onClick={finishRecording}><Icon name="send" /></button>
        </div>
      ) : (
        <div className="composer"
          onDragOver={(e) => { e.preventDefault(); }}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer?.files?.[0];
            if (file) handleFile(file, file.type.startsWith('image/') ? 'image' : 'file');
          }}>
          <button className="icon-btn" aria-label="Emoji" title="Emoji"
            onClick={(e) => { e.stopPropagation(); setEmojiOpen((v) => !v); }}><Icon name="smile" /></button>
          <button className="icon-btn" aria-label="Attach image" title="Photo" onClick={() => imageInputRef.current?.click()}><Icon name="image" /></button>
          <button className="icon-btn" aria-label="Attach file" title="File" onClick={() => fileInputRef.current?.click()}><Icon name="paperclip" /></button>
          <textarea ref={inputRef} rows={1} placeholder={`Message ${conv.other.displayName}…`} aria-label="Message"
            value={text} onChange={onType} onKeyDown={onKeyDown}
            onPaste={(e) => {
              const item = [...(e.clipboardData?.items || [])].find((it) => it.type.startsWith('image/'));
              const file = item?.getAsFile();
              if (file) handleFile(file, 'image');
            }} />
          <button className={`send-btn ${mode === 'voice' ? 'voice' : ''}`} aria-label={mode === 'voice' ? 'Record voice message' : 'Send'}
            disabled={mode === 'send' && !canSend}
            onClick={() => (mode === 'voice' ? startRecording() : doSend())}>
            <Icon name={mode === 'voice' ? 'mic' : 'send'} />
          </button>
          <input ref={imageInputRef} type="file" accept="image/*" hidden onChange={(e) => handleFile(e.target.files[0], 'image')} />
          <input ref={fileInputRef} type="file" hidden onChange={(e) => handleFile(e.target.files[0], 'file')} />
        </div>
      )}
    </div>
  );
}

async function sendComposerMessage(conv, me, text, att, replyToId, onSent) {
  if (!text && !att) return;
  const type = att ? att.kind : 'text';
  const tempId = `t${tempIdCounter++}`;
  const S = useStore.getState();

  const optimistic = {
    id: Number.MAX_SAFE_INTEGER - tempIdCounter,
    tempId,
    conversationId: conv.id,
    senderId: me.id,
    type,
    content: text || '',
    attachment: att ? { url: att.url, name: att.name, size: att.size, mime: att.mime, duration: att.duration } : null,
    replyToId: replyToId || null,
    createdAt: new Date().toISOString(),
    pending: true,
  };
  S.addMessage(conv.id, optimistic);
  S.patchConversation(conv.id, { lastMessage: optimistic, lastMessageAt: optimistic.createdAt });
  onSent?.();

  const payload = { conversationId: conv.id, type, content: text || '', tempId, replyToId: replyToId || null };
  if (att) payload.attachment = { url: att.url, name: att.name, size: att.size, mime: att.mime, duration: att.duration };

  try {
    await sendMessage(payload);
  } catch (err) {
    const bucket = S.messagesFor(conv.id);
    const updated = bucket.list.map((x) => (x.tempId === tempId ? { ...x, pending: false, failed: true } : x));
    S.setBucket(conv.id, { ...bucket, list: updated });
    toast({ type: 'error', title: 'Message not sent', message: err.message });
  }
}
