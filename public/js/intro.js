/* ============================================================
   Cinematic brand intro — plays once per session before the
   landing page reveals its "Try now" CTAs.
   GSAP timeline with a graceful CSS/no-motion fallback.
   ============================================================ */

import { I } from './icons.js';

const SEEN_KEY = 'linkup_intro_seen';

export function shouldPlayIntro() {
  if (sessionStorage.getItem(SEEN_KEY)) return false;
  return true;
}

export function markIntroSeen() {
  sessionStorage.setItem(SEEN_KEY, '1');
}

/** Returns a promise that resolves when the intro finishes (or is skipped). */
export function playIntro(host) {
  return new Promise((resolve) => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || document.documentElement.getAttribute('data-reduce-motion') === 'true';

    const overlay = document.createElement('div');
    overlay.className = 'intro-overlay';
    overlay.innerHTML = `
      <div class="intro-bg"></div>
      <div class="intro-grid"></div>
      <button class="intro-skip" aria-label="Skip intro">Skip ${I.arrowRight}</button>

      <div class="intro-stage">
        <div class="intro-logo">${I.logo}</div>
        <h1 class="intro-wordmark">LinkUp</h1>
        <div class="intro-words" aria-hidden="true">
          <span class="intro-word">Message.</span>
          <span class="intro-word">Call.</span>
          <span class="intro-word">Connect.</span>
        </div>
        <p class="intro-tag">Stay close to the people who matter.</p>
      </div>
    `;
    host.appendChild(overlay);
    markIntroSeen();

    let finished = false;
    let tl = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      tl?.kill();
      overlay.classList.add('intro-out');
      setTimeout(() => { overlay.remove(); resolve(); }, 520);
      cleanup();
    };

    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish(); };
    const cleanup = () => {
      document.removeEventListener('keydown', onKey);
    };
    overlay.querySelector('.intro-skip').addEventListener('click', finish);
    document.addEventListener('keydown', onKey);

    // Reduced motion: brief static brand, then out.
    if (reduceMotion || !window.gsap) {
      overlay.classList.add('intro-static');
      setTimeout(finish, reduceMotion ? 900 : 1500);
      return;
    }

    const gsap = window.gsap;
    const logo = overlay.querySelector('.intro-logo');
    const wordmark = overlay.querySelector('.intro-wordmark');
    const words = overlay.querySelectorAll('.intro-word');
    const tag = overlay.querySelector('.intro-tag');
    const grid = overlay.querySelector('.intro-grid');
    const skip = overlay.querySelector('.intro-skip');

    gsap.set([logo, wordmark, tag], { opacity: 0 });
    gsap.set(words, { opacity: 0, y: 18 });
    gsap.set(skip, { opacity: 0 });

    tl = gsap.timeline({ onComplete: finish, defaults: { ease: 'power3.out' } });

    tl.to(skip, { opacity: 1, duration: 0.4 }, 0.2)
      .fromTo(grid, { opacity: 0 }, { opacity: 1, duration: 1.2 }, 0)
      // Logo burst
      .fromTo(logo,
        { scale: 0.4, rotate: -25, opacity: 0 },
        { scale: 1, rotate: 0, opacity: 1, duration: 0.9, ease: 'back.out(1.7)' }, 0.25)
      // Wordmark
      .fromTo(wordmark,
        { opacity: 0, y: 26, letterSpacing: '0.4em' },
        { opacity: 1, y: 0, letterSpacing: '-0.02em', duration: 0.8 }, '-=0.35')
      // Cycling words
      .to(words[0], { opacity: 1, y: 0, duration: 0.34 }, '-=0.1')
      .to(words[0], { opacity: 0, y: -14, duration: 0.3 }, '+=0.42')
      .to(words[1], { opacity: 1, y: 0, duration: 0.34 }, '-=0.16')
      .to(words[1], { opacity: 0, y: -14, duration: 0.3 }, '+=0.42')
      .to(words[2], { opacity: 1, y: 0, duration: 0.34 }, '-=0.16')
      .to(words[2], { opacity: 0, y: -14, duration: 0.3 }, '+=0.42')
      // Tagline
      .to(tag, { opacity: 1, y: 0, duration: 0.6 }, '-=0.1')
      // Hold, then zoom-out reveal
      .to('.intro-stage', { scale: 1.08, duration: 0.7, ease: 'power2.in' }, '+=0.5')
      .to(overlay, { opacity: 0, duration: 0.01 }, '>');
  });
}
