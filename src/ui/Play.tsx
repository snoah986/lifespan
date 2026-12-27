/**
 * The main play screen: character sidebar, the current card (or time controls), and tabbed side panels
 * (People, life log, Desk, settings). Only VISIBLE attributes are ever shown here (AGENTS.md invariant 6).
 */
import { WorldPanel } from './WorldPanel';
import { SchoolPanel } from './SchoolPanel';
import { CareerPanel } from './CareerPanel';
import { CrimePanel } from './CrimePanel';
import { PublicLifePanel } from './PublicLifePanel';
import { PropertyPanel } from './PropertyPanel';
import { FamilyPanel } from './FamilyPanel';
import { LifestylePanel } from './LifestylePanel';
import { VICE_DEFS, activeInjuries, addictionLabel, computeParanoia, recoveryOptions, seekRecovery, useVice } from '../systems/vices';
import { activeMedicalEpisodes, injuryCareCost, seekInjuryCare } from '../systems/medical';
import { MEMOIR_KINDS, groomHeir, heirPreview, heirSummary, legacyTitleFor, memoirEligible, releaseWork, worksOf } from '../systems/memoir';
import { arcLabel, arcOf, innerCircle, investInNpc, loyaltyOf, snitchRiskOf } from '../systems/npcMemory';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { formatDate, yearOfDay } from '../engine/calendar';
import { categoryLabel, lifeEventTitle, reputationTagLabel } from '../engine/lifeEvents';
import type { Game, AdvanceMode, AdvanceResult } from '../engine/game';
import { laterInLife, turningPoint, type DrawerTab, type TabAccess } from '../engine/earlyLife';
import { formatMoney } from '../engine/money';
import { estateValue } from '../engine/annals';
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
import { PathSummary } from './PathsPanel';
import { UpdatesPanel } from './UpdatesPanel';
import { rankTitle } from '../paths/types';
import { inPrison, serviceWage } from '../paths/paths';
import { focusFirst, useNav } from './nav';
import { saveIdFor, saves } from './platform';
import { BusinessPanel } from './BusinessPanel';
import { PoliticsPanel } from './PoliticsPanel';
import { CasesPanel } from './CasesPanel';
import { Action, Group, OutcomeTags, PanelHead, Pill, Pills, stageWord } from './kit';
import { LifeArc, PeopleWeb } from './Analytics';
import { IdentityLine, ObjectivesBox, PulseStrip, RivalWatch, SceneHeader, StageColumns, Ticker, WaitingOn, nextMilestone, waitingOn } from './Stage';
import type { BridgeSpec } from '../engine/bridges';
import { PrisonBanner, PrisonPanel, PrisonStage } from './Prison';
import { RoyaltyPanel } from './RoyaltyPanel';
import { LawPanel } from './LawPanel';
import { EmpirePanel } from './EmpirePanel';
import { FootballWorkspace } from './FootballWorkspace';
import { DomainBar, PriorityTransmission, QuickJump, Starfield, WorkspaceHeader, useQuickJumpHotkey } from './shell/Shell';
import { domainById, domainForTab, isPriorityTransmission, visibleDomains } from './shell/domains';
import { NotableWorkspace } from './notable/workspaces';
import { NotableEntryScene, NotableOutreachTransmission, NotableScenarioOverlay } from './notable/Overlays';
import { activeCareerForTab } from '../notable/engine';
import type { NotableCareerId } from '../notable/types';
import { resolveAndDismiss } from './cardActions';
import { WorkspaceCanvas } from './WorkspaceCanvas';

/** A minigame being played: a work shift, or an upper-tier path action (the session bridge, engine/sessions.ts). */
interface ActiveShift {
  module: MinigameModule<HTMLElement>;
  input: MinigameInput;
  rng: RandomStream;
  kind: 'shift' | 'path' | 'bridge';
}

type Tab = DrawerTab | 'custody' | 'later' | 'football' | 'service' | 'founder' | 'finance';
const TABS: Tab[] = ['people', 'log', 'family', 'school', 'career', 'fame', 'football', 'service', 'crime', 'business', 'founder', 'finance', 'property', 'lifestyle', 'politics', 'crown', 'law', 'empire', 'cases', 'world', 'desk', 'settings'];
const TAB_LABEL: Record<Tab, string> = { people: 'People', log: 'Life', family: 'Love', school: 'School', career: 'Career', fame: 'Public Life', football: 'Football', service: 'Service', crime: 'Crime', business: 'Business', founder: 'Founder', finance: 'Finance', property: 'Property', lifestyle: 'Lifestyle', politics: 'Politics', crown: 'Crown', law: 'Law', empire: 'Empire', cases: 'Cases', world: 'World', desk: 'Desk', settings: 'Settings', custody: 'Custody', later: 'Later in life' };

export function Play({ game, onDeath, onQuit }: { game: Game; onDeath: () => void; onQuit: () => void }) {
  const [, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('people');
  const [wideBusiness, setWideBusiness] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [entryCareer, setEntryCareer] = useState<NotableCareerId>();
  const [actionToast, setActionToast] = useState<string>();
  const changeTab = (next: Tab) => {
    setWideBusiness(next === 'business');
    setTab(next);
  };
  const refresh = useCallback(() => {
    game.checkNotableOutreach();
    setTick((t) => t + 1);
    void saves.write(saveIdFor(game.state.seed), game.save());
  }, [game]);

  // One weekly check when the desk first opens, so a life already above the threshold hears from a scout.
  useEffect(() => {
    if (game.checkNotableOutreach()) setTick((t) => t + 1);
  }, [game]);

  const s = game.state;
  const imprisoned = inPrison(game.sim);
  // Early life: adult systems wait under "Later in life" until the life reaches them (engine/earlyLife.ts).
  const later = imprisoned ? [] : laterInLife(game.sim);
  // Football only enters the bar once the life has a club (Contextual Domains).
  const footballVisible = Boolean(s.player.football || s.notable?.tracks?.footballer?.active);
  const shownTabs: Tab[] = imprisoned
    ? ['custody', 'people', 'log', 'desk']
    : [
        ...TABS.filter((t) => t !== 'football' || footballVisible)
          .filter((t) => t !== 'service' || Boolean(s.notable?.tracks?.service?.active))
          .filter((t) => t !== 'founder' || Boolean(s.notable?.tracks?.founder?.active))
          .filter((t) => t !== 'finance' || Boolean(s.notable?.tracks?.finance?.active))
          .filter((t) => !later.some((l) => l.tab === t)),
        ...(later.length ? (['later'] as Tab[]) : []),
      ];
  const activeTab: Tab = shownTabs.includes(tab) ? tab : imprisoned ? 'custody' : 'people';
  const activeDomain = domainForTab(activeTab, s);
  // The launcher lists only workspaces whose domain is unlocked in this life.
  const unlocked = new Set(visibleDomains(s).map((d) => d.id));
  const launcherTabs = shownTabs.filter((t) => unlocked.has(domainForTab(t, s)));
  const card = game.currentCard;
  const activeNotable = activeCareerForTab(game.sim, activeTab);
  // Keep the normal layout while an entry scene is open, so its result (rank, tier, rejection) is actually seen.
  const notableMode = Boolean(activeNotable) && !card && !entryCareer;
  const priorityCard = isPriorityTransmission(card) ? card : undefined;
  useQuickJumpHotkey(() => setJumpOpen(true), !jumpOpen);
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
      focusFirst('[data-nav][data-autofocus], .time [data-nav]');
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
  const endShift = (note: string, kind: ActiveShift['kind']) => {
    const resolvedCard = kind === 'bridge' ? game.currentCard : undefined;
    if (resolvedCard?.outcome) {
      game.acknowledge();
      setActionToast(`${resolvedCard.title}: ${note}`);
    }
    setShift(undefined);
    setShiftNote(note);
    refresh();
    focusFirst('[data-nav][data-autofocus], .time [data-nav]');
  };

  const [advanceNote, setAdvanceNote] = useState<string>();
  const advance = (mode: AdvanceMode) => {
    setActionToast(undefined);
    const result = game.advance(mode);
    setAdvanceNote(advanceSummary(result));
    if (wideBusiness && game.currentCard) setWideBusiness(false);
    refresh();
  };
  const choose = (id: string) => {
    const { title, label, result } = resolveAndDismiss(game, id);
    setActionToast(`${title} · ${label}: ${result}`);
    refresh();
  };
  const acknowledge = () => {
    const wasDeath = card?.eventId === 'death';
    game.acknowledge();
    refresh();
    if (wasDeath) onDeath();
  };

  // Focusing a first card may scroll the stage past its street scene before Pixi has finished
  // mounting. Keep the scene in view on entry; subsequent cards still bring their choices into view.
  const firstFocus = useRef(true);
  useEffect(() => {
    const keepSceneVisible = firstFocus.current;
    focusFirst(priorityCard ? '.transmission [data-nav]' : card ? '.card [data-nav]' : '[data-nav][data-autofocus], .time [data-nav]', keepSceneVisible);
    // Defer the flip until after focusFirst's own animation-frame callback. This also preserves
    // the no-scroll behaviour when React StrictMode replays the mount effect in development.
    if (keepSceneVisible) requestAnimationFrame(() => { firstFocus.current = false; });
  }, [card?.id, card?.outcome, priorityCard?.id]);
  useNav(
    {
      back: () => (wideBusiness ? setWideBusiness(false) : onQuit()),
      timeAdvance: () => { if (!game.blocked) advance('next'); },
      bumper: (d) => setTab((current) => { const menu = shownTabs; const index = menu.indexOf(current); const next = menu[(Math.max(0, index) + d + menu.length) % menu.length]!; setWideBusiness(next === 'business'); return next; }),
      digit: (n) => {
        const choice = card && !card.outcome ? card.choices[n - 1] : undefined;
        if (choice && !choice.disabled) chooseOrPlay(choice.id);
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
          endShift(note, shift.kind);
        }}
        onAbandon={() => endShift(shift.kind === 'bridge' ? game.abandonBridgeSession() : shift.kind === 'path' ? game.abandonPathSession() : game.abandonShift(), shift.kind)}
      />
      </MinigameErrorBoundary>
    );
  }

  if (notableMode && activeNotable) {
    return (
      <div className="play midnight play-notable">
        <Starfield />
        <DomainBar game={game} activeDomain={activeDomain} labels={TAB_LABEL} onDomain={(id) => changeTab(domainById(id).tab as Tab)} onQuickJump={() => setJumpOpen(true)} />
        <WorkspaceHeader game={game} domain={activeDomain} activeTab={activeTab} labels={TAB_LABEL} onAdvanceMonth={() => advance('month')} onAdvanceNext={() => advance('next')} onQuickJump={() => setJumpOpen(true)} blocked={game.blocked} />
        <div className="play-body notable-body">
          <aside className="panel panel-notable">
            <div className="panel-body" role="tabpanel" aria-label={TAB_LABEL[activeTab]}>
              <NotableWorkspace game={game} id={activeNotable} onChange={refresh} />
            </div>
          </aside>
        </div>
        {game.state.notable?.outreach && !card && (
          <NotableOutreachTransmission game={game} onChange={refresh} onClose={refresh} />
        )}
        {game.state.notable?.scenarios?.[activeNotable] && (
          <NotableScenarioOverlay game={game} id={activeNotable} onChange={refresh} onClose={refresh} />
        )}
        {entryCareer && <NotableEntryScene game={game} id={entryCareer} onChange={refresh} onClose={() => setEntryCareer(undefined)} />}
        <QuickJump open={jumpOpen} tabs={launcherTabs} labels={TAB_LABEL} onClose={() => setJumpOpen(false)} onGo={(next) => changeTab(next as Tab)} />
      </div>
    );
  }

  return (
    <div className={`play midnight${wideBusiness && activeTab === 'business' ? ' play-wide-business' : ''}${isPriorityTransmission(card) ? ' play-priority' : ''}`}>
      <Starfield />
      <DomainBar
        game={game}
        activeDomain={activeDomain}
        labels={TAB_LABEL}
        onDomain={(id) => changeTab(domainById(id).tab as Tab)}
        onQuickJump={() => setJumpOpen(true)}
      />
      <WorkspaceHeader
        game={game}
        domain={activeDomain}
        activeTab={activeTab}
        labels={TAB_LABEL}
        onAdvanceMonth={() => advance('month')}
        onAdvanceNext={() => advance('next')}
        onQuickJump={() => setJumpOpen(true)}
        blocked={game.blocked}
      />
      {actionToast && <div className="action-toast" role="status" aria-live="polite"><span>{actionToast}</span><button type="button" aria-label="Dismiss result" onClick={() => setActionToast(undefined)}>×</button></div>}
      <div className={`play-body${card ? ' has-card' : ''}`}>
      <Sidebar game={game} />
      {card && <main className="stage stage-card">
        {imprisoned ? <PrisonBanner game={game} /> : <><SceneHeader game={game} compact={Boolean(card)} /><Ticker game={game} /></>}
          <article className={`card card-holo card-${card.source} card-cat-${card.category} ${card.choices.length > 0 && !card.outcome ? 'card-decision' : ''} ${isPriorityTransmission(card) ? 'card-priority' : card.choices.length > 0 && !card.outcome ? 'card-modal' : ''}`}>
            <p className="card-kicker">
              {card.source === 'history' ? 'In the news' : card.source === 'karma' ? 'From the past' : categoryLabel(card.category)} ·{' '}
              {formatDate(cardDay, s.region)}
            </p>
            {card.wildcard && <p className="card-wildcard">Wildcard shock · this one does not come twice</p>}
            {isPriorityTransmission(card) && <p className="card-priority">Priority transmission · full stage</p>}
            {turningPoint(card) && !card.outcome && <p className="card-turning">Turning point · {turningPoint(card)}</p>}
            {advanceNote && !card.outcome && <p className="card-breeze">{advanceNote}</p>}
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
                  <button data-nav key={c.id} disabled={c.disabled} title={c.disabled ? c.hint : undefined} onClick={() => chooseOrPlay(c.id)}>
                    <span className="key">{i + 1}</span>
                    <span>
                      {c.label}
                      {c.disabled && <span className="choice-tag">Locked</span>}
                      {game.cardSession(c.id) && <span className="choice-tag">Played</span>}
                      {c.hint && <small>{c.hint}</small>}
                      {!c.disabled && c.tags && c.tags.length > 0 && <OutcomeTags tags={c.tags} />}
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
      </main>}
      <WorkspaceCanvas underCard={Boolean(card)}>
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
          {activeTab === 'people' && <div className="life-dashboard-grid"><TimeDesk game={game} shiftNote={shiftNote ?? advanceNote} canShift={Boolean(shiftModule && s.player.job)} onShift={startShift} onTab={changeTab} /><People game={game} onChange={refresh} /></div>}
          {activeTab === 'custody' && <PrisonStage game={game} />}
          {activeTab === 'log' && <LifeLog game={game} onChange={refresh} />}
          {activeTab === 'family' && <FamilyPanel game={game} onChange={refresh} />}
          {activeTab === 'career' && <CareerPanel game={game} onChange={refresh} onPlay={startPathSession} onJump={changeTab} onNotableEntry={setEntryCareer} />}
          {activeTab === 'fame' && <PublicLifePanel game={game} onChange={refresh} onPlay={startPathSession} />}
          {activeTab === 'football' && <FootballWorkspace game={game} onChange={refresh} />}
          {activeTab === 'crime' && <CrimePanel game={game} onChange={refresh} onPlay={startPathSession} />}
          {activeTab === 'business' && (
            <BusinessPanel game={game} wide={wideBusiness} onToggleWide={() => setWideBusiness(true)} onExitWorkspace={() => changeTab('people')} onChange={refresh} />
          )}
          {activeTab === 'property' && <PropertyPanel game={game} onChange={refresh} />}
          {activeTab === 'lifestyle' && <LifestylePanel game={game} onChange={refresh} />}
          {activeTab === 'politics' && <PoliticsPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
          {activeTab === 'crown' && <RoyaltyPanel game={game} onChange={refresh} />}
          {activeTab === 'law' && <LawPanel game={game} onChange={refresh} />}
          {activeTab === 'empire' && <EmpirePanel game={game} onChange={refresh} />}
          {activeTab === 'cases' && <CasesPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
          {activeTab === 'school' && <SchoolPanel game={game} onChange={refresh} />}
          {activeTab === 'world' && <WorldPanel game={game} />}
          {activeTab === 'desk' && <Desk game={game} onChange={refresh} />}
          {activeTab === 'settings' && <Settings game={game} onChange={refresh} onQuit={onQuit} />}
          {activeTab === 'later' && <LaterInLife items={later} age={game.age} />}
        </div>
      </WorkspaceCanvas>
      </div>
      {priorityCard && (
        <div className="priority-layer" role="presentation">
          <PriorityTransmission
            card={priorityCard}
            playable={(choiceId) => Boolean(game.cardSession(choiceId))}
            onChoose={chooseOrPlay}
            onContinue={acknowledge}
          />
        </div>
      )}
      {game.state.notable?.outreach && !card && (
        <NotableOutreachTransmission game={game} onChange={refresh} onClose={refresh} />
      )}
      {entryCareer && !card && <NotableEntryScene game={game} id={entryCareer} onChange={refresh} onClose={() => setEntryCareer(undefined)} />}
      <QuickJump open={jumpOpen} tabs={launcherTabs} labels={TAB_LABEL} onClose={() => setJumpOpen(false)} onGo={(next) => changeTab(next as Tab)} />
    </div>
  );
}

/** One line on what a fast-forward did: routine games played on the way, and why it stopped. */
function advanceSummary(result: AdvanceResult): string | undefined {
  const played = result.breezed ? `${result.breezed} routine matchday${result.breezed > 1 ? 's' : ''} played on the way` : '';
  if (result.turningPoint) return played ? `${played}. Stopped for: ${result.turningPoint}.` : undefined;
  return played ? `${played}.` : undefined;
}

/** What waits for later: the adult tabs, when they open and what lives there. */
function LaterInLife({ items, age }: { items: TabAccess[]; age: number }) {
  return (
    <div className="later-in-life">
      <PanelHead kicker="Later in life" title="Not yet. Soon enough." />
      <p className="meta">Childhood first. These open as you grow up, or the moment one becomes part of your life.</p>
      <ul className="later-list">
        {items.map((t) => (
          <li key={t.tab}>
            <strong>{TAB_LABEL[t.tab]}</strong>
            <span className="later-when">{t.when}{t.opensAt !== undefined ? ` · ${t.opensAt - age === 1 ? 'next year' : `in ${t.opensAt - age} years`}` : ''}</span>
            <span className="meta">{t.what}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The command desk between cards: who and when, pulse, the next milestone, time controls, and what needs you. */
function TimeDesk({ game, shiftNote, canShift, onShift, onTab }: { game: Game; shiftNote?: string; canShift: boolean; onShift: () => void; onTab: (t: Tab) => void }) {
  const s = game.state;
  const waiting = waitingOn(game);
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
          <p className="meta">Net worth · {formatMoney(estateValue(s), { date: s.day })}</p>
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
      <Section title="Vitals">
        <Bar label="Smarts" value={p.attributes.intelligence} tone="good" />
        <Bar label="Looks" value={p.attributes.appearance} tone="good" />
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

function People({ game, onChange }: { game: Game; onChange: () => void }) {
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
      <InnerCircle game={game} onChange={onChange} />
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

function InnerCircle({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const circle = innerCircle(game.sim);
  if (circle.length === 0) return null;
  return (
    <Group title="Inner circle" meta="loyalty vs the wire" collapsible open>
      <p className="meta">The people who have been here longest. Loyalty is what they will do for you; snitch risk is what they will do when the police ask.</p>
      {note && <p className="shift-note">{note}</p>}
      <ul className="desk-list">
        {circle.map((npc) => (
          <li key={npc.id}>
            <strong>{npc.firstName} {npc.surname}</strong>
            <span className="meta"> · {arcLabel(arcOf(npc))} · loyalty {loyaltyOf(npc)} · snitch {snitchRiskOf(game.sim, npc)}</span>
            <button
              data-nav
              type="button"
              className="link"
              onClick={() => {
                setNote(investInNpc(game.sim, npc.id));
                onChange();
              }}
            >
              Put a week in
            </button>
          </li>
        ))}
      </ul>
    </Group>
  );
}

function ReputationTags({ game }: { game: Game }) {
  const tags = game.state.player.reputationTags ?? [];
  if (tags.length === 0) return null;
  return (
    <section className="reputation-block">
      <h3 className="drawer-sub">Reputation</h3>
      <div className="reputation-tags">
        {tags.map((tag) => (
          <span className="tag-chip" key={tag}>{reputationTagLabel(tag)}</span>
        ))}
      </div>
    </section>
  );
}

function LifeLog({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const entries = s.log.slice(-60).reverse();
  return (
    <>
    <PanelHead kicker="Life" title="The story so far" />
    <LifeArc state={s} />
    <ReputationTags game={game} />
    <Vitals game={game} onChange={onChange} />
    <LifeEvents game={game} onChange={onChange} />
    <LegacyDesk game={game} onChange={onChange} />
    <h3 className="drawer-sub">Log</h3>
    <p className="meta">The latest {entries.length} entries; the whole life is in the Chronicle at the end.</p>
    <ol className="log">
      {entries.map((l, i) => (
        <li key={`${l.day}-${i}`} className={`log-${l.kind}`}>
          <span className="meta">
            {yearOfDay(l.day)} · age {l.age}
          </span>
          <strong>{l.title}{l.significance <= 2 ? <span className="log-badge">Moment</span> : l.significance >= 4 ? <span className="log-badge log-badge-major">Turning point</span> : null}</strong>
          <p>{l.text}</p>
        </li>
      ))}
    </ol>
    </>
  );
}

/** Context-filtered life events on offer, and the consequences already in the post. */
function Vitals({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [note, setNote] = useState<string>();
  const vice = s.vice;
  const paranoia = computeParanoia(game.sim);
  const injuries = activeInjuries(game.sim);
  const episodes = activeMedicalEpisodes(game.sim);
  const act = (text: string) => {
    setNote(text);
    onChange();
  };
  return (
    <Group title="Body, vices & paranoia" meta={addictionLabel(vice?.addiction ?? 0)} collapsible open={paranoia >= 40 || (vice?.addiction ?? 0) >= 40}>
      <Pills>
        <Pill label="Health" value={String(s.player.health)} tone={s.player.health < 35 ? 'bad' : s.player.health > 70 ? 'good' : undefined} />
        <Pill label="Stress" value={String(s.player.stress)} tone={s.player.stress > 75 ? 'bad' : undefined} />
        <Pill label="Paranoia" value={String(paranoia)} tone={paranoia > 55 ? 'bad' : paranoia > 30 ? undefined : 'good'} />
        <Pill label="Addiction" value={String(vice?.addiction ?? 0)} tone={(vice?.addiction ?? 0) > 50 ? 'bad' : undefined} />
      </Pills>
      {paranoia >= 55 && <p className="meta bad">High paranoia: snapped answers, ruined interviews and people deciding you have changed.</p>}
      {injuries.map((injury) => {
        const episode = episodes.find((item) => item.id === injury.medicalId);
        return (
          <div key={injury.id} className="injury-care">
            <p className="meta">{injury.label} · out until {formatDate(injury.untilDay, s.region)}{episode?.status === 'admitted' ? ' · in hospital' : episode?.care ? ` · ${episode.care} care` : ''}</p>
            {episode && episode.status !== 'admitted' && !episode.care && <div className="parenting-actions">
              <Action label="Get local care" hint="A clinic checks the injury and gives you a recovery plan." onClick={() => { const result = seekInjuryCare(game.sim, injury.id, 'local'); setNote(result.text); onChange(); }} />
              <Action label="See a private specialist" hint={`Quicker recovery · ${injuryCareCost(game.sim, episode)}.`} onClick={() => { const result = seekInjuryCare(game.sim, injury.id, 'private'); setNote(result.text); onChange(); }} />
            </div>}
          </div>
        );
      })}
      {note && <p className="shift-note">{note}</p>}
      <p className="meta">A vice buys a few good hours and sends the bill later. PEDs raise fitness; a failed test can take the career.</p>
      {Object.entries(VICE_DEFS).map(([id, def]) => (
        <Action key={id} label={def.label} hint={`${def.hint} ${def.costWeeks} weeks · risk ${Math.round(def.risk * 100)}%`} onClick={() => act(useVice(game.sim, id as keyof typeof VICE_DEFS))} />
      ))}
      {Object.entries(recoveryOptions()).map(([id, option]) => (
        <Action key={id} label={option.label} hint={`${option.hint} ${option.weeks} weeks.`} onClick={() => act(seekRecovery(game.sim, id as keyof ReturnType<typeof recoveryOptions>))} />
      ))}
    </Group>
  );
}

function LegacyDesk({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const blocker = memoirEligible(game.sim);
  const works = worksOf(game.sim);
  const heir = heirSummary(game.sim);
  const packet = heirPreview(game.sim);
  const day = game.state.day;
  const act = (text: string) => {
    setNote(text);
    onChange();
  };
  return (
    <Group title="The story, sold" meta={legacyTitleFor(game.sim)} collapsible open={Boolean(blocker) && works.length > 0}>
      <p className="meta">A memoir or docuseries cashes in the life. Defamation suits and cold-case units come with the same contract.</p>
      {works.map((work) => <p className="meta" key={`${work.kind}-${work.day}`}>{work.title} · {MEMOIR_KINDS[work.kind].label.toLowerCase()} · {yearOfDay(work.day)}</p>)}
      {blocker && <p className="meta">{blocker}</p>}
      {note && <p className="shift-note">{note}</p>}
      <div className="parenting-actions">
        {Object.entries(MEMOIR_KINDS).map(([kind, def]) => (
          <button key={kind} data-nav type="button" className="opening-apply" disabled={Boolean(blocker)} onClick={() => act(releaseWork(game.sim, kind as keyof typeof MEMOIR_KINDS))}>
            {def.label}
          </button>
        ))}
      </div>
      <p className="meta">{heir.note}</p>
      {heir.child && (
        <button data-nav type="button" className="link" disabled={!heir.ready} onClick={() => act(groomHeir(game.sim, heir.child!.id))}>
          Groom {heir.name} as the heir
        </button>
      )}
      {heir.groomed && (
        <p className="meta">
          The hand-off: {formatMoney(packet.cash, { date: day })} from the will · {formatMoney(packet.stash, { date: day })} hidden ·{' '}
          {packet.properties.length} propert{packet.properties.length === 1 ? 'y' : 'ies'} · {packet.rivals.length} enem{packet.rivals.length === 1 ? 'y' : 'ies'}.
        </p>
      )}
    </Group>
  );
}

/** Context-filtered life events on offer, and the consequences already in the post. */
function LifeEvents({ game, onChange }: { game: Game; onChange: () => void }) {
  const offers = game.lifeEventOffers(3);
  const pending = game.pendingLifeCallbacks();
  if (offers.length === 0 && pending.length === 0) return null;
  const take = (id: string) => {
    if (game.takeLifeEvent(id)) onChange();
  };
  return (
    <Group title="What's coming" meta={offers.length ? `${offers.length} moment${offers.length === 1 ? '' : 's'} on offer` : 'Waiting'} collapsible open={pending.length > 0}>
      <p className="meta">Small moments this life has earned. They are shaped by who you are and what you have; taking one closes the others for now.</p>
      {pending.map((callback) => (
        <p className="shift-note" key={callback.id}>
          <strong>{callback.title}</strong> · {Math.max(0, callback.dueDay - game.state.day)} day{callback.dueDay - game.state.day === 1 ? '' : 's'} away
          {callback.sourceTitle && <> · from “{callback.sourceTitle}”{callback.choiceLabel ? ` (${callback.choiceLabel})` : ''}</>}
        </p>
      ))}
      {offers.map((def) => (
        <Action key={def.id} label={lifeEventTitle(def)} hint={def.isWildcardShock ? 'Wildcard shock' : `A ${def.category} moment.`} onClick={() => take(def.id)} />
      ))}
    </Group>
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
