/**
 * The main play screen: character sidebar, the current card (or time controls), and tabbed side panels
 * (People, life log, Desk, settings). Only VISIBLE attributes are ever shown here (AGENTS.md invariant 6).
 */
import { WorldPanel } from './WorldPanel';
import { SchoolPanel } from './SchoolPanel';
import { CareerDoors } from './CareerDoors';
import { JobMarket } from './Openings';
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
import { MinigameErrorBoundary } from './MinigameErrorBoundary';
import { Desk } from './Desk';
import { PathSummary, PathsPanel } from './PathsPanel';
import { UpdatesPanel } from './UpdatesPanel';
import { PATH_LABELS, rankTitle } from '../paths/types';
import { inPrison, serviceWage } from '../paths/paths';
import { focusFirst, useNav } from './nav';
import { saveIdFor, saves } from './platform';
import { BusinessPanel } from './BusinessPanel';
import { PoliticsPanel } from './PoliticsPanel';
import { CasesPanel } from './CasesPanel';
import { Group, PanelHead, Pill, Pills, stageWord } from './kit';
import { ProjectStudio } from './ProjectStudio';
import { LifeArc, PeopleWeb } from './Analytics';
import { IdentityLine, ObjectivesBox, PulseStrip, RivalWatch, SceneHeader, StageColumns, Ticker, WaitingOn, nextMilestone, waitingOn } from './Stage';
import type { BridgeSpec } from '../engine/bridges';
import { PrisonBanner, PrisonPanel, PrisonStage } from './Prison';

/** A minigame being played: a work shift, or an upper-tier path action (the session bridge, engine/sessions.ts). */
interface ActiveShift {
  module: MinigameModule<HTMLElement>;
  input: MinigameInput;
  rng: RandomStream;
  kind: 'shift' | 'path' | 'bridge';
}

type Tab = 'people' | 'log' | 'school' | 'career' | 'business' | 'politics' | 'cases' | 'world' | 'desk' | 'settings' | 'custody';
const TABS: Tab[] = ['people', 'log', 'school', 'career', 'business', 'politics', 'cases', 'world', 'desk', 'settings'];
const TAB_LABEL: Record<Tab, string> = { people: 'People', log: 'Life', school: 'School', career: 'Career', business: 'Business', politics: 'Politics', cases: 'Cases', world: 'World', desk: 'Desk', settings: 'Settings', custody: 'Custody' };

export function Play({ game, onDeath, onQuit }: { game: Game; onDeath: () => void; onQuit: () => void }) {
  const [, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('people');
  const [wideBusiness, setWideBusiness] = useState(false);
  const changeTab = (next: Tab) => {
    setWideBusiness(next === 'business');
    setTab(next);
  };
  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    void saves.write(saveIdFor(game.state.seed), game.save());
  }, [game]);

  const s = game.state;
  const imprisoned = inPrison(game.sim);
  const shownTabs: Tab[] = imprisoned ? ['custody', 'people', 'log', 'desk'] : TABS;
  const activeTab: Tab = imprisoned ? (shownTabs.includes(tab) ? tab : 'custody') : tab === 'custody' ? 'people' : tab;
  const card = game.currentCard;
  // A card is dated with the calendar it is read on, which only ever moves forward: a card queued earlier (a played
  // session's follow-up, a trial after an arrest) never pulls the date shown back behind the sidebar's.
  const cardDay = card ? Math.max(card.day, s.day) : s.day;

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
  /** World-bridge sessions (engine/bridges.ts): play if a real module exists, otherwise resolve on stats. */
  const startBridge = (spec: BridgeSpec) => {
    const why = game.bridgeUnavailable(spec);
    if (why) { setShiftNote(why); return; }
    void findPlayable([game.bridgeArchetype(spec)]).then((found) => {
      if (!found) { autoBridge(spec); return; }
      const begun = game.beginBridgeSession(spec);
      if (!begun) return;
      setShiftNote(undefined);
      setShift({ module: found.module, ...begun, kind: 'bridge' });
    });
  };
  const autoBridge = (spec: BridgeSpec) => {
    try {
      setShiftNote(game.autoBridgeSession(spec));
      refresh();
      focusFirst('.card [data-nav], .time [data-nav]');
    } catch (error) {
      setShiftNote(`Nothing was applied: ${(error as Error).message}`);
    }
  };
  /** A card choice that can be played (trial, parole board, press): launch it, or answer it the ordinary way. */
  const chooseOrPlay = (id: string) => {
    const spec = game.cardSession(id);
    if (!spec) { choose(id); return; }
    void findPlayable([game.bridgeArchetype(spec)]).then((found) => {
      const begun = found && game.beginBridgeSession(spec);
      if (!found || !begun) { choose(id); return; }
      setShiftNote(undefined);
      setShift({ module: found.module, ...begun, kind: 'bridge' });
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
    if (wideBusiness && game.currentCard) setWideBusiness(false);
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
      back: () => (wideBusiness ? setWideBusiness(false) : onQuit()),
      bumper: (d) => setTab((current) => { const menu = imprisoned ? ['custody', 'people', 'log', 'desk'] as Tab[] : TABS; const index = menu.indexOf(current); const next = menu[(Math.max(0, index) + d + menu.length) % menu.length]!; setWideBusiness(next === 'business'); return next; }),
      digit: (n) => {
        if (card && !card.outcome && card.choices[n - 1]) chooseOrPlay(card.choices[n - 1]!.id);
      },
    },
    !shift,
  );

  if (shift) {
    return (
      <MinigameErrorBoundary key={shift.input.sessionId} onFailure={() => shift.kind === 'bridge' ? game.cancelBridgeSession() : shift.kind === 'path' ? game.cancelPathSession() : game.cancelShift()}>
      <MinigameHost
        module={shift.module}
        input={shift.input}
        rng={shift.rng}
        onFinish={(result) => {
          let note: string;
          try {
            note = shift.kind === 'bridge' ? game.recordBridgeSession(result) : shift.kind === 'path' ? game.recordPathSession(result) : game.recordShift(result);
          } catch (e) {
            console.error('invalid minigame result', e);
            if (shift.kind === 'bridge') game.cancelBridgeSession();
            else if (shift.kind === 'path') game.cancelPathSession();
            else game.cancelShift();
            note = 'The session could not be counted (the minigame returned an invalid result).';
          }
          endShift(note);
        }}
        onAbandon={() => endShift(shift.kind === 'bridge' ? game.abandonBridgeSession() : shift.kind === 'path' ? game.abandonPathSession() : game.abandonShift())}
      />
      </MinigameErrorBoundary>
    );
  }

  return (
    <div className={`play${wideBusiness && activeTab === 'business' ? ' play-wide-business' : ''}`}>
      <Sidebar game={game} />
      <main className={`stage ${card ? 'stage-card' : 'stage-time'}`}>
        {imprisoned ? <PrisonBanner game={game} /> : <><SceneHeader game={game} compact={Boolean(card)} /><Ticker game={game} /></>}
        {card ? (
          <article className={`card card-${card.source} card-cat-${card.category} ${card.choices.length > 0 && !card.outcome ? 'card-decision' : ''}`}>
            <p className="card-kicker">
              {card.source === 'history' ? 'In the news' : card.source === 'karma' ? 'From the past' : card.category} ·{' '}
              {formatDate(cardDay, s.region)}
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
                  <button data-nav key={c.id} onClick={() => chooseOrPlay(c.id)}>
                    <span className="key">{i + 1}</span>
                    <span>
                      {c.label}
                      {game.cardSession(c.id) && <span className="choice-tag">Played</span>}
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
          imprisoned ? <PrisonStage game={game} onAdvance={advance} /> : <TimeDesk game={game} shiftNote={shiftNote} canShift={Boolean(shiftModule && s.player.job)} onShift={startShift} onAdvance={advance} onTab={changeTab} />
        )}
      </main>
      <aside className="panel">
        <div className="tabs" role="tablist">
          {shownTabs.map((t) => {
            const badge = t === 'desk' ? game.state.inbox.filter((i) => !i.read).length : t === 'cases' ? (s.justiceLedger ?? []).filter((c) => c.status === 'charged').length : 0;
            return (
              <button key={t} role="tab" aria-selected={activeTab === t} className={activeTab === t ? 'active' : ''} onClick={() => changeTab(t)}>
                {TAB_LABEL[t]}
                {badge > 0 && <span className="tab-badge">{badge > 99 ? '99+' : badge}</span>}
              </button>
            );
          })}
        </div>
        <div className="panel-body" key={activeTab} role="tabpanel" aria-label={TAB_LABEL[activeTab]}>
          {activeTab === 'custody' && <PrisonPanel game={game} onChange={refresh} onPlay={startPathSession} />}
          {activeTab === 'people' && <People game={game} />}
          {activeTab === 'log' && <LifeLog game={game} />}
          {activeTab === 'career' && <CareerLedger game={game} onChange={refresh} onPlay={startPathSession} />}
          {activeTab === 'business' && (
            <>
              <BusinessPanel game={game} wide={wideBusiness} onToggleWide={() => setWideBusiness(true)} onExitWorkspace={() => changeTab('people')} onAdvance={advance} onChange={refresh} />
              <ProjectStudio game={game} onChange={refresh} />
            </>
          )}
          {activeTab === 'politics' && <PoliticsPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
          {activeTab === 'cases' && <CasesPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
          {activeTab === 'school' && <SchoolPanel game={game} onChange={refresh} />}
          {activeTab === 'world' && <WorldPanel game={game} />}
          {activeTab === 'desk' && <Desk game={game} onChange={refresh} />}
          {activeTab === 'settings' && <Settings game={game} onChange={refresh} onQuit={onQuit} />}
        </div>
      </aside>
    </div>
  );
}

/** The command desk between cards: who and when, pulse, the next milestone, time controls, and what needs you. */
function TimeDesk({ game, shiftNote, canShift, onShift, onAdvance, onTab }: { game: Game; shiftNote?: string; canShift: boolean; onShift: () => void; onAdvance: (m: AdvanceMode) => void; onTab: (t: Tab) => void }) {
  const s = game.state;
  const waiting = waitingOn(game);
  const urgent = waiting.filter((w) => w.urgency === 'high').length;
  const milestone = nextMilestone(game);
  return (
    <section className="time">
      <div className="time-head">
        <IdentityLine game={game} />
        <h2>
          {s.player.firstName}, aged {game.age}
        </h2>
        {milestone && (
          <div className="milestone" title={`${s.player.firstName} ${milestone.text} at ${milestone.age}`}>
            <span>
              Next: {milestone.text} at {milestone.age}
              <em>{milestone.monthsAway <= 1 ? 'any day now' : milestone.monthsAway < 24 ? `in ${milestone.monthsAway} months` : `in ${Math.round(milestone.monthsAway / 12)} years`}</em>
            </span>
            <div className="milestone-track">
              <div style={{ width: `${Math.max(2, Math.min(100, milestone.progress))}%` }} />
            </div>
          </div>
        )}
      </div>
      <PulseStrip game={game} />
      <div className="time-buttons">
        <button data-nav data-autofocus className="primary advance" onClick={() => onAdvance('next')}>
          Continue
          <small>{urgent ? `${urgent} urgent matter${urgent > 1 ? 's' : ''} waiting` : 'until something happens'}</small>
        </button>
        <button data-nav onClick={() => onAdvance('month')}>
          A month
          <small>stops for choices</small>
        </button>
        <button data-nav onClick={() => onAdvance('year')}>
          A year
          <small>stops for choices</small>
        </button>
        {canShift && (
          <button data-nav className="btn-play" onClick={onShift}>
            Take charge
            <small>a high-stakes shift</small>
          </button>
        )}
      </div>
      {shiftNote && <p className="shift-note">{shiftNote}</p>}
      <StageColumns>
        <WaitingOn items={waiting} onTab={onTab} />
        <ObjectivesBox game={game} />
        <RivalWatch game={game} />
      </StageColumns>
    </section>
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
      <Pills>
        <Pill label="Age" value={game.age} tone="accent" />
        <Pill value={stageWord(game.age)} />
        <Pill value={p.neighbourhood} title="Neighbourhood" />
      </Pills>
      <p className="meta">{formatDate(s.day, s.region)}</p>
      <Section title="Money">
        <div className="money-card">
          <p className="money">{formatMoney(p.money, { date: s.day })}</p>
          {job && career && (
            <p className="meta">
              {career.titles[job.level]} · {formatMoney(weeklyWage(game.sim), { date: s.day })} a week
            </p>
          )}
          {!job && <p className="meta">{notWorkingText(game)}</p>}
        </div>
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
  const living = people.filter(isAlive).length;
  return (
    <div className="people-groups">
      <PanelHead kicker="People" title="Your circle">
        <Pills>
          <Pill label="Known" value={people.length} />
          <Pill label="Living" value={living} />
        </Pills>
      </PanelHead>
      <PeopleWeb state={s} />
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
      <header className="panel-head">
        <p className="panel-kicker">Career</p>
        <h2>{job && career ? career.titles[job.level] : servicePath ? rankTitle(servicePath, paths[servicePath], state.region) : 'Current work'}</h2>
        {job && career ? (
          <>
            <Pills>
              <Pill label="Wage" value={`${formatMoney(weeklyWage(game.sim), { date: state.day })}/wk`} tone="good" />
              <Pill label="Since" value={yearOfDay(job.startDay)} />
            </Pills>
            <Bar label="Performance" value={Math.round(job.performance * 100)} tone="good" />
            <Bar label="Mastery" value={Math.round((job.mastery / 20) * 100)} tone="good" />
          </>
        ) : servicePath ? (
          <p className="meta">{PATH_LABELS[servicePath].name} · {notWorkingText(game).split(' · ').slice(1).join(' · ')}</p>
        ) : (
          <p className="meta">{inPrison(game.sim) ? 'Serving a prison sentence.' : state.player.retired ? 'Retired from work.' : game.age < 16 ? `Work starts after school. You are ${game.age}.` : 'No current job.'}</p>
        )}
      </header>
      <JobMarket game={game} onChange={onChange} />
      <CareerDoors game={game} />
      <SessionHistory game={game} />
      <PathsPanel game={game} onChange={onChange} onPlay={onPlay} />
      <Group title="Career history" meta={history.length ? `${history.length} entries` : undefined} collapsible open={history.length > 0 && history.length <= 6}>
        {history.length ? (
          <ol className="career-entries">
            {history.map((entry, i) => <li key={`${entry.day}-${i}`}><span className="meta">{yearOfDay(entry.day)} · age {entry.age}</span><strong>{entry.title}</strong><p>{entry.text}</p></li>)}
          </ol>
        ) : <p className="meta">Your work history will collect here.</p>}
      </Group>
    </div>
  );
}

const GRADE_LABEL: Record<string, string> = { fail: 'Disaster', poor: 'Poor', fair: 'Fair', good: 'Good', excellent: 'Excellent' };

/** Recent minigame sessions (played and auto-resolved) from the session bridge. */
function SessionHistory({ game }: { game: Game }) {
  const recent = (game.state.sessions ?? []).slice(-8).reverse();
  if (recent.length === 0) return null;
  return (
    <Group title="Recent sessions" meta={`${recent.length} shown`} collapsible>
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
    </Group>
  );
}

function LifeLog({ game }: { game: Game }) {
  const s = game.state;
  const entries = s.log.slice(-60).reverse();
  return (
    <>
    <PanelHead kicker="Life" title="The story so far" />
    <LifeArc state={s} />
    <h3 className="drawer-sub">Log</h3>
    <p className="meta">The latest {entries.length} entries; the whole life is in the Chronicle at the end.</p>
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
    </>
  );
}

const INTERRUPT_LABELS = { danger: 'Danger and health', people: 'People (deaths, rivals)', money: 'Money and work', history: 'History and the news' } as const;

function Settings({ game, onChange, onQuit }: { game: Game; onChange: () => void; onQuit: () => void }) {
  const s = game.state;
  const job = s.player.job;
  return (
    <div className="settings">
      <PanelHead kicker="Settings" title="How you play" />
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
