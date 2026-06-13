/* Emoji picker — curated set across 8 categories, recents persisted. */

import { el } from './utils.js';

const CATEGORIES = [
  { id: 'recent', icon: '🕘', label: 'Recently used', emojis: [] },
  {
    id: 'smileys', icon: '😀', label: 'Smileys',
    emojis: '😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🫣 🤭 🫢 🤫 😶 😐 😑 😬 🫠 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😮‍💨 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 🤡 💩 👻 💀 👽 🤖'.split(' '),
  },
  {
    id: 'gestures', icon: '👋', label: 'Gestures & people',
    emojis: '👋 🤚 🖐 ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🫶 🙌 👐 🤲 🤝 🙏 💪 🦾 🖕 ✍️ 🤳 💅 👂 👀 👁 🧠 🫀 🗣 👤 👥 🧍 🚶 🏃 💃 🕺 🧎'.split(' '),
  },
  {
    id: 'hearts', icon: '❤️', label: 'Hearts & symbols',
    emojis: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💯 💢 💥 💫 💦 💨 🕳 💬 🗨 💭 💤 ✨ ⭐ 🌟 ⚡ 🔥 🌈 ☀️ 🌙 ✅ ❌ ⚠️ 💎 🔔 🎵 🎶 ➕ ➖ ➗ ✖️'.split(' '),
  },
  {
    id: 'animals', icon: '🐶', label: 'Animals & nature',
    emojis: '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐻‍❄️ 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐒 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🪱 🐛 🦋 🐌 🐞 🐜 🪰 🐢 🐍 🦎 🦖 🐙 🦑 🦐 🦞 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🦍 🐘 🦛 🐪 🦒 🦘 🐃 🌵 🎄 🌲 🌳 🌴 🪵 🌱 🌿 ☘️ 🍀 🪴 🍁 🍄 🌾 💐 🌷 🌹 🌺 🌸 🌼 🌻'.split(' '),
  },
  {
    id: 'food', icon: '🍕', label: 'Food & drink',
    emojis: '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶 🫑 🌽 🥕 🫒 🧄 🧅 🥔 🍠 🥐 🥯 🍞 🥖 🥨 🧀 🥚 🍳 🧈 🥞 🧇 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🫓 🥪 🥙 🧆 🌮 🌯 🫔 🥗 🥘 🫕 🥫 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🦪 🍤 🍙 🍚 🍘 🍥 🥠 🥮 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 ☕ 🍵 🧃 🥤 🧋 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🍾'.split(' '),
  },
  {
    id: 'activities', icon: '⚽', label: 'Activities',
    emojis: '⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🪀 🏓 🏸 🏒 🏑 🥍 🏏 🪃 🥅 ⛳ 🪁 🛝 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸ 🥌 🎿 ⛷ 🏂 🪂 🏋️ 🤸 🤺 ⛹️ 🤾 🏌️ 🏇 🧘 🏄 🏊 🤽 🚣 🧗 🚵 🚴 🏆 🥇 🥈 🥉 🏅 🎖 🎗 🎫 🎟 🎪 🤹 🎭 🩰 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🪘 🎷 🎺 🪗 🎸 🪕 🎻 🎲 ♟ 🎯 🎳 🎮 🎰 🧩'.split(' '),
  },
  {
    id: 'travel', icon: '🚗', label: 'Travel & places',
    emojis: '🚗 🚕 🚙 🚌 🚎 🏎 🚓 🚑 🚒 🚐 🛻 🚚 🚛 🚜 🦯 🦽 🦼 🛴 🚲 🛵 🏍 🛺 🚨 🚔 🚍 🚘 🚖 🚡 🚠 🚟 🚃 🚋 🚞 🚝 🚄 🚅 🚈 🚂 🚆 🚇 🚊 🚉 ✈️ 🛫 🛬 🛩 💺 🛰 🚀 🛸 🚁 🛶 ⛵ 🚤 🛥 🛳 ⛴ 🚢 ⚓ 🪝 ⛽ 🚧 🚦 🚥 🚏 🗺 🗿 🗽 🗼 🏰 🏯 🏟 🎡 🎢 🎠 ⛲ ⛱ 🏖 🏝 🏜 🌋 ⛰ 🏔 🗻 🏕 ⛺ 🏠 🏡 🏘 🏚 🏗 🏭 🏢 🏬 🏣 🏤 🏥 🏦 🏨 🏪 🏫 🏩 💒 🏛 ⛪ 🕌 🕍 🛕 🕋 ⛩'.split(' '),
  },
  {
    id: 'objects', icon: '💡', label: 'Objects',
    emojis: '⌚ 📱 📲 💻 ⌨️ 🖥 🖨 🖱 🖲 🕹 🗜 💽 💾 💿 📀 📼 📷 📸 📹 🎥 📽 🎞 📞 ☎️ 📟 📠 📺 📻 🎙 🎚 🎛 🧭 ⏱ ⏲ ⏰ 🕰 ⌛ ⏳ 📡 🔋 🪫 🔌 💡 🔦 🕯 🪔 🧯 🛢 💸 💵 💴 💶 💷 🪙 💰 💳 💎 ⚖️ 🪜 🧰 🪛 🔧 🔨 ⚒ 🛠 ⛏ 🪚 🔩 ⚙️ 🪤 🧲 🔫 💣 🧨 🪓 🔪 🗡 ⚔️ 🛡 🚬 ⚰️ 🪦 ⚱️ 🏺 🔮 📿 🧿 🪬 💈 ⚗️ 🔭 🔬 🕳 🩹 🩺 💊 💉 🩸 🧬 🦠 🧫 🧪 🌡 🧹 🪠 🧺 🧻 🚽 🚰 🚿 🛁 🛀 🧼 🪥 🪒 🧽 🪣 🧴 🛎 🔑 🗝 🚪 🪑 🛋 🛏 🛌 🧸 🪆 🖼 🪞 🪟 🛍 🛒 🎁 🎈 🎏 🎀 🪄 🪅 🎊 🎉 🎎 🏮 🎐 🧧 ✉️ 📩 📨 📧 💌 📥 📤 📦 🏷 🪧 📪 📫 📬 📭 📮 📯 📜 📃 📄 📑 🧾 📊 📈 📉 🗒 🗓 📆 📅 🗑 📇 🗃 🗳 🗄 📋 📁 📂 🗂 🗞 📰 📓 📔 📒 📕 📗 📘 📙 📚 📖 🔖 🧷 🔗 📎 🖇 📐 📏 🧮 📌 📍 ✂️ 🖊 🖋 ✒️ 🖌 🖍 📝 ✏️ 🔍 🔎 🔏 🔐 🔒 🔓'.split(' '),
  },
];

const RECENT_KEY = 'linkup_recent_emoji';

function getRecents() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; }
}

function pushRecent(emoji) {
  const list = getRecents().filter((e) => e !== emoji);
  list.unshift(emoji);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 24)));
}

/** Open the emoji picker anchored inside `container`. onPick(emoji). */
export function openEmojiPicker(container, onPick) {
  closeEmojiPicker();

  const pop = el(`
    <div class="emoji-pop" role="dialog" aria-label="Emoji picker">
      <div class="emoji-tabs" role="tablist"></div>
      <div class="emoji-grid" role="listbox"></div>
    </div>
  `);
  const tabs = pop.querySelector('.emoji-tabs');
  const grid = pop.querySelector('.emoji-grid');

  function renderCategory(cat) {
    const emojis = cat.id === 'recent' ? getRecents() : cat.emojis;
    grid.innerHTML = '';
    if (!emojis.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--text-3);font-size:13.5px">Your most-used emoji will appear here</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    for (const emoji of emojis) {
      const cell = document.createElement('button');
      cell.className = 'emoji-cell';
      cell.type = 'button';
      cell.textContent = emoji;
      cell.addEventListener('click', () => {
        pushRecent(emoji);
        onPick(emoji);
      });
      frag.appendChild(cell);
    }
    grid.appendChild(frag);
  }

  CATEGORIES.forEach((cat, i) => {
    const tab = document.createElement('button');
    tab.className = `emoji-tab${i === 1 ? ' active' : ''}`;
    tab.type = 'button';
    tab.title = cat.label;
    tab.setAttribute('aria-label', cat.label);
    tab.textContent = cat.icon;
    tab.addEventListener('click', () => {
      tabs.querySelectorAll('.emoji-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      renderCategory(cat);
    });
    tabs.appendChild(tab);
  });

  renderCategory(CATEGORIES[1]);
  container.appendChild(pop);

  setTimeout(() => {
    const onDocClick = (e) => {
      if (!pop.contains(e.target)) closeEmojiPicker();
    };
    const onEsc = (e) => { if (e.key === 'Escape') closeEmojiPicker(); };
    pop._cleanup = () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
  }, 0);

  return pop;
}

export function closeEmojiPicker() {
  const existing = document.querySelector('.emoji-pop');
  if (existing) {
    existing._cleanup?.();
    existing.remove();
  }
}
