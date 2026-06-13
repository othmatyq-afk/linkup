/* Landing page for visitors. */

import { el } from '../utils.js';
import { I } from '../icons.js';

export function renderLanding(root) {
  root.innerHTML = '';
  const page = el(`
    <div class="landing">
      <div class="landing-bg"></div>
      <div class="landing-inner">

        <nav class="landing-nav">
          <a class="brand" href="#/">${I.logo} LinkUp</a>
          <div class="nav-actions">
            <a class="btn btn-ghost" href="#/login">Sign in</a>
            <a class="btn btn-primary" href="#/register">Get started</a>
          </div>
        </nav>

        <header class="hero">
          <span class="chip brand">${I.sparkles} Real-time messaging, reimagined</span>
          <h1>Stay close to the <span class="grad">people who matter</span></h1>
          <p class="hero-sub">
            LinkUp is the fastest way to talk to your friends. One unique ID, instant
            connections, and conversations that feel alive.
          </p>
          <div class="hero-ctas">
            <a class="btn btn-primary btn-lg" href="#/register">Create your free account</a>
            <a class="btn btn-secondary btn-lg" href="#how">See how it works</a>
          </div>

          <div class="hero-mock" aria-hidden="true">
            <div class="mock-head">
              <span class="avatar av-40" style="--av-grad:linear-gradient(135deg,hsl(160 70% 50%),hsl(200 70% 45%))"><span class="initials">MK</span><span class="status-dot online"></span></span>
              <div>
                <div class="mock-name">Maya K.</div>
                <div class="mock-status">Online</div>
              </div>
            </div>
            <div class="mock-msgs">
              <div class="mock-bubble in" style="animation-delay:.5s">hey!! did you see the launch? 🚀</div>
              <div class="mock-bubble out" style="animation-delay:1.1s">just did — it looks incredible</div>
              <div class="mock-bubble out" style="animation-delay:1.7s">sending you the recap now 📎</div>
              <div class="mock-typing" style="animation-delay:2.4s"><span class="typing-dots"><i></i><i></i><i></i></span></div>
            </div>
          </div>

          <div class="stats-strip">
            <div class="stat"><div class="stat-num">&lt;50ms</div><div class="stat-label">Message delivery</div></div>
            <div class="stat"><div class="stat-num">99.99%</div><div class="stat-label">Uptime target</div></div>
            <div class="stat"><div class="stat-num">E2E</div><div class="stat-label">Privacy-first design</div></div>
            <div class="stat"><div class="stat-num">Free</div><div class="stat-label">Forever, for everyone</div></div>
          </div>
        </header>

        <section class="section" id="features">
          <div class="section-head reveal">
            <h2>Everything a conversation needs</h2>
            <p>Built for speed, designed for delight. No clutter, no noise — just you and your people.</p>
          </div>
          <div class="features-grid">
            <div class="feature-card reveal">
              <div class="f-icon">${I.zap}</div>
              <h3>Instant delivery</h3>
              <p>Messages arrive in real time with delivery and read receipts, typing indicators, and live presence.</p>
            </div>
            <div class="feature-card reveal">
              <div class="f-icon">${I.shield}</div>
              <h3>Your ID, your circle</h3>
              <p>No phone numbers, no contact scraping. Share your unique LinkUp ID only with people you choose.</p>
            </div>
            <div class="feature-card reveal">
              <div class="f-icon">${I.image}</div>
              <h3>Rich media sharing</h3>
              <p>Photos, files and voice messages — drag, drop, record and send without breaking the flow.</p>
            </div>
            <div class="feature-card reveal">
              <div class="f-icon">${I.smile}</div>
              <h3>Express yourself</h3>
              <p>A full emoji picker, jumbo emoji, replies and presence statuses that show how you really feel.</p>
            </div>
            <div class="feature-card reveal">
              <div class="f-icon">${I.search}</div>
              <h3>Find anything</h3>
              <p>Search across every conversation and message instantly. Your history, always at hand.</p>
            </div>
            <div class="feature-card reveal">
              <div class="f-icon">${I.monitor}</div>
              <h3>Every screen, one feel</h3>
              <p>A seamless experience on desktop and mobile, with dark and light themes that follow your system.</p>
            </div>
          </div>
        </section>

        <section class="section" id="how">
          <div class="section-head reveal">
            <h2>Up and running in a minute</h2>
            <p>Three steps between you and your first conversation.</p>
          </div>
          <div class="steps">
            <div class="step-card reveal">
              <div class="step-num">1</div>
              <h3>Create your account</h3>
              <p>Sign up with just an email. Pick a name, an avatar, and you're in.</p>
            </div>
            <div class="step-card reveal">
              <div class="step-num">2</div>
              <h3>Share your LinkUp ID</h3>
              <p>Every account gets a unique, shareable ID. Send it to a friend — that's the whole setup.</p>
              <span class="mono-id">LU-7K3F-9Q2X</span>
            </div>
            <div class="step-card reveal">
              <div class="step-num">3</div>
              <h3>Start talking</h3>
              <p>Accept the connection and chat instantly — text, photos, files and voice.</p>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="cta-banner reveal">
            <h2>Your people are waiting</h2>
            <p>Join LinkUp today — it takes less time than reading this sentence twice.</p>
            <a class="btn btn-primary btn-lg" href="#/register">Get your LinkUp ID</a>
          </div>
        </section>

        <footer class="landing-footer">
          <a class="brand" href="#/" style="font-size:16px">${I.logo} LinkUp</a>
          <span>Made for people who'd rather be talking. © ${new Date().getFullYear()} LinkUp</span>
        </footer>
      </div>
    </div>
  `);
  root.appendChild(page);

  // Smooth-scroll for the in-page anchor
  page.querySelector('a[href="#how"]')?.addEventListener('click', (e) => {
    e.preventDefault();
    page.querySelector('#how')?.scrollIntoView({ behavior: 'smooth' });
  });

  // Scroll reveal
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    }
  }, { threshold: 0.12 });
  page.querySelectorAll('.reveal').forEach((node) => observer.observe(node));
}
