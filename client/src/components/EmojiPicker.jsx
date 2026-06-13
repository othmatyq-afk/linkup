import { useEffect, useRef, useState } from 'react';
import { EMOJI_CATEGORIES, getRecentEmoji, pushRecentEmoji } from '../lib/emoji.js';

/** Anchored emoji popover. onPick(emoji), onClose(). */
export function EmojiPicker({ onPick, onClose }) {
  const ref = useRef(null);
  const [active, setActive] = useState(1); // start on smileys
  const [recents, setRecents] = useState(getRecentEmoji());

  useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onEsc = (e) => { if (e.key === 'Escape') onClose(); };
    // defer so the opening click doesn't immediately close it
    const t = setTimeout(() => {
      document.addEventListener('mousedown', onDoc);
      document.addEventListener('keydown', onEsc);
    }, 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onEsc);
    };
  }, [onClose]);

  const cat = EMOJI_CATEGORIES[active];
  const emojis = cat.id === 'recent' ? recents : cat.emojis;

  const pick = (emoji) => {
    pushRecentEmoji(emoji);
    setRecents(getRecentEmoji());
    onPick(emoji);
  };

  return (
    <div className="emoji-pop" role="dialog" aria-label="Emoji picker" ref={ref}>
      <div className="emoji-tabs" role="tablist">
        {EMOJI_CATEGORIES.map((c, i) => (
          <button key={c.id} className={`emoji-tab ${i === active ? 'active' : ''}`} type="button"
            title={c.label} aria-label={c.label} onClick={() => setActive(i)}>
            {c.icon}
          </button>
        ))}
      </div>
      <div className="emoji-grid" role="listbox">
        {emojis.length === 0 ? (
          <div style={{ gridColumn: '1/-1', padding: 24, textAlign: 'center', color: 'var(--text-3)', fontSize: 13.5 }}>
            Your most-used emoji will appear here
          </div>
        ) : (
          emojis.map((e, i) => (
            <button key={`${e}-${i}`} className="emoji-cell" type="button" onClick={() => pick(e)}>{e}</button>
          ))
        )}
      </div>
    </div>
  );
}
