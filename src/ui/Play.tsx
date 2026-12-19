/**
 * The play screen (docs/UI_DESIGN.md): a left rail of seven colour-coded sections, the page in the middle, the clock you
 * hold at the top, and every decision taken full screen over the street. Only VISIBLE attributes are ever shown here
 * (AGENTS.md invariant 6).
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
import { MEMOIR_KINDS, groomHeir, heirPreview, heirSummary, legacyTitleFor, memoirEligible, releaseWork, worksOf } from '../systems/memoir';
import { arcLabel, arcOf, innerCircle, investInNpc, loyaltyOf, snitchRiskOf } from '../systems/npcMemory';
import { useCallback, useEffect, useState } from 'react';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { formatDate, yearOfDay } from '../engine/calendar';
import { lifeEventTitle, reputationTagLabel } from '../engine/lifeEvents';
import type { Game, AdvanceMode, AdvanceResult } from '../engine/game';
import { laterInLife, type DrawerTab, type TabAccess } from '../engine/earlyLife';
import { formatMoney } from '../engine/money';
import { ageOf, fullName, isAlive } from '../engine/sim';
import type { Npc } from '../engine/state';
import { INTENSITIES, type Intensity } from '../minigames/types';
import type { RandomStream } from '../engine/rng';
import type { MinigameInput, MinigameModule } from '../minigames/types';
import { findMinigame, findPlayable } from './minigames';
import { MinigameHost } from './MinigameHost';
import { MinigameErrorBoundary } from './MinigameErrorBoundary';
import { Desk } from './Desk';
import { PathSummary } from './PathsPanel';
import { UpdatesPanel } from './UpdatesPanel';
import { inPrison } from '../paths/paths';
import { focusFirst, useNav } from './nav';
import { saveIdFor, saves } from './platform';
import { BusinessPanel } from './BusinessPanel';
import { PoliticsPanel } from './PoliticsPanel';
import { CasesPanel } from './CasesPanel';
import { Action, Group, PanelHead, Pill, Pills } from './kit';
import { LifeArc, PeopleWeb } from './Analytics';
import { ObjectivesBox, RivalWatch, StageColumns } from './Stage';
import type { BridgeSpec } from '../engine/bridges';
import { PrisonBanner, PrisonPanel, PrisonStage } from './Prison';
import { RoyaltyPanel } from './RoyaltyPanel';
import { LawPanel } from './LawPanel';
import { EmpirePanel } from './EmpirePanel';
import { FootballWorkspace } from './FootballWorkspace';
import { PriorityTransmission, QuickJump, useQuickJumpHotkey } from './shell/Shell';
import { isPriorityTransmission } from './shell/domains';
import { NotableWorkspace } from './notable/workspaces';
import { NotableEntryScene, NotableOutreachTransmission, NotableScenarioOverlay } from './notable/Overlays';
import { activeCareerForTab } from '../notable/engine';
import type { NotableCareerId } from '../notable/types';
import { Rail } from './frame/Rail';
import { Clock } from './frame/Clock';
import { Feed } from './frame/Feed';
import { Decision, snapshotFor, type Snapshot } from './frame/Decision';
import { StreetBackdrop } from './frame/StreetBackdrop';
import { PageHero } from './frame/PageHero';
import { Portrait } from './frame/Portrait';
import { StatWordView, YouPanel, subjectOf } from './frame/YouPanel';
import { AppSettings } from './frame/StartPage';
import { SECTIONS, sectionOf, visiblePages, visibleSections, type PageId } from './frame/sections';
import { statWord } from './frame/words';
import { MapMode } from './map/MapMode';
import { PathTakeover, TAKEOVER_PAGES } from './frame/PathTakeover';
import { PersonLink, ProfilesProvider, useProfiles } from './frame/Profiles';

/** A minigame being played: a work shift, or an upper-tier path action (the session bridge, engine/sessions.ts). */
interface ActiveShift {
  module: MinigameModule<HTMLElement>;
  input: MinigameInput;
  rng: RandomStream;
  kind: 'shift' | 'path' | 'bridge';
}

type Tab = DrawerTab | 'custody' | 'later' | 'football' | 'service' | 'founder' | 'finance';
const TAB_LABEL: Record<Tab, string> = { people: 'People', log: 'Life', family: 'Love', school: 'School', career: 'Career', fame: 'Public Life', football: 'Football', service: 'Service', crime: 'Crime', business: 'Business', founder: 'Founder', finance: 'Finance', property: 'Property', lifestyle: 'Lifestyle', politics: 'Politics', crown: 'Crown', law: 'Law', empire: 'Empire', cases: 'Cases', world: 'World', desk: 'Desk', settings: 'Settings', custody: 'Custody', later: 'Later in life' };

const PAGE_LABEL: Record<PageId, string> = {
  ...Object.fromEntries(SECTIONS.flatMap((s) => s.pages.map((p) => [p.id, p.label]))),
  later: 'Later in life',
  custody: 'Custody',
} as Record<PageId, string>;

export function Play({ game, onDeath, onQuit }: { game: Game; onDeath: () => void; onQuit: () => void }) {
  const [, setTick] = useState(0);
  const [page, setPage] = useState<PageId>('feed');
  const [wideBusiness, setWideBusiness] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [entryCareer, setEntryCareer] = useState<NotableCareerId>();
  const [actionToast, setActionToast] = useState<string>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [drawerOpen, setDrawerOpen] = useState(false);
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
  const pages = visiblePages(s, { later: later.map((l) => l.tab as PageId), imprisoned });
  const sections = visibleSections(pages);
  // "Later in life" and custody live under You; they are reachable from the rail's foot and the feed.
  const activePage: PageId = pages.has(page) ? page : imprisoned ? 'custody' : 'feed';
  const section = sectionOf(activePage);
  const changePage = (next: PageId | string) => {
    const target = (pages.has(next as PageId) ? next : 'feed') as PageId;
    setWideBusiness(target === 'business');
    setPage(target);
    requestAnimationFrame(() => document.querySelector('.frame-page')?.scrollTo({ top: 0 }));
  };
  const card = game.currentCard;
  const activeNotable = activeCareerForTab(game.sim, activePage);
  // Keep the normal layout while an entry scene is open, so its result (rank, tier, rejection) is actually seen.
  const notableMode = Boolean(activeNotable) && !card && !entryCareer;
  const priorityCard = isPriorityTransmission(card) ? card : undefined;
  useQuickJumpHotkey(() => setJumpOpen(true), !jumpOpen);
  // A card is dated with the calendar it is read on, which only ever moves forward: a card queued earlier (a played
  // session's follow-up, a trial after an arrest) never pulls the date shown back behind the clock's.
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
      focusFirst('.clock-face');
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
    focusFirst('[data-nav][data-autofocus], .clock-face');
  };

  const [advanceNote, setAdvanceNote] = useState<string>();
  const advance = (mode: AdvanceMode) => {
    setActionToast(undefined);
    const result = game.advance(mode);
    setAdvanceNote(advanceSummary(result));
    if (wideBusiness && game.currentCard) setWideBusiness(false);
    refresh();
  };
  /** One step of a held clock: a month on, unless something needs the player. */
  const holdStep = (): boolean => {
    if (game.blocked || game.currentCard) return false;
    advance('month');
    return !game.blocked && !game.currentCard;
  };
  /** Answer the card and stay on it: the aftermath beat shows what the choice did before Continue. */
  const choose = (id: string) => {
    setSnapshot(snapshotFor(game));
    game.choose(id);
    refresh();
  };
  const acknowledge = () => {
    const wasDeath = card?.eventId === 'death';
    game.acknowledge();
    setSnapshot(undefined);
    refresh();
    if (wasDeath) onDeath();
  };

  useEffect(
    () => focusFirst(priorityCard ? '.transmission [data-nav]' : card ? '.decision [data-nav][data-autofocus], .decision [data-nav]' : '.clock-face', true),
    [card?.id, card?.outcome, priorityCard?.id],
  );
  const railOrder = sections.flatMap((sec) => sec.pages.map((p) => p.id));
  useNav(
    {
      back: () => (wideBusiness ? setWideBusiness(false) : activePage !== 'feed' ? changePage('feed') : onQuit()),
      timeAdvance: () => { if (!game.blocked && !card) advance('next'); },
      timeRepeat: () => { holdStep(); },
      bumper: (d) => {
        const heads = sections.map((sec) => sec.pages[0]!.id);
        const i = sections.findIndex((sec) => sec.id === section);
        changePage(heads[(Math.max(0, i) + d + heads.length) % heads.length]!);
      },
      digit: (n) => {
        const choice = card && !card.outcome ? card.choices[n - 1] : undefined;
        if (choice && !choice.disabled) chooseOrPlay(choice.id);
      },
    },
    !shift && !drawerOpen,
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

  const badges: Partial<Record<PageId, number>> = {
    desk: s.inbox.filter((i) => !i.read).length,
    cases: (s.justiceLedger ?? []).filter((c) => c.status === 'charged').length,
  };
  const note = shiftNote ?? advanceNote;
  const pageBody = (
    <>
      {!notableMode && <PageHero game={game} page={activePage} />}
      {notableMode && activeNotable ? (
            <NotableWorkspace game={game} id={activeNotable} onChange={refresh} />
          ) : (
            <>
              {activePage === 'feed' && (
                <Feed
                  game={game}
                  onPage={changePage}
                  note={note}
                  extra={
                    shiftModule && s.player.job ? (
                      <button data-nav className="feed-shift" onClick={startShift}>
                        Take charge <small>a high-stakes shift at work</small>
                      </button>
                    ) : undefined
                  }
                />
              )}
              {activePage === 'you' && <YouPage game={game} onChange={refresh} />}
              {activePage === 'custody' && (
                <>
                  <PrisonPanel game={game} onChange={refresh} onPlay={startPathSession} />
                  <PrisonStage game={game} />
                </>
              )}
              {activePage === 'people' && <People game={game} onChange={refresh} />}
              {activePage === 'log' && <LifeLog game={game} />}
              {activePage === 'family' && <FamilyPanel game={game} onChange={refresh} />}
              {activePage === 'career' && <CareerPanel game={game} onChange={refresh} onPlay={startPathSession} onJump={(t) => changePage(t)} onNotableEntry={setEntryCareer} />}
              {activePage === 'fame' && <PublicLifePanel game={game} onChange={refresh} onPlay={startPathSession} />}
              {activePage === 'football' && <FootballWorkspace game={game} onChange={refresh} />}
              {activePage === 'crime' && <CrimePanel game={game} onChange={refresh} onPlay={startPathSession} />}
              {activePage === 'business' && <BusinessPanel game={game} wide={wideBusiness} onToggleWide={() => setWideBusiness(true)} onExitWorkspace={() => changePage('feed')} onChange={refresh} />}
              {activePage === 'property' && <PropertyPanel game={game} onChange={refresh} />}
              {activePage === 'lifestyle' && <LifestylePanel game={game} onChange={refresh} />}
              {activePage === 'politics' && <PoliticsPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
              {activePage === 'crown' && <RoyaltyPanel game={game} onChange={refresh} />}
              {activePage === 'law' && <LawPanel game={game} onChange={refresh} />}
              {activePage === 'empire' && <EmpirePanel game={game} onChange={refresh} />}
              {activePage === 'cases' && <CasesPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
              {activePage === 'school' && <SchoolPanel game={game} onChange={refresh} />}
              {activePage === 'world' && <WorldPanel game={game} />}
              {activePage === 'map' && <MapMode game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'desk' && <Desk game={game} onChange={refresh} />}
              {activePage === 'settings' && <Settings game={game} onChange={refresh} onQuit={onQuit} />}
              {activePage === 'later' && <LaterInLife items={later} age={game.age} />}
              {(activePage === 'service' || activePage === 'founder' || activePage === 'finance') && !activeNotable && <p className="empty">Nothing here yet.</p>}
            </>
          )}
    </>
  );

  return (
    <ProfilesProvider game={game} onOpenChange={setDrawerOpen}>
    <div className={`frame sec-${section}${TAKEOVER_PAGES.has(activePage) ? ` takeover path-${activePage}` : ''}${wideBusiness && activePage === 'business' ? ' frame-wide' : ''}${card ? ' has-decision' : ''}`} data-section={section}>
      <Rail
        sections={sections}
        page={activePage}
        onPage={changePage}
        badges={badges}
        head={
          <div className="rail-head">
            <span className="rail-mark">LIFESPAN</span>
            <button data-nav className="rail-you" onClick={() => changePage('you')}>
              <Portrait who={subjectOf(s.player, s.day)} size={40} />
              <span>
                <strong>{s.player.firstName}</strong>
                <small className={s.player.money.units < 0n ? 'tone-bad' : ''}>{formatMoney(s.player.money, { date: s.day })}</small>
              </span>
            </button>
          </div>
        }
        foot={
          <div className="rail-foot">
            {pages.has('later') && (
              <button data-nav className={activePage === 'later' ? 'on' : ''} onClick={() => changePage('later')}>
                Later in life
              </button>
            )}
            {pages.has('custody') && (
              <button data-nav className={activePage === 'custody' ? 'on' : ''} onClick={() => changePage('custody')}>
                Custody
              </button>
            )}
            <button data-nav onClick={() => setJumpOpen(true)}>
              Jump to… <kbd>Ctrl K</kbd>
            </button>
          </div>
        }
      />
      <div className="frame-main">
        {/* The street renderer keeps one live scene; while a decision shows its own street, the feed's waits. */}
        {activePage === 'feed' && !(card && !priorityCard) && (
          <StreetBackdrop seed={s.seed} day={s.day} socialClass={s.player.socialClass} neighbourhood={s.player.neighbourhood} happiness={s.player.happiness} health={s.player.health} city={s.city} className="frame-street" />
        )}
        <header className="frame-top">
          <div className="frame-crumb">
            <span className="frame-crumb-section">{SECTIONS.find((x) => x.id === section)?.label}</span>
            {activePage !== 'feed' && <span className="frame-crumb-page">{PAGE_LABEL[activePage]}</span>}
          </div>
          <Clock
            date={formatDate(s.day, s.region)}
            age={game.age}
            blocked={game.blocked || Boolean(card)}
            onNext={() => advance('next')}
            onStep={holdStep}
            onMonth={() => advance('month')}
            onYear={() => advance('year')}
          />
        </header>
        {imprisoned && <PrisonBanner game={game} />}
        <main className={`frame-page page-${activePage}`} key={activePage} role="region" aria-label={PAGE_LABEL[activePage]}>
          {TAKEOVER_PAGES.has(activePage) ? <PathTakeover game={game} page={activePage} onExit={() => changePage('feed')}>{pageBody}</PathTakeover> : pageBody}
        </main>
        {actionToast && (
          <div className="action-toast" role="status" aria-live="polite">
            <span>{actionToast}</span>
            <button type="button" aria-label="Dismiss result" onClick={() => setActionToast(undefined)}>
              ×
            </button>
          </div>
        )}
      </div>
      {card && !priorityCard && (
        <Decision
          game={game}
          card={card}
          cardDay={cardDay}
          note={advanceNote}
          snapshot={snapshot}
          playable={(choiceId) => Boolean(game.cardSession(choiceId))}
          onChoose={chooseOrPlay}
          onContinue={acknowledge}
        />
      )}
      {priorityCard && (
        <div className="priority-layer" role="presentation">
          <PriorityTransmission card={priorityCard} playable={(choiceId) => Boolean(game.cardSession(choiceId))} onChoose={chooseOrPlay} onContinue={acknowledge} />
        </div>
      )}
      {game.state.notable?.outreach && !card && <NotableOutreachTransmission game={game} onChange={refresh} onClose={refresh} />}
      {notableMode && activeNotable && game.state.notable?.scenarios?.[activeNotable] && <NotableScenarioOverlay game={game} id={activeNotable} onChange={refresh} onClose={refresh} />}
      {entryCareer && !card && <NotableEntryScene game={game} id={entryCareer} onChange={refresh} onClose={() => setEntryCareer(undefined)} />}
      <QuickJump open={jumpOpen} tabs={railOrder} labels={PAGE_LABEL} onClose={() => setJumpOpen(false)} onGo={changePage} />
    </div>
    </ProfilesProvider>
  );
}

/** You, in full: the face, how you are in words, every visible attribute, and the body, the vices and the legacy. */
function YouPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const p = game.state.player;
  return (
    <div className="you-page">
      <div className="you-page-top">
        <YouPanel game={game} onProfile={() => undefined} />
        <section className="you-attrs">
          <h2>What you are made of</h2>
          <p className="meta">Words first; hover for the number. What stays hidden about you only shows in the Chronicle.</p>
          <div className="you-attr-grid">
            {VISIBLE_ATTRIBUTE_IDS.map((id) => (
              <StatWordView key={id} scale="attribute" value={p.attributes[id]} label={attributeLabel(id)} />
            ))}
          </div>
          <ReputationTags game={game} />
        </section>
      </div>
      {Object.values(p.paths).some((path) => path.active || path.busy || path.heat >= 15) && (
        <Group title="Other lives">
          <PathSummary game={game} />
        </Group>
      )}
      <StageColumns>
        <ObjectivesBox game={game} />
        <RivalWatch game={game} />
      </StageColumns>
      <Vitals game={game} onChange={onChange} />
      <LifeEvents game={game} onChange={onChange} />
      <LegacyDesk game={game} onChange={onChange} />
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
  const { openPerson } = useProfiles();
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
                <Portrait who={subjectOf(n, s.day)} size={44} onClick={() => openPerson(n.id)} />
                <div>
                  <PersonLink id={n.id}><strong>{fullName(n)}</strong></PersonLink>
                  <span className="meta">{relationWord(n)} · {isAlive(n) ? `${ageOf(n, s.day)}${n.occupation ? ` · ${n.occupation}` : ''}` : `died ${yearOfDay(n.deathDay!)}`}</span>
                </div>
                {isAlive(n) && <span className={`opinion tone-${statWord('opinion', n.relationship).tone}`} title={`Opinion of you ${n.relationship}`}>{statWord('opinion', n.relationship).word}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}



function InnerCircle({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const { openPerson } = useProfiles();
  const circle = innerCircle(game.sim);
  if (circle.length === 0) return null;
  return (
    <Group title="Inner circle" meta="loyalty vs the wire" collapsible open>
      <p className="meta">The people who have been here longest. Loyalty is what they will do for you; snitch risk is what they will do when the police ask.</p>
      {note && <p className="shift-note">{note}</p>}
      <ul className="circle-cards">
        {circle.map((npc) => {
          const loyalty = loyaltyOf(npc);
          const risk = snitchRiskOf(game.sim, npc);
          const loyal = loyalty >= 90 ? 'would do anything' : loyalty >= 70 ? 'solid' : loyalty >= 45 ? 'steady enough' : loyalty >= 25 ? 'wavering' : 'not to be counted on';
          const talk = risk >= 70 ? 'would talk' : risk >= 45 ? 'might talk' : risk >= 20 ? 'unlikely to talk' : 'would never talk';
          return (
            <li key={npc.id}>
              <Portrait who={subjectOf(npc, game.state.day)} size={56} onClick={() => openPerson(npc.id)} />
              <div className="circle-card-id">
                <PersonLink id={npc.id}>
                  <strong>
                    {npc.firstName} {npc.surname}
                  </strong>
                </PersonLink>
                <span className="meta">{arcLabel(arcOf(npc))}</span>
              </div>
              <dl className="circle-card-facts">
                <div className={loyalty >= 70 ? 'tone-good' : loyalty < 45 ? 'tone-bad' : ''} title={`Loyalty ${loyalty}`}>
                  <dt>Loyalty</dt>
                  <dd>{loyal}</dd>
                </div>
                <div className={risk >= 45 ? 'tone-bad' : risk < 20 ? 'tone-good' : ''} title={`Snitch risk ${risk}`}>
                  <dt>If the police ask</dt>
                  <dd>{talk}</dd>
                </div>
              </dl>
              <button
                data-nav
                type="button"
                className="circle-card-act"
                onClick={() => {
                  setNote(investInNpc(game.sim, npc.id));
                  onChange();
                }}
              >
                Put a week in
              </button>
            </li>
          );
        })}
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
      {injuries.map((injury) => <p className="meta" key={injury.id}>{injury.label} · out until {formatDate(injury.untilDay, s.region)}</p>)}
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
