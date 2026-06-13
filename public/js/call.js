/* ============================================================
   Voice & video calling over WebRTC.
   Signaling rides the existing Socket.IO connection.
   One active call at a time.
   ============================================================ */

import { el, esc, avatarHtml, formatDuration } from './utils.js';
import { I } from './icons.js';
import { store } from './store.js';
import { toast } from './toast.js';
import { playPop } from './utils.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

let socket = null;
let call = null; // active call state

/* Register signaling handlers once the socket exists. */
export function initCalls(sock) {
  socket = sock;

  socket.on('call:incoming', handleIncoming);
  socket.on('call:accepted', async ({ answer }) => {
    if (!call || call.role !== 'caller') return;
    stopRingback();
    try {
      await call.pc.setRemoteDescription(new RTCSessionDescription(answer));
      setCallState('connecting');
    } catch (err) { console.error(err); endCall('error'); }
  });
  socket.on('call:rejected', ({ reason }) => {
    if (!call) return;
    setCallStatus(reason === 'busy' ? 'Busy elsewhere' : 'Call declined');
    cleanup(1400);
  });
  socket.on('call:cancelled', () => {
    if (call && call.role === 'callee') { setCallStatus('Call cancelled'); cleanup(1000); }
  });
  socket.on('call:ended', () => {
    if (call) { setCallStatus('Call ended'); cleanup(900); }
  });
  socket.on('call:ice', async ({ candidate }) => {
    if (call?.pc && candidate) {
      try { await call.pc.addIceCandidate(new RTCIceCandidate(candidate)); }
      catch { /* candidate may arrive before remote desc; ignore */ }
    }
  });
  socket.on('call:unavailable', ({ reason }) => {
    if (!call || call.role !== 'caller') return;
    setCallStatus(reason === 'offline' ? 'User is offline' : 'Unavailable');
    cleanup(1400);
  });
}

/* ------------------------------ Outgoing ------------------------------ */

export async function startCall(conv, { video = false } = {}) {
  if (call) { toast({ type: 'info', title: 'You are already in a call' }); return; }
  if (!socket?.connected) { toast({ type: 'error', title: 'You are offline' }); return; }

  const other = conv.other;
  call = {
    role: 'caller', peer: other, conversationId: conv.id,
    video, withVideo: video, state: 'calling', pc: null,
    localStream: null, remoteStream: null, muted: false, cameraOff: false,
    startedAt: 0, timer: null,
  };

  renderCallUI();
  setCallStatus('Calling…');

  try {
    call.localStream = await getMedia(video);
  } catch {
    toast({ type: 'error', title: 'Could not access your microphone/camera', message: 'Check your browser permissions.' });
    cleanup(0);
    return;
  }
  attachLocalStream();

  const pc = createPeer();
  call.pc = pc;
  call.localStream.getTracks().forEach((t) => pc.addTrack(t, call.localStream));

  startRingback();

  try {
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: video });
    await pc.setLocalDescription(offer);
    socket.emit('call:invite', {
      toUserId: other.id,
      conversationId: conv.id,
      offer,
      video,
    }, (res) => {
      if (res?.error) {
        setCallStatus(res.error === 'offline' ? 'User is offline' : res.error === 'busy' ? 'User is busy' : 'Could not reach user');
        cleanup(1500);
      }
    });
  } catch (err) {
    console.error(err);
    endCall('error');
  }
}

/* ------------------------------ Incoming ------------------------------ */

async function handleIncoming({ fromUser, offer, video, conversationId }) {
  // Already in a call → auto-reject as busy.
  if (call) {
    socket.emit('call:reject', { toUserId: fromUser.id, reason: 'busy' });
    return;
  }

  call = {
    role: 'callee', peer: fromUser, conversationId,
    video, withVideo: video, state: 'ringing', pc: null, offer,
    localStream: null, remoteStream: null, muted: false, cameraOff: false,
    startedAt: 0, timer: null,
  };

  renderIncomingUI();
  startRingtone();
}

async function acceptCall() {
  if (!call || call.role !== 'callee') return;
  stopRingtone();
  call.state = 'connecting';
  renderCallUI();
  setCallStatus('Connecting…');

  try {
    call.localStream = await getMedia(call.video);
  } catch {
    toast({ type: 'error', title: 'Could not access mic/camera' });
    socket.emit('call:reject', { toUserId: call.peer.id, reason: 'media' });
    cleanup(0);
    return;
  }
  attachLocalStream();

  const pc = createPeer();
  call.pc = pc;
  call.localStream.getTracks().forEach((t) => pc.addTrack(t, call.localStream));

  try {
    await pc.setRemoteDescription(new RTCSessionDescription(call.offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('call:accept', { toUserId: call.peer.id, answer });
  } catch (err) {
    console.error(err);
    endCall('error');
  }
}

function declineCall() {
  if (!call) return;
  stopRingtone();
  socket.emit('call:reject', { toUserId: call.peer.id, reason: 'declined' });
  cleanup(0);
}

/* ------------------------------ Peer setup ------------------------------ */

function createPeer() {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

  pc.onicecandidate = (e) => {
    if (e.candidate) {
      socket.emit('call:ice', { toUserId: call.peer.id, candidate: e.candidate });
    }
  };

  pc.ontrack = (e) => {
    if (!call.remoteStream) call.remoteStream = new MediaStream();
    call.remoteStream.addTrack(e.track);
    attachRemoteStream();
  };

  pc.onconnectionstatechange = () => {
    if (!call) return;
    const st = pc.connectionState;
    if (st === 'connected') onConnected();
    else if (st === 'failed') { setCallStatus('Connection lost'); cleanup(1500); }
    else if (st === 'disconnected') setCallStatus('Reconnecting…');
  };

  return pc;
}

function onConnected() {
  if (call.state === 'in-call') return;
  call.state = 'in-call';
  stopRingback();
  call.startedAt = Date.now();
  setCallState('in-call');
  call.timer = setInterval(updateCallTimer, 1000);
  updateCallTimer();
  playPop('in');
}

function getMedia(video) {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
  });
}

/* ------------------------------ End / cleanup ------------------------------ */

export function endCall(reason) {
  if (!call) return;
  if (call.state === 'calling' || call.role === 'caller' && call.state !== 'in-call') {
    socket?.emit('call:cancel', { toUserId: call.peer.id });
  }
  socket?.emit('call:end', { toUserId: call.peer.id });
  setCallStatus(reason === 'error' ? 'Call failed' : 'Call ended');
  cleanup(500);
}

function cleanup(delay = 0) {
  stopRingtone();
  stopRingback();
  const c = call;
  if (!c) return;
  if (c.timer) clearInterval(c.timer);

  const finish = () => {
    c.localStream?.getTracks().forEach((t) => t.stop());
    c.remoteStream?.getTracks().forEach((t) => t.stop());
    try { c.pc?.close(); } catch { /* ignore */ }
    document.querySelector('.call-overlay')?.remove();
    document.querySelector('.incoming-call')?.remove();
    if (call === c) call = null;
  };

  if (delay) setTimeout(finish, delay);
  else finish();
}

/* ------------------------------ UI ------------------------------ */

function renderIncomingUI() {
  document.querySelector('.incoming-call')?.remove();
  const c = call;
  const node = el(`
    <div class="incoming-call" role="dialog" aria-label="Incoming call">
      <div class="ic-card">
        <div class="ic-pulse">${avatarHtml(c.peer, { size: 96 })}</div>
        <h3>${esc(c.peer.displayName)}</h3>
        <p>Incoming ${c.video ? 'video' : 'voice'} call…</p>
        <div class="ic-actions">
          <button class="ic-btn decline" data-decline aria-label="Decline">${I.x}</button>
          <button class="ic-btn accept" data-accept aria-label="Accept">${c.video ? I.camera : I.mic}</button>
        </div>
      </div>
    </div>
  `);
  node.querySelector('[data-accept]').addEventListener('click', acceptCall);
  node.querySelector('[data-decline]').addEventListener('click', declineCall);
  document.getElementById('overlay-root').appendChild(node);
}

function renderCallUI() {
  document.querySelector('.incoming-call')?.remove();
  document.querySelector('.call-overlay')?.remove();
  const c = call;

  const node = el(`
    <div class="call-overlay ${c.withVideo ? 'video-call' : 'voice-call'}" role="dialog" aria-label="Call">
      <div class="call-bg" style="--call-hue:${c.peer.avatarHue ?? 245}"></div>

      <video class="remote-video" data-remote autoplay playsinline></video>
      <audio data-remote-audio autoplay></audio>

      <div class="call-topbar">
        <div class="call-peer">
          <div class="call-peer-name">${esc(c.peer.displayName)}</div>
          <div class="call-status" data-status>Connecting…</div>
        </div>
      </div>

      <div class="call-center" data-center>
        ${avatarHtml(c.peer, { size: 96 })}
        <h2>${esc(c.peer.displayName)}</h2>
        <div class="call-status-lg" data-status-lg>Connecting…</div>
      </div>

      <video class="local-video" data-local autoplay playsinline muted></video>

      <div class="call-controls">
        <button class="call-ctrl" data-mute aria-label="Mute" title="Mute">${I.mic}</button>
        <button class="call-ctrl ${c.withVideo ? '' : 'hidden'}" data-camera aria-label="Toggle camera" title="Camera">${I.camera}</button>
        <button class="call-ctrl hangup" data-hangup aria-label="End call" title="End call">${I.x}</button>
      </div>
    </div>
  `);

  node.querySelector('[data-mute]').addEventListener('click', toggleMute);
  node.querySelector('[data-camera]').addEventListener('click', toggleCamera);
  node.querySelector('[data-hangup]').addEventListener('click', () => endCall());
  document.getElementById('overlay-root').appendChild(node);

  attachLocalStream();
  attachRemoteStream();
  setCallState(c.withVideo ? 'video' : 'voice');
}

function setCallState(state) {
  const overlay = document.querySelector('.call-overlay');
  if (!overlay) return;
  if (state === 'in-call') overlay.classList.add('connected');
}

function setCallStatus(text) {
  const a = document.querySelector('[data-status]');
  const b = document.querySelector('[data-status-lg]');
  if (a) a.textContent = text;
  if (b) b.textContent = text;
}

function updateCallTimer() {
  if (!call?.startedAt) return;
  const secs = Math.floor((Date.now() - call.startedAt) / 1000);
  setCallStatus(formatDuration(secs));
}

function attachLocalStream() {
  const v = document.querySelector('[data-local]');
  if (v && call?.localStream) {
    v.srcObject = call.localStream;
    const hasVideo = call.localStream.getVideoTracks().length > 0;
    v.style.display = hasVideo && !call.cameraOff ? 'block' : 'none';
  }
}

function attachRemoteStream() {
  if (!call?.remoteStream) return;
  const v = document.querySelector('[data-remote]');
  const a = document.querySelector('[data-remote-audio]');
  const hasVideo = call.remoteStream.getVideoTracks().length > 0;
  const overlay = document.querySelector('.call-overlay');

  if (a) a.srcObject = call.remoteStream;
  if (v) {
    v.srcObject = call.remoteStream;
    v.style.display = hasVideo ? 'block' : 'none';
  }
  if (overlay) overlay.classList.toggle('has-remote-video', hasVideo);
}

function toggleMute() {
  if (!call?.localStream) return;
  call.muted = !call.muted;
  call.localStream.getAudioTracks().forEach((t) => { t.enabled = !call.muted; });
  const btn = document.querySelector('[data-mute]');
  btn.classList.toggle('active', call.muted);
  btn.innerHTML = call.muted ? I.volumeX : I.mic;
  btn.title = call.muted ? 'Unmute' : 'Mute';
}

function toggleCamera() {
  if (!call?.localStream) return;
  const tracks = call.localStream.getVideoTracks();
  if (!tracks.length) return;
  call.cameraOff = !call.cameraOff;
  tracks.forEach((t) => { t.enabled = !call.cameraOff; });
  const btn = document.querySelector('[data-camera]');
  btn.classList.toggle('active', call.cameraOff);
  attachLocalStream();
}

/* ------------------------------ Ring sounds ------------------------------ */

let ringtoneInterval = null;
let ringbackInterval = null;
let audioCtx = null;

function ctx() {
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function beep(freq, duration, when = 0) {
  try {
    const ac = ctx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain); gain.connect(ac.destination);
    osc.frequency.value = freq;
    osc.type = 'sine';
    const t = ac.currentTime + when;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  } catch { /* audio best-effort */ }
}

function startRingtone() {
  if (!store.setting('sounds', true)) return;
  const ring = () => { beep(660, 0.4); beep(550, 0.4, 0.5); };
  ring();
  ringtoneInterval = setInterval(ring, 2000);
}
function stopRingtone() { clearInterval(ringtoneInterval); ringtoneInterval = null; }

function startRingback() {
  if (!store.setting('sounds', true)) return;
  const ring = () => beep(440, 0.8);
  ring();
  ringbackInterval = setInterval(ring, 3000);
}
function stopRingback() { clearInterval(ringbackInterval); ringbackInterval = null; }

/* End call if the user logs out or closes the tab. */
window.addEventListener('beforeunload', () => { if (call) socket?.emit('call:end', { toUserId: call.peer.id }); });
store.on('logout', () => cleanup(0));
