import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../lib/icons.jsx';
import { playIntro, shouldPlayIntro } from '../lib/intro.js';

const FEATURES = [
  ['zap', 'Instant delivery', 'Messages arrive in real time with delivery and read receipts, typing indicators, and live presence.'],
  ['shield', 'Your ID, your circle', 'No phone numbers, no contact scraping. Share your unique LinkUp ID only with people you choose.'],
  ['image', 'Rich media sharing', 'Photos, files and voice messages — drag, drop, record and send without breaking the flow.'],
  ['smile', 'Express yourself', 'A full emoji picker, jumbo emoji, replies and presence statuses that show how you really feel.'],
  ['search', 'Find anything', 'Search across every conversation and message instantly. Your history, always at hand.'],
  ['monitor', 'Every screen, one feel', 'A seamless experience on desktop and mobile, with dark and light themes that follow your system.'],
];

export default function Landing() {
  const pageRef = useRef(null);

  useEffect(() => {
    if (shouldPlayIntro()) {
      const host = document.getElementById('overlay-root');
      if (host) playIntro(host);
    }
  }, []);

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      }
    }, { threshold: 0.12 });
    page.querySelectorAll('.reveal').forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, []);

  const scrollToHow = (e) => {
    e.preventDefault();
    pageRef.current?.querySelector('#how')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="landing" ref={pageRef}>
      <div className="landing-bg" />
      <div className="landing-inner">
        <nav className="landing-nav">
          <Link className="brand" to="/"><Icon name="logo" /> LinkUp</Link>
          <div className="nav-actions">
            <Link className="btn btn-ghost" to="/login">Sign in</Link>
            <Link className="btn btn-primary" to="/register">Get started</Link>
          </div>
        </nav>

        <header className="hero">
          <span className="chip brand"><Icon name="sparkles" /> Real-time messaging, reimagined</span>
          <h1>Stay close to the <span className="grad">people who matter</span></h1>
          <p className="hero-sub">
            LinkUp is the fastest way to talk to your friends. One unique ID, instant
            connections, and conversations that feel alive.
          </p>
          <div className="hero-ctas">
            <Link className="btn btn-primary btn-lg" to="/register">Create your free account</Link>
            <a className="btn btn-secondary btn-lg" href="#how" onClick={scrollToHow}>See how it works</a>
          </div>

          <div className="hero-mock" aria-hidden="true">
            <div className="mock-head">
              <span className="avatar av-40" style={{ '--av-grad': 'linear-gradient(135deg,hsl(160 70% 50%),hsl(200 70% 45%))' }}>
                <span className="initials">MK</span><span className="status-dot online" />
              </span>
              <div>
                <div className="mock-name">Maya K.</div>
                <div className="mock-status">Online</div>
              </div>
            </div>
            <div className="mock-msgs">
              <div className="mock-bubble in" style={{ animationDelay: '.5s' }}>hey!! did you see the launch? 🚀</div>
              <div className="mock-bubble out" style={{ animationDelay: '1.1s' }}>just did — it looks incredible</div>
              <div className="mock-bubble out" style={{ animationDelay: '1.7s' }}>sending you the recap now 📎</div>
              <div className="mock-typing" style={{ animationDelay: '2.4s' }}>
                <span className="typing-dots"><i /><i /><i /></span>
              </div>
            </div>
          </div>

          <div className="stats-strip">
            <div className="stat"><div className="stat-num">&lt;50ms</div><div className="stat-label">Message delivery</div></div>
            <div className="stat"><div className="stat-num">99.99%</div><div className="stat-label">Uptime target</div></div>
            <div className="stat"><div className="stat-num">E2E</div><div className="stat-label">Privacy-first design</div></div>
            <div className="stat"><div className="stat-num">Free</div><div className="stat-label">Forever, for everyone</div></div>
          </div>
        </header>

        <section className="section" id="features">
          <div className="section-head reveal">
            <h2>Everything a conversation needs</h2>
            <p>Built for speed, designed for delight. No clutter, no noise — just you and your people.</p>
          </div>
          <div className="features-grid">
            {FEATURES.map(([icon, title, body]) => (
              <div className="feature-card reveal" key={title}>
                <div className="f-icon"><Icon name={icon} /></div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" id="how">
          <div className="section-head reveal">
            <h2>Up and running in a minute</h2>
            <p>Three steps between you and your first conversation.</p>
          </div>
          <div className="steps">
            <div className="step-card reveal">
              <div className="step-num">1</div>
              <h3>Create your account</h3>
              <p>Sign up with just an email. Pick a name, an avatar, and you're in.</p>
            </div>
            <div className="step-card reveal">
              <div className="step-num">2</div>
              <h3>Share your LinkUp ID</h3>
              <p>Every account gets a unique, shareable ID. Send it to a friend — that's the whole setup.</p>
              <span className="mono-id">LU-7K3F-9Q2X</span>
            </div>
            <div className="step-card reveal">
              <div className="step-num">3</div>
              <h3>Start talking</h3>
              <p>Accept the connection and chat instantly — text, photos, files and voice.</p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="cta-banner reveal">
            <h2>Your people are waiting</h2>
            <p>Join LinkUp today — it takes less time than reading this sentence twice.</p>
            <Link className="btn btn-primary btn-lg" to="/register">Get your LinkUp ID</Link>
          </div>
        </section>

        <footer className="landing-footer">
          <Link className="brand" to="/" style={{ fontSize: 16 }}><Icon name="logo" /> LinkUp</Link>
          <span>Made for people who'd rather be talking. © {new Date().getFullYear()} LinkUp</span>
        </footer>
      </div>
    </div>
  );
}
