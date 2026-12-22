/** "Jump to": type the name of a page, or a word for what you want to do there, and go. Ctrl K or Space opens it. */
import { useEffect, useRef, useState } from 'react';
import { jumpResults } from './jumpModel';
import type { PageId } from './sections';

export function Jump({ open, pages, labels, onClose, onGo }: { open: boolean; pages: readonly PageId[]; labels: Partial<Record<string, string>>; onClose: () => void; onGo: (page: PageId) => void }) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setAt(0);
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);
  if (!open) return null;
  const shown = jumpResults(pages, labels, query);
  const go = (page: PageId | undefined) => { if (page) { onGo(page); onClose(); } };
  return (
    <div className="command-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="command-modal" role="dialog" aria-modal="true" aria-label="Jump to a page" onClick={(e) => e.stopPropagation()}>
        <header className="command-modal-head">
          <div className="command-search">
            <input
              ref={input}
              value={query}
              placeholder="Where to?"
              aria-label="Page name"
              onChange={(e) => { setQuery(e.target.value); setAt(0); }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') { e.preventDefault(); onClose(); }
                if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(shown.length - 1, i + 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
                if (e.key === 'Enter') { e.preventDefault(); go(shown[at]?.page); }
              }}
            />
          </div>
        </header>
        <ul className="command-list" role="listbox" aria-label="Pages">
          {shown.map((item, i) => (
            <li key={item.page} role="option" aria-selected={i === at}>
              <button type="button" data-nav className={`jump-item${i === at ? ' selected' : ''}`} onMouseEnter={() => setAt(i)} onClick={() => go(item.page)}>
                <strong>{item.label}</strong>
                {item.section !== item.label && <span>{item.section}</span>}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="command-empty">No page by that name.</li>}
        </ul>
      </div>
    </div>
  );
}

/** Space opens it outside text fields; Ctrl K opens it anywhere. */
export function useJumpHotkey(onOpen: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpen();
        return;
      }
      if (e.code !== 'Space' && e.key !== ' ') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      // Never steal Space from a control the player is about to press.
      if (el?.closest('button, a, summary, [role="button"], [role="tab"], [role="radio"]')) return;
      e.preventDefault();
      onOpen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpen, enabled]);
}
