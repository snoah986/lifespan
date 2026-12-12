/**
 * The main play screen: character sidebar, the current card (or time controls), and tabbed side panels
 * (people, life log, settings). Only VISIBLE attributes are ever shown here (AGENTS.md invariant 6).
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { formatDate, yearOfDay } from '../engine/calendar';
import type { Game, AdvanceMode } from '../engine/game';
import { formatMoney } from '../engine/money';
import { ageOf, fullName, isAlive, weeklyWage } from '../engine/sim';
import type { Npc } from '../engine/state';
import { careerById } from '../data/careers';
import { INTENSITIES, type Intensity, type MinigameInput } from '../minigames/types';
import { playableFor } from '../minigames/registry';
import { MinigameHost } from './MinigameHost';
import { StreetPanel } from './StreetPanel';
import { Desk } from './Desk';
import { focusFirst, useNav } from './nav';
import { saveIdFor, saves } from './platform';

type Tab = 'people' | 'log' | 'settings';
const TABS: Tab[] = ['people', 'log', 'settings'];

export function Play({ game, onDeath, onQuit }: { game: Game; onDeath: () => void; onQuit: () => void }) {
  const [, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('people');
  const [shift, setShift] = useState<MinigameInput>();
  const [desk, setDesk] = useState(false);
  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    void saves.write(saveIdFor(game.state.seed), game.save());
  }, [game]);

  const s = game.state;
  const card = game.currentCard;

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

  const playable = playableFor(game.jobArchetype);
  const shiftStatus = playable ? game.shiftStatus() : undefined;
  const startShift = () => {
    if (shiftStatus?.ok) setShift(shiftStatus.input);
  };

  useEffect(() => focusFirst('.card [data-nav], .time [data-nav]'), [card?.id, card?.outcome, shift, desk]);
  useNav({
    back: onQuit,
    bumper: (d) => setTab((t) => TABS[(TABS.indexOf(t) + d + TABS.length) % TABS.length]!),
    digit: (n) => {
      if (card && !card.outcome && card.choices[n - 1]) choose(card.choices[n - 1]!.id);
    },
  });

  if (desk) {
    return (
      <Desk
        game={game}
        onClose={() => {
          setDesk(false);
          refresh();
        }}
      />
    );
  }

  if (shift && playable) {
    return (
      <MinigameHost
        game={game}
        playable={playable}
        input={shift}
        onClose={(played) => {
          setShift(undefined);
          if (played) refresh();
        }}
      />
    );
  }

  return (
    <div className="play">
      <Sidebar game={game} onDesk={() => setDesk(true)} />
      <main className="stage">
        <StreetPanel game={game} />
        <div className="stage-body">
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
            </div>
            {shiftStatus && (
              <div className="work-action">
                <button data-nav disabled={!shiftStatus.ok} onClick={startShift}>
                  Work a shift
                </button>
                <span className="meta">{shiftStatus.ok ? 'Play this month\'s work yourself.' : shiftStatus.reason}</span>
              </div>
            )}
            <p className="hint">Fast-forward stops for choices and for anything you've asked to be told about.</p>
          </section>
        )}
        </div>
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

function Sidebar({ game, onDesk }: { game: Game; onDesk: () => void }) {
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
      <button data-nav className="desk-button" onClick={onDesk}>
        <span>The Desk</span>
        {game.unreadMail > 0 ? <span className="badge">{game.unreadMail} new</span> : <span className="meta">Letters{game.state.mail.some((m) => m.medium === 'email') ? ' and email' : ''}</span>}
      </button>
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
