/**
 * The main play screen: character sidebar, the current card (or time controls), and tabbed side panels
 * (people, life log, settings). Only VISIBLE attributes are ever shown here (AGENTS.md invariant 6).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { formatDate, yearOfDay } from '../engine/calendar';
import type { Game, AdvanceMode } from '../engine/game';
import { formatMoney } from '../engine/money';
import { ageOf, fullName, isAlive, weeklyWage } from '../engine/sim';
import type { StreetLocation } from '../contracts/render';
import type { Npc } from '../engine/state';
import { careerById } from '../data/careers';
import { INTENSITIES, type Intensity } from '../minigames/types';
import type { RandomStream } from '../engine/rng';
import type { MinigameInput, MinigameModule } from '../minigames/types';
import { findMinigame } from './minigames';
import { MinigameHost } from './MinigameHost';
import { focusFirst, useNav } from './nav';
import { StreetViewPanel } from './StreetViewPanel';
import { streetPropsFor } from './streetView';
import { saveIdFor, saves } from './platform';

interface ActiveShift {
  module: MinigameModule<HTMLElement>;
  input: MinigameInput;
  rng: RandomStream;
}

type Tab = 'people' | 'log' | 'settings';
const TABS: Tab[] = ['people', 'log', 'settings'];

export function Play({ game, onDeath, onQuit }: { game: Game; onDeath: () => void; onQuit: () => void }) {
  const [, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('people');
  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    void saves.write(saveIdFor(game.state.seed), game.save());
  }, [game]);

  const s = game.state;
  const card = game.currentCard;

  // Street view: live save state → contract view-model. Neighbour cues come from the neighbourhood
  // NPCs the simulation already tracks; everything else is derived in ui/streetView.ts.
  const streetNeighbours = Object.values(s.npcs)
    .filter((n) => isAlive(n) && n.context === 'neighbourhood')
    .sort((a, b) => b.relationship - a.relationship)
    .map((n) => ({ relationship: n.relationship, alive: true }));
  const street = streetPropsFor({
    seed: s.seed,
    day: s.day,
    socialClass: s.player.socialClass,
    neighbourhood: s.player.neighbourhood,
    happiness: s.player.happiness,
    health: s.player.health,
    city: s.city,
    neighbours: streetNeighbours,
  });
  // Street selections arrive here. The simulation has no travel/shop/school actions yet, so the
  // dashboard reports what it knows about the place; when those systems land they are called here.
  const visitStreet = (location: StreetLocation) => setStreetNote(streetNoteFor(game, location));

  // "Work a shift": only offered when a minigame module exists for this job's archetype.
  const archetype = game.shiftArchetype;
  const [shiftModule, setShiftModule] = useState<MinigameModule<HTMLElement>>();
  const [shift, setShift] = useState<ActiveShift>();
  const [shiftNote, setShiftNote] = useState<string>();
  const [streetNote, setStreetNote] = useState<string>();
  useEffect(() => {
    let live = true;
    setShiftModule(undefined);
    if (archetype) void findMinigame(archetype).then((m) => live && setShiftModule(m));
    return () => {
      live = false;
    };
  }, [archetype]);
  const startShift = () => {
    const begun = shiftModule && game.beginShift();
    if (!begun || !shiftModule) return;
    setShiftNote(undefined);
    setShift({ module: shiftModule, ...begun });
  };
  const endShift = (note: string) => {
    setShift(undefined);
    setShiftNote(note);
    refresh();
    focusFirst('.time [data-nav]');
  };

  const advance = (mode: AdvanceMode) => {
    game.advance(mode);
    refresh();
  };
  const choose = (id: string) => {
    game.choose(id);
    refresh();
  };
  const acknowledge = () => {
    const wasDeath = card?.eventId === 'death';
    game.acknowledge();
    refresh();
    if (wasDeath) onDeath();
  };

  // On the first card (entering Play) keep the street view in view; focus scrolling would hide it.
  const firstFocus = useRef(true);
  useEffect(() => {
    focusFirst('.card [data-nav], .time [data-nav]', firstFocus.current);
    firstFocus.current = false;
  }, [card?.id, card?.outcome]);
  useNav(
    {
      back: onQuit,
      bumper: (d) => setTab((t) => TABS[(TABS.indexOf(t) + d + TABS.length) % TABS.length]!),
      digit: (n) => {
        if (card && !card.outcome && card.choices[n - 1]) choose(card.choices[n - 1]!.id);
      },
    },
    !shift,
  );

  if (shift) {
    return (
      <MinigameHost
        module={shift.module}
        input={shift.input}
        rng={shift.rng}
        onFinish={(result) => {
          let note: string;
          try {
            note = game.recordShift(result);
          } catch (e) {
            console.error('invalid minigame result', e);
            game.cancelShift();
            note = 'The shift could not be counted (the minigame returned an invalid result).';
          }
          endShift(note);
        }}
        onAbandon={() => endShift(game.abandonShift())}
      />
    );
  }

  return (
    <div className="play">
      <Sidebar game={game} />
      <main className="stage">
        <StreetViewPanel seed={s.seed} snapshot={street} onSelectLocation={visitStreet} />
        {streetNote && (
          <p className="street-note" role="status">
            {streetNote}
          </p>
        )}
        {card ? (
          <article className={`card card-${card.source}`}>
            <p className="card-kicker">
              {card.source === 'history' ? 'In the news' : card.source === 'karma' ? 'From the past' : card.category} ·{' '}
              {formatDate(card.day, s.region)}
            </p>
            <h2>{card.title}</h2>
            <p className="card-body">{card.body}</p>
            {card.outcome ? (
              <>
                <p className="card-outcome">{card.outcome.text}</p>
                <button data-nav className="primary" onClick={acknowledge}>
                  Continue
                </button>
              </>
            ) : card.choices.length > 0 ? (
              <div className="choices">
                {card.choices.map((c, i) => (
                  <button data-nav key={c.id} onClick={() => choose(c.id)}>
                    <span className="key">{i + 1}</span>
                    <span>
                      {c.label}
                      {c.hint && <small>{c.hint}</small>}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <button data-nav className="primary" onClick={acknowledge}>
                {card.eventId === 'death' ? 'Read the Chronicle' : 'Continue'}
              </button>
            )}
          </article>
        ) : (
          <section className="time">
            <p className="today">{formatDate(s.day, s.region)}</p>
            <h2>
              {s.player.firstName}, aged {game.age}
            </h2>
            <div className="time-buttons">
              <button data-nav className="primary" onClick={() => advance('next')}>
                Continue
              </button>
              <button data-nav onClick={() => advance('month')}>
                A month
              </button>
              <button data-nav onClick={() => advance('year')}>
                A year
              </button>
              {shiftModule && s.player.job && (
                <button data-nav onClick={startShift}>
                  Work a shift
                </button>
              )}
            </div>
            {shiftNote && <p className="shift-note">{shiftNote}</p>}
            <p className="hint">Fast-forward stops for choices and for anything you've asked to be told about.</p>
          </section>
        )}
      </main>
      <aside className="panel">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t === 'people' ? 'People' : t === 'log' ? 'Life' : 'Settings'}
            </button>
          ))}
        </div>
        {tab === 'people' && <People game={game} />}
        {tab === 'log' && <LifeLog game={game} />}
        {tab === 'settings' && <Settings game={game} onChange={refresh} onQuit={onQuit} />}
      </aside>
    </div>
  );
}

function Bar({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'bad' }) {
  return (
    <div className="bar">
      <span>{label}</span>
      <div className="track">
        <div className={`fill ${tone ?? ''}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

function Sidebar({ game }: { game: Game }) {
  const s = game.state;
  const p = s.player;
  const job = p.job;
  const career = job && careerById(job.careerId);
  const [showAttrs, setShowAttrs] = useState(false);
  return (
    <aside className="sidebar">
      <h1>{fullName(p)}</h1>
      <p className="meta">
        {game.age} · {p.neighbourhood} · {formatDate(s.day, s.region)}
      </p>
      <Section title="Money">
        <p className="money">{formatMoney(p.money, { date: s.day })}</p>
        {job && career && (
          <p className="meta">
            {career.titles[job.level]} · {formatMoney(weeklyWage(game.sim), { date: s.day })} a week
          </p>
        )}
        {!job && <p className="meta">{p.retired ? 'Retired' : p.education.stage === 'finished' ? 'Not working' : educationText(game)}</p>}
      </Section>
      <Section title="Wellbeing">
        <Bar label="Health" value={p.health} tone="good" />
        <Bar label="Happiness" value={p.happiness} tone="good" />
        <Bar label="Stress" value={p.stress} tone="bad" />
      </Section>
      <Section title="Education">
        <p className="meta">{educationText(game)}</p>
      </Section>
      <button data-nav className="link" onClick={() => setShowAttrs((v) => !v)}>
        {showAttrs ? 'Hide' : 'Show'} attributes
      </button>
      {showAttrs && (
        <ul className="attrs">
          {VISIBLE_ATTRIBUTE_IDS.map((id) => (
            <li key={id}>
              <span>{attributeLabel(id)}</span>
              <strong>{p.attributes[id]}</strong>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="side-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function educationText(game: Game): string {
  const ed = game.state.player.education;
  const school: Record<string, string> = {
    primary: 'Primary school',
    grammar: 'Grammar school',
    secondary_modern: 'Secondary modern',
    comprehensive: 'Comprehensive',
    private: 'Fee-paying school',
  };
  const quals = ['No qualifications', 'O-levels', 'A-levels', 'Degree'];
  switch (ed.stage) {
    case 'none':
      return 'Not at school yet';
    case 'primary':
    case 'secondary':
      return school[ed.school ?? 'primary'] ?? 'At school';
    case 'sixth_form':
      return 'Sixth form';
    case 'university':
      return 'At university';
    case 'finished':
      return quals[ed.level] ?? '';
  }
}

function opinionWord(n: number): string {
  if (n >= 60) return 'Devoted';
  if (n >= 30) return 'Fond of you';
  if (n >= 10) return 'Friendly';
  if (n > -10) return 'Neutral';
  if (n > -30) return 'Cool';
  return 'Hostile';
}

function relationWord(n: Npc): string {
  const f = n.sex === 'female';
  switch (n.relation) {
    case 'mother':
      return 'Mother';
    case 'father':
      return 'Father';
    case 'sibling':
      return f ? 'Sister' : 'Brother';
    case 'child':
      return f ? 'Daughter' : 'Son';
    case 'grandparent':
      return f ? 'Grandmother' : 'Grandfather';
  }
  if (n.bond === 'spouse') return f ? 'Wife' : 'Husband';
  if (n.bond === 'partner') return 'Partner';
  if (n.bond === 'ex_partner') return 'Ex';
  if (n.bond === 'friend') return 'Friend';
  if (n.isBoss) return 'Boss';
  if (n.context === 'work') return 'Colleague';
  if (n.context === 'school') return 'From school';
  if (n.context === 'neighbourhood') return 'Neighbour';
  return 'Acquaintance';
}

function People({ game }: { game: Game }) {
  const s = game.state;
  const known = new Set(s.memory.map((m) => m.npcId));
  const people = Object.values(s.npcs)
    .filter((n) => n.relation || n.bond !== 'acquaintance' || known.has(n.id) || (n.context === 'work' && isAlive(n)))
    .sort((a, b) => Number(isAlive(b)) - Number(isAlive(a)) || (b.relation ? 1 : 0) - (a.relation ? 1 : 0) || b.relationship - a.relationship);
  if (people.length === 0) return <p className="empty">Nobody yet.</p>;
  return (
    <ul className="people">
      {people.map((n) => (
        <li key={n.id} className={isAlive(n) ? '' : 'dead'}>
          <div>
            <strong>{fullName(n)}</strong>
            <span className="meta">
              {relationWord(n)} · {isAlive(n) ? `${ageOf(n, s.day)}` : `died ${yearOfDay(n.deathDay!)}`}
            </span>
          </div>
          {isAlive(n) && <span className="opinion">{opinionWord(n.relationship)}</span>}
        </li>
      ))}
    </ul>
  );
}

function LifeLog({ game }: { game: Game }) {
  const s = game.state;
  const entries = s.log.slice(-60).reverse();
  return (
    <ol className="log">
      {entries.map((l, i) => (
        <li key={`${l.day}-${i}`} className={`log-${l.kind}`}>
          <span className="meta">
            {yearOfDay(l.day)} · age {l.age}
          </span>
          <strong>{l.title}</strong>
          <p>{l.text}</p>
        </li>
      ))}
    </ol>
  );
}

const INTERRUPT_LABELS = { danger: 'Danger and health', people: 'People (deaths, rivals)', money: 'Money and work', history: 'History and the news' } as const;

function Settings({ game, onChange, onQuit }: { game: Game; onChange: () => void; onQuit: () => void }) {
  const s = game.state;
  const job = s.player.job;
  return (
    <div className="settings">
      <h3>Stop fast-forward for…</h3>
      {(Object.keys(INTERRUPT_LABELS) as (keyof typeof INTERRUPT_LABELS)[]).map((k) => (
        <label key={k} className="toggle">
          <input
            data-nav
            type="checkbox"
            checked={s.settings.interrupts[k]}
            onChange={(e) => {
              s.settings.interrupts[k] = e.target.checked;
              onChange();
            }}
          />
          {INTERRUPT_LABELS[k]}
        </label>
      ))}
      {job && (
        <>
          <h3>Effort at work</h3>
          <div className="segmented">
            {INTENSITIES.map((i: Intensity) => (
              <button
                data-nav
                key={i}
                className={job.intensity === i ? 'active' : ''}
                onClick={() => {
                  game.setIntensity(i);
                  onChange();
                }}
              >
                {i === 'standard' ? 'Steady' : i === 'intense' ? 'All in' : i[0]!.toUpperCase() + i.slice(1)}
              </button>
            ))}
          </div>
        </>
      )}
      <h3>Game</h3>
      <p className="meta">{s.mode === 'ironman' ? 'Ironman — saved after every move.' : 'Free save.'}</p>
      <button data-nav onClick={onQuit}>
        Save and return to title
      </button>
    </div>
  );
}

function streetNoteFor(game: Game, location: StreetLocation): string {
  const s = game.state;
  switch (location.kind) {
    case 'home':
      return `${location.name} — home, ${s.player.neighbourhood}.`;
    case 'neighbour':
      return `${location.name} — ${neighbourNote(s.npcs)}.`;
    case 'school':
      return `${location.name} — ${educationText(game).toLowerCase()}.`;
    case 'shop':
      return `${location.name} — the shop on the corner.`;
    case 'bus_stop':
      return `${location.name} — buses into town every few minutes.`;
    case 'park':
      return `${location.name} — the park at the end of the street.`;
    default:
      return location.name;
  }
}

function neighbourNote(npcs: Record<string, Npc>): string {
  const next = Object.values(npcs)
    .filter((n) => isAlive(n) && n.context === 'neighbourhood')
    .sort((a, b) => b.relationship - a.relationship)[0];
  return next ? `${fullName(next)}, ${opinionWord(next.relationship).toLowerCase()}` : 'curtains drawn';
}
