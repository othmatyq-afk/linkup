import { Link } from 'react-router-dom';
import { Icon } from '../lib/icons.jsx';

export function AuthSide() {
  return (
    <aside className="auth-side">
      <Link className="brand" to="/"><Icon name="logo" /> LinkUp</Link>
      <div className="auth-quote">
        <h2>Conversations that feel alive.</h2>
        <p>
          Real-time messaging, voice &amp; video calls, and a unique ID that's yours alone.
          Welcome to the new way to stay close.
        </p>
        <div className="mini-mock">
          <div className="mock-bubble in" style={{ opacity: 1, animation: 'none' }}>Hey! Just got my LinkUp ID 🎉</div>
          <div className="mock-bubble out" style={{ opacity: 1, animation: 'none' }}>Adding you right now — call in 5?</div>
          <div className="mock-bubble in" style={{ opacity: 1, animation: 'none' }}>📞 perfect</div>
        </div>
      </div>
      <p className="footer-note">© {new Date().getFullYear()} LinkUp — built for people who'd rather be talking.</p>
    </aside>
  );
}
