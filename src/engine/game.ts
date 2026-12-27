/**
 * The game loop (DESIGN.md §4). One `Game` owns one life. The UI calls `advance`, `choose` and `acknowledge`; the
 * headless observer and tests call the same methods with an automatic policy.
 *
 * A step moves time forward by the life stage's step length (a year for toddlers, a term for children, a month for
 * teenagers, a week for adults, a season in old age). Each step runs, in order: death check → birthdays (ageing, NPC
 * yearly tick, school, retirement) → history → follow-ups → work + money → random content events → karma → job search.
 */
import { bigJobMonthly } from '../systems/bigJobs';
import { seatsMonthly } from '../systems/seats';
import { lawsYearly } from '../systems/lawmaking';
import { RULER_CARD, resolveRuler, rulerMonthly } from '../systems/rulerEvents';
import { REALM_CARD, realmMonthly, resolveRealm } from '../systems/realm';
import '../systems/fronts';
import { isPastCard, pastMonthly, resolvePast } from '../systems/echoes';
import { threaded } from '../systems/echoes/thread';
import { takeDeaths } from '../systems/ordinary/lives';
import { ORDINARY_CARD, ordinaryMonthly, resolveOrdinary } from '../systems/ordinary';
import type { MenuEntry, Step } from '../systems/interact/types';
import { DEED_CARD, deedBlocker, doDeed, othersAct, resolveDeedCard } from '../systems/interact/deeds';
import { cityMonthly } from '../systems/city';
import { LEAVE_ACTION, canDrop, dropCommitment, setJobIntensity, weekTick, weekView, type Commitment, type WeekView } from '../systems/week';
import { abandonCampaign, resignOffice } from '../paths/politics';
import { yearOfDay, ymdFromDay, isoFromDay, dayFromIso, type Day } from './calendar';
import { EVENTS_PER_YEAR, STEP_DAYS, STEP_LABEL, cardFromEvent, dueScheduled, log, nextStepDay, pickContentEvent, resolveContentChoice, stageForAge, systemCard, syncHistoricalLaws } from './events';
import { ageOf, attachRng, clamp, check, createNpc, isAlive, netWorth, playerAge, syncRng, write, type Sim } from './sim';
import { deserialiseState, playerGeneration, serialiseState, type Card, type GameState, type Npc } from './state';
import type { Intensity, MinigameInput } from '../minigames/types';
import type { LoadedContent } from '../content/loader';
import { tryReappearance } from '../npc/reappearance';
import { ageHealth, annualMortality, tickNpcsYearly, withinStep } from '../systems/health';
import { fateOf, kinYear } from '../npc/heredity';
import { leavingSchoolCheck, onBirthdayEducation, resolveEducationChoice } from '../systems/education';
import { takeHardShift as resolveHardShiftAction, hardShiftReady, settleStory } from '../systems/workStories';
import { abandonShift, beginShift, canLookForWork, cancelShift, jobSearchCard, monthlyWork, recordShift, retire, retirementAge, startJob, type MinigameRunner } from '../systems/career';
import { careerById } from '../data/careers';
import { createRng, type RandomStream } from './rng';
import { tickFinance, weeklyCosts } from '../systems/finance';
import { neighbourhoodProfile } from '../world/neighbourhoods';
import { areaNow } from '../world/areas';
import { tickStreets } from '../world/streets';
import { wakeStreets } from '../paths/streetLife';
import { addCorrespondence } from './desk';
import { add, formatMoney, multiply } from './money';
import { givenName } from '../data/names';
import { RepetitionMemory } from '../writing/render';
import { Economy } from '../world/economy';
import { tickMigration } from '../world/migration';
import type { HistoricalEvent } from '../world/historyTypes';
import { mediaHooksBetween } from '../world/historicalRuntime';
import { recordLife, recordWorld } from '../world/record';
import { leaderAt, resolveFuture, tickFuture } from '../world/future';
import { echoFromBefore, resolveWorldEcho } from '../world/worldEchoes';
import { actionPath, listPathActions, resolvePathChoice, runPathAction, tickPaths, yearlyPaths, type PathActionView, type PathPerformance } from '../paths/paths';
import { tickPolitics } from '../paths/politics';
import { resolveAction, runDueActions } from './actions';
import { tickMacro } from '../world/cycles';
import { royalTick } from '../systems/royalty';
import { courtMonthly, foundCourt } from '../systems/court';
import { lawMonthly } from '../systems/law';
import { benchMonthly } from '../systems/lawBench';
import { tickIncidentInvestigations } from '../systems/investigation';
import { childrenMonthly } from '../systems/parenting';
import { partnerMonthly } from '../systems/partner';
import { careerDoorsMonthly } from '../systems/careerDoors';
import { chaptersMonthly, closeChapters } from './chapters';
import { familyDebtMonthly } from '../systems/family';
import { dateAppMonthly } from '../systems/dateApp';
import { ventureMonthly } from '../systems/venture';
import { migrateLegacyVentureToBusiness } from '../systems/businessVentureAdapter';
import { studioMonthly } from '../systems/studio';
import { convertOldService, uniformMonthly } from '../systems/uniform';
import { warTick } from '../systems/war';
import { cityEconomyOf, economyTick, ensureWorldEconomy } from '../systems/economy';
import { warHistoryTick } from '../systems/warHistory';
import { authoritarianTick } from '../systems/politicsParty';
import { POWER_CARDS, monthlyPower, resolvePowerChoice } from '../paths/powerCards';
import { autoPathPerformance, pathSessionDef, pathSessionInput, recordSession } from './sessions';
import { recordCounterfactual } from './anchors';
import { careerDoors, onEducationTransition, pathEducationBoost, type CareerDoor } from './pipelines';
import { listSchoolActions, recordEducationChange, takeSchoolAction, type SchoolActionView } from './schooling';
import { MinigameInputSchema, MinigameResultSchema, autoResolveScore, capAutoResolve, gradeForScore, type MinigameArchetype } from '../minigames/types';
import { tickBusinesses } from '../world/business';
import { recordAnnal } from './annals';
import { monthlyRipples } from './ripples';
import { applyForJob, jobMarket, type JobMarketView } from '../systems/jobMarket';
import { acceptOffer, applicationsView, applyToCourse, closeApplications, declineOffers, tickApplications, type ApplicationsView } from './university';
import { applyBridgeResult, autoBridgeResult, bridgeArchetype, bridgeSessionInput, bridgeUnavailable, cardSessionDef, resolveCardWithSession, type BridgeSpec } from './bridges';
import { inPrison } from '../paths/paths';
import { tickDailyPulse } from './dailyPulse';
import { portfolioNetWorth, tickProperties } from '../world/property';
import { ensureWill as ensureWillOf, settleEstate as settleEstateOf } from '../systems/estate';
import { habitFromChoice, tickVices } from '../systems/vices';
import { meetTeacher, teacherNotices } from '../systems/schoolLife';
import { careTick } from '../systems/doctor';
import { resolveHealthConditionChoice, tickHealthConditions } from '../systems/healthConditions';
import { tickFines } from '../systems/fines';
import { tickHousing } from '../systems/housing';
import { settleHome } from '../systems/homeState';
import { auditStash } from '../systems/lifestyle';
import { resetStoredSnitchRisk, tickNpcMemory } from '../systems/npcMemory';
import { finishYouth } from '../systems/youth';
import { footballBirthday, tickFootball, type FootballTrialRouteId } from '../systems/football';
import { retireCard } from '../systems/footballAfter';
import { footballDo, openMoment, resolveFootballCard, type FootballActionId, type MomentSession } from '../systems/footballActions';
import { recordMoment } from '../systems/footballMoments';
import { tickManager } from '../systems/footballManager';
import { migrateFootball } from '../systems/footballMigration';
import { footballPage, footballView, type FootballPageView, type FootballView } from '../systems/footballView';
import { availableSports, sportAction, sportCareerView, startSport, tickSport, type SportCareerAction, type SportId } from '../systems/sportCareer';
import { SPORT_MOVE_CARDS, askToMove, resolveSportMove, tickMoves } from '../systems/sportMoves';
import { publicMonthly } from '../systems/publicMonth';
import { FAME_CARD_PREFIX, resolveFameCard } from '../systems/pressLayer';
import { DEPTH_CARDS, birthdayDepth, monthlyDepth, resolveDepthChoice } from './depth';
import { withTags } from './choiceTags';
import { sealLegacy, transferHeir } from '../systems/memoir';
import { sealAncestorFolder } from '../systems/ancestorFolder';
import { routineYouthChoice, turningPoint } from './earlyLife';
import { choiceBlocker, lifeEventCandidates, pendingCallbacks, pickLifeEvent, presentLifeEvent, resolveLifeEventChoice, tickDelayedCallbacks, type DelayedCallbackInstance, type LifeEventDefinition } from './lifeEvents';
import { cityProfile, countryProfile } from '../world/countries';
import { MONTH, pace } from './pace';

export type AdvanceMode = 'step' | 'next' | 'month' | 'year';

export interface GameOptions {
  economy?: Economy;
  minigameRunner?: MinigameRunner;
  /** Event ids from the previous life in a multi-life run: de-prioritised so lives read differently. */
  recentLifeEvents?: readonly string[];
}

export interface AdvanceResult {
  steps: number;
  /** Why time stopped. */
  stoppedBy: 'card' | 'target' | 'death' | 'limit';
  /** When time stopped on a real turning point (a scout trial, the leaving age…), its label. */
  turningPoint?: string;
  /** Routine youth cards played automatically on the way (fast-forward only). */
  breezed?: number;
}

/** Hard cap on steps per advance call (protects the UI from a runaway fast-forward). */
const MAX_STEPS = 2000;
const JOB_SEARCH_EVERY_DAYS = 91;
const KARMA_CHECKS_PER_YEAR = 0.6;
const BEREAVEMENT_RELATIONS = new Set(['mother', 'father', 'sibling', 'child']);


function monthIndex(d: Day): number {
  const { year, month } = ymdFromDay(d);
  return year * 12 + month;
}

/** What the next tap of the clock covers: its length in days and in words. */
export function stepInfo(sim: Sim): { days: number; label: string } {
  const s = sim.state;
  const age = playerAge(sim);
  const stage = stageForAge(age);
  return { days: nextStepDay(s.day, s.player.birthDay, age, stage) - s.day, label: STEP_LABEL[stage] };
}

export class Game {
  readonly sim: Sim;
  private readonly runner?: MinigameRunner;
  /** Cross-life memory for the observer's multi-life runs (never saved with the life). */
  private readonly recentLifeEvents: string[];

  private constructor(state: GameState, content: LoadedContent, opts: GameOptions = {}) {
    this.sim = {
      state,
      content,
      economy: opts.economy ?? new Economy(content.economics),
      rng: attachRng(state),
      textMemory: RepetitionMemory.fromJSON(state.textMemory),
    };
    this.runner = opts.minigameRunner;
    this.recentLifeEvents = [...(opts.recentLifeEvents ?? state.recentLifeEventIds ?? [])];
    state.recentLifeEventIds = this.recentLifeEvents.slice(-48);
    syncHistoricalLaws(this.sim);
    ensureWorldEconomy(this.sim);
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Context-filtered life events (engine/lifeEvents.ts)

  private lifeEventDefs(): LifeEventDefinition[] {
    return [...this.sim.content.lifeEvents.values()];
  }

  /** Up to `limit` events this life qualifies for, best-fitting first. */
  lifeEventOffers(limit = 3): LifeEventDefinition[] {
    if (this.state.ended) return [];
    const offerCount = Math.max(0, Math.min(3, Math.floor(limit)));
    return lifeEventCandidates(this.sim, this.lifeEventDefs(), this.recentLifeEvents)
      .sort((a, b) => b.weight - a.weight || a.def.id.localeCompare(b.def.id))
      .slice(0, offerCount)
      .map((candidate) => candidate.def);
  }

  /** About once a year something comes along on its own. Rolled aside, so no other roll moves. */
  private lifeEventMonthly(month: number): void {
    const s = this.state;
    if (s.ended || s.queue.length > 0) return;
    const rng = createRng(`${s.seed}:life-event:${month}`, 'events');
    if (!rng.chance(0.09)) return;
    const def = pickLifeEvent(this.sim, this.lifeEventDefs(), this.recentLifeEvents, rng);
    if (def) this.present(def);
  }

  private present(def: LifeEventDefinition): void {
    this.state.queue.unshift(presentLifeEvent(this.sim, def));
    this.recentLifeEvents.push(def.id);
    if (this.recentLifeEvents.length > 24) this.recentLifeEvents.splice(0, this.recentLifeEvents.length - 24);
    this.state.recentLifeEventIds = [...this.recentLifeEvents];
  }

  /** Present one event now. Returns false if it is not on offer. */
  takeLifeEvent(id: string): boolean {
    if (this.state.ended || this.blocked) return false;
    const def = this.lifeEventOffers(3).find((candidate) => candidate.id === id);
    if (!def) return false;
    this.present(def);
    return true;
  }

  /** Consequences waiting for their day (shown in the Life tab). */
  pendingLifeCallbacks(): DelayedCallbackInstance[] {
    return pendingCallbacks(this.sim);
  }

  /** A weighted pick for the current life, honouring triggers, cooldowns and cross-life memory. */
  nextLifeEvent(): LifeEventDefinition | undefined {
    return pickLifeEvent(this.sim, this.lifeEventDefs(), this.recentLifeEvents);
  }

  /** Start a new life from a creation state (see `rollBabies` / `createLifeState`). */
  static start(state: GameState, content: LoadedContent, opts: GameOptions = {}): Game {
    const game = new Game(structuredClone(state), content, opts);
    const s = game.state;
    // The city is already going on around the cot; a life saved on its first day must not start it differently.
    if (!s.streets && !s.ended) wakeStreets(game.sim);
    if (s.log.length === 0) {
      const p = s.player;
      const family = Object.values(s.npcs).filter((n) => n.relation === 'mother' || n.relation === 'father');
      const parentsText = family.map((n) => `${n.firstName}${n.occupation ? ` (${n.occupation})` : ''}`).join(' and ');
      s.queue.push(
        systemCard(game.sim, 'birth', {
          title: `${p.firstName} ${p.surname}`,
          body: write(game.sim, `Born in ${p.neighbourhood}, {{city.name}}, on {{date:date}}${parentsText ? `, to ${parentsText}` : ''}. {{@birth_line}}`),
          category: 'family',
          significance: 5,
        }),
      );
    }
    return game;
  }

  static load(json: string, content: LoadedContent, opts: GameOptions = {}): Game {
    const game = new Game(deserialiseState(json), content, opts);
    resetStoredSnitchRisk(game.sim);
    migrateFootball(game.sim);
    convertOldService(game.state);
    if (!game.state.streets && !game.state.ended) wakeStreets(game.sim);
    foundCourt(game.sim);
    // Homes and lets on saves from before the Home page get their addresses here.
    settleHome(game.sim);
    return game;
  }

  save(): string {
    syncRng(this.sim);
    return serialiseState(this.state);
  }

  get state(): GameState {
    return this.sim.state;
  }

  get age(): number {
    return playerAge(this.sim);
  }

  /** The card the player should see now, if any. */
  get currentCard(): Card | undefined {
    return this.state.queue[0];
  }

  /** True while a card with choices is waiting — time can't move until it is answered. */
  get blocked(): boolean {
    return this.state.queue.some((c) => (c.choices.length > 0 && !c.outcome) || c.eventId === 'death' || Boolean(c.wildcard) || c.interrupt === 'danger');
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Player actions

  /** Dismiss the current card (info cards, or a choice card after its outcome has been read). */
  acknowledge(): void {
    const card = this.currentCard;
    if (!card) return;
    if (card.choices.length > 0 && !card.outcome) throw new Error('this card needs a choice');
    this.state.queue.shift();
    this.recheckCard();
  }

  /** What the last card cost may have closed a choice on the next one. A card with nothing left to choose is let go. */
  private recheckCard(): void {
    for (let card = this.currentCard; card?.lifeEventId && !card.outcome && card.choices.length; card = this.currentCard) {
      const def = this.lifeEventDefs().find((entry) => entry.id === card!.lifeEventId);
      if (!def) return;
      for (const choice of card.choices) {
        const real = def.choices?.find((entry) => entry.id === choice.id);
        const why = real && choiceBlocker(this.sim, real);
        if (why) Object.assign(choice, { disabled: true, hint: why });
      }
      if (card.choices.some((choice) => !choice.disabled)) return;
      this.state.queue.shift();
    }
  }

  /** Answer the current card. Returns the outcome text; the card stays on screen until acknowledged. */
  choose(choiceId: string): string {
    const card = this.currentCard;
    if (!card) throw new Error('no card to answer');
    if (card.outcome) throw new Error('card already answered');
    if (!card.choices.some((c) => c.id === choiceId)) throw new Error(`"${choiceId}" is not a choice on this card`);
    const told = threaded(this.sim, () => (card.source === 'system' ? this.resolveSystemChoice(card, choiceId) : resolveContentChoice(this.sim, card, choiceId)));
    const text = [told, card.source === 'system' ? '' : settleStory(this.sim, card.eventId)].filter(Boolean).join(' ');
    if (card.source !== 'system') habitFromChoice(this.sim, card.eventId, choiceId);
    card.outcome = { choiceId, text };
    return text;
  }

  /** Is there a difficult day to be had at a job with no minigame of its own? */
  get hardShiftReady(): boolean {
    return !this.state.ended && !this.blocked && !inPrison(this.sim) && hardShiftReady(this.sim);
  }

  /** Take charge at a job with no minigame: raises a story card with real choices. */
  takeHardShift(): boolean {
    const card = this.hardShiftReady ? resolveHardShiftAction(this.sim) : undefined;
    if (card) this.state.queue.unshift(card);
    return Boolean(card);
  }

  /** The minigame archetype for the player's job (the UI checks whether a module exists for it). */
  get shiftArchetype(): MinigameInput['archetype'] | undefined {
    const job = this.state.player.job;
    const career = job && careerById(job.careerId);
    return career?.archetype;
  }

  /**
   * Start a shift the player will play. Returns the module input plus a fresh RNG stream for the session (seeded from
   * the save and session id, so playing a shift never shifts any other gameplay roll).
   */
  beginShift(): { input: MinigameInput; rng: RandomStream } | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    const input = beginShift(this.sim);
    return input && { input, rng: createRng(`${this.state.seed}:${input.sessionId}`, 'minigame') };
  }

  /** Hand back the module's result. Validated; returns a one-line summary for the UI. */
  recordShift(result: unknown): string {
    const summary = recordShift(this.sim, result);
    const r = MinigameResultSchema.parse(result);
    const job = this.state.player.job;
    const c = job && careerById(job.careerId);
    if (job && c) recordSession(this.sim, { kind: 'shift', ref: c.id, label: `A shift as ${c.titles[job.level].toLowerCase()}`, archetype: r.archetype, score: r.score, grade: r.grade, played: true, completed: r.completed });
    return summary;
  }

  /** The player quit the shift part-way. */
  abandonShift(): string {
    return abandonShift(this.sim);
  }

  /** Close a shift without it counting (e.g. the module failed to load). */
  cancelShift(): void {
    cancelShift(this.sim);
  }

  /** Upper-tier path actions the player could take now (unavailable ones carry a reason). */
  /** Every job with whether the player's education opens it, why, and the starting level (pipelines.ts). */
  careerDoors(): CareerDoor[] {
    return careerDoors(this.sim);
  }

  /** What in the player's schooling helps them into each upper-tier path. */
  pathEducationBoosts(): Record<'crime' | 'fame' | 'military' | 'intelligence', string[]> {
    const ids = ['crime', 'fame', 'military', 'intelligence'] as const;
    return Object.fromEntries(ids.map((id) => [id, pathEducationBoost(this.sim, id).reasons])) as Record<(typeof ids)[number], string[]>;
  }

  /** School-life actions for the current stage (schooling.ts). */
  schoolActions(): SchoolActionView[] {
    if (inPrison(this.sim)) return listSchoolActions(this.sim).map((a) => ({ ...a, available: false, reason: 'School and university activity is suspended during custody.' }));
    return this.blocked ? listSchoolActions(this.sim).map((a) => ({ ...a, available: false, reason: a.reason ?? 'Answer the current card first.' })) : listSchoolActions(this.sim);
  }

  /** Take a school-life action; returns the outcome text (undefined if unavailable). */
  takeSchoolAction(id: string, option?: string): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    const before = { stage: this.state.player.education.stage };
    const text = takeSchoolAction(this.sim, id, option);
    if (text) teacherNotices(this.sim, id);
    onEducationTransition(this.sim, before);
    return text;
  }

  /** Football: club, tier, pay, training focus, form and recent results. */
  football(): FootballView {
    return footballView(this.sim);
  }

  /** Everything on the Football page, read from state. */
  footballPage(): FootballPageView {
    return footballPage(this.sim);
  }

  /** The buttons on the Football page (systems/footballActions.ts). Returns the line to show, or undefined if it can't be done. */
  footballAction(action: FootballActionId, arg?: string): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    if (action === 'ask_trial') {
      if (!arg) return 'Choose a trial route first.';
      const resolution = resolveAction(this.sim, {
        system: 'sport', kind: 'request_football_trial', actor: { type: 'player' }, origin: 'player_choice',
        inputs: { route: arg as FootballTrialRouteId }, stream: 'events',
      });
      const encoded = resolution.outcome?.data.card;
      if (typeof encoded === 'string') this.push(JSON.parse(encoded) as Card);
      return resolution.outcome?.text;
    }
    const senior = this.state.player.football?.tier === 4;
    const said = footballDo(this.sim, action, arg);
    // Walking away from the top game asks what comes next, however you do it.
    if (action === 'leave' && said && senior) this.push(retireCard(this.sim, this.state.player.football!));
    return said;
  }

  /** Non-football sport careers share one save-safe engine and one screen. */
  sportCareer() { return sportCareerView(this.sim); }
  sportOptions() { return availableSports(this.sim); }
  startSport(id: SportId): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    return startSport(this.sim, id);
  }
  sportAction(action: SportCareerAction, arg?: string): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    return sportAction(this.sim, action, arg);
  }
  /** Ask for a move, a trade, a new gym or a new promoter (systems/sportMoves.ts). */
  askSportMove(): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim) || !this.state.sport) return undefined;
    const { text, card } = askToMove(this.sim);
    if (card) this.push(card);
    return text;
  }

  /** Starts a skippable athletic_match key moment using visible body stats only. */
  beginSportMatch(): { input: MinigameInput; rng: RandomStream } | undefined {
    const career = this.state.sport;
    if (this.state.ended || this.blocked || inPrison(this.sim) || !career?.career || career.career.stage === 'retired' || career.career.injury?.weeksRemaining) return undefined;
    if (pace(this.sim, `sport_${career.sportId}_moment`, MONTH)) return undefined;
    const sessionId = `sport-${career.sportId}-${this.state.day}`;
    career.career.openMatchId = sessionId;
    const input = MinigameInputSchema.parse({
      sessionId, archetype: 'athletic_match',
      skin: { id: `sport_${career.sportId}_${Math.floor(yearOfDay(this.state.day) / 10) * 10}s`, jobId: career.sportId, label: `${career.sportId.replace(/_/g, ' ')} key moment`, palette: `${Math.floor(yearOfDay(this.state.day) / 10) * 10}s` },
      intensity: 'standard', difficulty: Math.max(0.12, Math.min(0.85, 0.55 - (career.career.form - 50) / 150)), year: yearOfDay(this.state.day), city: this.state.city,
      attributes: { fitness: this.state.player.attributes.fitness, coordination: this.state.player.attributes.coordination, stamina: this.state.player.attributes.stamina },
      targetDurationSec: 45, params: { sportId: career.sportId, form: career.career.form, stage: career.career.stage, ...(career.discipline?.kind === 'athletics' ? { event: career.discipline.events[0] } : {}) },
    });
    return { input, rng: createRng(`${this.state.seed}:${sessionId}`, 'minigame') };
  }
  /** Finish or skip a sport moment; both routes settle through the same capped resolver. */
  resolveSportMatch(raw?: unknown): string {
    const career = this.state.sport;
    const progress = career?.career;
    const sessionId = progress?.openMatchId;
    if (!career || !progress || !sessionId) return 'There is no sport moment waiting.';
    const session = this.beginSportMatchInput(sessionId);
    const result = raw === undefined
      ? capAutoResolve(session, autoResolveScore(session, ['fitness', 'coordination', 'stamina'], this.sim.rng.minigame), { masteryGain: 0 })
      : MinigameResultSchema.parse(raw);
    if (result.sessionId !== sessionId || result.archetype !== 'athletic_match') throw new Error('result is not for the open sport moment');
    progress.openMatchId = undefined;
    const won = result.completed && result.score >= 0.6;
    progress.season.appearances += 1;
    if (won) progress.season.wins += 1; else progress.season.losses += 1;
    progress.form = Math.max(0, Math.min(100, progress.form + (won ? 4 : -3)));
    const line = result.autoResolved ? 'You skipped the key moment. It was settled from your current game.' : result.completed ? (won ? 'A strong key moment lifted your form.' : 'The key moment got away from you; form takes a knock.') : 'You left the key moment early; form takes a knock.';
    career.events.push({ id: `${career.sportId}-${this.state.day}-moment-${career.events.length}`, day: this.state.day, sportId: career.sportId, kind: won ? 'win' : 'loss', personId: 'player', text: line });
    if (career.events.length > 120) career.events.splice(0, career.events.length - 120);
    return line;
  }
  private beginSportMatchInput(sessionId: string): MinigameInput {
    const career = this.state.sport!;
    const year = yearOfDay(this.state.day);
    return MinigameInputSchema.parse({ sessionId, archetype: 'athletic_match', skin: { id: `sport_${career.sportId}`, jobId: career.sportId, label: 'Sport key moment', palette: `${Math.floor(year / 10) * 10}s` }, intensity: 'standard', difficulty: 0.5, year, city: this.state.city, attributes: { fitness: this.state.player.attributes.fitness, coordination: this.state.player.attributes.coordination, stamina: this.state.player.attributes.stamina }, targetDurationSec: 45, params: { sportId: career.sportId } });
  }

  /** Open the next key moment of the match on the card, to be played by hand. */
  beginMoment(): MomentSession | undefined {
    const card = this.currentCard;
    return card && !card.outcome && card.eventId === 'football_matchday' && card.choices.some((c) => c.id === 'moments') ? openMoment(this.sim) : undefined;
  }

  /** Hand back a played moment. After the last one the match is finished and its card answered. */
  recordMoment(raw: unknown): { text: string; more: boolean } {
    const r = recordMoment(this.sim, raw);
    return r.more ? r : { text: `${r.text} ${this.choose('moments')}`, more: false };
  }

  /** The job market: every career's vacancy at the rung within reach, with requirements, pay and odds. */
  jobMarket(): JobMarketView {
    return jobMarket(this.sim);
  }

  /** Apply for a vacancy (one a month). Returns the outcome line, or undefined if it can't be made now. */
  applyForJob(careerId: string, level: 0 | 1 | 2, workplace?: string): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    return applyForJob(this.sim, careerId, level, workplace);
  }

  /** University / college applications, while the window is open or offers are waiting. */
  universityApplications(): ApplicationsView | undefined {
    return applicationsView(this.sim);
  }

  /** Apply for a course. Returns the confirmation line, or undefined if it can't be sent now. */
  applyToUniversity(courseId: string): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    return applyToCourse(this.sim, courseId);
  }

  /** No more applications: offers can be answered as soon as the decisions are in. */
  closeUniversityApplications(): boolean {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return false;
    const done = closeApplications(this.sim);
    if (done) this.push(...tickApplications(this.sim));
    return done;
  }

  /** Everything on the school and career menus that can also be asked for in words (systems/interact). */
  menuEntries(): MenuEntry[] {
    return [
      ...this.schoolActions().filter((a) => !a.options?.length).map((a) => ({ id: `school:${a.id}`, label: a.label, hint: a.hint, source: 'school' as const, ...(a.available ? {} : { reason: a.reason ?? 'Not now.' }) })),
      ...this.pathActions().filter((a) => a.available || a.group === undefined).map((a) => ({ id: `path:${a.id}`, label: a.label, hint: a.hint, source: 'path' as const, ...(a.available ? {} : { reason: a.reason ?? 'Not now.' }) })),
    ];
  }

  /** Do one step of a plan, or put it in the diary. The same rules as every menu. */
  act(step: Step): { ok: boolean; text: string } {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the card first.' };
    if (step.deed === 'menu') {
      const [source, ...rest] = (step.what ?? '').split(':');
      const id = rest.join(':');
      const entry = this.menuEntries().find((e) => e.id === step.what);
      if (!entry || entry.reason) return { ok: false, text: entry?.reason ?? 'That is not on offer now.' };
      const text = source === 'school' ? this.takeSchoolAction(id) : this.takePathAction(id) ? this.state.log.at(-1)?.text : undefined;
      return { ok: text !== undefined, text: text ?? 'That is not on offer now.' };
    }
    const why = deedBlocker(this.sim, step);
    // Something for later is checked on the day; only what can never work is refused now.
    if (why && !step.days) return { ok: false, text: why };
    const done = doDeed(this.sim, step);
    if (done.queued) return { ok: true, text: 'It is in the diary.' };
    return { ok: done.outcome?.ok ?? false, text: done.outcome?.text ?? '' };
  }

  pathActions(): PathActionView[] {
    return listPathActions(this.sim);
  }

  /**
   * Take a path action (src/paths/). Its cards go to the front of the queue so the player sees the outcome at once.
   * Returns false if the action isn't available or a choice card is still waiting.
   */
  takePathAction(id: string): boolean {
    if (this.state.ended || this.blocked) return false;
    const view = listPathActions(this.sim).find((a) => a.id === id);
    if (!view?.available) return false;
    // Playable actions that aren't played are auto-resolved through the session bridge (capped score).
    const perf = autoPathPerformance(this.sim, id, view.path, this.runner);
    return this.finishPathAction(id, perf, perf && pathSessionDef(id)!.archetypes[0]!);
  }

  /** Archetypes a path action can be played as, in order of preference (empty = it always resolves directly). */
  pathSessionArchetypes(id: string): MinigameArchetype[] {
    return [...(pathSessionDef(id)?.archetypes ?? [])];
  }

  /**
   * Start playing a path action as a minigame. The UI passes the archetype it found a real module for. Nothing in the
   * save changes except the open-session marker, so starting or cancelling shifts no gameplay roll.
   */
  beginPathSession(id: string, archetype: MinigameArchetype): { input: MinigameInput; rng: RandomStream } | undefined {
    if (this.state.ended || this.blocked || this.state.openPathSession) return undefined;
    const view = listPathActions(this.sim).find((a) => a.id === id);
    if (!view?.available || !pathSessionDef(id)?.archetypes.includes(archetype)) return undefined;
    const sessionId = `path-${id}-${this.state.day}`;
    const input = pathSessionInput(this.sim, id, view.path, archetype, sessionId);
    this.state.openPathSession = { actionId: id, sessionId, archetype };
    return { input, rng: createRng(`${this.state.seed}:${sessionId}`, 'minigame') };
  }

  /** Hand back a played path session's result: validated, then the action runs with that performance. */
  recordPathSession(raw: unknown): string {
    const open = this.state.openPathSession;
    if (!open) throw new Error('no path session is open');
    const result = MinigameResultSchema.parse(raw);
    if (result.sessionId !== open.sessionId) throw new Error('result is not for the open path session');
    if (result.archetype !== open.archetype) throw new Error(`expected a ${open.archetype} result`);
    if (result.autoResolved) throw new Error('auto-resolved results are not played sessions');
    this.state.openPathSession = undefined;
    const perf: PathPerformance = { score: result.score, completed: result.completed, played: true, masteryGain: result.masteryGain, incidents: result.incidents };
    if (!this.finishPathAction(open.actionId, perf, open.archetype)) return 'The moment has passed; nothing came of it.';
    return result.completed ? `It went ${result.grade === 'excellent' ? 'superbly' : result.grade === 'good' ? 'well' : result.grade === 'fair' ? 'fairly well' : 'badly'}.` : 'You walked away before the end.';
  }

  /** The player quit a path session part-way: the action still happens, botched. */
  abandonPathSession(): string {
    const open = this.state.openPathSession;
    if (!open) return '';
    this.state.openPathSession = undefined;
    this.finishPathAction(open.actionId, { score: 0.15, completed: false, played: true, masteryGain: 0, incidents: [] }, open.archetype);
    return 'You walked away before the end, and it shows.';
  }

  /** Close a path session without it counting (e.g. the module failed to load). */
  cancelPathSession(): void {
    this.state.openPathSession = undefined;
  }

  private finishPathAction(id: string, perf: PathPerformance | undefined, archetype: string | undefined): boolean {
    const cards = threaded(this.sim, () => runPathAction(this.sim, id, perf));
    if (cards.length === 0) return false;
    if (perf && archetype) {
      const score = clamp(perf.score, 0, 1);
      recordSession(this.sim, { kind: 'path', ref: id, path: actionPath(id), label: pathSessionDef(id)!.label, archetype, score, grade: gradeForScore(score), played: perf.played, completed: perf.completed });
    }
    this.state.queue.unshift(...cards);
    return true;
  }

  // -------------------------------------------------------------------------------------------------------------------
  // World bridges (engine/bridges.ts): case files, markets and deals, press doorsteps, debates and lobbying.

  /** Why a bridge session can't start now (undefined = it can). */
  bridgeUnavailable(spec: BridgeSpec): string | undefined {
    if (this.state.ended) return 'This life is over.';
    if (this.state.openBridgeSession || this.state.openPathSession) return 'Another session is open.';
    if (spec.kind !== 'card' && this.blocked) return 'Answer the current card first.';
    return bridgeUnavailable(this.sim, spec);
  }

  /** The archetype a bridge session is played with (the UI checks a real module exists). */
  bridgeArchetype(spec: BridgeSpec): MinigameArchetype {
    return bridgeArchetype(spec);
  }

  /** If this choice on the current card can be played as a session, its spec. */
  cardSession(choiceId: string): BridgeSpec | undefined {
    const card = this.currentCard;
    if (!card || card.outcome || !cardSessionDef(card.eventId, choiceId)) return undefined;
    return { kind: 'card', eventId: card.eventId, choiceId };
  }

  /** Start playing a bridge session. Only the open-session marker changes, so cancelling shifts no roll. */
  beginBridgeSession(spec: BridgeSpec): { input: MinigameInput; rng: RandomStream } | undefined {
    if (this.bridgeUnavailable(spec)) return undefined;
    const sessionId = `bridge-${spec.kind}-${this.state.day}-${this.state.sessions?.length ?? 0}`;
    const input = bridgeSessionInput(this.sim, spec, sessionId);
    this.state.openBridgeSession = { spec, sessionId, archetype: input.archetype };
    return { input, rng: createRng(`${this.state.seed}:${sessionId}`, 'minigame') };
  }

  /** Hand back a played bridge session's result: validated, then applied to the world. Returns the outcome text. */
  recordBridgeSession(raw: unknown): string {
    const open = this.state.openBridgeSession;
    if (!open) throw new Error('no bridge session is open');
    const result = MinigameResultSchema.parse(raw);
    if (result.sessionId !== open.sessionId) throw new Error('result is not for the open bridge session');
    if (result.archetype !== open.archetype) throw new Error(`expected a ${open.archetype} result`);
    if (result.autoResolved) throw new Error('auto-resolved results are not played sessions');
    this.state.openBridgeSession = undefined;
    return this.applyBridge(open.spec, result);
  }

  /** The player quit part-way. A card still needs answering, so it resolves badly; anything else simply lapses. */
  abandonBridgeSession(): string {
    const open = this.state.openBridgeSession;
    if (!open) return '';
    this.state.openBridgeSession = undefined;
    if (open.spec.kind !== 'card') return 'You walked away before anything was agreed.';
    const input = bridgeSessionInput(this.sim, open.spec, open.sessionId);
    const verdict = open.spec.eventId === 'path_trial' ? 'convicted' : open.spec.eventId === 'path_parole' ? 'denied' : undefined;
    const poor = { ...capAutoResolve(input, 0.15, verdict ? { verdict, sentenceMultiplier: 1.2, payoutMultiplier: 0.2, reputationDelta: -0.2 } : {}), autoResolved: false, completed: false };
    return this.applyBridge(open.spec, poor);
  }

  /** Close a bridge session without it counting (e.g. the module failed to load). */
  cancelBridgeSession(): void {
    this.state.openBridgeSession = undefined;
  }

  /** Resolve a bridge session without playing it (capped stat score). Returns the outcome text. */
  autoBridgeSession(spec: BridgeSpec): string {
    const why = this.bridgeUnavailable(spec);
    if (why) throw new Error(why);
    return this.applyBridge(spec, autoBridgeResult(this.sim, spec));
  }

  private applyBridge(spec: BridgeSpec, result: Parameters<typeof applyBridgeResult>[2]): string {
    if (spec.kind === 'card') {
      const card = this.currentCard;
      if (!card || card.eventId !== spec.eventId || card.outcome) throw new Error('that card is no longer waiting');
      return resolveCardWithSession(this.sim, card, spec, result);
    }
    return applyBridgeResult(this.sim, spec, result);
  }

  /** Change how hard the job is worked. Returns why not, when the week has no room for the extra hours. */
  setIntensity(intensity: Intensity): string | undefined {
    return setJobIntensity(this.sim, intensity);
  }

  /** The week: what takes the hours, and what is left. */
  week(): WeekView {
    return weekView(this.sim);
  }

  /** Why a commitment can't be put down right now (undefined = it can). */
  dropBlocked(c: Commitment): string | undefined {
    if (this.state.ended) return 'This life is over.';
    if (this.blocked) return 'Answer the card in front of you first.';
    if (!canDrop(this.sim, c)) return 'This one is not yours to drop.';
    const leave = this.leaveAction(c);
    return leave && !leave.available ? leave.reason : undefined;
  }

  private leaveAction(c: Commitment) {
    const id = LEAVE_ACTION[c.kind];
    return id ? this.pathActions().find((a) => a.id === id) : undefined;
  }

  /** Put something down and get the hours back. Careers with their own way out use it (pension, notice, stash). */
  dropCommitment(id: string): string | undefined {
    const c = this.week().items.find((x) => x.id === id);
    if (!c || this.dropBlocked(c)) return undefined;
    const leave = this.leaveAction(c);
    if (leave && this.takePathAction(leave.id)) {
      if (this.week().items.some((x) => x.id === id)) dropCommitment(this.sim, id);
      return `You leave: ${c.label.toLowerCase()}.`;
    }
    if (c.kind === 'football' && this.state.player.football && !this.state.player.football.stopped) {
      return this.footballAction('leave');
    }
    if (c.kind === 'politics') {
      const politics = this.state.politics;
      const said = [politics?.campaign ? abandonCampaign(this.sim) : '', politics?.office ? resignOffice(this.sim) : ''].filter(Boolean).join(' ');
      if (said) {
        return said;
      }
    }
    return dropCommitment(this.sim, id);
  }

  /**
   * Move time forward.
   *  - `step`: exactly one step.
   *  - `next`: until any card appears.
   *  - `month` / `year`: until that much time has passed, stopping early for choice cards and for info cards whose
   *    interrupt category is switched on. Other info cards are logged and skipped.
   */
  advance(mode: AdvanceMode = 'next'): AdvanceResult {
    if (this.state.ended) return { steps: 0, stoppedBy: 'death' };
    if (this.blocked) return { steps: 0, stoppedBy: 'card' };
    this.state.queue = [];
    const start = this.state.day;
    const custodyLimit = inPrison(this.sim) ? start + 30 : Infinity;
    const requestedTarget = mode === 'month' ? start + 30 : mode === 'year' ? start + 365 : mode === 'next' && inPrison(this.sim) ? start + 30 : Infinity;
    const target = Math.min(requestedTarget, custodyLimit);
    let steps = 0;
    let breezed = 0;
    while (steps < MAX_STEPS) {
      this.step();
      this.recheckCard();
      steps++;
      if (this.state.ended) return { steps, stoppedBy: 'death' };
      if (mode === 'step') return { steps, stoppedBy: this.state.queue.length ? 'card' : 'target' };
      if (mode === 'next') {
        if (this.state.queue.length) return this.stopped(steps, 0);
        if (this.state.day >= target) return { steps, stoppedBy: 'target' };
        continue;
      }
      // Fast-forward: keep only cards that should interrupt; a child or teenager breezes past routine ones.
      this.state.queue = this.state.queue.filter((c) => this.interrupts(c));
      while (this.state.queue[0]) {
        const pick = routineYouthChoice(this.sim, this.state.queue[0]);
        if (!pick) break;
        this.choose(pick);
        this.state.queue.shift();
        breezed++;
        this.state.queue = this.state.queue.filter((c) => this.interrupts(c));
      }
      if (this.state.queue.length) return this.stopped(steps, breezed);
      if (this.state.day >= target) return { steps, stoppedBy: 'target', ...(breezed ? { breezed } : {}) };
    }
    return { steps, stoppedBy: 'limit', ...(breezed ? { breezed } : {}) };
  }

  private stopped(steps: number, breezed: number): AdvanceResult {
    const card = this.state.queue[0];
    const tp = card ? turningPoint(card) : undefined;
    return { steps, stoppedBy: 'card', ...(tp ? { turningPoint: tp } : {}), ...(breezed ? { breezed } : {}) };
  }

  private interrupts(card: Card): boolean {
    if (card.choices.length > 0) return true;
    if (card.eventId === 'death' || card.wildcard || card.interrupt === 'danger') return true;
    return card.interrupt !== 'none' && this.state.settings.interrupts[card.interrupt];
  }

  // -------------------------------------------------------------------------------------------------------------------
  // One step

  private push(...cards: (Card | undefined)[]): void {
    for (const c of cards) {
      if (!c) continue;
      const card = withTags(c);
      const urgent = card.eventId === 'death' || card.wildcard || card.interrupt === 'danger';
      const meaningful = card.choices.filter((choice) => !choice.disabled);
      if (!urgent && meaningful.length < 2) {
        let text = card.body;
        if (meaningful.length === 1) {
          const choice = meaningful[0]!;
          text = card.source === 'system' ? this.resolveSystemChoice(card, choice.id) : resolveContentChoice(this.sim, card, choice.id);
        }
        // Event constructors already log their flavor cards. History and system cards may not.
        const logged = this.state.log.some((entry) => entry.day === card.day && entry.eventId === card.eventId && entry.title === card.title);
        if (!logged) log(this.sim, { kind: card.source === 'history' ? 'history' : card.source === 'karma' ? 'karma' : card.source === 'content' ? 'event' : 'system', title: card.title, text, eventId: card.eventId, significance: 1, npcIds: Object.values(card.roles), causes: card.causes });
        continue;
      }
      this.state.queue.push(card);
    }
  }

  step(): void {
    const sim = this.sim;
    const s = this.state;
    if (s.ended) return;
    const p = s.player;
    const from = s.day;
    const ageBefore = playerAge(sim);
    const to = nextStepDay(from, p.birthDay, ageBefore, stageForAge(ageBefore));
    const stepDays = to - from;
    s.day = to;
    tickMigration(sim);
    this.push(...tickDelayedCallbacks(sim));
    this.push(...tickProperties(sim));
    tickVices(sim);
    this.push(...tickHealthConditions(sim));
    careTick(sim);
    meetTeacher(sim);
    tickNpcMemory(sim);
    auditStash(sim);
    finishYouth(sim);
    const crossedLawDate = [...sim.content.laws.values()].some((law) => {
      const effective = dayFromIso(law.inForce ?? law.enacted);
      const repeal = law.repealed ? dayFromIso(law.repealed) : undefined;
      return (from < effective && effective <= to) || (repeal !== undefined && from < repeal && repeal <= to);
    });
    if (crossedLawDate) syncHistoricalLaws(sim);

    // 1. Death
    const year = yearOfDay(to);
    const fate = fateOf(sim, p.id, annualMortality(p, year, ageBefore), ageBefore, year);
    if (sim.rng.health.chance(withinStep(fate.q, stepDays)) || s.streets?.fatal) {
      this.die(s.streets?.fatal ?? sim.rng.health.weighted(fate.causes));
      return;
    }

    // 2. Birthdays
    const ageNow = playerAge(sim);
    for (let a = ageBefore + 1; a <= ageNow; a++) this.birthday();
    // School leaving fires after the summer exams, not on the birthday before them.
    this.push(...leavingSchoolCheck(sim));

    // 3. History
    this.history(from, to);

    // 3b. University applications: decisions, and the offers card once they are all in.
    this.push(...tickApplications(sim));

    // 4. Follow-ups: scheduled story cards, then queued actions through the shared action flow.
    this.push(...dueScheduled(sim, to));
    runDueActions(sim, to);

    tickStreets(sim, stepDays);

    // 5. Work and money
    const months = monthIndex(to) - monthIndex(from);
    for (let m = 0; m < months; m++) {
      this.push(...monthlyWork(sim, this.runner));
      weekTick(sim);
      this.push(...tickPaths(sim));
      // A start-up that has listed becomes an ordinary company, before the companies' own month.
      migrateLegacyVentureToBusiness(sim);
      tickBusinesses(sim, monthIndex(from) + m + 1);
      for (const message of tickSport(sim, monthIndex(from) + m + 1)) log(sim, { kind: 'milestone', title: 'Your sport career changed', text: message, significance: 2 });
      const offer = tickMoves(sim);
      if (offer) this.push(offer);
      monthlyRipples(sim);
      tickIncidentInvestigations(sim);
      lawMonthly(sim);
      benchMonthly(sim);
      bigJobMonthly(sim);
      seatsMonthly(sim);
      warTick(sim);
      economyTick(sim);
      partnerMonthly(sim);
      childrenMonthly(sim);
      dateAppMonthly(sim);
      familyDebtMonthly(sim);
      careerDoorsMonthly(sim, monthIndex(from) + m + 1);
      uniformMonthly(sim, monthIndex(from) + m + 1);
      courtMonthly(sim);
      chaptersMonthly(sim);
      ventureMonthly(sim);
      studioMonthly(sim);
      this.push(...monthlyDepth(sim));
      this.push(...monthlyPower(sim));
      this.push(...publicMonthly(sim));
      this.push(...tickFines(sim));
      this.push(...ordinaryMonthly(sim));
      this.mourn(takeDeaths(sim));
      this.push(...cityMonthly(sim));
      this.push(...othersAct(sim));
      this.push(...pastMonthly(sim));
      this.push(...rulerMonthly(sim));
      this.push(...realmMonthly(sim));
      if (!inPrison(sim)) this.push(...tickDailyPulse(sim, monthIndex(from) + m + 1));
      this.lifeEventMonthly(monthIndex(from) + m + 1);
    }
    tickFinance(sim, stepDays / 7);
    // The home: monthly rent or mortgage, arrears, and repossession or eviction when the money is not there.
    this.push(...tickHousing(sim, stepDays / 7));
    // The household account writes when something has changed, or when it cannot be paid; not every quarter for life.
    if (ageNow >= 16 && Math.floor(to / 91) > Math.floor(from / 91)) {
      const costs = weeklyCosts(sim).units;
      const told = s.billTold === undefined ? undefined : BigInt(s.billTold);
      const short = p.money.units < 0n;
      const moved = told === undefined || costs * 5n > told * 6n || costs * 6n < told * 5n;
      if (costs > 0n && (moved || short)) {
        s.billTold = costs.toString();
        const amount = formatMoney(multiply(weeklyCosts(sim), 13), { date: to });
        const modern = yearOfDay(to) >= 1995;
        addCorrespondence(sim, {
          kind: modern ? 'email' : 'bill',
          sender: modern ? 'Household accounts' : 'Household account book',
          subject: short ? 'The account is overdrawn' : 'Quarterly household account',
          body: short ? `The quarter came to ${amount}, and there was not enough to cover it.` : `Rent, food and the rest now come to ${amount} a quarter. It has already been paid.`,
          day: to,
        });
      }
    }

    // 5b. Football: training, fixtures, knocks, and a matchday card now and then.
    this.push(...tickFootball(sim, stepDays), ...tickManager(sim, stepDays));

    // 6. Random content events (Poisson, at most two per step)
    const stepYears = stepDays / 365.25;
    const expected = inPrison(sim) ? 0 : EVENTS_PER_YEAR[stageForAge(ageNow)] * stepYears;
    const count = Math.min(2, this.poisson(expected));
    for (let i = 0; i < count; i++) {
      const picked = pickContentEvent(sim);
      if (picked) this.push(cardFromEvent(sim, picked.ev, picked.roles));
    }

    // 7. Karma
    if (sim.rng.karma.chance(Math.min(1, KARMA_CHECKS_PER_YEAR * stepYears))) this.push(tryReappearance(sim));

    // 8. Job search
    if (canLookForWork(sim) && !s.queue.some((c) => c.eventId === 'job_search')) {
      const last = s.eventHistory.job_search?.at(-1);
      if (last === undefined || to - last >= JOB_SEARCH_EVERY_DAYS) {
        const card = jobSearchCard(sim);
        if (card) {
          (s.eventHistory.job_search ??= []).push(to);
          this.push(card);
        }
      }
    }
  }

  private poisson(lambda: number): number {
    const limit = Math.exp(-lambda);
    let k = 0;
    let prod = this.sim.rng.events.next();
    while (prod > limit && k < 10) {
      k++;
      prod *= this.sim.rng.events.next();
    }
    return k;
  }

  private birthday(): void {
    const sim = this.sim;
    const s = this.state;
    const p = s.player;
    const age = playerAge(sim);
    ageHealth(p, age, sim.rng.health);
    this.push(...birthdayDepth(sim));
    const unrestStress = Math.round(s.policyModifiers.unrestBp / 500);
    const neighbourhoodStress = Math.round(neighbourhoodProfile(s.city, p.neighbourhood, yearOfDay(s.day), s.activeLaws, cityEconomyOf(sim), areaNow(sim, p.neighbourhood)).crimeExposureBp / 1700);
    if (unrestStress + neighbourhoodStress !== 0) p.stress = clamp(p.stress + unrestStress + neighbourhoodStress, 0, 100);

    const died = tickNpcsYearly(sim);
    kinYear(sim, p, age);
    this.mourn(died);
    for (const member of s.legacy) {
      const relative = s.npcs[member.id];
      if (relative?.deathDay !== undefined) member.deathDay = relative.deathDay;
    }

    // A couple who have not talked about children (a plan made with a partner is systems/partner.ts, month by month).
    // Placeholder curve until C-M2-02 (fertility by decade) lands. A partnered
    // life in its fertile years has a small chance each year of another child, so descendants do not depend on the
    // player choosing the "have a child" card.
    const playerAgeNow = playerAge(sim);
    if (playerAgeNow >= 20 && playerAgeNow <= 40) {
      const partner = Object.values(s.npcs).find((npc) => isAlive(npc) && (npc.bond === 'spouse' || npc.bond === 'partner'));
      const playerChildren = s.legacy.filter((member) => member.relation === 'child' && member.parentId === s.player.id).length;
      const mother = partner?.sex === 'female' ? partner : partner && p.sex === 'female' ? p : undefined;
      const possible = partner && partner.sex !== p.sex && mother && ageOf(mother, s.day) >= 18 && ageOf(mother, s.day) < 45 && !s.partner?.expecting;
      if (partner && playerChildren < 3 && sim.rng.npc.chance(s.partner?.plan ? 0 : 0.06) && possible) {
        const birthDay = s.day - sim.rng.npc.int(0, 364);
        const lastName = partner.sex === 'male' && s.player.sex === 'female' ? partner.surname : s.player.surname;
        const child = createNpc(sim, sim.rng.npc, {
          birthDay,
          parents: [s.player, partner],
          surname: lastName,
          relation: 'child',
          bond: 'family',
          context: 'family',
          relationship: 60,
        });
        if (!s.legacy.some((member) => member.id === child.id)) {
          s.legacy.push({ id: child.id, name: `${child.firstName} ${child.surname}`, relation: 'child', generation: playerGeneration(s) + 1, birthDay: child.birthDay, parentId: s.player.id });
        }
        log(sim, { kind: 'milestone', title: 'A child is born', text: `${child.firstName} ${child.surname} was born.`, significance: 5, npcIds: [child.id] });
      }
    }

    // Descendants grow, partner and reproduce across generations. Placeholder fertility curve until C-M2-02 lands;
    // 8% per eligible parent per year, at most two children each, so the line does not die out in one life.
    const descendantParents = Object.values(s.npcs).filter((npc) =>
      (npc.relation === 'child' || npc.relation === 'grandchild' || npc.relation === 'great_grandchild') && isAlive(npc),
    );
    for (const parent of descendantParents) {
      const parentAge = ageOf(parent, s.day);
      if (parentAge < 22 || parentAge > 42) continue;
      const siblings = s.legacy.filter((member) => member.parentId === parent.id).length;
      if (siblings >= 2 || !sim.rng.npc.chance(0.08)) continue;
      const birthDay = s.day - sim.rng.npc.int(0, 364);
      const newRelation = parent.relation === 'child' ? 'grandchild' : parent.relation === 'grandchild' ? 'great_grandchild' : 'descendant';
      const parentGeneration = s.legacy.find((member) => member.id === parent.id)?.generation ?? playerGeneration(s) + 1;
      // The person comes first and the family record points at them, so name, death and children all stay in step.
      const born = createNpc(sim, sim.rng.npc, {
        birthDay,
        parents: [parent],
        surname: parent.surname || p.surname,
        relation: newRelation,
        bond: 'family',
        context: 'family',
        relationship: 40,
      });
      s.legacy.push({ id: born.id, name: `${born.firstName} ${born.surname}`, relation: newRelation, generation: parentGeneration + 1, birthDay, parentId: parent.id });
      log(sim, { kind: 'milestone', title: newRelation === 'grandchild' ? 'A grandchild' : 'A descendant', text: `${parent.firstName} had a ${born.sex === 'female' ? 'daughter' : 'son'}, ${born.firstName}.`, significance: 3, npcIds: [parent.id, born.id] });
    }

    const eduBefore = { stage: p.education.stage, level: p.education.level };
    this.push(...onBirthdayEducation(sim));
    recordEducationChange(sim, eduBefore);
    onEducationTransition(sim, eduBefore);
    lawsYearly(sim);
    this.push(...yearlyPaths(sim));
    this.push(...footballBirthday(sim));
    tickPolitics(sim);
    warHistoryTick(sim);
    authoritarianTick(sim);
    tickMacro(sim);
    royalTick(sim);
    recordWorld(sim);
    this.push(...tickFuture(sim), ...echoFromBefore(sim));
    const policyHealth = Math.round(s.policyModifiers.healthBp / 2000);
    const policyStress = Math.round(s.policyModifiers.welfareBp / 2500);
    if (policyHealth !== 0) p.health = clamp(p.health + policyHealth, 0, 100);
    if (policyStress !== 0) p.stress = clamp(p.stress - policyStress, 0, 100);

    if (p.job && age >= retirementAge(sim)) this.push(retire(sim));
    else if (!p.job && !p.retired && age >= retirementAge(sim)) p.retired = true;
    ensureWillOf(sim, 'age');
    recordAnnal(sim, age);
  }

  /** Somebody died: a card for the closest, a line in the story for the rest. */
  private mourn(died: readonly string[]): void {
    const { sim } = this;
    const s = sim.state;
    const p = s.player;
    for (const id of died) {
      const npc = s.npcs[id]!;
      if ((npc.relation && BEREAVEMENT_RELATIONS.has(npc.relation)) || npc.bond === 'spouse' || npc.bond === 'partner') {
        this.push(this.bereavement(npc));
      } else if (npc.relation === 'grandparent' || npc.bond === 'friend' || npc.relationship >= 40) {
        log(sim, { kind: 'system', title: `${npc.firstName} ${npc.surname} died`, text: `${npc.firstName} died ${npc.deathCause}, aged ${ageOf(npc, s.day)}.`, significance: 3, npcIds: [id] });
        p.happiness = clamp(p.happiness - 5, 0, 100);
      }
    }
  }

  private bereavement(npc: Npc): Card {
    const sim = this.sim;
    const p = this.state.player;
    const closeness = npc.bond === 'spouse' || npc.bond === 'partner' || npc.relation === 'child' ? 25 : 15;
    p.happiness = clamp(p.happiness - closeness, 0, 100);
    p.stress = clamp(p.stress + Math.round(closeness / 2), 0, 100);
    const f = npc.sex === 'female';
    const who: Record<string, string> = {
      mother: '{{uk:mum|us:mom}}',
      father: 'dad',
      sibling: f ? 'sister' : 'brother',
      child: f ? 'daughter' : 'son',
      spouse: f ? 'wife' : 'husband',
      partner: f ? 'girlfriend' : 'boyfriend',
    };
    const key = npc.relation ?? (npc.bond === 'spouse' ? 'spouse' : 'partner');
    return systemCard(sim, 'bereavement', {
      title: `${npc.firstName} ${npc.surname}`,
      body: write(sim, `Your ${who[key] ?? key} {{role.deceased.firstName}} has died ${npc.deathCause}, aged {{role.deceased.age}}. {{@grief_line}}`, { deceased: npc.id }),
      roles: { deceased: npc.id },
      category: 'family',
      interrupt: 'people',
      significance: 5,
    });
  }

  private history(from: Day, to: Day): void {
    const sim = this.sim;
    const s = this.state;
    const age = playerAge(sim);
    for (const h of sim.content.timeline.values()) {
      if (s.firedHistory.includes(h.id)) continue;
      const day = dayFromIso(h.date);
      if (day <= from || day > to) continue;
      if (!this.historyApplies(h, age)) {
        // History that would have reached this life but did not, because the player broke its anchor.
        if (h.divergence.mode === 'conditional' && s.brokenAnchors.includes(h.divergence.anchor) && this.historyReaches(h, age)) {
          recordCounterfactual(sim, h.id, write(sim, h.headline ?? h.title), h.divergence.anchor);
        }
        continue;
      }
      s.firedHistory.push(h.id);
      if (h.playerEffects) {
        const p = s.player;
        p.health = clamp(p.health + (h.playerEffects.health ?? 0), 0, 100);
        p.happiness = clamp(p.happiness + (h.playerEffects.happiness ?? 0), 0, 100);
        p.stress = clamp(p.stress + (h.playerEffects.stress ?? 0), 0, 100);
      }
      const title = write(sim, h.headline ?? h.title);
      const body = write(sim, this.historyBody(h));
      log(sim, { kind: 'history', title, text: body, eventId: h.id, significance: 2 });
      this.push({ id: `c${(s.nextId++).toString(36)}`, day: s.day, source: 'history', eventId: h.id, category: h.category, interrupt: 'history', title, body, choices: [], roles: {} });
    }
    for (const hook of mediaHooksBetween(sim.content.mediaRules, isoFromDay(from), isoFromDay(to), s.country, sim.content.laws)) {
      const id = `media_hook_${hook.id}`;
      if (s.firedHistory.includes(id)) continue;
      s.firedHistory.push(id);
      log(sim, { kind: 'history', title: hook.title, text: hook.note ?? `The media landscape shifts: ${hook.title}.`, eventId: id, significance: 2 });
    }
  }

  /** Politics news names the sitting Prime Minister, looked up from content/offices for the event's date. */
  private historyBody(h: HistoricalEvent): string {
    if (h.category !== 'politics') return h.description;
    const offices: string[] = [];
    const at = dayFromIso(h.date);
    const playerOffice = this.state.player.office;
    const playerName = `${this.state.player.firstName} ${this.state.player.surname}`;
    const cityLeader = cityProfile(this.state.city).leader;
    for (const leader of [countryProfile(this.state.country).leader, ...(cityLeader ? [cityLeader] : [])]) {
      if (playerOffice?.office === leader.office && playerOffice.from <= at) offices.push(`${playerName} (${playerOffice.party}) is ${leader.title}`);
      else {
        const holder = leaderAt(this.sim, leader.office, at);
        if (holder) offices.push(`${holder.name} (${holder.party}) is ${leader.title}`);
      }
    }
    return offices.length ? `${h.description} ${offices.join('; ')}.` : h.description;
  }

  /** Would this history event reach this life at all (country, city, age), ignoring divergence? */
  private historyReaches(h: HistoricalEvent, age: number): boolean {
    const s = this.state;
    if (!h.countries.includes(s.country)) return false;
    if (h.scope === 'city' && !h.cities?.includes(s.city)) return false;
    return !(h.ageRange && (age < h.ageRange.min || age > h.ageRange.max));
  }

  private historyApplies(h: HistoricalEvent, age: number): boolean {
    const s = this.state;
    if (!this.historyReaches(h, age)) return false;
    if (h.divergence.mode === 'conditional') {
      if (s.brokenAnchors.includes(h.divergence.anchor)) return false;
      if (h.divergence.breaksIf && check(this.sim, h.divergence.breaksIf)) return false;
    }
    return true;
  }

  /**
   * Divide the estate on death. Only living heirs inherit (the will's, else the living children), the estate is
   * split exactly (the remainder goes to the first heir). Debt beyond what the kept home and property carry themselves
   * passes on as family debt.
   */
  private settleEstate(): void {
    settleEstateOf(this.sim);
  }

  private die(cause: string): void {
    const sim = this.sim;
    const s = this.state;
    const p = s.player;
    p.deathDay = s.day;
    p.deathCause = cause;
    sealLegacy(sim);
    recordAnnal(sim, playerAge(sim));
    closeChapters(sim);
    s.ended = true;
    this.settleEstate();
    transferHeir(sim);
    sealAncestorFolder(s);
    recordLife(sim);
    const founder = s.legacy.find((member) => member.id === p.id);
    if (founder) founder.deathDay = s.day;
    s.queue = [
      systemCard(sim, 'death', {
        title: 'The End',
        body: write(sim, `{{player.firstName}} {{player.surname}} died ${cause}, aged {{age}}. {{@death_line}}`),
        category: 'family',
        interrupt: 'danger',
        significance: 5,
      }),
    ];
    // NPCs who outlive the player are frozen with the save, never deleted.
    for (const npc of Object.values(s.npcs)) if (isAlive(npc)) npc.tier = 'frozen';
  }

  private resolveSystemChoice(card: Card, choiceId: string): string {
    const sim = this.sim;
    if (card.eventId.startsWith(DEED_CARD)) {
      const r = resolveDeedCard(sim, card, choiceId);
      if (r.cards) this.push(...r.cards);
      return r.text;
    }
    if (card.eventId.startsWith('future_')) return resolveFuture(sim, card, choiceId) ?? '';
    if (card.eventId.startsWith('worldecho_')) return resolveWorldEcho(sim, card, choiceId) ?? '';
    if (card.eventId.startsWith('health_condition_')) return resolveHealthConditionChoice(sim, card, choiceId) ?? '';
    if (card.eventId === 'life_event') {
      const def = card.lifeEventId ? this.lifeEventDefs().find((entry) => entry.id === card.lifeEventId) : undefined;
      if (!def) throw new Error(`unknown life event for card ${card.id}`);
      return resolveLifeEventChoice(sim, def, choiceId);
    }
    switch (card.eventId) {
      case 'leave_school':
      case 'a_levels': {
        const before = { stage: sim.state.player.education.stage };
        const text = resolveEducationChoice(sim, card.eventId, choiceId);
        onEducationTransition(sim, before);
        return text;
      }
      case 'uni_offers': {
        const before = { stage: sim.state.player.education.stage };
        const text = choiceId.startsWith('accept:') ? acceptOffer(sim, choiceId.slice(7)) : declineOffers(sim);
        onEducationTransition(sim, before);
        return text;
      }
      case 'job_search':
        if (choiceId.startsWith('job:')) return startJob(sim, choiceId.slice(4));
        return write(sim, '{{@keep_looking_line}}');
      default: {
        const football = resolveFootballCard(sim, card, choiceId);
        if (football) {
          this.push(...football.cards);
          return football.text;
        }
        if (SPORT_MOVE_CARDS.has(card.eventId)) {
          const move = resolveSportMove(sim, card, choiceId);
          this.push(...move.cards);
          return move.text;
        }
        if (card.eventId.startsWith(ORDINARY_CARD)) {
          const told = resolveOrdinary(sim, card, choiceId);
          if (told.now) this.state.queue.splice(1, 0, ...(told.cards ?? []));
          else this.push(...(told.cards ?? []));
          return told.text;
        }
        if (isPastCard(card)) {
          const told = resolvePast(sim, card, choiceId);
          this.push(...(told.cards ?? []));
          return told.text;
        }
        if (card.eventId.startsWith(RULER_CARD)) return resolveRuler(sim, card, choiceId);
        if (card.eventId.startsWith(REALM_CARD)) return resolveRealm(sim, card, choiceId);
        if (card.eventId.startsWith(FAME_CARD_PREFIX)) return resolveFameCard(sim, card, choiceId);
        if (DEPTH_CARDS.has(card.eventId)) return resolveDepthChoice(sim, card, choiceId);
        if (POWER_CARDS.has(card.eventId)) return resolvePowerChoice(sim, card, choiceId);
        return card.eventId.startsWith('path_') ? resolvePathChoice(sim, card, choiceId) : '';
      }
    }
  }
}

/** A choice policy for headless play: picks a choice for a card. */
export type ChoicePolicy = (card: Card, game: Game) => string;

/** Always take the first choice. */
export const firstChoicePolicy: ChoicePolicy = (card) => card.choices[0]!.id;

/** Pseudo-random but deterministic choices from a hash of the card (never an RNG stream, so a policy can't shift
 *  gameplay rolls). */
export function hashPolicy(salt = ''): ChoicePolicy {
  return (card) => {
    let h = 2166136261;
    for (const ch of salt + card.id + card.eventId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const open = card.choices.filter((choice) => !choice.disabled);
    const pool = open.length > 0 ? open : card.choices;
    return pool[(h >>> 0) % pool.length]!.id;
  };
}

/** Picks a path action to take between advances (or none). Must not use an RNG stream. */
export type ActionPolicy = (game: Game) => string | undefined;

function fnv(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * A deterministic headless "persona" for the upper-tier paths: each life is drawn (by hash) towards at most one path
 * and pursues it now and then, mostly by its working actions rather than by quitting.
 */
export function hashActionPolicy(salt = ''): ActionPolicy {
  return (game) => {
    const s = game.state;
    const persona = fnv(`${salt}:${s.seed}:persona`) % 100;
    const path = persona < 10 ? 'crime' : persona < 18 ? 'fame' : persona < 28 ? 'military' : persona < 33 ? 'intelligence' : undefined;
    if (!path) return undefined;
    const roll = fnv(`${salt}:${s.seed}:${s.day}`);
    if (roll % 100 >= 35) return undefined;
    const options = game.pathActions().filter((a) => a.available && a.path === path);
    const leaving = (id: string) => /(_leave|_quit|_go_straight|_resign)$/.test(id);
    const working = options.filter((a) => !leaving(a.id));
    const pool = (roll >>> 8) % 100 < 3 ? options : working;
    return pool.length ? pool[(roll >>> 16) % pool.length]!.id : undefined;
  };
}

/**
 * Observer school persona: half of all lives take school-life actions (a hashed pick each check-in, never leaving
 * early or re-making a decision already made); the other half leave school to the yearly rolls.
 */
export function hashSchoolPolicy(salt = ''): (game: Game) => { id: string; option?: string } | undefined {
  return (game) => {
    const s = game.state;
    if (fnv(`${salt}:${s.seed}:school`) % 2 === 1) return undefined;
    const pool = game.schoolActions().filter((a) => a.available && a.id !== 'drop_out' && !a.chosen);
    if (!pool.length) return undefined;
    const roll = fnv(`${salt}:${s.seed}:${s.day}:${pool.length}`);
    const pick = pool[roll % pool.length]!;
    return { id: pick.id, option: pick.options?.[(roll >>> 8) % pick.options.length]?.id };
  };
}

/** Play a whole life headlessly. Returns the finished game. */
export function playToEnd(game: Game, policy: ChoicePolicy = hashPolicy(), maxSteps = 20000, actions?: ActionPolicy, school?: ReturnType<typeof hashSchoolPolicy>): Game {
  let steps = 0;
  let schoolTries = 0;
  let pathTries = 0;
  while (!game.state.ended && steps < maxSteps) {
    while (game.currentCard) {
      const card = game.currentCard;
      if (card.choices.length > 0 && !card.outcome) game.choose(policy(card, game));
      game.acknowledge();
    }
    // Free moves (recruiting, bribes, decisions) don't use the month, so cap moves per check-in to avoid loops.
    const action = pathTries < 3 ? actions?.(game) : undefined;
    if (action && game.takePathAction(action)) {
      pathTries++;
      continue;
    }
    // A few school actions per check-in at most (a failed pick, e.g. a course you lack the grades for, is not retried).
    const lesson = schoolTries < 4 ? school?.(game) : undefined;
    if (lesson) {
      schoolTries++;
      game.takeSchoolAction(lesson.id, lesson.option);
      continue;
    }
    schoolTries = 0;
    pathTries = 0;
    // With an action policy, check in monthly so the persona can act between events.
    steps += game.advance(actions ? 'month' : 'next').steps;
  }
  return game;
}
