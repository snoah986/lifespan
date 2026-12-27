/**
 * The play screen (docs/UI_DESIGN.md): a left rail of seven colour-coded sections, the page in the middle, the clock you
 * hold at the top, and every decision taken full screen over the street. Only VISIBLE attributes are ever shown here
 * (AGENTS.md invariant 6).
 */
import { looksOf } from '../systems/ordinary/look';
import { Topics } from './Topics';
import { WorldPage } from './WorldPage';
import { SchoolPanel } from './SchoolPanel';
import { CareerPage } from './CareerPage';
import { CrimePanel } from './CrimePanel';
import { PublicLifePanel } from './PublicLifePanel';
import { HeadlineStrip } from './fame/HeadlineStrip';
import { PhonePage, ShopPage, SocialPage } from './PhoneSocialShop';
import '../systems/phoneSocialShop';
import { HomePage } from './home/HomePage';
import { FamilyPanel } from './FamilyPanel';
import { ProfilePage } from './ProfilePage';
import { GlossaryPage } from './GlossaryPage';
import { HealthPage } from './HealthPage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { findMinigame, findPlayable, hasMinigame } from './minigames';
import { MinigameHost } from './MinigameHost';
import { advanceSummary } from './frame/advanceNote';
import { MinigameErrorBoundary } from './MinigameErrorBoundary';
import { MoneyPage } from './MoneyPage';
import { feedCount, needsAnswer } from './inboxModel';
import { buildFeed } from './frame/feedModel';
import { newNotices, type Notice } from './frame/noticeModel';
import { Notices } from './frame/Notices';
import { PathSummary } from './PathsPanel';
import { UpdatesPanel } from './UpdatesPanel';
import { inPrison } from '../paths/paths';
import { focusFirst, useNav } from './nav';
import { saveIdFor, saves } from './platform';
import { BusinessPanel } from './BusinessPanel';
import { PoliticsPanel } from './PoliticsPanel';
import { YourCase } from './YourCase';
import { Action, Group, PanelHead, Pill, Pills } from './kit';
import { CirclePage } from './CirclePage';
import { ObjectivesBox, RivalWatch, StageColumns } from './Stage';
import type { BridgeSpec } from '../engine/bridges';
import { PrisonPage } from './Prison';
import { CrownPage } from './CrownPage';
import { LawPage } from './LawPage';
import { ServicePage } from './ServicePage';
import { StudioPanel } from './StudioPanel';
import { WithSeat } from './SeatDesk';
import { FootballPage } from './FootballPage';
import { SportCareerPage } from './SportCareerPage';
import { Jump, useJumpHotkey } from './frame/Jump';
import { workMenu } from './frame/workMenu';
import { LifeStoryPage } from './LifeStoryPage';
import { ClubsPage, JobMarketPage, TodayPage } from './WeekPages';
import { Rail } from './frame/Rail';
import { Clock } from './frame/Clock';
import { Feed } from './frame/Feed';
import { Decision, snapshotFor, type Snapshot } from './frame/Decision';
import { jobSceneOf } from '../systems/jobScene';
import { JobScene } from './frame/JobScene';
import { StreetBackdrop } from './frame/StreetBackdrop';
import { PageHero } from './frame/PageHero';
import { Portrait } from './frame/Portrait';
import { StatWordView, YouPanel, subjectOf } from './frame/YouPanel';
import { AudioSettings } from '../audio/AudioSettings';
import { setFullScreen } from './platform';
import { playSfx, startMusicBed, stopMusicBed } from '../audio/audio';
import { SECTIONS, sectionOf, visiblePages, visibleSections, quietPages, type PageId } from './frame/sections';
import { statWord } from './frame/words';
import { youPageAccess } from './lifeGates';
import { MapMode } from './map/MapMode';
import { OutPage } from './city/OutPage';
import { Street } from './city/GoOutside';
import { PathTakeover, TAKEOVER_PAGES } from './frame/PathTakeover';
import { PersonLink, ProfilesProvider, useProfiles } from './frame/Profiles';

/** A minigame being played: a work shift, or an upper-tier path action (the session bridge, engine/sessions.ts). */
interface ActiveShift {
  module: MinigameModule<HTMLElement>;
  input: MinigameInput;
  rng: RandomStream;
  kind: 'shift' | 'path' | 'bridge' | 'sport';
}

/** A key moment of a football match being played on the pitch (systems/footballMoments.ts). */
interface ActiveMoment {
  module: MinigameModule<HTMLElement>;
  session: NonNullable<ReturnType<Game['beginMoment']>>;
}

type Tab = DrawerTab | 'custody' | 'later' | 'football' | 'service' | 'studio' | 'phone' | 'social' | 'shop';
const TAB_LABEL: Record<Tab, string> = { people: 'People', log: 'Life', family: 'Love', school: 'School', career: 'Career', fame: 'Fame', phone: 'Phone', social: 'Social', shop: 'Shop', football: 'Football', service: 'Service', crime: 'Crime', business: 'Business', property: 'Home', politics: 'Politics', crown: 'Crown', law: 'Law', studio: 'Label & studio', cases: 'Cases', world: 'World', desk: 'Money', settings: 'Settings', custody: 'Prison', later: 'Later in life' };

const PAGE_LABEL: Record<PageId, string> = {
  ...Object.fromEntries(SECTIONS.flatMap((s) => s.pages.map((p) => [p.id, p.label]))),
  later: 'Later in life',
  custody: 'Prison',
  war: 'Politics',
} as Record<PageId, string>;

export function Play({ game, onDeath, onQuit }: { game: Game; onDeath: () => void; onQuit: () => void }) {
  const [, setTick] = useState(0);
  const [page, setPage] = useState<PageId>('feed');
  const [fullscreen, setFullscreen] = useState<boolean>(() => { try { return localStorage.getItem('lifespan-fullscreen') === '1'; } catch { return false; } });
  const chooseFullscreen = (on: boolean) => {
    setFullscreen(on);
    try { localStorage.setItem('lifespan-fullscreen', on ? '1' : '0'); } catch { /* not remembered, but it still works */ }
    setFullScreen(on);
  };
  useEffect(() => { if (fullscreen) setFullScreen(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'F11') { e.preventDefault(); chooseFullscreen(!fullscreen); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  /** Out on the street, or out but looking at a page. Every life starts, and can stay, on this screen. */
  const [outside, setOutside] = useState<'no' | 'street' | 'page'>('no');
  const [jumpOpen, setJumpOpen] = useState(false);
  const [actionToast, setActionToast] = useState<string>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    void saves.write(saveIdFor(game.state.seed), game.save());
  }, [game]);

  // One weekly check when the desk first opens, so a life already above the threshold hears from a scout.
  useEffect(() => {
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
  const sections = visibleSections(pages, visiting ? [...menu.pages, visiting] : menu.pages, new Set([...quietPages(s)].filter((x) => x !== page)));
  // "Later in life" and custody live under You; they are reachable from the rail's foot and the feed.
  const activePage: PageId = pages.has(page) ? page : imprisoned ? 'custody' : 'feed';
  const section = sectionOf(activePage);
  const fameReach = s.fameLayer?.reach?.national ?? 0;
  const fameFrame = s.fameLayer?.overlayOn && fameReach >= 25 ? (fameReach >= 75 ? 'fame-frame-3' : fameReach >= 50 ? 'fame-frame-2' : 'fame-frame-1') : '';
  const changePage = (next: PageId | string) => {
    const target = (pages.has(next as PageId) ? next : 'feed') as PageId;
    setPage(target);
    playSfx('pageTurn');
    requestAnimationFrame(() => document.querySelector('.frame-page')?.scrollTo({ top: 0 }));
  };
  const card = game.currentCard;
  useEffect(() => { if (card?.id) playSfx('card'); }, [card?.id]);

  // Pop-ups: what has arrived since last time, held back while a card is being answered (frame/noticeModel.ts).
  const [notices, setNotices] = useState<Notice[]>([]);
  const told = useRef(false);
  const [feedFocus, setFeedFocus] = useState<{ id: string }>();
  const seen = useRef<Set<string>>(undefined);
  const shownCards = useRef(new Set<string>());
  if (card) shownCards.current.add(card.eventId);
  useEffect(() => {
    const first = !seen.current;
    const known = (seen.current ??= new Set<string>());
    const arrived = newNotices(buildFeed(s, first ? Infinity : 60), needsAnswer(game.sim), known, shownCards.current);
    // What the player has just done was answered where they did it.
    if (!first && arrived.length && !told.current) setNotices((old) => [...old, ...arrived].slice(-12));
  }, [game, s, s.day, s.log.length, s.inbox.length, card?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { told.current = false; });
  const dismissNotices = (ids: readonly string[]) => setNotices((old) => old.filter((n) => !ids.includes(n.id)));
  const followNotice = (n: Notice) => {
    dismissNotices([n.id]);
    if (n.page) return changePage(n.page);
    changePage('feed');
    setFeedFocus({ id: n.id });
  };
  useJumpHotkey(() => setJumpOpen(true), !jumpOpen);
  // A card is dated with the calendar it is read on, which only ever moves forward: a card queued earlier (a played
  // session's follow-up, a trial after an arrest) never pulls the date shown back behind the clock's.
  const cardDay = card ? Math.max(card.day, s.day) : s.day;

  // "Work a shift": only offered when a minigame module exists for this job's archetype.
  const archetype = game.shiftArchetype;
  const [shiftModule, setShiftModule] = useState<MinigameModule<HTMLElement>>();
  const [shift, setShift] = useState<ActiveShift>();
  const [shiftNote, setShiftNote] = useState<string>();
  const [moment, setMoment] = useState<ActiveMoment>();
  const isMoment = (id: string) => id === 'moments' && card?.eventId === 'football_matchday';
  useEffect(() => {
    let live = true;
    setShiftModule(undefined);
    if (archetype) void findMinigame(archetype).then((m) => live && setShiftModule(m));
    return () => {
      live = false;
    };
  }, [archetype]);
  const startShift = (module = shiftModule): boolean => {
    const begun = module && game.beginShift();
    if (!begun || !module) return false;
    playSfx('start');
    setShiftNote(undefined);
    setShift({ module, ...begun, kind: 'shift' });
    return true;
  };
  /** The middle of a day played from door to door: the job's own game, or its difficult day. */
  const startDay = async (): Promise<boolean> => {
    const module = shiftModule ?? (archetype && (await findMinigame(archetype)));
    if (module) return startShift(module);
    const opened = game.takeHardShift();
    if (opened) refresh();
    return opened;
  };
  const startPathSession = (actionId: string) => {
    void findPlayable(game.pathSessionArchetypes(actionId)).then((found) => {
      const begun = found && game.beginPathSession(actionId, found.archetype);
      if (!found || !begun) return;
      setShiftNote(undefined);
      playSfx('start');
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
  const startSportMoment = () => {
    const begun = game.beginSportMatch();
    if (!begun) return;
    void findPlayable(['athletic_match']).then((found) => {
      if (!found) { setShiftNote(game.resolveSportMatch()); refresh(); return; }
      setShiftNote(undefined);
      setShift({ module: found.module, ...begun, kind: 'sport' });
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
  const opening = useRef(false);
  const chooseOrPlay = (id: string) => {
    // A second press while the game is still being fetched would answer the card behind it.
    if (opening.current || game.currentCard?.outcome) return;
    if (isMoment(id)) { opening.current = true; void findPlayable(['swipe_moment']).finally(() => { opening.current = false; }).then((found) => (found ? nextMoment(found.module) : choose(id))); return; }
    const spec = game.cardSession(id);
    if (!spec) { choose(id); return; }
    opening.current = true;
    void findPlayable([game.bridgeArchetype(spec)]).finally(() => { opening.current = false; }).then((found) => {
      const begun = found && game.beginBridgeSession(spec);
      if (!found || !begun) { choose(id); return; }
      setShiftNote(undefined);
      setShift({ module: found.module, ...begun, kind: 'bridge' });
    });
  };
  /** Each chance opens after the last; when they are used up (or left), the match card is answered. */
  const nextMoment = (module: MinigameModule<HTMLElement>) => {
    const session = game.beginMoment();
    if (session) setMoment({ module, session });
    else endMoment();
  };
  const endMoment = (settled = false) => {
    setMoment(undefined);
    if (settled) refresh();
    else choose('moments');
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
    () => focusFirst(card ? '.decision [data-nav][data-autofocus], .decision [data-nav]' : '.clock-face', true),
    [card?.id, card?.outcome],
  );
  /** What the menu calls a page now: the job's own title, "University", "Work record". */
  const menuNames: Record<string, string> = Object.fromEntries([...sections.flatMap((sec) => sec.pages), ...menu.more].map((x) => [x.id, x.label]));
  const canBeOut = !imprisoned && !s.ended;
  useEffect(() => { if (!canBeOut) setOutside('no'); }, [canBeOut]);
  const railOrder = sections.flatMap((sec) => sec.pages.map((p) => p.id));
  useNav(
    {
      back: () => (outside === 'page' ? setOutside('street') : activePage !== 'feed' ? changePage('feed') : onQuit()),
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
    !shift && !moment && !drawerOpen,
  );

  const resultSound = (score: number) => playSfx(score >= 0.5 ? 'win' : 'lose');

  const found = jobSceneOf(s);
  const sceneKey = found && `${found.id}:${found.rank}:${found.bench ?? ''}`;
  // The same object while the job stays the same, so the picture is painted once. Above the minigames' returns, as every hook must be.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scene = useMemo(() => found, [sceneKey]);

  if (moment) {
    const { input, rng } = moment.session;
    return (
      <MinigameErrorBoundary key={input.sessionId} onFailure={() => endMoment()}>
        <MinigameHost
          module={moment.module}
          input={input}
          rng={rng}
          onFinish={(result) => {
            const before = snapshotFor(game);
            const { more } = game.recordMoment(result);
            if (more) nextMoment(moment.module);
            else { setSnapshot(before); resultSound(result.score); endMoment(true); }
          }}
          onAbandon={() => endMoment()}
        />
      </MinigameErrorBoundary>
    );
  }

  if (shift) {
    return (
      <MinigameErrorBoundary key={shift.input.sessionId} onFailure={() => shift.kind === 'bridge' ? game.cancelBridgeSession() : shift.kind === 'path' ? game.cancelPathSession() : shift.kind === 'sport' ? game.resolveSportMatch() : game.cancelShift()}>
      <MinigameHost
        module={shift.module}
        input={shift.input}
        rng={shift.rng}
        onFinish={(result) => {
          let note: string;
          try {
            note = shift.kind === 'bridge' ? game.recordBridgeSession(result) : shift.kind === 'path' ? game.recordPathSession(result) : shift.kind === 'sport' ? game.resolveSportMatch(result) : game.recordShift(result);
            resultSound(result.score);
          } catch (e) {
            console.error('invalid minigame result', e);
            if (shift.kind === 'bridge') game.cancelBridgeSession();
            else if (shift.kind === 'path') game.cancelPathSession();
            else if (shift.kind === 'sport') game.resolveSportMatch();
            else game.cancelShift();
            note = 'The session could not be counted (the minigame returned an invalid result).';
          }
          endShift(note, shift.kind);
        }}
        onAbandon={() => endShift(shift.kind === 'bridge' ? game.abandonBridgeSession() : shift.kind === 'path' ? game.abandonPathSession() : shift.kind === 'sport' ? game.resolveSportMatch() : game.abandonShift(), shift.kind)}
      />
      </MinigameErrorBoundary>
    );
  }

  const badges: Partial<Record<PageId, number>> = {
    feed: feedCount(game.sim),
    today: game.week().over ? 1 : 0,
    cases: (s.justiceLedger ?? []).filter((c) => c.status === 'charged').length,
  };
  const note = shiftNote ?? advanceNote;
  const pageBody = (
    <>
      <PageHero game={game} page={activePage} />
              {activePage === 'feed' && (
                <Feed
                  game={game}
                  onPage={changePage}
                  onOutside={() => setOutside('street')}
                  onChange={refresh}
                  onTold={() => { told.current = true; refresh(); }}
                  pages={pages}
                  focus={feedFocus}
                  note={note}
                  shift={{ ready: Boolean(s.player.job) && ((archetype !== undefined && hasMinigame(archetype)) || game.hardShiftReady), start: startDay }}
                  extra={
                    shiftModule && s.player.job ? (
                      <button data-nav className="feed-shift" onClick={() => startShift()}>
                        Take charge <small>a high-stakes shift at work</small>
                      </button>
                    ) : s.player.job && game.hardShiftReady ? (
                      <button data-nav className="feed-shift" onClick={() => { if (game.takeHardShift()) refresh(); }}>
                        Take charge <small>a difficult day at work, and it is yours to handle</small>
                      </button>
                    ) : undefined
                  }
                />
              )}
              {activePage === 'you' && <ProfilePage game={game} onChange={refresh} />}
              {activePage === 'health' && <HealthPage game={game} onChange={refresh} />}
              {activePage === 'custody' && (
                <PrisonPage game={game} onChange={refresh} onPlay={startPathSession} />
              )}
              {activePage === 'people' && <CirclePage game={game} onChange={refresh} />}
              {activePage === 'log' && <LifeStoryPage game={game} />}
              {activePage === 'family' && <FamilyPanel game={game} onChange={refresh} />}
              {activePage === 'today' && <TodayPage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'clubs' && <ClubsPage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'market' && <JobMarketPage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'career' && <CareerPage game={game} onChange={refresh} onPage={changePage} onStartShift={shiftModule ? startShift : game.hardShiftReady ? () => { if (game.takeHardShift()) refresh(); } : undefined} />}
              {activePage === 'fame' && <WithSeat game={game} id="performer" onChange={refresh}><PublicLifePanel game={game} onChange={refresh} onPlay={startPathSession} onPage={changePage} /></WithSeat>}
              {activePage === 'phone' && <PhonePage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'social' && <SocialPage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'shop' && <ShopPage game={game} onChange={refresh} />}
              {activePage === 'football' && <WithSeat game={game} id="football" onChange={refresh}><FootballPage game={game} onChange={refresh} onPage={changePage} /></WithSeat>}
              {activePage === 'sport' && <WithSeat game={game} id="sport" onChange={refresh}><SportCareerPage game={game} onChange={refresh} onPlay={startSportMoment} /></WithSeat>}
              {activePage === 'crime' && <WithSeat game={game} id="crime" onChange={refresh}><CrimePanel game={game} onChange={refresh} onPlay={startPathSession} /></WithSeat>}
              {activePage === 'business' && <WithSeat game={game} id="business" onChange={refresh}><BusinessPanel game={game} onChange={refresh} /></WithSeat>}
              {activePage === 'property' && <HomePage game={game} onChange={refresh} />}
              {(activePage === 'politics' || activePage === 'war') && <PoliticsPanel war={activePage === 'war'} onPage={changePage} game={game} onChange={refresh} onBridge={startBridge} onAutoBridge={autoBridge} />}
              {activePage === 'crown' && <WithSeat game={game} id="royal" onChange={refresh}><CrownPage game={game} onChange={refresh} /></WithSeat>}
              {activePage === 'law' && <LawPage game={game} onChange={refresh} onBridge={startBridge} />}
              {activePage === 'service' && <WithSeat game={game} id="spy" onChange={refresh}><ServicePage game={game} onChange={refresh} onPlay={startPathSession} /></WithSeat>}
              {activePage === 'studio' && <StudioPanel game={game} onChange={refresh} />}
              {activePage === 'claims' && <Topics game={game} ids={['jury', 'victim', 'protection', 'claims', 'suits']} onChange={refresh} />}
              {activePage === 'cases' && <YourCase game={game} onBridge={startBridge} onAutoBridge={autoBridge} />}
              {activePage === 'school' && <SchoolPanel game={game} onChange={refresh} />}
              {activePage === 'world' && <WorldPage key={yearOfDay(game.state.day)} game={game} />}
              {activePage === 'out' && <OutPage game={game} onChange={refresh} onPage={changePage} onOutside={() => setOutside('street')} />}
              {activePage === 'map' && <MapMode game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'desk' && <MoneyPage game={game} onChange={refresh} onPage={changePage} />}
              {activePage === 'settings' && <Settings game={game} onChange={refresh} onQuit={onQuit} fullscreen={fullscreen} onFullscreen={chooseFullscreen} />}
              {activePage === 'help' && <GlossaryPage />}
              {activePage === 'later' && <LaterInLife items={later} age={game.age} />}
    </>
  );

  return (
    <ProfilesProvider game={game} onOpenChange={setDrawerOpen}>
    <div className={`frame sec-${section}${TAKEOVER_PAGES.has(activePage) ? ` takeover path-${activePage}` : ''}${activePage === 'business' ? ' frame-wide' : ''}${card ? ' has-decision' : ''}${scene ? ` has-scene scene-${scene.id}` : ''} ${fameFrame}`} data-section={section}>
      <Rail
        sections={sections}
        page={activePage}
        onPage={changePage}
        badges={badges}
        head={
          <div className="rail-head">
            <span className="rail-mark">LIFESPAN</span>
            <button data-nav className="rail-you" onClick={() => changePage('you')}>
              <Portrait who={subjectOf(s.player, s.day, looksOf(s))} size={40} />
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
                Prison
              </button>
            )}
            <button data-nav onClick={() => setJumpOpen(true)}>
              Jump to… <kbd>Ctrl K</kbd>
            </button>
          </div>
        }
      />
      <div className="frame-main">
        {scene && <JobScene scene={scene} />}
        {/* The street renderer keeps one live scene; while a decision shows its own street, the feed's waits. */}
        {activePage === 'feed' && !card && !scene && (
          <StreetBackdrop seed={s.seed} day={s.day} socialClass={s.player.socialClass} neighbourhood={s.player.neighbourhood} happiness={s.player.happiness} health={s.player.health} city={s.city} className="frame-street" />
        )}
        <header className="frame-top">
          <div className="frame-crumb">
            <span className="frame-crumb-section">{SECTIONS.find((x) => x.id === section)?.label}</span>
            {activePage !== 'feed' && <span className="frame-crumb-page">{menuNames[activePage] ?? PAGE_LABEL[activePage]}</span>}
          </div>
          {outside === 'page' && <button data-nav type="button" className="out-back" onClick={() => setOutside('street')}>Back outside</button>}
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
        <main className={`frame-page page-${activePage}`} key={activePage} role="region" aria-label={PAGE_LABEL[activePage]}>
          {TAKEOVER_PAGES.has(activePage) ? <PathTakeover game={game} page={activePage} onExit={() => changePage('feed')} siblings={sections.find((sec) => sec.id === section)?.pages} onPage={changePage}>{pageBody}</PathTakeover> : pageBody}
        </main>
        <HeadlineStrip game={game} onChange={refresh} onPage={changePage} />
        {actionToast && (
          <div className="action-toast" role="status" aria-live="polite">
            <span>{actionToast}</span>
            <button type="button" aria-label="Dismiss result" onClick={() => setActionToast(undefined)}>
              ×
            </button>
          </div>
        )}
      </div>
      {!card && !drawerOpen && <Notices items={notices} onGo={followNotice} onDismiss={dismissNotices} onAll={() => { setNotices([]); changePage('feed'); }} />}
      {card && (
        <Decision
          game={game}
          card={card}
          cardDay={cardDay}
          note={advanceNote}
          snapshot={snapshot}
          playable={(choiceId) => isMoment(choiceId) || Boolean(game.cardSession(choiceId))}
          onChoose={chooseOrPlay}
          onContinue={acknowledge}
        />
      )}
      {outside !== 'no' && canBeOut && (
        <Street
          game={game} pages={pages} hidden={outside === 'page' || Boolean(card)} onChange={refresh}
          onPage={(p) => { setOutside('page'); changePage(p); }}
          onSkip={advance}
          onHome={(said) => { setOutside('no'); if (said) setActionToast(said); }}
        />
      )}
      <Jump open={jumpOpen} pages={[...new Set<PageId>([...railOrder, ...menu.more.map((x) => x.id), ...(['help', 'settings', 'custody'] as const).filter((x) => pages.has(x))])]} labels={{ ...PAGE_LABEL, ...menuNames }} onClose={() => setJumpOpen(false)} onGo={changePage} />
    </div>
    </ProfilesProvider>
  );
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

const INTERRUPT_LABELS = { danger: 'Danger and health', people: 'People (deaths, rivals)', money: 'Money and work', history: 'History and the news' } as const;

function Settings({ game, onChange, onQuit, fullscreen, onFullscreen }: { game: Game; onChange: () => void; onQuit: () => void; fullscreen: boolean; onFullscreen: (v: boolean) => void }) {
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
      <label className="toggle">
        <input data-nav type="checkbox" checked={fullscreen} onChange={(e) => onFullscreen(e.target.checked)} />
        Full screen (F11 on the keyboard)
      </label>
      {s.fameLayer && (
        <label className="toggle">
          <input data-nav type="checkbox" checked={s.fameLayer.overlayOn} onChange={(e) => { s.fameLayer!.overlayOn = e.target.checked; onChange(); }} />
          Show the fame frame and headlines
        </label>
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
