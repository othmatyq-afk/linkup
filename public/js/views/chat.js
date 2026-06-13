/* The conversation / chat pane. */

import {
  el, esc, richText, avatarHtml, timeShort, dayLabel, lastSeenLabel,
  fileSize, formatDuration, isEmojiOnly, statusLabel,
} from '../utils.js';
import { I } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';
import { confirmModal } from '../modal.js';
import { openEmojiPicker, closeEmojiPicker } from '../emoji.js';
import { sendMessage, emitTyping, emitRead } from '../realtime.js';
import { startCall } from '../call.js';
import { openLightbox } from '../components/lightbox.js';
import { VoiceRecorder } from '../components/recorder.js';

let activeConvId = null;
let pane = null;
let pendingReply = null;
let pendingAttachment = null;
let recorder = null;
let storeUnsub = [];
let nearBottom = true;
let tempIdCounter = 1;

export function teardownChat() {
  storeUnsub.forEach((fn) => fn());
  storeUnsub = [];
  closeEmojiPicker();
  if (recorder) { recorder.cancel(); recorder = null; }
  activeConvId = null;
  pane = null;
  pendingReply = null;
  pendingAttachment = null;
}

export async function renderChat(root, convId) {
  teardownChat();
  pane = root;

  if (!convId) {
    renderPlaceholder(root);
    return;
  }

  activeConvId = Number(convId);
  let conv = store.conversationById(activeConvId);

  // Loading skeleton
  root.innerHTML = chatSkeleton();

  if (!conv) {
    try {
      const res = await api.conversation(activeConvId);
      conv = res.conversation;
      store.upsertConversation(conv);
    } catch {
      root.innerHTML = '';
      renderPlaceholder(root, 'This conversation could not be found.');
      return;
    }
  }

  buildChatUI(root, conv);
  await loadMessages(conv);

  // Subscribe to updates
  storeUnsub.push(store.on('messages:updated', ({ conversationId }) => {
    if (conversationId === activeConvId) renderMessages(conv);
  }));
  storeUnsub.push(store.on('typing:updated', ({ conversationId }) => {
    if (conversationId === activeConvId) renderTypingRow(conv);
  }));
  storeUnsub.push(store.on('receipts:updated', ({ conversationId }) => {
    if (conversationId === activeConvId) renderMessages(conv);
  }));
  storeUnsub.push(store.on('presence:updated', () => updateHeaderPresence(conv)));
  storeUnsub.push(store.on('change:conversations', () => updateHeaderPresence(conv)));

  // Mark read
  emitRead(activeConvId);
}

/* ----------------------------- UI scaffold ----------------------------- */

function buildChatUI(root, conv) {
  const other = conv.other;
  root.innerHTML = '';
  const ui = el(`
    <div style="display:flex;flex-direction:column;height:100%;min-height:0">
      <header class="chat-header">
        <button class="icon-btn back-btn" data-back aria-label="Back to chats">${I.arrowLeft}</button>
        <div class="ch-info" data-profile role="button" tabindex="0">
          ${avatarHtml(other, { size: 44, status: other.status })}
          <div class="ch-text">
            <div class="ch-name">${esc(other.displayName)}</div>
            <div class="ch-sub" data-sub></div>
          </div>
        </div>
        <button class="icon-btn" data-call="voice" aria-label="Voice call" title="Voice call">${I.mic.replace('class="', 'data-x="')}</button>
        <button class="icon-btn" data-call="video" aria-label="Video call" title="Video call">${I.camera}</button>
        <button class="icon-btn" data-menu aria-label="Conversation options" title="Options">${I.moreV}</button>
      </header>

      <div class="msgs-scroll" data-scroll>
        <div data-messages></div>
      </div>

      <button class="scroll-pill" data-scroll-pill hidden>${I.arrowDown} <span data-pill-text>New messages</span></button>

      <div class="composer-wrap" data-composer-wrap></div>
    </div>
  `);
  root.appendChild(ui);

  // Use a proper mic icon for the voice-call button
  ui.querySelector('[data-call="voice"]').innerHTML = I.mic;

  ui.querySelector('[data-back]').addEventListener('click', () => {
    location.hash = '#/app';
  });

  const goProfile = () => openProfilePanel(conv);
  ui.querySelector('[data-profile]').addEventListener('click', goProfile);
  ui.querySelector('[data-profile]').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') goProfile();
  });

  ui.querySelector('[data-call="voice"]').addEventListener('click', () => tryStartCall(conv, false));
  ui.querySelector('[data-call="video"]').addEventListener('click', () => tryStartCall(conv, true));
  ui.querySelector('[data-menu]').addEventListener('click', (e) => openConvMenu(e, conv));

  // Scroll tracking
  const scroll = ui.querySelector('[data-scroll]');
  scroll.addEventListener('scroll', () => {
    const dist = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight;
    nearBottom = dist < 120;
    const pill = ui.querySelector('[data-scroll-pill]');
    pill.hidden = nearBottom;
    if (nearBottom) {
      pill.querySelector('[data-pill-text]').textContent = 'New messages';
      if (conv.unread > 0) emitRead(activeConvId);
    }
    // Load older when scrolled to top
    if (scroll.scrollTop < 60) maybeLoadOlder(conv);
  });
  ui.querySelector('[data-scroll-pill]').addEventListener('click', () => {
    scrollToBottom(true);
    emitRead(activeConvId);
  });

  buildComposer(ui.querySelector('[data-composer-wrap]'), conv);
  updateHeaderPresence(conv);
}

function tryStartCall(conv, video) {
  if (!conv.isFriend) {
    toast({ type: 'error', title: 'Not friends', message: 'You can only call your friends.' });
    return;
  }
  if (conv.other.status === 'offline') {
    toast({ type: 'info', title: `${conv.other.displayName} is offline`, message: "They won't receive the call right now." });
    return;
  }
  startCall(conv, { video });
}

function updateHeaderPresence(conv) {
  if (!pane) return;
  const sub = pane.querySelector('[data-sub]');
  if (!sub) return;
  const other = store.conversationById(conv.id)?.other || conv.other;
  conv.other = other;

  if (store.isTyping(conv.id)) {
    sub.className = 'ch-sub typing';
    sub.textContent = 'typing…';
    return;
  }
  if (other.status && other.status !== 'offline') {
    sub.className = 'ch-sub online';
    sub.textContent = statusLabel(other.status);
  } else {
    sub.className = 'ch-sub';
    sub.textContent = lastSeenLabel(other.lastSeenAt);
  }
  // refresh avatar status dot
  const av = pane.querySelector('.ch-info .avatar');
  if (av) {
    const dot = av.querySelector('.status-dot');
    if (dot) dot.className = `status-dot ${other.status === 'invisible' ? 'offline' : (other.status || 'offline')}`;
  }
}

/* ----------------------------- Messages ----------------------------- */

async function loadMessages(conv) {
  const bucket = store.messagesFor(conv.id);
  if (!bucket.loaded) {
    try {
      const res = await api.messages(conv.id);
      bucket.list = res.messages;
      bucket.hasMore = res.hasMore;
      bucket.loaded = true;
    } catch (err) {
      toast({ type: 'error', title: 'Could not load messages', message: err.message });
      return;
    }
  }
  renderMessages(conv);
  scrollToBottom(false);
}

let loadingOlder = false;
async function maybeLoadOlder(conv) {
  const bucket = store.messagesFor(conv.id);
  if (loadingOlder || !bucket.hasMore || !bucket.list.length) return;
  loadingOlder = true;
  const scroll = pane.querySelector('[data-scroll]');
  const prevHeight = scroll.scrollHeight;
  try {
    const oldest = bucket.list[0].id;
    const res = await api.messages(conv.id, oldest);
    bucket.list = [...res.messages, ...bucket.list];
    bucket.hasMore = res.hasMore;
    renderMessages(conv);
    // preserve scroll position
    scroll.scrollTop = scroll.scrollHeight - prevHeight;
  } catch { /* ignore */ } finally {
    loadingOlder = false;
  }
}

function renderMessages(conv) {
  if (!pane) return;
  const container = pane.querySelector('[data-messages]');
  if (!container) return;
  const bucket = store.messagesFor(conv.id);
  const me = store.get('user');

  const wasNearBottom = nearBottom;
  container.innerHTML = '';

  if (bucket.hasMore) {
    container.appendChild(el(`<div class="load-more-row"><span class="spinner" style="color:var(--text-3)"></span></div>`));
  } else if (bucket.list.length) {
    container.appendChild(conversationStart(conv));
  }

  let lastDay = null;
  let lastSender = null;
  let lastTime = 0;

  bucket.list.forEach((m) => {
    const day = new Date(m.createdAt).toDateString();
    if (day !== lastDay) {
      container.appendChild(el(`<div class="day-divider">${esc(dayLabel(m.createdAt))}</div>`));
      lastDay = day;
      lastSender = null;
    }
    const t = new Date(m.createdAt).getTime();
    const grouped = m.senderId === lastSender && (t - lastTime) < 5 * 60 * 1000;
    container.appendChild(messageRow(m, conv, me, grouped));
    lastSender = m.senderId;
    lastTime = t;
  });

  renderTypingRow(conv);

  if (wasNearBottom) scrollToBottom(false);
}

function conversationStart(conv) {
  const other = conv.other;
  return el(`
    <div style="text-align:center;padding:28px 20px 16px">
      ${avatarHtml(other, { size: 64 })}
      <h3 style="margin-top:12px;font-family:var(--font-body);font-size:18px">${esc(other.displayName)}</h3>
      <p style="color:var(--text-3);font-size:13.5px;margin-top:2px">@${esc(other.username)} · ${esc(other.publicId)}</p>
      ${other.bio ? `<p style="color:var(--text-2);font-size:14px;margin-top:10px;max-width:380px;margin-inline:auto">${esc(other.bio)}</p>` : ''}
      <p style="color:var(--text-3);font-size:12.5px;margin-top:14px">This is the beginning of your conversation.</p>
    </div>
  `);
}

function messageRow(m, conv, me, grouped) {
  const mine = m.senderId === me.id;
  const emojiOnly = m.type === 'text' && !m.deleted && isEmojiOnly(m.content);
  const row = el(`<div class="msg-row ${mine ? 'mine' : ''} ${grouped ? 'grouped' : ''}" data-mid="${m.id}"></div>`);

  // Avatar slot (only for the other person, last in a group)
  if (!mine) {
    const avSlot = el(`<div class="msg-avatar">${grouped ? '' : avatarHtml(conv.other, { size: 32 })}</div>`);
    row.appendChild(avSlot);
  }

  const bubble = el(`<div class="bubble ${emojiOnly ? 'emoji-only' : ''} ${m.deleted ? 'deleted' : ''}"></div>`);

  // Reply reference
  if (m.replyToId && !m.deleted) {
    const ref = findMessage(conv.id, m.replyToId);
    const refName = ref ? (ref.senderId === me.id ? 'You' : conv.other.displayName) : 'Unknown';
    const refText = ref ? previewOf(ref) : 'Original message';
    bubble.appendChild(el(`
      <span class="reply-ref">
        <span class="rr-name">${esc(refName)}</span>
        <span class="rr-text">${esc(refText)}</span>
      </span>`));
  }

  if (m.deleted) {
    bubble.appendChild(el(`<span>${I.trash.replace(/width="2"/, 'width="1.6"')} This message was deleted</span>`.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"')));
  } else if (m.type === 'text') {
    bubble.appendChild(el(`<span class="msg-text">${richText(m.content)}</span>`));
  } else if (m.type === 'image') {
    bubble.classList.add('media');
    const img = el(`<img class="msg-image" src="${esc(m.attachment.url)}" alt="${esc(m.attachment.name || 'Image')}" loading="lazy">`);
    img.addEventListener('click', () => openLightbox(m.attachment.url, m.attachment.name));
    bubble.appendChild(img);
    if (m.content) bubble.appendChild(el(`<div class="caption">${richText(m.content)}</div>`));
  } else if (m.type === 'file') {
    bubble.appendChild(fileCard(m.attachment));
  } else if (m.type === 'voice') {
    bubble.appendChild(voiceMessage(m.attachment));
  }

  // Meta (time + receipt)
  if (!m.deleted) {
    const receipt = mine ? receiptHtml(m, conv) : '';
    bubble.appendChild(el(`<span class="msg-meta">${timeShort(m.createdAt)}${m.editedAt ? ' · edited' : ''} ${receipt}</span>`));
  }

  // Hover actions
  const actions = el(`<div class="msg-actions"></div>`);
  const replyBtn = el(`<button class="icon-btn" aria-label="Reply" title="Reply">${I.reply}</button>`);
  replyBtn.addEventListener('click', () => setReply(m, conv));
  actions.appendChild(replyBtn);
  if (m.type === 'text' && !m.deleted) {
    const copyBtn = el(`<button class="icon-btn" aria-label="Copy" title="Copy">${I.copy}</button>`);
    copyBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(m.content);
      toast({ type: 'success', title: 'Copied' });
    });
    actions.appendChild(copyBtn);
  }
  if (mine && !m.deleted) {
    const delBtn = el(`<button class="icon-btn danger" aria-label="Delete" title="Delete">${I.trash}</button>`);
    delBtn.addEventListener('click', async () => {
      const ok = await confirmModal({
        title: 'Delete message?',
        message: 'This message will be removed for everyone in the conversation.',
        confirmLabel: 'Delete', danger: true,
      });
      if (!ok) return;
      try { await api.deleteMessage(conv.id, m.id); }
      catch (err) { toast({ type: 'error', title: 'Could not delete', message: err.message }); }
    });
    actions.appendChild(delBtn);
  }

  if (mine) { row.appendChild(actions); row.appendChild(bubble); }
  else { row.appendChild(bubble); row.appendChild(actions); }
  return row;
}

function receiptHtml(m, conv) {
  if (m.pending) return `<span class="msg-receipt pending">${I.clock}</span>`;
  if (m.failed) return `<span class="msg-receipt failed">${I.alert}</span>`;
  const read = (conv.theirLastReadId || 0) >= m.id;
  const delivered = (conv.theirLastDeliveredId || 0) >= m.id;
  if (read) return `<span class="msg-receipt read">${I.checkCheck}</span>`;
  if (delivered) return `<span class="msg-receipt">${I.checkCheck}</span>`;
  return `<span class="msg-receipt">${I.check}</span>`;
}

function fileCard(att) {
  const node = el(`
    <div class="file-card">
      <div class="file-icon">${I.file}</div>
      <div class="file-meta">
        <div class="file-name">${esc(att.name)}</div>
        <div class="file-size">${fileSize(att.size)}</div>
      </div>
      <a class="file-dl" href="${esc(att.url)}" download="${esc(att.name)}" aria-label="Download" title="Download">${I.download}</a>
    </div>
  `);
  return node;
}

function voiceMessage(att) {
  const node = el(`
    <div class="voice-msg">
      <button class="v-play" aria-label="Play voice message">${I.play}</button>
      <div class="v-wave" data-wave></div>
      <span class="v-time">${formatDuration(att.duration)}</span>
    </div>
  `);
  const wave = node.querySelector('[data-wave]');
  // Deterministic pseudo-waveform from url
  const bars = 28;
  let seed = (att.url || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let i = 0; i < bars; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const h = 7 + (seed / 233280) * 20;
    const bar = document.createElement('i');
    bar.style.height = `${h}px`;
    wave.appendChild(bar);
  }

  const audio = new Audio(att.url);
  const playBtn = node.querySelector('.v-play');
  const timeEl = node.querySelector('.v-time');
  let playing = false;

  playBtn.addEventListener('click', () => {
    if (playing) { audio.pause(); return; }
    document.querySelectorAll('audio').forEach((a) => a !== audio && a.pause());
    audio.play();
  });
  audio.addEventListener('play', () => { playing = true; playBtn.innerHTML = I.pause; });
  audio.addEventListener('pause', () => { playing = false; playBtn.innerHTML = I.play; });
  audio.addEventListener('ended', () => {
    playing = false; playBtn.innerHTML = I.play;
    wave.querySelectorAll('i').forEach((b) => b.classList.remove('played'));
    timeEl.textContent = formatDuration(att.duration);
  });
  audio.addEventListener('timeupdate', () => {
    const pct = audio.currentTime / (audio.duration || att.duration || 1);
    const filled = Math.floor(pct * bars);
    wave.querySelectorAll('i').forEach((b, i) => b.classList.toggle('played', i < filled));
    timeEl.textContent = formatDuration(audio.currentTime);
  });
  return node;
}

function renderTypingRow(conv) {
  if (!pane) return;
  const container = pane.querySelector('[data-messages]');
  if (!container) return;
  const existing = container.querySelector('.typing-row');
  const typing = store.isTyping(conv.id);
  if (typing && !existing) {
    const row = el(`
      <div class="typing-row">
        <div class="msg-avatar">${avatarHtml(conv.other, { size: 32 })}</div>
        <div class="bubble"><span class="typing-dots"><i></i><i></i><i></i></span></div>
      </div>`);
    container.appendChild(row);
    if (nearBottom) scrollToBottom(true);
  } else if (!typing && existing) {
    existing.remove();
  }
  updateHeaderPresence(conv);
}

/* ----------------------------- Composer ----------------------------- */

function buildComposer(wrap, conv) {
  if (!conv.isFriend) {
    wrap.innerHTML = `
      <div style="text-align:center;padding:14px;color:var(--text-3);font-size:14px">
        ${conv.other.displayName} is no longer your friend. Add them again to send messages.
      </div>`;
    return;
  }

  wrap.innerHTML = `
    <div data-reply-bar></div>
    <div data-attach-bar></div>
    <div class="composer" data-composer>
      <button class="icon-btn" data-emoji aria-label="Emoji" title="Emoji">${I.smile}</button>
      <button class="icon-btn" data-attach aria-label="Attach image" title="Photo">${I.image}</button>
      <button class="icon-btn" data-file aria-label="Attach file" title="File">${I.paperclip}</button>
      <textarea rows="1" placeholder="Message ${esc(conv.other.displayName)}…" aria-label="Message" data-input></textarea>
      <button class="send-btn" data-send aria-label="Send" disabled>${I.send}</button>
    </div>
    <input type="file" accept="image/*" hidden data-image-input>
    <input type="file" hidden data-file-input>
  `;

  const input = wrap.querySelector('[data-input]');
  const sendBtn = wrap.querySelector('[data-send]');
  const composer = wrap.querySelector('[data-composer]');

  const autosize = () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 132) + 'px';
  };

  const updateSendState = () => {
    const hasText = input.value.trim().length > 0;
    const canSend = hasText || pendingAttachment;
    sendBtn.disabled = !canSend;
    // Switch to mic when empty
    if (!hasText && !pendingAttachment) {
      sendBtn.innerHTML = I.mic;
      sendBtn.dataset.mode = 'voice';
      sendBtn.disabled = false;
      sendBtn.setAttribute('aria-label', 'Record voice message');
    } else {
      sendBtn.innerHTML = I.send;
      sendBtn.dataset.mode = 'send';
      sendBtn.setAttribute('aria-label', 'Send');
    }
  };

  let typingTimer = null;
  let lastTypingEmit = 0;
  input.addEventListener('input', () => {
    autosize();
    updateSendState();
    const now = Date.now();
    if (now - lastTypingEmit > 2500) {
      emitTyping(activeConvId, true);
      lastTypingEmit = now;
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { emitTyping(activeConvId, false); lastTypingEmit = 0; }, 3000);
  });

  input.addEventListener('keydown', (e) => {
    // With "press Enter to send" on (default): Enter sends, Shift+Enter = newline.
    // With it off: Enter = newline, Ctrl/Cmd+Enter sends.
    const enterToSend = store.setting('enterToSend', true);
    if (e.key === 'Enter') {
      if (enterToSend && !e.shiftKey) { e.preventDefault(); doSend(); }
      else if (!enterToSend && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSend(); }
    }
  });

  function doSend() {
    const text = input.value.trim();
    if (!text && !pendingAttachment) return;
    clearTimeout(typingTimer);
    emitTyping(activeConvId, false);
    lastTypingEmit = 0;
    sendComposerMessage(conv, text);
    input.value = '';
    autosize();
    updateSendState();
  }

  sendBtn.addEventListener('click', () => {
    if (sendBtn.dataset.mode === 'voice') startVoiceRecording(wrap, conv);
    else doSend();
  });

  // Emoji
  wrap.querySelector('[data-emoji]').addEventListener('click', (e) => {
    e.stopPropagation();
    if (document.querySelector('.emoji-pop')) { closeEmojiPicker(); return; }
    openEmojiPicker(pane, (emoji) => {
      const start = input.selectionStart ?? input.value.length;
      input.value = input.value.slice(0, start) + emoji + input.value.slice(input.selectionEnd ?? start);
      input.focus();
      input.selectionStart = input.selectionEnd = start + emoji.length;
      autosize();
      updateSendState();
    });
  });

  // Attachments
  const imageInput = wrap.querySelector('[data-image-input]');
  const fileInput = wrap.querySelector('[data-file-input]');
  wrap.querySelector('[data-attach]').addEventListener('click', () => imageInput.click());
  wrap.querySelector('[data-file]').addEventListener('click', () => fileInput.click());
  imageInput.addEventListener('change', () => handleFile(imageInput.files[0], 'image', wrap, conv, updateSendState));
  fileInput.addEventListener('change', () => handleFile(fileInput.files[0], 'file', wrap, conv, updateSendState));

  // Paste image
  input.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((it) => it.type.startsWith('image/'));
    if (item) {
      const file = item.getAsFile();
      if (file) { handleFile(file, 'image', wrap, conv, updateSendState); }
    }
  });

  // Drag & drop
  composer.addEventListener('dragover', (e) => { e.preventDefault(); composer.style.borderColor = 'var(--brand-1)'; });
  composer.addEventListener('dragleave', () => { composer.style.borderColor = ''; });
  composer.addEventListener('drop', (e) => {
    e.preventDefault();
    composer.style.borderColor = '';
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file, file.type.startsWith('image/') ? 'image' : 'file', wrap, conv, updateSendState);
  });

  updateSendState();
  // Auto-focus on desktop
  if (window.innerWidth > 900) setTimeout(() => input.focus(), 50);
}

async function handleFile(file, kind, wrap, conv, updateSendState) {
  if (!file) return;
  const maxBytes = 15 * 1024 * 1024;
  if (file.size > maxBytes) {
    toast({ type: 'error', title: 'File too large', message: 'Maximum size is 15 MB.' });
    return;
  }
  pendingAttachment = { kind, file, name: file.name, size: file.size, mime: file.type, uploading: true, progress: 0 };
  renderAttachBar(wrap, conv, updateSendState);

  try {
    const res = await api.upload(file, kind, (p) => {
      if (pendingAttachment) {
        pendingAttachment.progress = p;
        const bar = wrap.querySelector('.ab-progress i');
        if (bar) bar.style.width = `${Math.round(p * 100)}%`;
      }
    });
    if (!pendingAttachment) return; // cancelled
    pendingAttachment = { ...pendingAttachment, ...res.attachment, uploading: false };
    renderAttachBar(wrap, conv, updateSendState);
    updateSendState();
  } catch (err) {
    pendingAttachment = null;
    renderAttachBar(wrap, conv, updateSendState);
    toast({ type: 'error', title: 'Upload failed', message: err.message });
  }
}

function renderAttachBar(wrap, conv, updateSendState) {
  const bar = wrap.querySelector('[data-attach-bar]');
  if (!pendingAttachment) { bar.innerHTML = ''; return; }
  const a = pendingAttachment;
  const thumb = a.kind === 'image'
    ? `<img class="ab-thumb" src="${a.url || URL.createObjectURL(a.file)}" alt="">`
    : `<div class="ab-icon">${I.file}</div>`;
  bar.innerHTML = `
    <div class="attach-bar">
      ${thumb}
      <div class="ab-meta">
        <div class="ab-name">${esc(a.name)}</div>
        <div class="ab-size">${a.uploading ? 'Uploading…' : fileSize(a.size)}</div>
        ${a.uploading ? `<div class="ab-progress"><i style="width:${Math.round(a.progress * 100)}%"></i></div>` : ''}
      </div>
      <button class="icon-btn small" data-remove aria-label="Remove attachment">${I.x}</button>
    </div>`;
  bar.querySelector('[data-remove]').addEventListener('click', () => {
    pendingAttachment = null;
    renderAttachBar(wrap, conv, updateSendState);
    updateSendState();
  });
}

function setReply(m, conv) {
  const me = store.get('user');
  pendingReply = m;
  const wrap = pane.querySelector('[data-composer-wrap]');
  const bar = wrap.querySelector('[data-reply-bar]');
  bar.innerHTML = `
    <div class="reply-bar">
      ${I.reply}
      <div class="rb-body">
        <div class="rb-name">${m.senderId === me.id ? 'You' : esc(conv.other.displayName)}</div>
        <div class="rb-text">${esc(previewOf(m))}</div>
      </div>
      <button class="icon-btn small" data-cancel-reply aria-label="Cancel reply">${I.x}</button>
    </div>`;
  bar.querySelector('[data-cancel-reply]').addEventListener('click', () => clearReply());
  wrap.querySelector('[data-input]')?.focus();
}

function clearReply() {
  pendingReply = null;
  const bar = pane?.querySelector('[data-reply-bar]');
  if (bar) bar.innerHTML = '';
}

async function sendComposerMessage(conv, text, attachment) {
  const att = attachment || (pendingAttachment && !pendingAttachment.uploading ? pendingAttachment : null);
  if (!text && !att) {
    if (pendingAttachment?.uploading) toast({ type: 'info', title: 'Still uploading…', message: 'Hang on a moment.' });
    return;
  }

  const type = att ? att.kind : 'text';
  const tempId = `t${tempIdCounter++}`;
  const me = store.get('user');

  // Optimistic message
  const optimistic = {
    id: Number.MAX_SAFE_INTEGER - tempIdCounter,
    tempId,
    conversationId: conv.id,
    senderId: me.id,
    type,
    content: text || '',
    attachment: att ? { url: att.url, name: att.name, size: att.size, mime: att.mime, duration: att.duration } : null,
    replyToId: pendingReply?.id || null,
    createdAt: new Date().toISOString(),
    pending: true,
  };
  store.addMessage(conv.id, optimistic);
  conv.lastMessage = optimistic;
  conv.lastMessageAt = optimistic.createdAt;
  store.sortConversations();
  scrollToBottom(true);

  const payload = {
    conversationId: conv.id,
    type,
    content: text || '',
    tempId,
    replyToId: pendingReply?.id || null,
  };
  if (att) payload.attachment = { url: att.url, name: att.name, size: att.size, mime: att.mime, duration: att.duration };

  clearReply();
  pendingAttachment = null;
  const wrap = pane?.querySelector('[data-composer-wrap]');
  if (wrap) renderAttachBar(wrap, conv, () => {});

  try {
    await sendMessage(payload);
    // server echoes message:new with tempId → replaces optimistic
  } catch (err) {
    const bucket = store.messagesFor(conv.id);
    const idx = bucket.list.findIndex((x) => x.tempId === tempId);
    if (idx >= 0) { bucket.list[idx].pending = false; bucket.list[idx].failed = true; }
    store.emit('messages:updated', { conversationId: conv.id });
    toast({ type: 'error', title: 'Message not sent', message: err.message });
  }
}

/* ----------------------------- Voice recording ----------------------------- */

async function startVoiceRecording(wrap, conv) {
  const composer = wrap.querySelector('[data-composer]');
  recorder = new VoiceRecorder();
  let ok = false;
  try { ok = await recorder.start(); }
  catch { ok = false; }
  if (!ok) {
    toast({ type: 'error', title: 'Microphone unavailable', message: 'Allow mic access to record voice messages.' });
    recorder = null;
    return;
  }

  const original = composer.innerHTML;
  composer.innerHTML = `
    <button class="icon-btn danger" data-cancel-rec aria-label="Cancel recording">${I.trash}</button>
    <div class="recording-bar">
      <span class="rec-dot"></span>
      <span class="rec-time" data-rec-time>0:00</span>
      <span class="rec-hint">Recording… tap send when done</span>
    </div>
    <button class="send-btn recording" data-stop-rec aria-label="Send voice message">${I.send}</button>
  `;

  const timeEl = composer.querySelector('[data-rec-time]');
  const timer = setInterval(() => {
    timeEl.textContent = formatDuration(recorder.elapsed());
    if (recorder.elapsed() >= 300) finish(); // 5 min cap
  }, 200);

  const restore = () => {
    clearInterval(timer);
    composer.innerHTML = original;
    buildComposer(wrap, conv); // rewire
  };

  async function finish() {
    clearInterval(timer);
    const result = await recorder.stop();
    recorder = null;
    restore();
    if (!result || result.duration < 1) {
      toast({ type: 'info', title: 'Recording too short' });
      return;
    }
    // Upload then send
    const file = new File([result.blob], `voice-${Date.now()}.webm`, { type: result.blob.type });
    try {
      const res = await api.upload(file, 'voice');
      await sendComposerMessage(conv, '', {
        kind: 'voice', ...res.attachment, duration: Math.round(result.duration),
      });
    } catch (err) {
      toast({ type: 'error', title: 'Could not send voice message', message: err.message });
    }
  }

  composer.querySelector('[data-cancel-rec]').addEventListener('click', () => {
    recorder?.cancel();
    recorder = null;
    restore();
  });
  composer.querySelector('[data-stop-rec]').addEventListener('click', finish);
}

/* ----------------------------- Helpers ----------------------------- */

function previewOf(m) {
  if (m.deleted) return 'Deleted message';
  if (m.type === 'image') return '📷 Photo';
  if (m.type === 'file') return `📎 ${m.attachment?.name || 'File'}`;
  if (m.type === 'voice') return '🎤 Voice message';
  return m.content;
}

function findMessage(convId, id) {
  return store.messagesFor(convId).list.find((m) => m.id === id) || null;
}

function scrollToBottom(smooth) {
  const scroll = pane?.querySelector('[data-scroll]');
  if (!scroll) return;
  scroll.classList.toggle('no-smooth', !smooth);
  requestAnimationFrame(() => {
    scroll.scrollTop = scroll.scrollHeight;
    nearBottom = true;
    const pill = pane?.querySelector('[data-scroll-pill]');
    if (pill) pill.hidden = true;
  });
}

function chatSkeleton() {
  const rows = Array.from({ length: 6 }, (_, i) => `
    <div class="msg-row ${i % 3 === 0 ? 'mine' : ''}" style="margin-top:10px">
      <div class="skeleton" style="width:${120 + (i * 37) % 180}px;height:38px;border-radius:18px"></div>
    </div>`).join('');
  return `
    <div style="display:flex;flex-direction:column;height:100%">
      <header class="chat-header">
        <div class="skeleton" style="width:44px;height:44px;border-radius:50%"></div>
        <div style="flex:1"><div class="skeleton" style="width:140px;height:16px;margin-bottom:6px"></div><div class="skeleton" style="width:80px;height:12px"></div></div>
      </header>
      <div class="msgs-scroll">${rows}</div>
    </div>`;
}

function renderPlaceholder(root, message) {
  root.innerHTML = `
    <div class="chat-placeholder">
      <div class="ph-art">${I.chat}</div>
      <h2>${message ? esc(message) : 'Your messages'}</h2>
      <p>${message ? 'Pick another conversation from the list.' : 'Select a conversation or add a friend to start a new one.'}</p>
      <button class="btn btn-secondary btn-sm" onclick="location.hash='#/app/friends'" style="margin-top:6px">${I.userPlus} Add a friend</button>
    </div>`;
}

/* Profile slide-over for the chat partner */
async function openProfilePanel(conv) {
  const { openProfileSheet } = await import('../components/profile-sheet.js');
  openProfileSheet(conv.other, conv);
}

function openConvMenu(e, conv) {
  e.stopPropagation();
  import('../components/menu.js').then(({ openMenu }) => {
    openMenu(e.currentTarget, [
      {
        label: conv.muted ? 'Unmute notifications' : 'Mute notifications',
        icon: conv.muted ? I.volume : I.volumeX,
        onClick: async () => {
          try {
            await api.markRead; // noop guard
            const newMuted = !conv.muted;
            await fetch(`/api/conversations/${conv.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${store.get('token')}` },
              body: JSON.stringify({ muted: newMuted }),
            });
            conv.muted = newMuted;
            store.emit('change:conversations', store.get('conversations'));
            toast({ type: 'success', title: newMuted ? 'Muted' : 'Unmuted' });
          } catch { toast({ type: 'error', title: 'Could not update' }); }
        },
      },
      {
        label: 'View profile', icon: I.user,
        onClick: () => openProfilePanel(conv),
      },
      {
        label: 'Remove friend', icon: I.userX, danger: true,
        onClick: async () => {
          const ok = await confirmModal({
            title: `Remove ${conv.other.displayName}?`,
            message: 'You will no longer be able to message or call each other until you reconnect.',
            confirmLabel: 'Remove', danger: true,
          });
          if (!ok) return;
          try {
            await api.removeFriend(conv.other.id);
            store.set('friends', store.get('friends').filter((f) => f.id !== conv.other.id));
            conv.isFriend = false;
            toast({ type: 'success', title: 'Friend removed' });
            buildComposer(pane.querySelector('[data-composer-wrap]'), conv);
          } catch (err) { toast({ type: 'error', title: 'Could not remove', message: err.message }); }
        },
      },
    ]);
  });
}
