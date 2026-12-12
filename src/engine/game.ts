/**
 * The game loop (DESIGN.md §4). One `Game` owns one life. The UI calls `advance`, `choose` and `acknowledge`; the
 * headless observer and tests call the same methods with an automatic policy.
 *
 * A step moves time forward by the life stage's step length (a year for toddlers, a term for children, a month for
 * teenagers, a week for adults, a season in old age). Each step runs, in order: death check → birthdays (ageing, NPC
 * yearly tick, school, retirement) → history → follow-ups → work + money → random content events → karma → job search.
 */
import { yearOfDay, ymdFromDay, dayFromIso, type Day } from './calendar';
import { EVENTS_PER_YEAR, STEP_DAYS, cardFromEvent, dueScheduled, log, pickContentEvent, resolveContentChoice, stageForAge, systemCard } from './events';
import { ageOf, attachRng, clamp, check, isAlive, playerAge, syncRng, write, type Sim } from './sim';
import { deserialiseState, serialiseState, type Card, type GameState, type Npc } from './state';
import { MinigameResultSchema, type Intensity, type MinigameInput, type MinigameResult } from '../minigames/types';
import type { LoadedContent } from '../content/loader';
import { tryReappearance } from '../npc/reappearance';
import { ageHealth, pickCause, stepMortality, tickNpcsYearly } from '../systems/health';
import { onBirthdayEducation, resolveEducationChoice } from '../systems/education';
import { canLookForWork, jobSearchCard, monthlyWork, retire, retirementAge, startJob, workInput, type MinigameRunner } from '../systems/career';
import { careerById } from '../data/careers';
import { mailBirthday, mailCondolence, mailRetirement } from '../systems/mail';
import { tickFinance } from '../systems/finance';
import { RepetitionMemory } from '../writing/render';
import { Economy } from '../world/economy';
import type { HistoricalEvent } from '../world/historyTypes';

export type AdvanceMode = 'step' | 'next' | 'month' | 'year';

export interface GameOptions {
  economy?: Economy;
  minigameRunner?: MinigameRunner;
}

export interface AdvanceResult {
  steps: number;
  /** Why time stopped. */
  stoppedBy: 'card' | 'target' | 'death' | 'limit';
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

export class Game {
  readonly sim: Sim;
  private readonly runner?: MinigameRunner;

  private constructor(state: GameState, content: LoadedContent, opts: GameOptions = {}) {
    this.sim = {
      state,
      content,
      economy: opts.economy ?? new Economy(content.economics),
      rng: attachRng(state),
      textMemory: RepetitionMemory.fromJSON(state.textMemory),
    };
    this.runner = opts.minigameRunner;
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
    return new Game(deserialiseState(json), content, opts);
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
    return this.state.queue.some((c) => c.choices.length > 0 && !c.outcome);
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

  /** Letters and emails not yet opened on the Desk. */
  get unreadMail(): number {
    return this.state.mail.reduce((n, m) => n + (m.read ? 0 : 1), 0);
  }

  /** Open a letter or email (UI bookkeeping only: no RNG, no consequences). */
  markRead(mailId: string): void {
    const m = this.state.mail.find((x) => x.id === mailId);
    if (m) m.read = true;
  }

  setIntensity(intensity: Intensity): void {
    if (this.state.player.job) this.state.player.job.intensity = intensity;
  }

  /**
   * Can the player work a shift themselves right now? Returns the minigame input if so, or the reason not.
   * One played shift per month: it is banked on the job and replaces the next monthly auto-resolved session.
   * Building the input touches no RNG and no state, so opening (or backing out of) a shift changes nothing.
   */
  shiftStatus(): { ok: true; input: MinigameInput } | { ok: false; reason: string } {
    const s = this.state;
    const job = s.player.job;
    if (s.ended) return { ok: false, reason: 'This life is over.' };
    if (!job) return { ok: false, reason: 'You are not working.' };
    if (this.blocked) return { ok: false, reason: 'Deal with what is in front of you first.' };
    if (job.bankedShift) return { ok: false, reason: 'You have already worked a shift this month.' };
    return { ok: true, input: workInput(this.sim, `shift_${job.careerId}_${s.day}`) };
  }

  /** The career archetype of the current job, if any (for the UI to find a playable module). */
  get jobArchetype() {
    const job = this.state.player.job;
    return job ? careerById(job.careerId)?.archetype : undefined;
  }

  /**
   * Bank a shift the player played. Validated against the contract (so a module can't report an impossible result);
   * it counts towards the next month's work session.
   */
  bankShift(result: MinigameResult): void {
    const status = this.shiftStatus();
    if (!status.ok) throw new Error(status.reason);
    const parsed = MinigameResultSchema.parse(result);
    if (parsed.sessionId !== status.input.sessionId) throw new Error(`shift result is for session "${parsed.sessionId}", expected "${status.input.sessionId}"`);
    if (parsed.autoResolved) throw new Error('a banked shift must be a played session');
    this.state.player.job!.bankedShift = parsed;
    const career = careerById(this.state.player.job!.careerId);
    const grade = parsed.completed ? `a ${parsed.grade} shift` : 'walked off the line before the end';
    log(this.sim, { kind: 'system', title: 'Worked a shift', text: `${career?.titles[this.state.player.job!.level] ?? 'Work'}: ${grade}.`, eventId: 'played_shift', significance: 1 });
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
    const target = mode === 'month' ? start + 30 : mode === 'year' ? start + 365 : Infinity;
    let steps = 0;
    while (steps < MAX_STEPS) {
      this.step();
      steps++;
      if (this.state.ended) return { steps, stoppedBy: 'death' };
      if (mode === 'step') return { steps, stoppedBy: this.state.queue.length ? 'card' : 'target' };
      if (mode === 'next') {
        if (this.state.queue.length) return { steps, stoppedBy: 'card' };
        continue;
      }
      // Fast-forward: keep only cards that should interrupt.
      this.state.queue = this.state.queue.filter((c) => this.interrupts(c));
      if (this.state.queue.length) return { steps, stoppedBy: 'card' };
      if (this.state.day >= target) return { steps, stoppedBy: 'target' };
    }
    return { steps, stoppedBy: 'limit' };
  }

  private interrupts(card: Card): boolean {
    if (card.choices.length > 0) return true;
    if (card.eventId === 'death') return true;
    return card.interrupt !== 'none' && this.state.settings.interrupts[card.interrupt];
  }

  // -------------------------------------------------------------------------------------------------------------------
  // One step

  private push(...cards: (Card | undefined)[]): void {
    for (const c of cards) if (c) this.state.queue.push(c);
  }

  step(): void {
    const sim = this.sim;
    const s = this.state;
    if (s.ended) return;
    const p = s.player;
    const from = s.day;
    const ageBefore = playerAge(sim);
    const stepDays = STEP_DAYS[stageForAge(ageBefore)];
    const to = from + stepDays;
    s.day = to;

    // 1. Death
    const year = yearOfDay(to);
    if (sim.rng.health.chance(stepMortality(p, year, ageBefore, stepDays))) {
      this.die(pickCause(sim.rng.health, ageBefore, year));
      return;
    }

    // 2. Birthdays
    const ageNow = playerAge(sim);
    for (let a = ageBefore + 1; a <= ageNow; a++) this.birthday();

    // 3. History
    this.history(from, to);

    // 4. Follow-ups
    this.push(...dueScheduled(sim, to));

    // 5. Work and money
    const months = monthIndex(to) - monthIndex(from);
    for (let m = 0; m < months; m++) this.push(...monthlyWork(sim, this.runner));
    tickFinance(sim, stepDays / 7);

    // 6. Random content events (Poisson, at most two per step)
    const stepYears = stepDays / 365.25;
    const expected = EVENTS_PER_YEAR[stageForAge(ageNow)] * stepYears;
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

    for (const id of tickNpcsYearly(sim)) {
      const npc = s.npcs[id]!;
      if ((npc.relation && BEREAVEMENT_RELATIONS.has(npc.relation)) || npc.bond === 'spouse' || npc.bond === 'partner') {
        this.push(this.bereavement(npc));
        mailCondolence(sim, npc);
      } else if (npc.relation === 'grandparent' || npc.bond === 'friend' || npc.relationship >= 40) {
        log(sim, { kind: 'system', title: `${npc.firstName} ${npc.surname} died`, text: `${npc.firstName} died ${npc.deathCause}, aged ${ageOf(npc, s.day)}.`, significance: 3, npcIds: [id] });
        p.happiness = clamp(p.happiness - 5, 0, 100);
      }
    }

    this.push(...onBirthdayEducation(sim));
    mailBirthday(sim);

    if (p.job && age >= retirementAge(sim)) this.push(retire(sim));
    else if (!p.job && !p.retired && age >= retirementAge(sim)) {
      p.retired = true;
      mailRetirement(sim);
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
      if (!this.historyApplies(h, age)) continue;
      s.firedHistory.push(h.id);
      if (h.playerEffects) {
        const p = s.player;
        p.health = clamp(p.health + (h.playerEffects.health ?? 0), 0, 100);
        p.happiness = clamp(p.happiness + (h.playerEffects.happiness ?? 0), 0, 100);
        p.stress = clamp(p.stress + (h.playerEffects.stress ?? 0), 0, 100);
      }
      const title = write(sim, h.headline ?? h.title);
      const body = write(sim, h.description);
      log(sim, { kind: 'history', title, text: body, eventId: h.id, significance: 2 });
      this.push({ id: `c${(s.nextId++).toString(36)}`, day: s.day, source: 'history', eventId: h.id, category: h.category, interrupt: 'history', title, body, choices: [], roles: {} });
    }
  }

  private historyApplies(h: HistoricalEvent, age: number): boolean {
    const s = this.state;
    if (!h.countries.includes(s.country)) return false;
    if (h.scope === 'city' && !h.cities?.includes(s.city)) return false;
    if (h.ageRange && (age < h.ageRange.min || age > h.ageRange.max)) return false;
    if (h.divergence.mode === 'conditional') {
      if (s.brokenAnchors.includes(h.divergence.anchor)) return false;
      if (h.divergence.breaksIf && check(this.sim, h.divergence.breaksIf)) return false;
    }
    return true;
  }

  private die(cause: string): void {
    const sim = this.sim;
    const s = this.state;
    const p = s.player;
    p.deathDay = s.day;
    p.deathCause = cause;
    s.ended = true;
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
    switch (card.eventId) {
      case 'leave_school':
      case 'a_levels':
        return resolveEducationChoice(sim, card.eventId, choiceId);
      case 'job_search':
        if (choiceId.startsWith('job:')) return startJob(sim, choiceId.slice(4));
        return write(sim, '{{@keep_looking_line}}');
      default:
        return '';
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
    return card.choices[(h >>> 0) % card.choices.length]!.id;
  };
}

/** Play a whole life headlessly. Returns the finished game. */
export function playToEnd(game: Game, policy: ChoicePolicy = hashPolicy(), maxSteps = 20000): Game {
  let steps = 0;
  while (!game.state.ended && steps < maxSteps) {
    while (game.currentCard) {
      const card = game.currentCard;
      if (card.choices.length > 0 && !card.outcome) game.choose(policy(card, game));
      game.acknowledge();
    }
    steps += game.advance('next').steps;
  }
  return game;
}
