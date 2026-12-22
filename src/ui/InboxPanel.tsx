/** One list for the post: what needs an answer, what is new to read, and the drawer of everything older. */
import { useState } from 'react';
import { markActionInboxRead } from '../engine/actions';
import { formatDate } from '../engine/calendar';
import { markInboxRead } from '../engine/desk';
import type { Game } from '../engine/game';
import { useProfiles } from './frame/Profiles';
import type { PageId } from './frame/sections';
import { buildInbox, needsAnswer, type InboxItem, type InboxLink } from './inboxModel';
import { Group } from './kit';

const PAGE_SIZE = 25;

export function InboxPanel({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage?: (page: PageId) => void }) {
  const { openPerson } = useProfiles();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const all = buildInbox(game.state);
  const answers = needsAnswer(game.sim);
  const bills = all.filter((i) => i.bill);
  const fresh = all.filter((i) => !i.read && !i.bill);
  const old = all.filter((i) => i.read && !i.bill);
  const read = (items: readonly InboxItem[]) => {
    for (const item of items) {
      if (item.source === 'action') markActionInboxRead(game.sim, true, item.id);
      else markInboxRead(game.sim, true, item.id);
    }
    onChange();
  };
  const follow = (link: InboxLink) => (link.kind === 'person' ? openPerson(link.id) : link.page && onPage?.(link.page));
  const entry = (item: InboxItem) => (
    <article key={item.key} role="listitem" className={`inbox-item desk-item tone-${item.tone} ${item.read ? 'read' : 'unread'}`}>
      <h3>{item.title}</h3>
      <p className="meta">{item.sender ? `From ${item.sender}, ` : ''}{formatDate(item.day, game.state.region)}</p>
      <p>{item.text}</p>
      {item.links.length > 0 && <div className="inbox-links">{item.links.map((link) => <button key={`${link.kind}:${link.id}`} data-nav type="button" className="inbox-link" onClick={() => follow(link)}>{link.label}</button>)}</div>}
      {!item.read && <button data-nav type="button" className="link" onClick={() => read([item])}>Put away</button>}
    </article>
  );
  return (
    <div className="inbox">
      {answers.length > 0 && (
        <Group title="Needs an answer">
          <ul className="inbox-answers">
            {answers.map((a) => <li key={a.id}><p>{a.text}</p>{onPage && <button data-nav type="button" onClick={() => onPage(a.page)}>{a.go}</button>}</li>)}
          </ul>
        </Group>
      )}
      <Group title="To read">
        {fresh.length === 0 ? <p className="meta">{all.length === 0 && answers.length === 0 ? 'Nothing has come yet.' : 'All read.'}</p> : <div className="inbox-list" role="list" aria-label="To read">{fresh.slice(0, PAGE_SIZE).map(entry)}</div>}
        {fresh.length > 1 && <button data-nav type="button" className="link" onClick={() => read(fresh)}>Put all {fresh.length} away</button>}
      </Group>
      {bills.length > 0 && (
        <details className="inbox-bills" onToggle={(e) => { if (e.currentTarget.open && bills.some((b) => !b.read)) read(bills); }}>
          <summary data-nav>Household bills, {bills.length}. The latest: {bills[0]!.text}</summary>
          {bills.slice(1, 13).map((b) => <p key={b.key} className="meta">{formatDate(b.day, game.state.region)}. {b.text}</p>)}
        </details>
      )}
      {old.length > 0 && (
        <Group title="The drawer" meta={`${old.length} kept`} collapsible open={false}>
          <div className="inbox-list" role="list" aria-label="Older post">{old.slice(0, limit).map(entry)}</div>
          {old.length > limit && <button data-nav type="button" className="link inbox-more" onClick={() => setLimit((n) => n + PAGE_SIZE)}>Show {Math.min(PAGE_SIZE, old.length - limit)} more</button>}
        </Group>
      )}
    </div>
  );
}
