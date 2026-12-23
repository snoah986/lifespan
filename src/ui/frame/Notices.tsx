/** Pop-ups in the corner: at most three, gone on their own, still in the feed afterwards. */
import { useEffect, useState } from 'react';
import { playSfx } from '../../audio/audio';
import type { Notice } from './noticeModel';
import { MAX_NOTICES } from './noticeModel';

const STAY_MS = 9000;

export function Notices({ items, onGo, onDismiss, onAll }: { items: readonly Notice[]; onGo: (n: Notice) => void; onDismiss: (ids: readonly string[]) => void; onAll: () => void }) {
  const [held, setHeld] = useState(false);
  const newest = items[items.length - 1]?.id;
  useEffect(() => { if (newest) playSfx('notify'); }, [newest]);
  // The whole stack leaves together, and never while somebody is reading it.
  useEffect(() => {
    if (!newest || held) return undefined;
    const t = setTimeout(() => onDismiss(items.map((n) => n.id)), STAY_MS);
    return () => clearTimeout(t);
  }, [newest, held]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return null;
  const show = items.slice(0, MAX_NOTICES);
  const more = items.length - show.length;
  return (
    <aside className="notices" aria-label="New" aria-live="polite" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      {show.map((n) => (
        <div key={n.id} className={`notice notice-${n.tone}`}>
          <p className="notice-label">{n.label}</p>
          <p className="notice-title">{n.title}</p>
          {n.text && <p className="notice-text">{n.text}</p>}
          <div className="notice-foot">
            <button data-nav type="button" className="notice-go" onClick={() => onGo(n)}>{n.go}</button>
            <button data-nav type="button" className="notice-close" onClick={() => onDismiss([n.id])}>Dismiss</button>
          </div>
        </div>
      ))}
      {more > 0 && <button data-nav type="button" className="notice-more" onClick={onAll}>{more === 1 ? 'One more thing' : `${more} more things`} in your feed</button>}
    </aside>
  );
}
