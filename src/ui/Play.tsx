/**
 * The main play screen: character sidebar, the current card (or time controls), and tabbed side panels
 * (People, life log, Desk, settings). Only VISIBLE attributes are ever shown here (AGENTS.md invariant 6).
 */
import { WorldPanel } from './WorldPanel';
import { SchoolPanel } from './SchoolPanel';
import { CareerDoors } from './CareerDoors';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { formatDate, yearOfDay } from '../engine/calendar';
import type { Game, AdvanceMode } from '../engine/game';
import { formatMoney } from '../engine/money';
import { ageOf, fullName, isAlive, weeklyWage } from '../engine/sim';
import type { Npc } from '../engine/state';
import { careerById } from '../data/careers';
import { INTENSITIES, type Intensity } from '../minigames/types';
import type { RandomStream } from '../engine/rng';
import type { MinigameInput, MinigameModule } from '../minigames/types';
import { findMinigame, findPlayable } from './minigames';
import { MinigameHost } from './MinigameHost';
import { Desk } from './Desk';
import { PathSummary, PathsPanel } from './PathsPanel';
import { UpdatesPanel } from './UpdatesPanel';
import { PATH_LABELS, rankTitle } from '../paths/types';
import { inPrison, serviceWage } from '../paths/paths';
import { focusFirst, useNav } from './nav';
import { saveIdFor, saves } from './platform';
import { BusinessPanel, type MarketTarget } from './BusinessPanel';
import { PoliticsPanel } from './PoliticsPanel';
import { CasesPanel } from './CasesPanel';
import { ProjectStudio } from './ProjectStudio';
import { createRng } from '../engine/rng';
import { marketPortfolioResult, marketResult, publicAssets } from '../world/business';
import type { BusinessCompany } from '../engine/state';

/** A minigame being played: a work shift, or an upper-tier path action (the session bridge, engine/sessions.ts). */
interface ActiveShift {
  module: MinigameModule<HTMLElement>;
  input: MinigameInput;
  rng: RandomStream;
  kind: 'shift' | 'path';
  companyId?: string;
  assetId?: string;
}

type Tab = 'people' | 'log' | 'school' | 'career' | 'business' | 'politics' | 'cases' | 'world' | 'desk' | 'settings';
const TABS: Tab[] = ['people', 'log', 'school', 'career', 'business', 'politics', 'cases', 'world', 'desk', 'settings'];

function buildMarketInput(game: Game, target: MarketTarget, sessionId: string): MinigameInput | undefined {
  const company = target.kind === 'company' ? game.state.business?.companies.find((c) => c.id === target.id) : undefined;
  const asset = target.kind === 'asset' ? publicAssets(game.sim).find((x) => x.id === target.id) : undefined;
  if (!company && !asset) return undefined;
  const title = company?.name ?? asset!.name;
  const sector = company?.sector ?? asset!.sector;
  const quoteValue = company?.valuation ?? asset!.price;
  const cashReserves = company?.treasury ?? game.state.player.money;
  const skin = sector === 'memecoin' ? 'memecoin' : company && !company.public || company && (sector === 'media' || sector === 'tech') ? 'venture_equity' : 'equities';
  const cap = (units: bigint) => Number(units > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : units);
  const year = yearOfDay(game.state.day);
  const city = company?.city ?? asset?.city ?? game.state.city;
  return {
    sessionId, archetype: 'market_terminal',
    skin: { id: skin, jobId: company ? 'business_owner' : 'investor', label: `${title} market desk`, palette: city === 'new_york' ? 'financial_district' : 'city_exchange' },
    intensity: 'standard', difficulty: Math.min(0.85, 0.35 + ((company?.auditHeat ?? 0) / 300) + (asset?.volatility ?? 0)), year, city,
    attributes: {}, mastery: 0, targetDurationSec: 120,
    params: {
      companyName: title, sector, valuation: cap(quoteValue.units), cashReserves: cap(cashReserves.units),
      debt: company ? cap(company.debt.units) : 0, stakeTargetPct: company?.equityPct ?? 0,
      sharePrice: company ? cap(company.sharePrice.units) : cap(asset?.price.units ?? 0n), ticker: company?.ticker ?? asset?.ticker,
      regime: year >= 2008 && year <= 2009 ? 'credit-crunch' : year >= 2020 ? 'inflationary' : 'historical-cycle',
      newsContext: `${sector} market: ${company ? `cash ${formatMoney(company.treasury, { date: game.state.day })}, debt ${formatMoney(company.debt, { date: game.state.day })}, ${company.units} units, reputation ${company.reputation}` : `${asset!.ticker} ${asset!.name}, volatility ${Math.round(asset!.volatility * 100)}%`}`,
    },
  };
}

export function Play({ game, onDeath, onQuit }: { game: Game; onDeath: () => void; onQuit: () => void }) {
  const [, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('people');
  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    void saves.write(saveIdFor(game.state.seed), game.save());
  }, [game]);

  const s = game.state;
  const card = game.currentCard;

  // "Work a shift": only offered when a minigame module exists for this job's archetype.
  const archetype = game.shiftArchetype;
  const [shiftModule, setShiftModule] = useState<MinigameModule<HTMLElement>>();
  const [shift, setShift] = useState<ActiveShift>();
  const [shiftNote, setShiftNote] = useState<string>();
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
    setShift({ module: shiftModule, ...begun, kind: 'shift' });
  };
  const startPathSession = (actionId: string) => {
    void findPlayable(game.pathSessionArchetypes(actionId)).then((found) => {
      const begun = found && game.beginPathSession(actionId, found.archetype);
      if (!found || !begun) return;
      setShiftNote(undefined);
      setShift({ module: found.module, ...begun, kind: 'path' });
    });
  };
  const startMarket = (target: MarketTarget) => {
    void findMinigame('market_terminal').then((module) => {
      if (!module) return;
      const sessionId = `market_${game.state.nextId++}`;
      const input = buildMarketInput(game, target, sessionId); if (!input) return;
      setShiftNote(undefined); setShift({ module, input, rng: createRng(game.state.seed, sessionId), kind: 'path', ...(target.kind === 'company' ? { companyId: target.id } : { assetId: target.id }) });
    });
  };
  const autoResolveMarket = (target: MarketTarget) => {
    void findMinigame('market_terminal').then((module) => {
      if (!module) { setShiftNote('The market terminal is unavailable; no trade was placed.'); return; }
      const sessionId = `market_auto_${game.state.nextId++}`;
      const input = buildMarketInput(game, target, sessionId); if (!input) return;
      const result = module.autoResolve(input, createRng(game.state.seed, sessionId));
      try {
        if (target.kind === 'company') marketResult(game.sim, target.id, result);
        else marketPortfolioResult(game.sim, target.id, result);
        setShiftNote(`Market session auto-resolved at ${result.grade}; its return was capped by the minigame contract.`);
        refresh(); focusFirst('.time [data-nav]');
      } catch (error) { setShiftNote(`Market trade was not applied: ${(error as Error).message}`); }
    });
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

  useEffect(() => focusFirst('.card [data-nav], .time [data-nav]'), [card?.id, card?.outcome]);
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
            if (shift.companyId) { marketResult(game.sim, shift.companyId, result); note = `Market session closed at ${result.grade}; company treasury, valuation, and share price updated.`; }
            else if (shift.assetId) { marketPortfolioResult(game.sim, shift.assetId, result); note = `Market session closed at ${result.grade}; portfolio cash and asset quote updated.`; }
            else note = shift.kind === 'path' ? game.recordPathSession(result) : game.recordShift(result);
          } catch (e) {
            console.error('invalid minigame result', e);
            if (shift.companyId || shift.assetId) { /* market session does not reserve a path action */ }
            else if (shift.kind === 'path') game.cancelPathSession();
            else game.cancelShift();
            note = 'The session could not be counted (the minigame returned an invalid result).';
          }
          endShift(note);
        }}
        onAbandon={() => endShift(shift.companyId || shift.assetId ? 'Market session abandoned; no portfolio changes were applied.' : shift.kind === 'path' ? game.abandonPathSession() : game.abandonShift())}
      />
    );
  }

  return (
    <div className="play">
      <Sidebar game={game} />
      <main className="stage">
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
              {t === 'people' ? 'People' : t === 'log' ? 'Life' : t === 'school' ? 'School' : t === 'career' ? 'Career' : t === 'business' ? 'Business' : t === 'politics' ? 'Politics' : t === 'cases' ? 'Cases' : t === 'world' ? 'World' : t === 'desk' ? 'Desk' : 'Settings'}
            </button>
          ))}
        </div>
        {tab === 'people' && <People game={game} />}
        {tab === 'log' && <LifeLog game={game} />}
        {tab === 'career' && <CareerLedger game={game} onChange={refresh} onPlay={startPathSession} />}
        {tab === 'business' && <><BusinessPanel game={game} onChange={refresh} onMarket={startMarket} onAutoMarket={autoResolveMarket} /><ProjectStudio game={game} onChange={refresh} /></>}
        {tab === 'politics' && <PoliticsPanel game={game} onChange={refresh} />}
        {tab === 'cases' && <CasesPanel game={game} onChange={refresh} />}
        {tab === 'school' && <SchoolPanel game={game} onChange={refresh} />}
        {tab === 'world' && <WorldPanel game={game} />}
        {tab === 'desk' && <Desk game={game} onChange={refresh} />}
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
        {!job && <p className="meta">{notWorkingText(game)}</p>}
      </Section>
      {(Object.values(p.paths).some((path) => path.active || path.busy || path.heat >= 15)) && (
        <Section title="Other lives">
          <PathSummary game={game} />
        </Section>
      )}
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
  if (n.bond === 'ex_partner') return 'Former partner';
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
    .sort((a, b) => Number(isAlive(b)) - Number(isAlive(a)) || b.relationship - a.relationship);
  const groups = [
    { title: 'Family', members: people.filter((n) => n.relation) },
    { title: 'Partners', members: people.filter((n) => !n.relation && (n.bond === 'partner' || n.bond === 'spouse' || n.bond === 'ex_partner')) },
    { title: 'Friends and circle', members: people.filter((n) => !n.relation && !['partner', 'spouse', 'ex_partner', 'acquaintance'].includes(n.bond)) },
    { title: 'Others', members: people.filter((n) => !n.relation && n.bond === 'acquaintance') },
  ].filter((group) => group.members.length > 0);
  if (people.length === 0) return <p className="empty">Nobody yet.</p>;
  return (
    <div className="people-groups">
      {groups.map((group) => (
        <section key={group.title} className="people-group">
          <h3>{group.title}</h3>
          <ul className="people">
            {group.members.map((n) => (
              <li key={n.id} className={isAlive(n) ? '' : 'dead'}>
                <div>
                  <strong>{fullName(n)}</strong>
                  <span className="meta">{relationWord(n)} · {isAlive(n) ? `${ageOf(n, s.day)}${n.occupation ? ` · ${n.occupation}` : ''}` : `died ${yearOfDay(n.deathDay!)}`}</span>
                </div>
                {isAlive(n) && <span className="opinion">{opinionWord(n.relationship)}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}


/** What the sidebar says when there is no civilian job: prison, service, retirement or study. */
function notWorkingText(game: Game): string {
  const p = game.state.player;
  if (inPrison(game.sim)) return 'In prison';
  const service = serviceWage(game.sim);
  for (const id of ['military', 'intelligence'] as const) {
    if (p.paths[id].active && service) return `${rankTitle(id, p.paths[id], game.state.region)} · ${formatMoney(service, { date: game.state.day })} a week`;
  }
  return p.retired ? 'Retired' : p.education.stage === 'finished' ? 'Not working' : educationText(game);
}

function CareerLedger({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const state = game.state;
  const paths = state.player.paths;
  const servicePath = paths.military.active ? 'military' : paths.intelligence.active ? 'intelligence' : undefined;
  const job = state.player.job;
  const career = job && careerById(job.careerId);
  const history = state.log.filter((entry) => ['New job', 'Promotion', 'Let Go', 'Retirement'].includes(entry.title)).slice(-30).reverse();
  return (
    <div className="career-ledger">
      <section className="career-current">
        <h3>Current work</h3>
        {job && career ? (
          <>
            <h2>{career.titles[job.level]}</h2>
            <p className="meta">Since {yearOfDay(job.startDay)} · {formatMoney(weeklyWage(game.sim), { date: state.day })} a week</p>
            <Bar label="Performance" value={Math.round(job.performance * 100)} tone="good" />
            <Bar label="Mastery" value={Math.round(job.mastery * 100)} tone="good" />
          </>
        ) : servicePath ? (
          <>
            <h2>{rankTitle(servicePath, paths[servicePath], state.region)}</h2>
            <p className="meta">{PATH_LABELS[servicePath].name} · {notWorkingText(game).split(' · ').slice(1).join(' · ')}</p>
          </>
        ) : <p className="meta">{inPrison(game.sim) ? 'Serving a prison sentence.' : state.player.retired ? 'Retired from work.' : 'No current job.'}</p>}
      </section>
      <CareerDoors game={game} />
      <SessionHistory game={game} />
      <PathsPanel game={game} onChange={onChange} onPlay={onPlay} />
      <section className="career-history">
        <h3>Career history</h3>
        {history.length ? (
          <ol className="career-entries">
            {history.map((entry, i) => <li key={`${entry.day}-${i}`}><span className="meta">{yearOfDay(entry.day)} · age {entry.age}</span><strong>{entry.title}</strong><p>{entry.text}</p></li>)}
          </ol>
        ) : <p className="empty">Your work history will collect here.</p>}
      </section>
    </div>
  );
}

const GRADE_LABEL: Record<string, string> = { fail: 'Disaster', poor: 'Poor', fair: 'Fair', good: 'Good', excellent: 'Excellent' };

/** Recent minigame sessions (played and auto-resolved) from the session bridge. */
function SessionHistory({ game }: { game: Game }) {
  const recent = (game.state.sessions ?? []).slice(-8).reverse();
  if (recent.length === 0) return null;
  return (
    <section className="career-history session-history">
      <h3>Recent sessions</h3>
      <ol className="career-entries">
        {recent.map((r, i) => (
          <li key={`${r.day}-${i}`}>
            <span className="meta">
              {yearOfDay(r.day)} · {r.played ? 'played' : 'left to chance'}
            </span>
            <strong>{r.label}</strong>
            <p>{r.completed ? GRADE_LABEL[r.grade] : 'Walked away'}</p>
          </li>
        ))}
      </ol>
    </section>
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
      <UpdatesPanel beforeInstall={onChange} />
    </div>
  );
}
