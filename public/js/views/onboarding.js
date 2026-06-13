/* New-user onboarding: welcome → profile → your ID → done. */

import { el, esc, avatarHtml, copyText } from '../utils.js';
import { I } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { toast } from '../toast.js';

export function renderOnboarding(root, navigate) {
  const user = store.get('user');
  if (!user) return navigate('#/login');

  let step = 0;
  let hue = user.avatarHue ?? 245;
  let displayName = user.displayName;
  let bio = user.bio || '';
  let avatarFile = null;
  let avatarPreview = user.avatar || null;

  root.innerHTML = '';
  const wrap = el(`<div class="onboarding"><div class="ob-card"></div></div>`);
  const card = wrap.querySelector('.ob-card');
  root.appendChild(wrap);

  const steps = ['welcome', 'profile', 'id', 'ready'];

  function progress() {
    return `<div class="ob-progress">${steps
      .map((_, i) => `<i class="${i < step ? 'done' : i === step ? 'active' : ''}"></i>`)
      .join('')}</div>`;
  }

  function previewUser() {
    return { displayName, avatar: avatarPreview, avatarHue: hue };
  }

  function render() {
    card.innerHTML = progress();
    const body = el(`<div class="ob-step"></div>`);
    card.appendChild(body);

    if (steps[step] === 'welcome') {
      body.innerHTML = `
        <div style="text-align:center;padding:8px 0 4px">
          <div style="width:88px;height:88px;margin:0 auto 20px">${I.logo}</div>
          <h2>Welcome to LinkUp, ${esc(displayName.split(' ')[0])} 👋</h2>
          <p class="ob-sub">Let's set up your profile and get you your unique ID. This takes about 30 seconds.</p>
        </div>
        <div class="ob-actions">
          <span></span>
          <button class="btn btn-primary" data-next>Let's go ${I.arrowRight}</button>
        </div>
      `;
      body.querySelector('[data-next]').onclick = () => { step = 1; render(); };
    }

    if (steps[step] === 'profile') {
      body.innerHTML = `
        <h2>Make it yours</h2>
        <p class="ob-sub">Pick an avatar color and tell people a little about you.</p>

        <div class="avatar-picker">
          <div data-avatar>${avatarHtml(previewUser(), { size: 96 })}</div>
          <div style="flex:1;min-width:180px">
            <label style="font-size:13px;font-weight:600;color:var(--text-2);display:block;margin-bottom:8px">Avatar color</label>
            <div class="hue-swatches" data-swatches></div>
            <button class="btn btn-secondary btn-sm" data-upload style="margin-top:12px">${I.camera} Upload photo</button>
            <input type="file" accept="image/*" hidden data-file>
          </div>
        </div>

        <div class="field" data-field="displayName">
          <label for="ob-name">Display name</label>
          <input id="ob-name" class="input" value="${esc(displayName)}" maxlength="40">
        </div>

        <div class="field">
          <label for="ob-bio">Bio <span style="color:var(--text-3);font-weight:400">(optional)</span></label>
          <textarea id="ob-bio" class="input" maxlength="240" placeholder="Coffee enthusiast. Always down to chat.">${esc(bio)}</textarea>
          <div class="char-count"><span data-count>${bio.length}</span>/240</div>
        </div>

        <div class="ob-actions">
          <button class="btn btn-ghost" data-back>${I.arrowLeft} Back</button>
          <button class="btn btn-primary" data-next>Continue ${I.arrowRight}</button>
        </div>
      `;

      // Hue swatches
      const swatches = body.querySelector('[data-swatches]');
      const hues = [245, 280, 320, 350, 20, 45, 160, 190, 210];
      hues.forEach((h) => {
        const sw = document.createElement('button');
        sw.className = `hue-swatch${h === hue ? ' selected' : ''}`;
        sw.style.background = `linear-gradient(135deg, hsl(${h} 72% 56%), hsl(${(h + 45) % 360} 72% 48%))`;
        sw.setAttribute('aria-label', `Avatar color ${h}`);
        sw.onclick = () => {
          hue = h;
          avatarFile = null;
          avatarPreview = null;
          swatches.querySelectorAll('.hue-swatch').forEach((s) => s.classList.remove('selected'));
          sw.classList.add('selected');
          body.querySelector('[data-avatar]').innerHTML = avatarHtml(previewUser(), { size: 96 });
        };
        swatches.appendChild(sw);
      });

      const fileInput = body.querySelector('[data-file]');
      body.querySelector('[data-upload]').onclick = () => fileInput.click();
      fileInput.onchange = () => {
        const file = fileInput.files[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
          toast({ type: 'error', title: 'Image too large', message: 'Max size is 5 MB.' });
          return;
        }
        avatarFile = file;
        avatarPreview = URL.createObjectURL(file);
        body.querySelector('[data-avatar]').innerHTML = avatarHtml(previewUser(), { size: 96 });
      };

      const nameInput = body.querySelector('#ob-name');
      nameInput.oninput = () => {
        displayName = nameInput.value;
        body.querySelector('[data-avatar]').innerHTML = avatarHtml(previewUser(), { size: 96 });
      };
      const bioInput = body.querySelector('#ob-bio');
      bioInput.oninput = () => {
        bio = bioInput.value;
        body.querySelector('[data-count]').textContent = bio.length;
      };

      body.querySelector('[data-back]').onclick = () => { step = 0; render(); };
      body.querySelector('[data-next]').onclick = async () => {
        if (!displayName.trim()) {
          toast({ type: 'error', title: 'Add a display name' });
          return;
        }
        const btn = body.querySelector('[data-next]');
        btn.classList.add('loading');
        btn.innerHTML = '<span class="btn-spinner spinner"></span>';
        try {
          await api.updateMe({ displayName: displayName.trim(), bio: bio.trim(), avatarHue: hue });
          if (avatarFile) {
            const res = await api.uploadAvatar(avatarFile);
            store.setUser(res.user);
            avatarPreview = res.user.avatar;
          } else {
            const me = await api.me();
            store.setUser(me.user);
          }
          step = 2;
          render();
        } catch (err) {
          btn.classList.remove('loading');
          toast({ type: 'error', title: 'Could not save', message: err.message });
          render();
        }
      };
    }

    if (steps[step] === 'id') {
      const me = store.get('user');
      body.innerHTML = `
        <h2>This is your LinkUp ID 🎉</h2>
        <p class="ob-sub">Share it with friends so they can add you. You can always find it again in your profile.</p>

        <div class="id-card">
          <div class="id-label">Your unique ID</div>
          <div class="id-value">${esc(me.publicId)}</div>
          <button class="btn btn-primary" data-copy>${I.copy} Copy ID</button>
        </div>

        <div style="display:flex;gap:10px;align-items:flex-start;background:var(--bg-3);border-radius:12px;padding:14px;margin-top:16px;color:var(--text-2);font-size:13.5px">
          ${I.shield}
          <span>Only people you share this ID with can send you a friend request. No phone number required.</span>
        </div>

        <div class="ob-actions">
          <button class="btn btn-ghost" data-back>${I.arrowLeft} Back</button>
          <button class="btn btn-primary" data-next>Continue ${I.arrowRight}</button>
        </div>
      `;
      body.querySelector('[data-copy]').onclick = async () => {
        await copyText(me.publicId);
        toast({ type: 'success', title: 'ID copied to clipboard' });
      };
      body.querySelector('[data-back]').onclick = () => { step = 1; render(); };
      body.querySelector('[data-next]').onclick = () => { step = 3; render(); };
    }

    if (steps[step] === 'ready') {
      body.innerHTML = `
        <div style="text-align:center;padding:8px 0">
          <div style="width:96px;height:96px;margin:0 auto 20px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,rgba(52,211,153,.2),rgba(34,211,238,.2));border:1px solid rgba(52,211,153,.4);color:var(--success)">
            <span style="width:48px;height:48px">${I.check}</span>
          </div>
          <h2>You're all set!</h2>
          <p class="ob-sub">Add your first friend with their LinkUp ID and start chatting — or share your own ID to get connected.</p>
        </div>
        <button class="btn btn-primary btn-block btn-lg" data-finish>
          <span class="btn-label-hide">Enter LinkUp ${I.arrowRight}</span>
          <span class="btn-spinner spinner"></span>
        </button>
      `;
      body.querySelector('[data-finish]').onclick = async (e) => {
        const btn = e.currentTarget;
        btn.classList.add('loading');
        try {
          await api.updateMe({ onboarded: true });
          store.setUser({ ...store.get('user'), onboarded: true });
          navigate('#/app/friends');
          toast({ type: 'info', title: 'Add a friend to get started', message: 'Enter their LinkUp ID below.' });
        } catch (err) {
          btn.classList.remove('loading');
          toast({ type: 'error', title: 'Could not continue', message: err.message });
        }
      };
    }
  }

  render();
}
