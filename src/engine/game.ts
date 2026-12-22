/**
 * The game loop (DESIGN.md §4). One `Game` owns one life. The UI calls `advance`, `choose` and `acknowledge`; the
 * headless observer and tests call the same methods with an automatic policy.
 *
 * A step moves time forward by the life stage's step length (a year for toddlers, a term for children, a month for
 * teenagers, a week for adults, a season in old age). Each step runs, in order: death check → birthdays (ageing, NPC
 * yearly tick, school, retirement) → history → follow-ups → work + money → random content events → karma → job search.
 */
import { LEAVE_ACTION, canDrop, dropCommitment, endTracksOf, setJobIntensity, weekTick, weekView, type Commitment, type WeekView } from '../systems/week';
import { abandonCampaign, resignOffice } from '../paths/politics';
import { yearOfDay, ymdFromDay, isoFromDay, dayFromIso, type Day } from './calendar';
import { EVENTS_PER_YEAR, STEP_DAYS, STEP_LABEL, cardFromEvent, dueScheduled, log, nextStepDay, pickContentEvent, resolveContentChoice, stageForAge, systemCard, syncHistoricalLaws } from './events';
import { ageOf, attachRng, clamp, check, createNpc, isAlive, netWorth, playerAge, syncRng, write, type Sim } from './sim';
import { deserialiseState, playerGeneration, serialiseState, type Card, type GameState, type Npc } from './state';
import type { Intensity, MinigameInput } from '../minigames/types';
import type { LoadedContent } from '../content/loader';
import { tryReappearance } from '../npc/reappearance';
import { ageHealth, pickCause, stepMortality, tickNpcsYearly } from '../systems/health';
import { leavingSchoolCheck, onBirthdayEducation, resolveEducationChoice } from '../systems/education';
import { abandonShift, beginShift, canLookForWork, cancelShift, jobSearchCard, monthlyWork, recordShift, retire, retirementAge, startJob, type MinigameRunner } from '../systems/career';
import { careerById } from '../data/careers';
import { createRng, type RandomStream } from './rng';
import { tickFinance, weeklyCosts } from '../systems/finance';
import { neighbourhoodProfile } from '../world/neighbourhoods';
import { addCorrespondence } from './desk';
import { add, formatMoney, multiply } from './money';
import { givenName } from '../data/names';
import { RepetitionMemory } from '../writing/render';
import { Economy } from '../world/economy';
import { tickMigration } from '../world/migration';
import type { HistoricalEvent } from '../world/historyTypes';
import { holderOn } from '../world/offices';
import { mediaHooksBetween } from '../world/historicalRuntime';
import { actionPath, listPathActions, resolvePathChoice, runPathAction, tickPaths, yearlyPaths, type PathActionView, type PathPerformance } from '../paths/paths';
import { tickPolitics } from '../paths/politics';
import { runDueActions } from './actions';
import { tickMacro } from '../world/cycles';
import { royalTick } from '../systems/royalty';
import { lawTick } from '../systems/law';
import '../systems/lawLadder';
import '../systems/lawBench';
import '../systems/spy';
import { tickIncidentInvestigations } from '../systems/investigation';
import { partnerMonthly } from '../systems/partner';
import { ventureMonthly } from '../systems/venture';
import { studioMonthly } from '../systems/studio';
import { serviceTick } from '../systems/service';
import { militaryTick } from '../systems/military';
import { warTick } from '../systems/war';
import { cityEconomyOf, economyTick, ensureWorldEconomy } from '../systems/economy';
import { warHistoryTick } from '../systems/warHistory';
import { authoritarianTick } from '../systems/politicsParty';
import { POWER_CARDS, monthlyPower, resolvePowerChoice } from '../paths/powerCards';
import { autoPathPerformance, pathSessionDef, pathSessionInput, recordSession } from './sessions';
import { recordCounterfactual } from './anchors';
import { careerDoors, onEducationTransition, pathEducationBoost, type CareerDoor } from './pipelines';
import { listSchoolActions, recordEducationChange, takeSchoolAction, type SchoolActionView } from './schooling';
import { MinigameResultSchema, capAutoResolve, gradeForScore, type MinigameArchetype } from '../minigames/types';
import { tickBusinesses } from '../world/business';
import { recordAnnal } from './annals';
import { monthlyRipples } from './ripples';
import { tickNotableCareer } from '../systems/notableCareers';
import { applyForJob, jobMarket, type JobMarketView } from '../systems/jobMarket';
import { acceptOffer, applicationsView, applyToCourse, closeApplications, declineOffers, tickApplications, type ApplicationsView } from './university';
import { applyBridgeResult, autoBridgeResult, bridgeArchetype, bridgeSessionInput, bridgeUnavailable, cardSessionDef, resolveCardWithSession, type BridgeSpec } from './bridges';
import { inPrison } from '../paths/paths';
import { tickDailyPulse } from './dailyPulse';
import { portfolioNetWorth, tickProperties } from '../world/property';
import { ensureWill as ensureWillOf, settleEstate as settleEstateOf } from '../systems/estate';
import { tickVices } from '../systems/vices';
import { tickFines } from '../systems/fines';
import { tickHousing } from '../systems/housing';
import { auditStash } from '../systems/lifestyle';
import { resetStoredSnitchRisk, tickNpcMemory } from '../systems/npcMemory';
import { finishYouth } from '../systems/youth';
import { footballBirthday, footballView, joinFootball, leaveFootball, resolveFootballChoice, setDoubleUp, setTrainingFocus, tickFootball, type FootballView, type TrainingFocus } from '../systems/football';
import {
  answerOutreach,
  boardAction,
  boardState,
  careerDefinition,
  checkOutreach,
  completeEntry,
  entryProjection,
  entryBlocked,
  edgeViews,
  hireCoach,
  lockEdge,
  notableState,
  rest as resteNotable,
  resolveScenario,
  scenarioRun,
  notableSummary,
  scenarioBlocked,
  startScenario,
  youthPrep,
  trackOf,
  train as trainNotable,
  trainingViews,
} from '../notable/engine';
import type { NotableCareerId, NotableState } from '../notable/types';
import { resolveCareerBeat } from '../systems/footballCareer';
import { DEPTH_CARDS, birthdayDepth, monthlyDepth, resolveDepthChoice } from './depth';
import { withTags } from './choiceTags';
import { sealLegacy, transferHeir } from '../systems/memoir';
import { sealAncestorFolder } from '../systems/ancestorFolder';
import { routineYouthChoice, turningPoint } from './earlyLife';
import { lifeEventCandidates, pendingCallbacks, pickLifeEvent, presentLifeEvent, resolveLifeEventChoice, tickDelayedCallbacks, type DelayedCallbackInstance, type LifeEventDefinition } from './lifeEvents';
import { cityProfile, countryProfile } from '../world/countries';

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

  /** Present one event now (the Life tab). Returns false if it is not on offer. */
  takeLifeEvent(id: string): boolean {
    if (this.state.ended || this.blocked) return false;
    const def = this.lifeEventOffers(3).find((candidate) => candidate.id === id);
    if (!def) return false;
    this.state.queue.unshift(presentLifeEvent(this.sim, def));
    this.recentLifeEvents.push(def.id);
    if (this.recentLifeEvents.length > 24) this.recentLifeEvents.splice(0, this.recentLifeEvents.length - 24);
    this.state.recentLifeEventIds = [...this.recentLifeEvents];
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

  // -------------------------------------------------------------------------------------------------------------------
  // Notable careers (notable/engine.ts): stat-linked entry, outreach, load training, edges, board moves and scenarios.

  get notable(): NotableState {
    return notableState(this.sim);
  }

  notableTrack(id: NotableCareerId) {
    return trackOf(this.sim, id);
  }

  notableDefinition(id: NotableCareerId) {
    return careerDefinition(id);
  }

  notableEntryBlocked(id: NotableCareerId): string | undefined {
    if (this.state.ended) return 'This life is over.';
    return entryBlocked(this.sim, id);
  }

  /** Stat-only projection for an entry choice (no RNG draw). */
  notableEntryProjection(id: NotableCareerId, choiceId: string) {
    return entryProjection(this.sim, id, choiceId);
  }

  /** Run an entry scene choice. Rejections start a cooldown instead of the track. */
  enterNotableCareer(id: NotableCareerId, choiceId: string) {
    if (this.state.ended || this.blocked) return { ok: false, accepted: false, tier: 0, score: 0, text: 'Answer the current card first.' };
    return completeEntry(this.sim, id, choiceId);
  }

  checkNotableOutreach() {
    if (this.state.ended) return undefined;
    return checkOutreach(this.sim);
  }

  answerNotableOutreach(accept: boolean) {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the current card first.' };
    return answerOutreach(this.sim, accept);
  }

  notableTraining(id: NotableCareerId) {
    return trainingViews(this.sim, id);
  }

  notableTrain(id: NotableCareerId, moduleId: string) {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the current card first.' };
    return trainNotable(this.sim, id, moduleId);
  }

  notableYouthPrep(id: NotableCareerId) {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the current card first.' };
    return youthPrep(this.sim, id);
  }

  notableRest(id: NotableCareerId) {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the current card first.' };
    return resteNotable(this.sim, id);
  }

  notableHireCoach(id: NotableCareerId) {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the current card first.' };
    return hireCoach(this.sim, id);
  }

  notableEdges(id: NotableCareerId) {
    return edgeViews(this.sim, id);
  }

  notableLockEdge(id: NotableCareerId, edgeId: string) {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the current card first.' };
    return lockEdge(this.sim, id, edgeId);
  }

  notableBoards(id: NotableCareerId) {
    return boardState(this.sim, id);
  }

  notableBoardAction(id: NotableCareerId, actionId: string) {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return { ok: false, text: 'That move cannot be made now.' };
    return boardAction(this.sim, id, actionId);
  }

  notableScenarioBlocked(id: NotableCareerId, scenarioId: string): string | undefined {
    if (this.state.ended) return 'This life is over.';
    return scenarioBlocked(this.sim, id, scenarioId);
  }

  notableStartScenario(id: NotableCareerId, scenarioId: string) {
    if (this.state.ended || this.blocked) return { ok: false, text: 'Answer the current card first.' };
    return startScenario(this.sim, id, scenarioId);
  }

  notableResolveScenario(id: NotableCareerId, choiceId: string) {
    return resolveScenario(this.sim, id, choiceId);
  }

  notableScenarioRun(id: NotableCareerId) {
    return scenarioRun(this.sim, id);
  }

  notableSummary(id: NotableCareerId) {
    return notableSummary(this.sim, id);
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
  }

  /** Answer the current card. Returns the outcome text; the card stays on screen until acknowledged. */
  choose(choiceId: string): string {
    const card = this.currentCard;
    if (!card) throw new Error('no card to answer');
    if (card.outcome) throw new Error('card already answered');
    if (!card.choices.some((c) => c.id === choiceId)) throw new Error(`"${choiceId}" is not a choice on this card`);
    const text = card.source === 'system' ? this.resolveSystemChoice(card, choiceId) : resolveContentChoice(this.sim, card, choiceId);
    card.outcome = { choiceId, text };
    return text;
  }

  /** The minigame archetype for the player's job (the UI checks whether a module exists for it). */
  get shiftArchetype(): MinigameInput['archetype'] | undefined {
    const job = this.state.player.job;
    return job ? careerById(job.careerId)?.archetype : undefined;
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
    onEducationTransition(this.sim, before);
    return text;
  }

  /** Football: club, tier, pay, training focus, form and recent results. */
  football(): FootballView {
    return footballView(this.sim);
  }

  /** One-tap football moves: join a club, set the weekly focus, toggle school fixtures, or stop. */
  footballAction(action: 'join' | 'focus' | 'double_up' | 'club_only' | 'leave', focus?: TrainingFocus): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    switch (action) {
      case 'join':
        return joinFootball(this.sim);
      case 'focus':
        return focus ? setTrainingFocus(this.sim, focus) : undefined;
      case 'double_up':
        return setDoubleUp(this.sim, true);
      case 'club_only':
        return setDoubleUp(this.sim, false);
      case 'leave':
        return leaveFootball(this.sim);
    }
  }

  /** The job market: every career's vacancy at the rung within reach, with requirements, pay and odds. */
  jobMarket(): JobMarketView {
    return jobMarket(this.sim);
  }

  /** Apply for a vacancy (one a month). Returns the outcome line, or undefined if it can't be made now. */
  applyForJob(careerId: string, level: 0 | 1 | 2): string | undefined {
    if (this.state.ended || this.blocked || inPrison(this.sim)) return undefined;
    return applyForJob(this.sim, careerId, level);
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
    const cards = runPathAction(this.sim, id, perf);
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
      endTracksOf(this.sim, c.kind);
      if (this.week().items.some((x) => x.id === id)) dropCommitment(this.sim, id);
      return `You leave: ${c.label.toLowerCase()}.`;
    }
    if (c.kind === 'football' && this.state.player.football && !this.state.player.football.stopped) {
      endTracksOf(this.sim, 'football');
      return leaveFootball(this.sim);
    }
    if (c.kind === 'politics') {
      const politics = this.state.politics;
      const said = [politics?.campaign ? abandonCampaign(this.sim) : '', politics?.office ? resignOffice(this.sim) : ''].filter(Boolean).join(' ');
      if (said) {
        endTracksOf(this.sim, 'politics');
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
    if (sim.rng.health.chance(stepMortality(p, year, ageBefore, stepDays))) {
      this.die(pickCause(sim.rng.health, ageBefore, year));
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

    // 5. Work and money
    const months = monthIndex(to) - monthIndex(from);
    for (let m = 0; m < months; m++) {
      this.push(...monthlyWork(sim, this.runner));
      weekTick(sim);
      this.push(...tickPaths(sim));
      tickBusinesses(sim, monthIndex(from) + m + 1);
      monthlyRipples(sim);
      lawTick(sim);
      tickIncidentInvestigations(sim);
      warTick(sim);
      economyTick(sim);
      partnerMonthly(sim);
      ventureMonthly(sim);
      studioMonthly(sim);
      this.push(...monthlyDepth(sim));
      this.push(...monthlyPower(sim));
      this.push(...tickFines(sim));
      if (!inPrison(sim)) this.push(...tickDailyPulse(sim, monthIndex(from) + m + 1));
      this.push(tickNotableCareer(sim));
    }
    tickFinance(sim, stepDays / 7);
    // The home: monthly rent or mortgage, arrears, and repossession or eviction when the money is not there.
    this.push(...tickHousing(sim, stepDays / 7));
    // Send a household account statement per quarter, separate from the costs already debited.
    if (ageNow >= 16) {
      for (let quarter = Math.floor(from / 91) + 1; quarter <= Math.floor(to / 91); quarter++) {
        const statementDay = Math.min(to, quarter * 91);
        const amount = formatMoney(multiply(weeklyCosts(sim), 13), { date: statementDay });
        const modern = yearOfDay(statementDay) >= 1995;
        addCorrespondence(sim, {
          kind: modern ? 'email' : 'bill',
          sender: modern ? 'Household accounts' : 'Household account book',
          subject: 'Quarterly household account',
          body: `The rent, food and household accounts for the past quarter come to ${amount}. These regular costs are already reflected in your balance.`,
          day: statementDay,
        });
      }
    }

    // 5b. Football: training, fixtures, knocks, and a matchday card now and then.
    this.push(...tickFootball(sim, stepDays));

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
    const neighbourhoodStress = Math.round(neighbourhoodProfile(s.city, p.neighbourhood, yearOfDay(s.day), s.activeLaws, cityEconomyOf(sim)).crimeExposureBp / 1000);
    if (unrestStress + neighbourhoodStress !== 0) p.stress = clamp(p.stress + unrestStress + neighbourhoodStress, 0, 100);

    for (const id of tickNpcsYearly(sim)) {
      const npc = s.npcs[id]!;
      if ((npc.relation && BEREAVEMENT_RELATIONS.has(npc.relation)) || npc.bond === 'spouse' || npc.bond === 'partner') {
        this.push(this.bereavement(npc));
      } else if (npc.relation === 'grandparent' || npc.bond === 'friend' || npc.relationship >= 40) {
        log(sim, { kind: 'system', title: `${npc.firstName} ${npc.surname} died`, text: `${npc.firstName} died ${npc.deathCause}, aged ${ageOf(npc, s.day)}.`, significance: 3, npcIds: [id] });
        p.happiness = clamp(p.happiness - 5, 0, 100);
      }
    }
    for (const member of s.legacy) {
      const relative = s.npcs[member.id];
      if (relative?.deathDay !== undefined) member.deathDay = relative.deathDay;
    }

    // Placeholder fertility curve for the player's own children until C-M2-02 (fertility by decade) lands. A partnered
    // life in its fertile years has a small chance each year of another child, so descendants do not depend on the
    // player choosing the "have a child" card.
    const playerAgeNow = playerAge(sim);
    if (playerAgeNow >= 20 && playerAgeNow <= 40) {
      const partner = Object.values(s.npcs).find((npc) => isAlive(npc) && (npc.bond === 'spouse' || npc.bond === 'partner'));
      const playerChildren = s.legacy.filter((member) => member.relation === 'child' && member.parentId === s.player.id).length;
      if (partner && playerChildren < 3 && sim.rng.npc.chance(0.06)) {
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
    this.push(...yearlyPaths(sim));
    this.push(...footballBirthday(sim));
    tickPolitics(sim);
    warHistoryTick(sim);
    authoritarianTick(sim);
    tickMacro(sim);
    royalTick(sim);
    serviceTick(sim);
    militaryTick(sim);
    const policyHealth = Math.round(s.policyModifiers.healthBp / 2000);
    const policyStress = Math.round(s.policyModifiers.welfareBp / 2500);
    if (policyHealth !== 0) p.health = clamp(p.health + policyHealth, 0, 100);
    if (policyStress !== 0) p.stress = clamp(p.stress - policyStress, 0, 100);

    if (p.job && age >= retirementAge(sim)) this.push(retire(sim));
    else if (!p.job && !p.retired && age >= retirementAge(sim)) p.retired = true;
    ensureWillOf(sim, 'age');
    recordAnnal(sim, age);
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
      log(sim, { kind: 'history', title: hook.title, text: hook.note ?? `The media landscape shifts: ${hook.title.toLowerCase()}.`, eventId: id, significance: 2 });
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
        const holder = holderOn(this.sim.content.offices, leader.office, h.date);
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
   * split exactly (the remainder goes to the first heir), and debts are never passed on: an estate in the red
   * is written off.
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
    s.ended = true;
    this.settleEstate();
    transferHeir(sim);
    sealAncestorFolder(s);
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
      case 'football_matchday':
      case 'football_trial':
      case 'football_pro':
      case 'football_release': {
        const { text, cards } = resolveFootballChoice(sim, card, choiceId);
        this.push(...cards);
        return text;
      }
      case 'football_contract':
      case 'football_transfer':
      case 'football_slump':
      case 'football_rival':
      case 'football_dropped': {
        const { text, cards } = resolveCareerBeat(sim, card, choiceId);
        this.push(...cards);
        return text;
      }
      case 'job_search':
        if (choiceId.startsWith('job:')) return startJob(sim, choiceId.slice(4));
        return write(sim, '{{@keep_looking_line}}');
      default:
        if (DEPTH_CARDS.has(card.eventId)) return resolveDepthChoice(sim, card, choiceId);
        if (POWER_CARDS.has(card.eventId)) return resolvePowerChoice(sim, card, choiceId);
        return card.eventId.startsWith('path_') ? resolvePathChoice(sim, card, choiceId) : '';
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
