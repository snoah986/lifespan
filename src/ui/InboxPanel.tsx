/**
 * Inbox (B-WS-01, docs/WORLD_SYSTEMS.md §2, §9): every action result from the shared action flow and every letter
 * or email in one list, letters as one more kind. Filters by system, orders by newest or most important, links out
 * to the people, places, cases, wars and businesses involved, and marks items read through the engine helpers.
 */
import { useState } from 'react';
import { markActionInboxRead, unreadActionInboxCount } from '../engine/actions';
import { formatDate } from '../engine/calendar';
import { markInboxRead } from '../engine/desk';
import type { Game } from '../engine/game';
import { useProfiles } from './frame/Profiles';
import type { PageId } from './frame/sections';
import {
  buildInbox,
  filterInbox,
  inboxFilterOptions,
  sortInbox,
  type InboxFilter,
  type InboxItem,
  type InboxLink,
  type InboxOrder,
} from './inboxModel';
import { PanelHead, Pill, Pills } from './kit';

/** How many entries show before "Show more"; keeps a long life from making one endless page. */
const PAGE_SIZE = 30;

export function InboxPanel({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage?: (page: PageId) => void }) {
  const { openPerson } = useProfiles();
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [order, setOrder] = useState<InboxOrder>('newest');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const all = buildInbox(game.state);
  const filters = inboxFilterOptions(all);
  const activeFilter: InboxFilter = filters.some((f) => f.id === filter) ? filter : 'all';
  const filtered = filterInbox(all, activeFilter);
  const ordered = sortInbox(filtered, order);
  const shown = ordered.slice(0, limit);
  const unreadShown = ordered.filter((item) => !item.read).length;
  const unreadResults = unreadActionInboxCount(game.sim);
  const unreadLetters = all.filter((item) => item.source === 'letter' && !item.read).length;

  const setRead = (item: InboxItem, read: boolean) => {
    if (item.source === 'action') markActionInboxRead(game.sim, read, item.id);
    else markInboxRead(game.sim, read, item.id);
    onChange();
  };
  const markAll = () => {
    for (const item of ordered) {
      if (item.read) continue;
      if (item.source === 'action') markActionInboxRead(game.sim, true, item.id);
      else markInboxRead(game.sim, true, item.id);
    }
    onChange();
  };
  const follow = (link: InboxLink) => {
    if (link.kind === 'person') openPerson(link.id);
    else if (link.page && onPage) onPage(link.page);
  };
  const pickFilter = (next: InboxFilter) => {
    setFilter(next);
    setLimit(PAGE_SIZE);
  };
  const pickOrder = (next: InboxOrder) => {
    setOrder(next);
    setLimit(PAGE_SIZE);
  };

  return (
    <div className="inbox">
      <PanelHead kicker="Inbox" title="What came back">
        <Pills>
          <Pill label="New results" value={unreadResults} tone={unreadResults ? 'accent' : 'neutral'} />
          <Pill label="Unread letters" value={unreadLetters} tone={unreadLetters ? 'accent' : 'neutral'} />
          <Pill label="In all" value={all.length} />
        </Pills>
      </PanelHead>

      <div className="inbox-controls">
        <div className="inbox-filters property-filter" role="group" aria-label="Show by system">
          {filters.map((f) => (
            <button
              key={f.id}
              data-nav
              type="button"
              aria-pressed={activeFilter === f.id}
              className={activeFilter === f.id ? 'active' : ''}
              onClick={() => pickFilter(f.id)}
            >
              {f.label} {f.count}
              {f.unread > 0 && <span className="inbox-filter-unread" aria-label={`${f.unread} unread`}> · {f.unread} new</span>}
            </button>
          ))}
        </div>
        <div className="inbox-order property-filter" role="group" aria-label="Order">
          <button data-nav type="button" aria-pressed={order === 'newest'} className={order === 'newest' ? 'active' : ''} onClick={() => pickOrder('newest')}>
            Newest first
          </button>
          <button data-nav type="button" aria-pressed={order === 'important'} className={order === 'important' ? 'active' : ''} onClick={() => pickOrder('important')}>
            Most important first
          </button>
          {unreadShown > 0 && (
            <button data-nav type="button" className="link inbox-mark-all" onClick={markAll}>
              Mark all read
            </button>
          )}
        </div>
      </div>

      {ordered.length === 0 && (
        <p className="meta inbox-empty">
          {all.length === 0
            ? 'Nothing yet. Results from your actions and letters arrive here.'
            : 'Nothing in this part of the Inbox. Choose "All" to see everything.'}
        </p>
      )}

      <div className="inbox-list" role="list" aria-label="Inbox items">
        {shown.map((item) => (
          <article key={item.key} role="listitem" className={`inbox-item desk-item tone-${item.tone} ${item.read ? 'read' : 'unread'}`}>
            <div className="desk-item-head">
              <span className="desk-kind">{item.label}</span>
              <span className="meta">
                {item.source === 'action' ? `${item.importanceWord} · ` : ''}
                {formatDate(item.day, game.state.region)}
              </span>
            </div>
            <h3>{item.title}</h3>
            {item.sender && <p className="meta">From {item.sender}</p>}
            <p>{item.text}</p>
            {item.links.length > 0 && (
              <div className="inbox-links" aria-label="Linked to">
                {item.links.map((link) => (
                  <button key={`${link.kind}:${link.id}`} data-nav type="button" className="inbox-link" onClick={() => follow(link)}>
                    {link.label}
                  </button>
                ))}
              </div>
            )}
            <button data-nav type="button" className="link" onClick={() => setRead(item, !item.read)}>
              Mark {item.read ? 'unread' : 'read'}
            </button>
          </article>
        ))}
      </div>

      {ordered.length > limit && (
        <button data-nav type="button" className="link inbox-more" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
          Show {Math.min(PAGE_SIZE, ordered.length - limit)} more
        </button>
      )}
    </div>
  );
}
