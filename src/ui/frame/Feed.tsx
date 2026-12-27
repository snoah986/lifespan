/**
 * Home: the street behind, the you-panel beside, and the feed of your life (docs/UI_DESIGN.md). What needs you sits on
 * top. Below it is everything that has happened, newest first: what mattered gets a card, with what you chose, what came
 * of it and what it led to; the rest is a line each, and repeats fold together. Any of it can be opened, searched, kept
 * or acted on.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Game } from '../../engine/game';
import { formatDate, yearOfDay } from '../../engine/calendar';
import { formatMoney, sub } from '../../engine/money';
import { isAlive } from '../../engine/sim';
import type { GameState } from '../../engine/state';
import { markInboxRead, toggleKept } from '../../engine/desk';
import { GoOutside } from '../city/GoOutside';
import { pocketPhone } from '../../systems/city/pocket';
import { Outings } from '../city/Outings';
import { DoAnything } from '../DoAnything';
import { spendTime, visitBlocker } from '../../systems/npcMemory';
import { needsAnswer } from '../inboxModel';
import { waitingOn } from '../Stage';
import { buildFeed, feedChain, feedYear, foldRepeats, groupFeed, sinceLabel, splitDecision, type FeedItem } from './feedModel';
import { SECTIONS, type PageId } from './sections';
import { YouPanel, subjectOf } from './YouPanel';
import { Portrait } from './Portrait';
import { PersonLink, useProfiles } from './Profiles';
import { FeedGlyph, glyphFor, glyphLabel, glyphSection, type GlyphId } from './FeedGlyph';
import { statWord } from './words';
import { relationLabel } from './dossier';
import { namesIn, properWords, sentenceCaseTitle } from './textCase';

const FILTERS: { id: 'all' | 'kept' | FeedItem['kind']; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'turning', label: 'Turning points' },
  { id: 'moment', label: 'Moments' },
  { id: 'letter', label: 'Post' },
  { id: 'news', label: 'News' },
  { id: 'kept', label: 'Kept' },
];

const PAGE_SIZE = 40;

/** What dealing with each kind of thing opens. Only offered when this life can reach the page. */
const GLYPH_PAGE: Partial<Record<GlyphId, PageId>> = {
  family: 'family', romance: 'family', friends: 'people', school: 'school', work: 'career', money: 'desk', home: 'property', health: 'health',
  crime: 'crime', law: 'cases', politics: 'politics', fame: 'fame', service: 'service', news: 'world',
};
const PAGE_NAME = new Map(SECTIONS.flatMap((sec) => sec.pages.map((p) => [p.id, p.label] as const)));

/** Everything a search can find an item by: its words, the people in it and what they are to you, its topic, year and age. */
function findable(game: Game, item: FeedItem): string {
  const people = (item.npcIds ?? []).flatMap((id) => { const n = game.state.npcs[id]; return n ? [n.firstName, n.surname, relationLabel(n)] : []; });
  return [item.title, item.text, item.choice, item.outcome, item.label, glyphLabel(itemGlyph(game, item)), ...people, String(yearOfDay(item.day)), item.age === undefined ? '' : `age ${item.age}`].join(' ').toLowerCase();
}

export function Feed({ game, onPage, onChange, onTold, pages, focus, note, extra, shift, onOutside }: { game: Game; /** Step out of the front door. */ onOutside?: () => void; /** The job's own game or difficult day, for a day at work played from door to door. */ shift?: { ready: boolean; start: () => Promise<boolean> }; onPage: (p: PageId) => void; onChange?: () => void; /** Something was done here and answered here. */ onTold?: () => void; pages?: ReadonlySet<PageId>; /** Open this item on arrival (from a pop-up). */ focus?: { id: string }; note?: string; extra?: ReactNode }) {
  const s = game.state;
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [query, setQuery] = useState('');
  const [year, setYear] = useState('');
  const [open, setOpen] = useState<string | undefined>(focus?.id);
  const [target, setTarget] = useState<string | undefined>(focus?.id);
  const [limit, setLimit] = useState(PAGE_SIZE);
  // The whole life; it only changes when the day, the log or the post does.
  const all = useMemo(() => buildFeed(s, Infinity), [s, s.day, s.log.length, s.inbox.length, s.actions?.inbox.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const chain = useMemo(() => feedChain(s, game.sim.content, all), [s, game, all]);
  const byId = useMemo(() => new Map(all.map((i) => [i.id, i])), [all]);
  const kept = s.kept ?? [];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0 || year !== '' || filter !== 'all';
  const found = all.filter((i) =>
    (filter === 'all' || (filter === 'kept' ? kept.includes(i.id) : i.kind === filter))
    && (year === '' || yearOfDay(i.day) === Number(year))
    && (words.length === 0 || ((text) => words.every((w) => text.includes(w)))(findable(game, i))));
  const shown = found.slice(0, limit);
  const big = (i: FeedItem) => !i.bill && (Boolean(i.weighty) || kept.includes(i.id) || (i.day === s.day && i.kind !== 'news' && i.kind !== 'letter') || chain.from.has(i.id) || chain.to.has(i.id));
  const groups = groupFeed(shown, s.day).map((g) => ({ label: g.label, count: g.items.length, items: foldRepeats(g.items, big) }));
  const years = [...new Set(all.map((i) => yearOfDay(i.day)))];

  // Post is read by being on the page. It keeps its dot until you leave, so you can see which was new.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const unread = all.filter((i) => i.mailId && i.unread).map((i) => i.id).join(' ');
  useEffect(() => {
    if (!unread) return;
    const ids = unread.split(' ');
    setFresh((old) => new Set([...old, ...ids]));
    markInboxRead(game.sim, true);
    onChange?.();
  }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Go to another moment: clear whatever is hiding it, open it, and bring it into view. */
  const goTo = (id: string) => {
    const at = all.findIndex((i) => i.id === id);
    if (at < 0) return;
    setFilter('all'); setQuery(''); setYear('');
    setLimit((n) => Math.max(n, at + 10));
    setOpen(id); setTarget(id);
  };
  useEffect(() => { if (focus) goTo(focus.id); }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!target) return;
    const el = document.getElementById(`feed-${target}`);
    el?.scrollIntoView?.({ block: 'center' });
    el?.querySelector<HTMLElement>('[data-nav]')?.focus({ preventScroll: true });
    setTarget(undefined);
  }, [target]);

  const answers = needsAnswer(game.sim);
  const waiting = waitingOn(game).filter((w) => !(w.id === 'uni' && answers.some((a) => a.id === 'university')));
  const card = (item: FeedItem, i: number) => (
    <FeedCard
      key={item.id} game={game} item={item} index={i} pages={pages} expanded={open === item.id} slim={!big(item)}
      unread={fresh.has(item.id) || Boolean(item.unread) || Boolean(item.repeats?.some((r) => fresh.has(r.id)))}
      kept={kept.includes(item.id)}
      from={(chain.from.get(item.id) ?? []).flatMap((id) => byId.get(id) ?? [])}
      to={(chain.to.get(item.id) ?? []).flatMap((id) => byId.get(id) ?? []).sort((a, b) => a.day - b.day)}
      onToggle={() => setOpen(open === item.id ? undefined : item.id)}
      onKeep={() => { toggleKept(game.sim, item.id); onChange?.(); }}
      onGoTo={goTo} onPage={onPage} onChange={() => onChange?.()}
    />
  );
  return (
    <div className="home">
      <section className="feed" aria-label="Your life">
        <header className="feed-head">
          <p className="eyebrow">{formatDate(s.day, s.region)}</p>
          <h1>{s.player.firstName}&rsquo;s life</h1>
          {note && <p className="feed-note">{note}</p>}
        </header>
        {onOutside && game.age >= 5 && (!pages || pages.has('out')) && (
          <div className="feed-out">
            <p><strong>Spawn at home</strong>{game.state.player.assets?.vehicle ? 'Start at your front door. Your car is parked outside.' : 'Start at your front door and walk about.'}{pocketPhone(game.sim) ? ' Your phone opens these pages from the street.' : ''}</p>
            <GoOutside game={game} onOutside={onOutside} />
          </div>
        )}
        {game.age >= 16 && <Outings game={game} onChange={() => onChange?.()} onShift={() => shift?.start() ?? Promise.resolve(false)} shiftReady={shift?.ready ?? false} />}
        <DoAnything game={game} onChange={() => (onTold ?? onChange)?.()} onPage={onPage} {...(pages ? { pages } : {})} />
        {answers.length + waiting.length > 0 && (
          <ul className="needs-you" aria-label="Needs you">
            {answers.filter((a) => a.page !== 'feed').map((a) => (
              <li key={a.id} className="needs-medium">
                <button data-nav onClick={() => onPage(a.page)}>
                  <span className="needs-pillar">Answer</span>
                  <span>{a.text}</span>
                  <span className="needs-go">{a.go}</span>
                </button>
              </li>
            ))}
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
        <div className="feed-tools">
          <div className="feed-filters seg" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button key={f.id} data-nav aria-pressed={filter === f.id} className={filter === f.id ? 'on' : ''} onClick={() => { setFilter(f.id); setLimit(PAGE_SIZE); }}>
                {f.label}
              </button>
            ))}
          </div>
          <input data-nav type="search" className="feed-search" aria-label="Search your life" placeholder="A name, a place, a word" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE_SIZE); }} />
          {years.length > 1 && (
            <select data-nav className="feed-year" aria-label="Year" value={year} onChange={(e) => { setYear(e.target.value); setLimit(PAGE_SIZE); }}>
              <option value="">Any year</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
        </div>
        {shown.length === 0 ? (
          <p className="empty">{filter === 'kept' && kept.length === 0 ? 'Nothing kept yet. Open a moment and choose Keep.' : searching ? 'Nothing like that has happened. Yet.' : 'Nothing yet. Let the clock run.'}</p>
        ) : (
          groups.map((g, gi) => (
            <div key={`${g.label}-${gi}`} className="feed-group">
              <h2 className="feed-divider">
                <span>{g.label}</span>
                <small>
                  {g.count} {g.count === 1 ? 'thing' : 'things'}
                </small>
              </h2>
              <ol className="feed-list">{g.items.map(card)}</ol>
            </div>
          ))
        )}
        {found.length > shown.length && <button data-nav type="button" className="feed-earlier" onClick={() => setLimit((n) => n + PAGE_SIZE)}>Further back</button>}
      </section>
      <div className="home-side">
        <YouPanel game={game} onProfile={() => onPage('you')} />
        <KeptMoments items={kept.flatMap((id) => byId.get(id) ?? [])} onGoTo={goTo} state={s} />
        <YourPeople state={s} onPage={onPage} />
        <YearSoFar state={s} items={all} />
      </div>
    </div>
  );
}

/** The moments the player kept, newest kept first. */
function KeptMoments({ items, onGoTo, state: s }: { items: FeedItem[]; onGoTo: (id: string) => void; state: GameState }) {
  if (!items.length) return null;
  return (
    <section className="side-card sec-feed">
      <header><h3>Kept</h3></header>
      <ul className="side-kept">
        {items.slice(-6).reverse().map((i) => (
          <li key={i.id}><button data-nav type="button" onClick={() => onGoTo(i.id)}><span>{sentenceCaseTitle(i.title, properWords(s, i.title))}</span><small>{yearOfDay(i.day)}</small></button></li>
        ))}
      </ul>
    </section>
  );
}

function itemGlyph(game: Game, item: FeedItem): GlyphId {
  if (item.kind === 'letter') return 'letter';
  if (item.kind === 'news') return 'news';
  if (item.kind === 'ripple') return 'knock';
  const category = item.eventId ? game.sim.content.events.get(item.eventId)?.category : undefined;
  if (category) return glyphFor(category, 'milestone');
  if (item.label === 'Milestone' || item.kind === 'turning') return 'milestone';
  if (item.label === 'From the past') return 'past';
  return item.npcIds?.length ? 'family' : 'daily';
}

interface CardProps {
  game: Game; item: FeedItem; index: number; pages?: ReadonlySet<PageId>; expanded: boolean; slim: boolean; unread: boolean; kept: boolean;
  from: FeedItem[]; to: FeedItem[];
  onToggle: () => void; onKeep: () => void; onGoTo: (id: string) => void; onPage: (p: PageId) => void; onChange: () => void;
}

function FeedCard({ game, item, pages, expanded, slim, unread, kept, from, to, onToggle, onKeep, onGoTo, onPage, onChange }: CardProps) {
  const s = game.state;
  const { openPerson } = useProfiles();
  const [said, setSaid] = useState<string>();
  const glyph = itemGlyph(game, item);
  const outside = item.kind === 'letter' || item.kind === 'news' || item.kind === 'ripple';
  const section = outside ? item.section : glyphSection(glyph);
  const parts = item.kind === 'moment' || item.kind === 'turning' ? splitDecision(item.text, item.choice, item.outcome) : { setup: item.text };
  const people = (item.npcIds ?? []).filter((id, i, list) => s.npcs[id] && list.indexOf(id) === i);
  const chips = shiftChips(s, item);
  const title = item.bill ? 'Household bills' : sentenceCaseTitle(item.title, new Set([...properWords(s, item.title), ...namesIn(item.text)]));
  const times = item.repeats?.length ? ` × ${item.repeats.length + 1}` : '';
  const id = `feed-${item.id}`;
  if (slim && !expanded) {
    return (
      <li id={id} className={`feed-line sec-${section}${unread ? ' unread' : ''}`}>
        <button data-nav aria-expanded={false} onClick={onToggle}>
          <FeedGlyph glyph={glyph} />
          <strong>{title}{times}</strong>
          <span className="feed-line-text">{item.bill ? (/[£$€][\d,.]*\d/.exec(item.text)?.[0] ?? item.text) : parts.choice ?? parts.setup}</span>
          <span className="feed-line-when">{sinceLabel(item.day, s.day)}</span>
        </button>
      </li>
    );
  }
  // What can still be done about it today.
  const sport = item.eventId?.startsWith('football_') ? 'football' as const : item.eventId?.startsWith('sport_') ? 'sport' as const : undefined;
  const wanted = item.links?.length ? undefined : sport ?? (outside ? item.page : GLYPH_PAGE[glyph]);
  const page = wanted && (!pages || pages.has(wanted)) ? wanted : undefined;
  const living = people.filter((p) => isAlive(s.npcs[p]!)).slice(0, 2);
  const busy = game.blocked || s.ended;
  return (
    <li id={id} className={`feed-item sec-${section} kind-${item.kind}${unread ? ' unread' : ''}${expanded ? ' expanded' : ''}${parts.choice ? ' has-choice' : ''}`}>
      <div className="feed-glyph" aria-hidden>
        <FeedGlyph glyph={glyph} />
      </div>
      <div className="feed-item-body">
        <button data-nav className="feed-item-main" aria-expanded={expanded} onClick={onToggle}>
          <span className="feed-item-label">
            <b>{outside ? item.label : glyphLabel(glyph)}</b>
            {item.kind === 'turning' && <em>Turning point</em>}
            {kept && <em>Kept</em>}
            <span>
              {item.age !== undefined ? `Age ${item.age} · ` : ''}
              {expanded ? formatDate(item.day, s.region) : sinceLabel(item.day, s.day)}
            </span>
          </span>
          <strong className="feed-item-title">{title}{times}</strong>
          <span className="feed-item-text">{parts.setup}</span>
        </button>
        {parts.choice && (
          <div className="feed-choice">
            <span className="feed-choice-tag">You chose</span>
            <span className="feed-choice-label">{parts.choice}</span>
            {parts.outcome && parts.outcome.replace(/\.$/, '') !== parts.choice.replace(/\.$/, '') && <p className="feed-choice-outcome">{parts.outcome}</p>}
          </div>
        )}
        {expanded && item.repeats && (
          <ul className="feed-repeats">{item.repeats.map((r) => <li key={r.id}><small>{formatDate(r.day, s.region)}</small> {splitDecision(r.text, r.choice, r.outcome).setup}</li>)}</ul>
        )}
        {from.length + to.length > 0 && (
          <ul className="feed-chain">
            {from.map((x) => <li key={x.id}><span>It began with</span> <button data-nav type="button" onClick={() => onGoTo(x.id)}>{sentenceCaseTitle(x.title, properWords(s, x.title))}</button> <small>{yearOfDay(x.day)}</small></li>)}
            {to.map((x) => <li key={x.id}><span>It led to</span> <button data-nav type="button" onClick={() => onGoTo(x.id)}>{sentenceCaseTitle(x.title, properWords(s, x.title))}</button> <small>{yearOfDay(x.day)}</small></li>)}
          </ul>
        )}
        {(chips.length > 0 || people.length > 0) && (
          <div className="feed-foot">
            {people.length > 0 && (
              <span className="feed-people">
                {people.slice(0, 4).map((p) => (
                  <span key={p} className="feed-person">
                    <Portrait who={subjectOf(s.npcs[p]!, s.day)} size={30} onClick={() => openPerson(p)} />
                    <PersonLink id={p}>{s.npcs[p]!.firstName}</PersonLink>
                  </span>
                ))}
              </span>
            )}
            {chips.length > 0 && (
              <ul className="feed-chips">
                {chips.map((c) => (
                  <li key={c.key} className={`tone-${c.tone}`} title={c.exact}>
                    {c.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {expanded && (
          <div className="feed-acts">
            {living.map((p) => {
              const n = s.npcs[p]!;
              const why = busy ? 'Answer the card first.' : visitBlocker(game.sim, n);
              return <button key={p} data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => { setSaid(spendTime(game.sim, p)); onChange(); }}>{why && !busy ? `${n.firstName}: ${why.replace(/\.$/, '').replace(/^./, (x) => x.toLowerCase())}` : `Go and see ${n.firstName}`}</button>;
            })}
            {item.links?.filter((l) => l.page && (!pages || pages.has(l.page))).map((l) => <button key={`${l.kind}:${l.id}`} data-nav type="button" onClick={() => onPage(l.page!)}>{l.label}</button>)}
            {page && <button data-nav type="button" onClick={() => onPage(page)}>Open {PAGE_NAME.get(page) ?? 'it'}</button>}
            <button data-nav type="button" className="feed-keep" aria-pressed={kept} onClick={onKeep}>{kept ? 'Let it go' : 'Keep'}</button>
          </div>
        )}
        {said && <p className="feed-said" role="status">{said}</p>}
      </div>
    </li>
  );
}

interface Chip {
  key: string;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
  exact: string;
}

/** What a choice changed, words first: "Stress eased", "Mum warmer", "−£120". The exact figure is on hover. */
export function shiftChips(s: GameState, item: FeedItem): Chip[] {
  const sh = item.shift;
  if (!sh) return [];
  const out: Chip[] = [];
  const vital = (key: string, d: number | undefined, up: string, down: string, goodWhenUp: boolean) => {
    if (!d) return;
    const big = Math.abs(d) >= 8 ? (d > 0 ? ' sharply' : ' badly') : '';
    out.push({ key, text: `${d > 0 ? up : down}${big}`, tone: d > 0 === goodWhenUp ? 'good' : 'bad', exact: `${d > 0 ? '+' : ''}${d}` });
  };
  vital('happiness', sh.happiness, 'Mood lifted', 'Mood dipped', true);
  vital('health', sh.health, 'Health up', 'Health knocked', true);
  vital('stress', sh.stress, 'Stress rose', 'Stress eased', false);
  if (sh.cash && sh.cash.units !== 0n) {
    const gain = sh.cash.units > 0n;
    const text = formatMoney(gain ? sh.cash : sub({ currency: sh.cash.currency, units: 0n }, sh.cash), { date: item.day, style: 'compact' });
    out.push({ key: 'cash', text: gain ? `+${text}` : `−${text}`, tone: gain ? 'good' : 'bad', exact: gain ? 'Money in' : 'Money out' });
  }
  for (const b of sh.bonds ?? []) {
    const n = s.npcs[b.npcId];
    if (!n) continue;
    out.push({ key: `bond-${b.npcId}`, text: `${n.firstName} ${b.delta > 0 ? 'warmer' : 'cooler'}`, tone: b.delta > 0 ? 'good' : 'bad', exact: `${b.delta > 0 ? '+' : ''}${b.delta} opinion` });
  }
  return out;
}

const isPartner = (n: { bond: string }): boolean => n.bond === 'spouse' || n.bond === 'partner';

/** Who is in the life now: the people who feel most strongly about you, either way. */
function YourPeople({ state: s, onPage }: { state: GameState; onPage: (p: PageId) => void }) {
  const people = Object.values(s.npcs)
    .filter((n) => isAlive(n) && (n.bond !== 'acquaintance' || Math.abs(n.relationship) >= 25))
    .sort((a, b) => Number(isPartner(b)) - Number(isPartner(a)) || Math.abs(b.relationship) - Math.abs(a.relationship) || a.id.localeCompare(b.id))
    .slice(0, 6);
  const { openPerson } = useProfiles();
  if (!people.length) return null;
  return (
    <section className="side-card sec-people">
      <header>
        <h3>Your people</h3>
        <button data-nav className="side-more" onClick={() => onPage('people')}>
          Everyone →
        </button>
      </header>
      <ul className="side-people">
        {people.map((n) => {
          const feel = statWord('opinion', n.relationship, 'Opinion');
          return (
            <li key={n.id}>
              <Portrait who={subjectOf(n, s.day)} size={40} onClick={() => openPerson(n.id)} />
              <div>
                <PersonLink id={n.id}>
                  {n.firstName} {n.surname}
                </PersonLink>
                <span className="meta">{relationLabel(n)}</span>
              </div>
              <span className={`side-feel tone-${feel.tone}`} title={feel.exact}>
                {feel.word}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The year so far, in a few lines: how much happened and which way it went. */
function YearSoFar({ state: s, items }: { state: GameState; items: readonly FeedItem[] }) {
  const year = yearOfDay(s.day);
  const { things, turning, people } = feedYear(items, year);
  if (!things) return null;
  const thisYear = s.log.filter((l) => yearOfDay(l.day) === year);
  let mood = 0;
  let stress = 0;
  let warmer = 0;
  let cooler = 0;
  for (const l of thisYear) {
    mood += l.shift?.happiness ?? 0;
    stress += l.shift?.stress ?? 0;
    for (const b of l.shift?.bonds ?? []) b.delta > 0 ? warmer++ : cooler++;
  }
  const lines: { label: string; value: string; tone?: string }[] = [
    { label: 'Things that happened', value: String(things) },
    { label: 'Turning points', value: turning ? String(turning) : 'none yet' },
    { label: 'People involved', value: String(people) },
  ];
  if (mood) lines.push({ label: 'Your choices, on your mood', value: mood > 0 ? 'lifting it' : 'wearing it down', tone: mood > 0 ? 'good' : 'bad' });
  if (stress) lines.push({ label: 'On your stress', value: stress > 0 ? 'adding to it' : 'easing it', tone: stress > 0 ? 'bad' : 'good' });
  if (warmer || cooler) lines.push({ label: 'People won round / put off', value: `${warmer} / ${cooler}`, tone: warmer >= cooler ? 'good' : 'bad' });
  return (
    <section className="side-card sec-feed">
      <header>
        <h3>{year} so far</h3>
      </header>
      <dl className="side-year">
        {lines.map((l) => (
          <div key={l.label} className={l.tone ? `tone-${l.tone}` : ''}>
            <dt>{l.label}</dt>
            <dd>{l.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
