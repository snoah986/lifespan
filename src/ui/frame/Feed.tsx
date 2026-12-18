/**
 * Home: the street behind, the you-panel beside, and the feed of your life (docs/UI_DESIGN.md). What needs you sits on
 * top; everything else is newest first, each item in its section's colour and opening the page that deals with it.
 */
import { useMemo, useState, type ReactNode } from 'react';
import type { Game } from '../../engine/game';
import { formatDate } from '../../engine/calendar';
import { waitingOn } from '../Stage';
import { buildFeed, sinceLabel, type FeedItem } from './feed';
import type { PageId } from './sections';
import { YouPanel, subjectOf } from './YouPanel';
import { Portrait } from './Portrait';
import { useProfiles } from './Profiles';

const FILTERS: { id: 'all' | FeedItem['kind']; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'turning', label: 'Turning points' },
  { id: 'moment', label: 'Moments' },
  { id: 'letter', label: 'Post' },
  { id: 'news', label: 'News' },
];

export function Feed({ game, onPage, note, extra }: { game: Game; onPage: (p: PageId) => void; note?: string; extra?: ReactNode }) {
  const s = game.state;
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [open, setOpen] = useState<string>();
  // The feed only changes when the day, the log or the post does.
  const items = useMemo(() => buildFeed(s, 60), [s, s.day, s.log.length, s.inbox.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = filter === 'all' ? items : items.filter((i) => i.kind === filter);
  const waiting = waitingOn(game);
  const { openPerson } = useProfiles();
  return (
    <div className="home">
      <section className="feed" aria-label="Your life">
        <header className="feed-head">
          <p className="eyebrow">{formatDate(s.day, s.region)}</p>
          <h1>{s.player.firstName}&rsquo;s life</h1>
          {note && <p className="feed-note">{note}</p>}
        </header>
        {waiting.length > 0 && (
          <ul className="needs-you" aria-label="Needs you">
            {waiting.slice(0, 5).map((w) => (
              <li key={w.id} className={`needs-${w.urgency}`}>
                <button data-nav onClick={() => onPage(w.tab as PageId)}>
                  <span className="needs-pillar">{w.pillar}</span>
                  <span>{w.text}</span>
                  <span className="needs-go" aria-hidden>
                    →
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {extra}
        <div className="feed-filters seg" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} data-nav aria-pressed={filter === f.id} className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="empty">Nothing yet. Let the clock run.</p>
        ) : (
          <ol className="feed-list">
            {shown.map((item, i) => {
              const expanded = open === item.id;
              return (
                <li key={item.id} className={`feed-item sec-${item.section} kind-${item.kind}${item.unread ? ' unread' : ''}${expanded ? ' expanded' : ''}`} style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                  <button data-nav className="feed-item-main" aria-expanded={expanded} onClick={() => setOpen(expanded ? undefined : item.id)}>
                    <span className="feed-item-label">
                      {item.label} · {sinceLabel(item.day, s.day)}
                    </span>
                    <strong className="feed-item-title">{item.title}</strong>
                    <span className="feed-item-text">{item.text}</span>
                  </button>
                  {item.npcIds && item.npcIds.length > 0 && (
                    <span className="feed-faces">
                      {item.npcIds.slice(0, 3).map((id) => s.npcs[id] && <Portrait key={id} who={subjectOf(s.npcs[id]!, s.day)} size={34} onClick={() => openPerson(id)} />)}
                    </span>
                  )}
                  {expanded && item.page && (
                    <button data-nav className="feed-item-open" onClick={() => onPage(item.page!)}>
                      Open
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <YouPanel game={game} onProfile={() => onPage('you')} />
    </div>
  );
}
