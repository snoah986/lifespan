/**
 * Home: the street behind, the you-panel beside, and the feed of your life (docs/UI_DESIGN.md). What needs you sits on
 * top; everything else is newest first in stretches of time. Each card carries a picture of what kind of thing it was,
 * the people in it, what you chose, what came of it and what it changed, so the past reads as a life, not a list.
 */
import { useMemo, useState, type ReactNode } from 'react';
import type { Game } from '../../engine/game';
import { formatDate, yearOfDay } from '../../engine/calendar';
import { formatMoney, sub } from '../../engine/money';
import { isAlive } from '../../engine/sim';
import type { GameState } from '../../engine/state';
import { waitingOn } from '../Stage';
import { buildFeed, groupFeed, sinceLabel, splitDecision, type FeedItem } from './feedModel';
import type { PageId } from './sections';
import { YouPanel, subjectOf } from './YouPanel';
import { Portrait } from './Portrait';
import { PersonLink, useProfiles } from './Profiles';
import { FeedGlyph, glyphFor, glyphLabel, glyphSection, type GlyphId } from './FeedGlyph';
import { statWord } from './words';
import { relationLabel } from './dossier';
import { sentenceCaseTitle } from './textCase';
import { StreetPlaces } from '../StreetPlaces';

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
  const groups = useMemo(() => groupFeed(shown, s.day), [shown, s.day]);
  const waiting = waitingOn(game);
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
        <StreetPlaces game={game} onPage={onPage} />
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
          groups.map((g, gi) => (
            <div key={`${g.label}-${gi}`} className="feed-group">
              <h2 className="feed-divider">
                <span>{g.label}</span>
                <small>
                  {g.items.length} {g.items.length === 1 ? 'thing' : 'things'}
                </small>
              </h2>
              <ol className="feed-list">
                {g.items.map((item, i) => (
                  <FeedCard key={item.id} game={game} item={item} index={i} expanded={open === item.id} onToggle={() => setOpen(open === item.id ? undefined : item.id)} onPage={onPage} />
                ))}
              </ol>
            </div>
          ))
        )}
      </section>
      <div className="home-side">
        <YouPanel game={game} onProfile={() => onPage('you')} />
        <YourPeople state={s} onPage={onPage} />
        <YearSoFar state={s} />
      </div>
    </div>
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

function FeedCard({ game, item, index, expanded, onToggle, onPage }: { game: Game; item: FeedItem; index: number; expanded: boolean; onToggle: () => void; onPage: (p: PageId) => void }) {
  const s = game.state;
  const { openPerson } = useProfiles();
  const glyph = itemGlyph(game, item);
  const section = item.kind === 'letter' || item.kind === 'news' || item.kind === 'ripple' ? item.section : glyphSection(glyph);
  const parts = item.kind === 'moment' || item.kind === 'turning' ? splitDecision(item.text, item.choice, item.outcome) : { setup: item.text };
  const people = (item.npcIds ?? []).filter((id, i, all) => s.npcs[id] && all.indexOf(id) === i);
  const chips = shiftChips(s, item);
  return (
    <li className={`feed-item sec-${section} kind-${item.kind}${item.unread ? ' unread' : ''}${expanded ? ' expanded' : ''}${parts.choice ? ' has-choice' : ''}`}>
      <div className="feed-glyph" aria-hidden>
        <FeedGlyph glyph={glyph} />
      </div>
      <div className="feed-item-body">
        <button data-nav className="feed-item-main" aria-expanded={expanded} onClick={onToggle}>
          <span className="feed-item-label">
            <b>{item.kind === 'letter' || item.kind === 'news' || item.kind === 'ripple' ? item.label : glyphLabel(glyph)}</b>
            {item.kind === 'turning' && <em>Turning point</em>}
            <span>
              {item.age !== undefined ? `Age ${item.age} · ` : ''}
              {sinceLabel(item.day, s.day)}
            </span>
          </span>
          <strong className="feed-item-title">{sentenceCaseTitle(item.title)}</strong>
          <span className="feed-item-text">{parts.setup}</span>
        </button>
        {parts.choice && (
          <div className="feed-choice">
            <span className="feed-choice-tag">You chose</span>
            <span className="feed-choice-label">{parts.choice}</span>
            {parts.outcome && <p className="feed-choice-outcome">{parts.outcome}</p>}
          </div>
        )}
        {(chips.length > 0 || people.length > 0 || (expanded && item.page)) && (
          <div className="feed-foot">
            {people.length > 0 && (
              <span className="feed-people">
                {people.slice(0, 4).map((id) => (
                  <span key={id} className="feed-person">
                    <Portrait who={subjectOf(s.npcs[id]!, s.day)} size={30} onClick={() => openPerson(id)} />
                    <PersonLink id={id}>{s.npcs[id]!.firstName}</PersonLink>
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
            {expanded && item.page && (
              <button data-nav className="feed-item-open" onClick={() => onPage(item.page!)}>
                Open
              </button>
            )}
          </div>
        )}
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
function YearSoFar({ state: s }: { state: GameState }) {
  const year = yearOfDay(s.day);
  const thisYear = s.log.filter((l) => yearOfDay(l.day) === year && l.kind !== 'history' && l.kind !== 'system');
  if (!thisYear.length) return null;
  const turning = thisYear.filter((l) => l.significance >= 4).length;
  const met = new Set(thisYear.flatMap((l) => l.npcIds ?? [])).size;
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
    { label: 'Things that happened', value: String(thisYear.length) },
    { label: 'Turning points', value: turning ? String(turning) : 'none yet' },
    { label: 'People involved', value: String(met) },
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
