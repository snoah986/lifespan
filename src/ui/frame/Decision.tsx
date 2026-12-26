/**
 * A decision, full screen (docs/UI_DESIGN.md): the street behind, a title card with date, place and age, the people
 * involved, big choices with what each risks, and an aftermath beat that shows what the choice did before moving on.
 * Info cards use the same stage with a single Continue.
 */
import type { Game } from '../../engine/game';
import type { Card } from '../../engine/state';
import { formatDate } from '../../engine/calendar';
import { formatMoney, type Money } from '../../engine/money';
import { categoryLabel } from '../../engine/lifeEvents';
import { turningPoint } from '../../engine/earlyLife';
import { fullName } from '../../engine/sim';
import { feltMood } from '../../engine/stateWords';
import { OutcomeTags } from '../kit';
import { BadMinute } from './BadMinute';
import { StreetBackdrop } from './StreetBackdrop';
import { Portrait } from './Portrait';
import { subjectOf } from './YouPanel';
import { statWord } from './words';
import { useProfiles } from './Profiles';
import { properWords, sentenceCaseTitle } from './textCase';

/** What the life looked like the moment before a choice, so the aftermath can say what changed. */
export interface Snapshot {
  cardId: string;
  health: number;
  happiness: number;
  stress: number;
  money: Money;
  rel: Record<string, number>;
}

export function snapshotFor(game: Game): Snapshot | undefined {
  const card = game.currentCard;
  if (!card) return undefined;
  const p = game.state.player;
  const rel: Record<string, number> = {};
  for (const id of Object.values(card.roles ?? {})) {
    const n = game.state.npcs[id];
    if (n) rel[id] = n.relationship;
  }
  return { cardId: card.id, health: p.health, happiness: p.happiness, stress: p.stress, money: { ...p.money }, rel };
}

interface Delta {
  key: string;
  label: string;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

function deltasSince(game: Game, snap: Snapshot): Delta[] {
  const p = game.state.player;
  const out: Delta[] = [];
  const stat = (key: string, label: string, before: number, after: number, scale: 'health' | 'happiness' | 'stress', lowGood = false) => {
    const d = Math.round(after - before);
    if (d === 0) return;
    const better = lowGood ? d < 0 : d > 0;
    const was = statWord(scale, before).word;
    const now = statWord(scale, after).word;
    out.push({ key, label, text: was === now ? `${d > 0 ? '+' : ''}${d}` : `${was} → ${now}`, tone: better ? 'good' : 'bad' });
  };
  stat('health', 'Health', snap.health, p.health, 'health');
  stat('happiness', 'Mood', feltMood(snap), feltMood(p), 'happiness');
  stat('stress', 'Stress', snap.stress, p.stress, 'stress', true);
  if (p.money.currency === snap.money.currency && p.money.units !== snap.money.units) {
    const diff = { ...p.money, units: p.money.units - snap.money.units };
    const gain = diff.units > 0n;
    const abs = { ...diff, units: gain ? diff.units : -diff.units };
    out.push({ key: 'money', label: 'Money', text: `${gain ? '+' : '−'}${formatMoney(abs, { date: game.state.day })}`, tone: gain ? 'good' : 'bad' });
  }
  for (const [id, before] of Object.entries(snap.rel)) {
    const n = game.state.npcs[id];
    if (!n) continue;
    const d = Math.round(n.relationship - before);
    if (d === 0) continue;
    const was = statWord('opinion', before).word;
    const now = statWord('opinion', n.relationship).word;
    out.push({ key: `rel-${id}`, label: n.firstName, text: was === now ? (d > 0 ? 'warmer' : 'cooler') : `${was} → ${now}`, tone: d > 0 ? 'good' : 'bad' });
  }
  return out;
}

const ROLE_SKIP = new Set(['player']);

export function Decision({
  game,
  card,
  cardDay,
  note,
  snapshot,
  playable,
  onChoose,
  onContinue,
}: {
  game: Game;
  card: Card;
  cardDay: number;
  note?: string;
  snapshot?: Snapshot;
  playable: (choiceId: string) => boolean;
  onChoose: (choiceId: string) => void;
  onContinue: () => void;
}) {
  const s = game.state;
  const p = s.player;
  const { openPerson } = useProfiles();
  const people = Object.entries(card.roles ?? {})
    .filter(([role]) => !ROLE_SKIP.has(role))
    .map(([role, id]) => ({ role, npc: s.npcs[id] }))
    .filter((r): r is { role: string; npc: NonNullable<typeof r.npc> } => Boolean(r.npc))
    .filter((r, i, all) => all.findIndex((o) => o.npc.id === r.npc.id) === i)
    .slice(0, 5);
  const deciding = card.choices.length > 0 && !card.outcome;
  const deltas = card.outcome && snapshot?.cardId === card.id ? deltasSince(game, snapshot) : [];
  const kicker = card.source === 'history' ? 'In the news' : card.source === 'karma' ? 'From the past' : categoryLabel(card.category);
  const turn = turningPoint(card);
  return (
    <div className={`decision decision-${card.source} cat-${card.category}${card.interrupt === 'danger' ? ' danger' : ''}${deciding ? ' deciding' : ''}${card.outcome ? ' aftermath' : ''}`} role="dialog" aria-modal="true" aria-labelledby="decision-title">
      <StreetBackdrop seed={s.seed} day={s.day} socialClass={p.socialClass} neighbourhood={p.neighbourhood} happiness={p.happiness} health={p.health} city={s.city} className="decision-street" />
      <div className="decision-inner" key={`${card.id}-${card.outcome ? 'after' : 'before'}`}>
        <header className="decision-titlecard">
          <span>{formatDate(cardDay, s.region)}</span>
          <span>{p.neighbourhood}</span>
          <span>Age {game.age}</span>
        </header>
        <p className="decision-kicker">
          {kicker}
          {card.wildcard && <em> · a shock that does not come twice</em>}
          {turn && !card.outcome && <em> · turning point: {turn}</em>}
        </p>
        <h1 id="decision-title" className="decision-title">
          {sentenceCaseTitle(card.title, properWords(s, card.title))}
        </h1>
        {note && !card.outcome && <p className="decision-note">{note}</p>}
        {people.length > 0 && (
          <ul className="decision-people" aria-label="Who is involved">
            {people.map(({ role, npc }) => (
              <li key={npc.id}>
                <Portrait who={subjectOf(npc, s.day)} size={56} ring="var(--sec-people)" onClick={() => openPerson(npc.id)} />
                <span>
                  <strong>{fullName(npc)}</strong>
                  <small>
                    {role.replace(/_/g, ' ')} · {statWord('opinion', npc.relationship).word}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="decision-body">{card.body}</p>
        {card.outcome ? (
          <section className="decision-after" aria-live="polite">
            <p className="decision-outcome">{card.outcome.text}</p>
            {deltas.length > 0 && (
              <ul className="decision-deltas">
                {deltas.map((d, i) => (
                  <li key={d.key} className={`tone-${d.tone}`}>
                    <span>{d.label}</span>
                    <strong>{d.text}</strong>
                  </li>
                ))}
              </ul>
            )}
            <button data-nav data-autofocus className="decision-continue" onClick={onContinue}>
              Continue
            </button>
          </section>
        ) : deciding ? (<>
          {card.clock && <BadMinute key={card.id} clock={card.clock} onLate={() => onChoose(card.clock!.late)} />}
          <ol className="decision-choices">
            {card.choices.map((c, i) => (
              <li key={c.id}>
                <button data-nav data-autofocus={i === 0 ? true : undefined} disabled={c.disabled} title={c.disabled ? c.hint : undefined} onClick={() => onChoose(c.id)}>
                  <span className="choice-key">{i + 1}</span>
                  <span className="choice-main">
                    <span className="choice-label">{c.label}</span>
                    {c.hint && <small>{c.hint}</small>}
                    <span className="choice-tags">
                      {c.disabled && <span className="choice-tag">Locked</span>}
                      {playable(c.id) && <span className="choice-tag">You play this</span>}
                      {!c.disabled && c.tags && c.tags.length > 0 && <OutcomeTags tags={c.tags} />}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </>) : (
          <button data-nav data-autofocus className="decision-continue" onClick={onContinue}>
            {card.eventId === 'death' ? 'Read the Chronicle' : 'Continue'}
          </button>
        )}
      </div>
    </div>
  );
}
