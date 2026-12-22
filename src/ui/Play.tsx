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
import { PhonePage, ShopPage, SocialPage } from './PhoneSocialShop';
import '../systems/phoneSocialShop';
import { PropertyPanel } from './PropertyPanel';
import { FamilyPanel } from './FamilyPanel';
import { LifestylePanel } from './LifestylePanel';
import { ProfilePage } from './ProfilePage';
import { GlossaryPage } from './GlossaryPage';
import { HealthMindPage } from './HealthMindPage';
import { arcLabel, arcOf, innerCircle, investInNpc, loyaltyOf, snitchRiskOf } from '../systems/npcMemory';
import { useCallback, useEffect, useState } from 'react';
import { VISIBLE_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { formatDate, yearOfDay } from '../engine/calendar';
import { lifeEventTitle } from '../engine/lifeEvents';
import type { Game, AdvanceMode, AdvanceResult } from '../engine/game';
import { laterInLife, type DrawerTab, type TabAccess } from '../engine/earlyLife';
import { formatMoney } from '../engine/money';
import { ageOf, fullName, isAlive } from '../engine/sim';
import type { Npc } from '../engine/state';
import type { RandomStream } from '../engine/rng';
import type { MinigameInput, MinigameModule } from '../minigames/types';
import { findMinigame, findPlayable } from './minigames';
import { MinigameHost } from './MinigameHost';
import { advanceSummary } from './frame/advanceNote';
import { MinigameErrorBoundary } from './MinigameErrorBoundary';
import { Desk } from './Desk';
import { InboxPanel } from './InboxPanel';
import { unreadActionInboxCount } from '../engine/actions';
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
import { MilitaryPanel } from './MilitaryPanel';
import { SpyPanel } from './SpyPanel';
import { WarPanel } from './WarPanel';
import { EmpirePanel } from './EmpirePanel';
import { FootballWorkspace } from './FootballWorkspace';
import { PriorityTransmission, QuickJump, useQuickJumpHotkey } from './shell/Shell';
import { isPriorityTransmission } from './shell/domains';
import { NotableWorkspace } from './notable/workspaces';
import { NotableEntryScene, NotableOutreachTransmission, NotableScenarioOverlay } from './notable/Overlays';
import { workMenu } from './frame/workMenu';
import { ClubsPage, DoorsPage, JobMarketPage, TodayPage } from './WeekPages';
import { activeCareerForTab } from '../notable/engine';
import type { NotableCareerId } from '../notable/types';
import { NOTABLE_CAREER_LIST } from '../notable/careers';
import { Rail } from './frame/Rail';
import { Clock } from './frame/Clock';
import { Feed } from './frame/Feed';
import { Decision, snapshotFor, type Snapshot } from './frame/Decision';
import { StreetBackdrop } from './frame/StreetBackdrop';
import { PageHero } from './frame/PageHero';
import { Portrait } from './frame/Portrait';
import { StatWordView, YouPanel, subjectOf } from './frame/YouPanel';
import { AudioSettings } from '../audio/AudioSettings';
import { playSfx, startMusicBed, stopMusicBed } from '../audio/audio';
import { SECTIONS, sectionOf, visiblePages, visibleSections, type PageId } from './frame/sections';
import { statWord } from './frame/words';
import { youPageAccess } from './lifeGates';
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

type Tab = DrawerTab | 'custody' | 'later' | 'football' | 'service' | 'founder' | 'finance' | 'phone' | 'social' | 'shop';
const TAB_LABEL: Record<Tab, string> = { people: 'People', log: 'Life', family: 'Love', school: 'School', career: 'Career', fame: 'Fame', phone: 'Phone', social: 'Social', shop: 'Shop', football: 'Football', service: 'Service', crime: 'Crime', business: 'Business', founder: 'Founder', finance: 'Finance', property: 'Property', lifestyle: 'Lifestyle', politics: 'Politics', crown: 'Crown', law: 'Law', empire: 'Empire', cases: 'Cases', world: 'World', desk: 'Desk', settings: 'Settings', custody: 'Custody', later: 'Later in life' };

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

  // Sound (B-S-01): a quiet era bed while playing, cues on cards and choices.
  useEffect(() => {
    startMusicBed(yearOfDay(game.state.player.birthDay));
    return () => stopMusicBed();
  }, [game]);


  const s = game.state;
  const imprisoned = inPrison(game.sim);
  // Early life: adult systems wait under "Later in life" until the life reaches them (engine/earlyLife.ts).
  const later = imprisoned ? [] : laterInLife(game.sim);
  const menu = workMenu(game, later.map((l) => l.tab));
  const reach = [...menu.pages, ...menu.more].map((x) => x.id);
  const pages = visiblePages(s, { later: later.map((l) => l.tab as PageId), imprisoned, work: reach });
  // A page opened from Today shows in the menu while you are on it.
  const visiting = menu.more.find((x) => x.id === page);
  const sections = visibleSections(pages, visiting ? [...menu.pages, visiting] : menu.pages);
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
  useEffect(() => { if (card?.id) playSfx('card'); }, [card?.id]);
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
    playSfx('choice');
    setSnapshot(snapshotFor(game));
    game.choose(id);
    refresh();
  };
  const acknowledge = () => {
    const wasDeath = card?.eventId === 'death';
    playSfx(wasDeath ? 'death' : 'choice');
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
    inbox: unreadActionInboxCount(game.sim),
    today: game.week().over ? 1 : 0,
    cases: (s.justiceLedger ?? []).filter((c) => c.status === 'charged').length,
  };
  const note = shiftNote ?? advanceNote;
  const pageBody = (
    <>
      {!notableMode && <PageHero game={game} page={activePage} />}
      {!notableMode && <NotableDoorStrip game={game} page={activePage} onPick={setEntryCareer} />}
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
              {activePage === 'you' && <ProfilePage game={game} onPage={changePage} onChange={refresh} />}
              {activePage === 'health' && <HealthMindPage game={game} onChange={refresh} />}
              {activePage === 'custody' && (
                <>
                  <PrisonPanel game={game} onChange={refresh} onPlay={startPathSession} />
                  <PrisonStage game={game} />
                </>
              )}
              {activePage === 'people' && <People game={game} onChange={refresh} />}
              {activePage === 'log' && <LifeLog game={game} />}
              {activePage === 'family' && <FamilyPanel game={game} onChange={refresh} />}
              {activePage === 'today' && <TodayPage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'clubs' && <ClubsPage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'market' && <JobMarketPage game={game} onChange={refresh} />}
              {activePage === 'doors' && <DoorsPage game={game} onPick={setEntryCareer} />}
              {activePage === 'career' && <CareerPanel game={game} onChange={refresh} onPlay={startPathSession} />}
              {activePage === 'fame' && <PublicLifePanel game={game} onChange={refresh} onPlay={startPathSession} />}
              {activePage === 'phone' && <PhonePage game={game} onChange={refresh} />}
              {activePage === 'social' && <SocialPage game={game} onChange={refresh} />}
              {activePage === 'shop' && <ShopPage game={game} onChange={refresh} />}
              {activePage === 'football' && <FootballWorkspace game={game} onChange={refresh} />}
              {activePage === 'crime' && <CrimePanel game={game} onChange={refresh} onPlay={startPathSession} />}
              {activePage === 'business' && <BusinessPanel game={game} wide={wideBusiness} onToggleWide={() => setWideBusiness(true)} onExitWorkspace={() => changePage('feed')} onChange={refresh} />}
              {activePage === 'property' && <PropertyPanel game={game} onChange={refresh} />}
              {activePage === 'lifestyle' && <LifestylePanel game={game} onChange={refresh} />}
              {activePage === 'politics' && <PoliticsPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
              {activePage === 'crown' && <RoyaltyPanel game={game} onChange={refresh} />}
              {activePage === 'law' && <LawPanel game={game} onChange={refresh} />}
              {activePage === 'service' && <MilitaryPanel game={game} onChange={refresh} />}
              {activePage === 'spy' && <SpyPanel game={game} onChange={refresh} />}
              {activePage === 'war' && <WarPanel game={game} onChange={refresh} />}
              {activePage === 'empire' && <EmpirePanel game={game} onChange={refresh} />}
              {activePage === 'cases' && <CasesPanel game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
              {activePage === 'school' && <SchoolPanel game={game} onChange={refresh} />}
              {activePage === 'world' && <WorldPanel game={game} />}
              {activePage === 'map' && <MapMode game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'inbox' && <InboxPanel game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'desk' && <Desk game={game} onChange={refresh} />}
              {activePage === 'settings' && <Settings game={game} onChange={refresh} onQuit={onQuit} />}
              {activePage === 'help' && <GlossaryPage />}
              {activePage === 'later' && <LaterInLife items={later} age={game.age} />}
              {(activePage === 'founder' || activePage === 'finance') && !activeNotable && <p className="empty">Nothing here yet.</p>}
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
                {youPageAccess(game.age).showMoney && (
                  <small className={s.player.money.units < 0n ? 'tone-bad' : ''}>{formatMoney(s.player.money, { date: s.day })}</small>
                )}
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

const NOTABLE_DOORS: Partial<Record<PageId, NotableCareerId[]>> = {
  service: ['service'], politics: ['politician'], law: ['lawyer'],
  business: ['founder', 'finance'], founder: ['founder'], finance: ['finance'], fame: ['studio'],
  crown: ['royalty'], crime: ['syndicate'],
};

function NotableDoorStrip({ game, page, onPick }: { game: Game; page: PageId; onPick: (id: NotableCareerId) => void }) {
  const doors = NOTABLE_DOORS[page];
  if (!doors?.length) return null;
  const labels: Partial<Record<NotableCareerId, string>> = { service: 'Join the armed forces or intelligence', footballer: 'Try for the pro game', politician: 'Enter politics', lawyer: 'Go into law', founder: 'Pitch a start-up', finance: 'Enter the markets', studio: 'Go into music or film', royalty: 'Step into royal life', syndicate: 'Build an underworld crew' };
  return <section className="notable-context-doors"><span>Big career doors</span>{doors.map((id) => <button key={id} data-nav disabled={Boolean(game.notableEntryBlocked(id))} title={game.notableEntryBlocked(id)} onClick={() => onPick(id)}>{labels[id] ?? NOTABLE_CAREER_LIST.find((entry) => entry.id === id)?.label}</button>)}</section>;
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

function LifeLog({ game }: { game: Game }) {
  const s = game.state;
  const entries = s.log.slice(-60).reverse();
  const access = youPageAccess(game.age);
  return (
    <>
    <PanelHead kicker="Life" title="The story so far" />
    {access.showCharts && <LifeArc state={s} />}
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

const INTERRUPT_LABELS = { danger: 'Danger and health', people: 'People (deaths, rivals)', money: 'Money and work', history: 'History and the news' } as const;

function Settings({ game, onChange, onQuit }: { game: Game; onChange: () => void; onQuit: () => void }) {
  const s = game.state;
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
      <AudioSettings />
      <h3>Game</h3>
      <p className="meta">{s.mode === 'ironman' ? 'Ironman — saved after every move.' : 'Free save.'}</p>
      <button data-nav onClick={onQuit}>
        Save and return to title
      </button>
      <UpdatesPanel beforeInstall={onChange} />
    </div>
  );
}
