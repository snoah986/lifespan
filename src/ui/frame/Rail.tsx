/**
 * The left rail: seven sections, each in its own colour, with their pages beneath. The section you are in opens; the
 * rest stay as one line each. Badges show what is waiting (unread post, open charges).
 */
import type { ReactNode } from 'react';
import type { PageId, SectionDef } from './sections';
import { sectionOf } from './sections';

export function Rail({
  sections,
  page,
  onPage,
  badges,
  labelFor,
  head,
  foot,
}: {
  sections: SectionDef[];
  page: PageId;
  onPage: (p: PageId) => void;
  badges: Partial<Record<PageId, number>>;
  labelFor?: (p: PageId) => string | undefined;
  head?: ReactNode;
  foot?: ReactNode;
}) {
  const current = sectionOf(page);
  return (
    <nav className="rail" aria-label="Sections">
      {head}
      <ul className="rail-sections">
        {sections.map((sec) => {
          const open = sec.id === current;
          const single = sec.pages.length === 1;
          const total = sec.pages.reduce((n, p) => n + (badges[p.id] ?? 0), 0);
          return (
            <li key={sec.id} className={`rail-section sec-${sec.id}${open ? ' open' : ''}`}>
              <button
                data-nav
                className={`rail-section-head${single && open ? ' on' : ''}`}
                title={sec.label}
                aria-label={sec.label}
                aria-expanded={open}
                aria-current={single && open ? 'page' : undefined}
                onClick={() => onPage(sec.pages[0]!.id)}
              >
                <span className="rail-glyph" aria-hidden>
                  {sec.glyph}
                </span>
                <span className="rail-label">{sec.label}</span>
                {!open && total > 0 && <span className="rail-badge">{total > 99 ? '99+' : total}</span>}
              </button>
              {open && sec.pages.length > 1 && (
                <ul className="rail-pages">
                  {sec.pages.map((p) => (
                    <li key={p.id}>
                      <button data-nav className={p.id === page ? 'on' : ''} aria-current={p.id === page ? 'page' : undefined} onClick={() => onPage(p.id)}>
                        {labelFor?.(p.id) ?? p.label}
                        {(badges[p.id] ?? 0) > 0 && <span className="rail-badge">{badges[p.id]! > 99 ? '99+' : badges[p.id]}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {foot}
    </nav>
  );
}
