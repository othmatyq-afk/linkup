/* Voice & video calling over WebRTC. Signaling rides the Socket.IO connection.
   The pure WebRTC/media logic lives here; React components subscribe to
   useCallStore to render the incoming-call dialog and in-call overlay. */

import { create } from 'zustand';
import { useStore } from '../store.js';
import { toast } from './toast.js';
import { playPop } from './utils.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  // To traverse strict NATs in production, add a TURN server here:
  // { urls: 'turn:your.turn.server:3478', username: '...', credential: '...' },
];

/* Renderable call state for the UI. */
export const useCallStore = create((set) => ({
  call: null, // { role, peer, conversationId, video, withVideo, state, status, muted, cameraOff }
  localStream: null,
  remoteStream: null,
  setCall: (call) => set({ call }),
  patchCall: (patch) => set((s) => ({ call: s.call ? { ...s.call, ...patch } : s.call })),
  setLocalStream: (localStream) => set({ localStream }),
  setRemoteStream: (remoteStream) => set({ remoteStream }),
}));

let socket = null;
let rtc = null; // { pc, peerId, offer, localStream, remoteStream, timer, startedAt }

const cs = () => useCallStore.getState();
const setStatus = (status) => cs().patchCall({ status });
const setState = (state) => cs().patchCall({ state });

/* Register signaling handlers once the socket exists. */
export function initCalls(sock) {
  socket = sock;

  socket.on('call:incoming', handleIncoming);
  socket.on('call:accepted', async ({ answer }) => {
    if (!rtc || cs().call?.role !== 'caller') return;
    stopRingback();
    try {
      await rtc.pc.setRemoteDescription(new RTCSessionDescription(answer));
      setStatus('Connecting…');
    } catch (err) { console.error(err); endCall('error'); }
  });
  socket.on('call:rejected', ({ reason }) => {
    if (!rtc) return;
    setStatus(reason === 'busy' ? 'Busy elsewhere' : 'Call declined');
    cleanup(1400);
  });
  socket.on('call:cancelled', () => {
    if (rtc && cs().call?.role === 'callee') { setStatus('Call cancelled'); cleanup(1000); }
  });
  socket.on('call:ended', () => {
    if (rtc) { setStatus('Call ended'); cleanup(900); }
  });
  socket.on('call:ice', async ({ candidate }) => {
    if (rtc?.pc && candidate) {
      try { await rtc.pc.addIceCandidate(new RTCIceCandidate(candidate)); }
      catch { /* candidate may arrive before remote desc; ignore */ }
    }
  });
  socket.on('call:unavailable', ({ reason }) => {
    if (!rtc || cs().call?.role !== 'caller') return;
    setStatus(reason === 'offline' ? 'User is offline' : 'Unavailable');
    cleanup(1400);
  });
}

/* ------------------------------ Outgoing ------------------------------ */

export async function startCall(conv, { video = false } = {}) {
  if (rtc) { toast({ type: 'info', title: 'You are already in a call' }); return; }
  if (!socket?.connected) { toast({ type: 'error', title: 'You are offline' }); return; }

  const other = conv.other;
  rtc = { pc: null, peerId: other.id, localStream: null, remoteStream: null, timer: null, startedAt: 0 };
  cs().setCall({
    role: 'caller', peer: other, conversationId: conv.id,
    video, withVideo: video, state: 'calling', status: 'Calling…', muted: false, cameraOff: false,
  });

  try {
    rtc.localStream = await getMedia(video);
    cs().setLocalStream(rtc.localStream);
  } catch {
    toast({ type: 'error', title: 'Could not access your microphone/camera', message: 'Check your browser permissions.' });
    cleanup(0);
    return;
  }

  const pc = createPeer();
  rtc.pc = pc;
  rtc.localStream.getTracks().forEach((t) => pc.addTrack(t, rtc.localStream));
  startRingback();

  try {
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: video });
    await pc.setLocalDescription(offer);
    socket.emit('call:invite', { toUserId: other.id, conversationId: conv.id, offer, video }, (res) => {
      if (res?.error) {
        setStatus(res.error === 'offline' ? 'User is offline' : res.error === 'busy' ? 'User is busy' : 'Could not reach user');
        cleanup(1500);
      }
    });
  } catch (err) { console.error(err); endCall('error'); }
}

/* ------------------------------ Incoming ------------------------------ */

function handleIncoming({ fromUser, offer, video, conversationId }) {
  if (rtc) { socket.emit('call:reject', { toUserId: fromUser.id, reason: 'busy' }); return; }
  rtc = { pc: null, peerId: fromUser.id, offer, localStream: null, remoteStream: null, timer: null, startedAt: 0 };
  cs().setCall({
    role: 'callee', peer: fromUser, conversationId,
    video, withVideo: video, state: 'ringing', status: `Incoming ${video ? 'video' : 'voice'} call…`,
    muted: false, cameraOff: false,
  });
  startRingtone();
}

export async function acceptCall() {
  const call = cs().call;
  if (!rtc || call?.role !== 'callee') return;
  stopRingtone();
  setState('connecting');
  setStatus('Connecting…');

  try {
    rtc.localStream = await getMedia(call.video);
    cs().setLocalStream(rtc.localStream);
  } catch {
    toast({ type: 'error', title: 'Could not access mic/camera' });
    socket.emit('call:reject', { toUserId: rtc.peerId, reason: 'media' });
    cleanup(0);
    return;
  }

  const pc = createPeer();
  rtc.pc = pc;
  rtc.localStream.getTracks().forEach((t) => pc.addTrack(t, rtc.localStream));

  try {
    await pc.setRemoteDescription(new RTCSessionDescription(rtc.offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('call:accept', { toUserId: rtc.peerId, answer });
  } catch (err) { console.error(err); endCall('error'); }
}

export function declineCall() {
  if (!rtc) return;
  stopRingtone();
  socket.emit('call:reject', { toUserId: rtc.peerId, reason: 'declined' });
  cleanup(0);
}

/* ------------------------------ Peer setup ------------------------------ */

function createPeer() {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  pc.onicecandidate = (e) => {
    if (e.candidate) socket.emit('call:ice', { toUserId: rtc.peerId, candidate: e.candidate });
  };
  pc.ontrack = (e) => {
    if (!rtc.remoteStream) rtc.remoteStream = new MediaStream();
    rtc.remoteStream.addTrack(e.track);
    cs().setRemoteStream(rtc.remoteStream);
  };
  pc.onconnectionstatechange = () => {
    if (!rtc) return;
    const st = pc.connectionState;
    if (st === 'connected') onConnected();
    else if (st === 'failed') { setStatus('Connection lost'); cleanup(1500); }
    else if (st === 'disconnected') setStatus('Reconnecting…');
  };
  return pc;
}

function onConnected() {
  const call = cs().call;
  if (!call || call.state === 'in-call') return;
  stopRingback();
  rtc.startedAt = Date.now();
  setState('in-call');
  updateTimer();
  rtc.timer = setInterval(updateTimer, 1000);
  playPop('in');
}

function updateTimer() {
  if (!rtc?.startedAt) return;
  const secs = Math.floor((Date.now() - rtc.startedAt) / 1000);
  setStatus(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
}

function getMedia(video) {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
  });
}

/* ------------------------------ Controls ------------------------------ */

export function toggleMute() {
  if (!rtc?.localStream) return;
  const call = cs().call;
  const muted = !call.muted;
  rtc.localStream.getAudioTracks().forEach((t) => { t.enabled = !muted; });
  cs().patchCall({ muted });
}

export function toggleCamera() {
  if (!rtc?.localStream) return;
  const tracks = rtc.localStream.getVideoTracks();
  if (!tracks.length) return;
  const call = cs().call;
  const cameraOff = !call.cameraOff;
  tracks.forEach((t) => { t.enabled = !cameraOff; });
  cs().patchCall({ cameraOff });
}

/* ------------------------------ End / cleanup ------------------------------ */

export function endCall(reason) {
  if (!rtc) return;
  const call = cs().call;
  if (call?.state === 'calling' || (call?.role === 'caller' && call?.state !== 'in-call')) {
    socket?.emit('call:cancel', { toUserId: rtc.peerId });
  }
  socket?.emit('call:end', { toUserId: rtc.peerId });
  setStatus(reason === 'error' ? 'Call failed' : 'Call ended');
  cleanup(500);
}

function cleanup(delay = 0) {
  stopRingtone();
  stopRingback();
  const r = rtc;
  if (!r) return;
  if (r.timer) clearInterval(r.timer);
  const finish = () => {
    r.localStream?.getTracks().forEach((t) => t.stop());
    r.remoteStream?.getTracks().forEach((t) => t.stop());
    try { r.pc?.close(); } catch { /* ignore */ }
    if (rtc === r) rtc = null;
    cs().setLocalStream(null);
    cs().setRemoteStream(null);
    cs().setCall(null);
  };
  if (delay) setTimeout(finish, delay);
  else finish();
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
  if (!useStore.getState().setting('sounds', true)) return;
  const ring = () => { beep(660, 0.4); beep(550, 0.4, 0.5); };
  ring();
  ringtoneInterval = setInterval(ring, 2000);
}
function stopRingtone() { clearInterval(ringtoneInterval); ringtoneInterval = null; }

function startRingback() {
  if (!useStore.getState().setting('sounds', true)) return;
  const ring = () => beep(440, 0.8);
  ring();
  ringbackInterval = setInterval(ring, 3000);
}
function stopRingback() { clearInterval(ringbackInterval); ringbackInterval = null; }

/* End call if the user closes the tab. */
window.addEventListener('beforeunload', () => { if (rtc) socket?.emit('call:end', { toUserId: rtc.peerId }); });

export function hangupOnLogout() { cleanup(0); }
