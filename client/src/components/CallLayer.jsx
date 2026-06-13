import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  useCallStore, acceptCall, declineCall, endCall, toggleMute, toggleCamera,
} from '../lib/call.js';
import { Avatar } from './Avatar.jsx';
import { Icon } from '../lib/icons.jsx';

export function CallLayer() {
  const call = useCallStore((s) => s.call);
  const root = document.getElementById('overlay-root');
  if (!call || !root) return null;

  if (call.state === 'ringing' && call.role === 'callee') {
    return createPortal(<IncomingCall call={call} />, root);
  }
  return createPortal(<CallOverlay call={call} />, root);
}

function IncomingCall({ call }) {
  return (
    <div className="incoming-call" role="dialog" aria-label="Incoming call">
      <div className="ic-card">
        <div className="ic-pulse"><Avatar user={call.peer} size={96} /></div>
        <h3>{call.peer.displayName}</h3>
        <p>Incoming {call.video ? 'video' : 'voice'} call…</p>
        <div className="ic-actions">
          <button className="ic-btn decline" onClick={declineCall} aria-label="Decline">
            <Icon name="phoneOff" />
          </button>
          <button className="ic-btn accept" onClick={acceptCall} aria-label="Accept">
            <Icon name={call.video ? 'video' : 'phone'} />
          </button>
        </div>
      </div>
    </div>
  );
}

function CallOverlay({ call }) {
  const localStream = useCallStore((s) => s.localStream);
  const remoteStream = useCallStore((s) => s.remoteStream);
  const localRef = useRef(null);
  const remoteRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = localStream || null;
  }, [localStream]);
  useEffect(() => {
    if (remoteRef.current) remoteRef.current.srcObject = remoteStream || null;
    if (audioRef.current) audioRef.current.srcObject = remoteStream || null;
  }, [remoteStream]);

  const hasRemoteVideo = !!remoteStream && remoteStream.getVideoTracks().length > 0;
  const localHasVideo = !!localStream && localStream.getVideoTracks().length > 0 && !call.cameraOff;
  const connected = call.state === 'in-call';

  return (
    <div
      className={`call-overlay ${call.withVideo ? 'video-call' : 'voice-call'}`
        + `${connected ? ' connected' : ''}${hasRemoteVideo ? ' has-remote-video' : ''}`}
      role="dialog"
      aria-label="Call"
    >
      <div className="call-bg" style={{ '--call-hue': call.peer.avatarHue ?? 245 }} />

      <video className="remote-video" ref={remoteRef} autoPlay playsInline
        style={{ display: hasRemoteVideo ? 'block' : 'none' }} />
      <audio ref={audioRef} autoPlay />

      <div className="call-topbar">
        <div className="call-peer">
          <div className="call-peer-name">{call.peer.displayName}</div>
          <div className="call-status">{call.status}</div>
        </div>
      </div>

      <div className="call-center">
        <Avatar user={call.peer} size={96} />
        <h2>{call.peer.displayName}</h2>
        <div className="call-status-lg">{call.status}</div>
      </div>

      <video className="local-video" ref={localRef} autoPlay playsInline muted
        style={{ display: localHasVideo ? 'block' : 'none' }} />

      <div className="call-controls">
        <button className={`call-ctrl ${call.muted ? 'active' : ''}`} onClick={toggleMute}
          title={call.muted ? 'Unmute' : 'Mute'} aria-label="Mute">
          <Icon name={call.muted ? 'micOff' : 'mic'} />
        </button>
        {call.withVideo && (
          <button className={`call-ctrl ${call.cameraOff ? 'active' : ''}`} onClick={toggleCamera}
            title="Toggle camera" aria-label="Toggle camera">
            <Icon name={call.cameraOff ? 'videoOff' : 'video'} />
          </button>
        )}
        <button className="call-ctrl hangup" onClick={() => endCall()} title="End call" aria-label="End call">
          <Icon name="phoneOff" />
        </button>
      </div>
    </div>
  );
}
