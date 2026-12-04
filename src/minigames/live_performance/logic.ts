/**
 * Live Performance — pure seeded show simulation.
 *
 * Cues arrive inside a timing window. A safe move protects the room; a showstopper can lift the
 * roof or empty it. Hype, composure and stamina all move, and the room can walk out. An election
 * debate additionally tracks the promises made against the budget, and the world context seeds the
 * room's opening mood, the planks under debate and the opponent across the podium.
 */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { humanizeId, readWorldContext, type WorldContext } from '../shared/worldContext';
import {
  awardStreak,
  breakStreak,
  createRiskTrack,
  decayMomentum,
  momentumMultiplier,
  resolveGamble,
  riskIncidents,
  riskLabel,
  riskMetrics,
  type RiskTrack,
} from '../shared/risk';
import { resolveLiveSkin, type LiveSkin, type PerformanceCue } from './skins';

export const LIVE_PERFORMANCE_ID = 'live_performance';
export const MAX_LIVE_STEP_MS = 120;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export type LiveMove = 'safe' | 'showstopper' | 'gamble' | 'recover';
export type LiveEnding = 'finale' | 'walkout';

export const MIN_LIVE_SECONDS = 30;
export const MAX_LIVE_SECONDS = 150;
/** Speed and pause controls appear once a session is long enough to need them. */
export const LIVE_ASSIST_SECONDS = 60;

export interface LiveConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly cueIntervalMs: number;
  readonly cueWindowMs: number;
  readonly mastery: number;
  readonly speedEnabled: boolean;
}

export interface LiveCueState extends PerformanceCue {
  readonly instanceId: number;
  readonly windowTotalMs: number;
  windowMs: number;
}

export interface LiveStats {
  safe: number;
  showstoppers: number;
  showstopperHits: number;
  showstopperMisses: number;
  missed: number;
  recovered: number;
  promised: number;
  streak: number;
  bestStreak: number;
}

export interface LiveState {
  readonly skin: LiveSkin;
  readonly config: LiveConfig;
  readonly context: WorldContext;
  readonly showLabel: string;
  readonly cues: readonly PerformanceCue[];
  activeCue: LiveCueState | null;
  hype: number;
  composure: number;
  stamina: number;
  /** 0–100 cost of promises made against the budget; only the debate really spends it. */
  budgetRisk: number;
  speed: 1 | 2;
  cueTimerMs: number;
  elapsedMs: number;
  nextCueId: number;
  stats: LiveStats;
  /** Streak / momentum / bold-play ledger shared with the other story minigames. */
  readonly risk: RiskTrack;
  momentum: number[];
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: LiveEnding | null;
}

const PACING: Readonly<Record<Intensity, { cue: number; window: number }>> = {
  minimal: { cue: 1.15, window: 1.2 },
  standard: { cue: 1, window: 1 },
  intense: { cue: 0.78, window: 0.8 },
};

export function createLiveConfig(input: MinigameInput): LiveConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = PACING[intensity];
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, MIN_LIVE_SECONDS, MAX_LIVE_SECONDS));
  return {
    difficulty,
    intensity,
    sessionSeconds,
    cueIntervalMs: Math.round(clamp((7200 - difficulty * 2400) * pacing.cue, 2300, 12000)),
    cueWindowMs: Math.round(clamp((2400 - difficulty * 650) * pacing.window, 800, 3800)),
    mastery: clamp(input.mastery, 0, 20),
    speedEnabled: sessionSeconds >= LIVE_ASSIST_SECONDS,
  };
}

/** The room's opening mood follows standing and the attention already on the player. */
export function openingMeters(context: WorldContext, skin: LiveSkin): { hype: number; composure: number } {
  const buzz = skin.id === 'election_debate' ? 1 : 0.6;
  return {
    hype: Math.round(clamp(42 + (context.clout - 50) * 0.14 * buzz + (context.reputation - 50) * 0.1, 15, 80)),
    composure: Math.round(clamp(78 - (context.pressHeat - 50) * 0.15, 45, 95)),
  };
}

/** Build the cue pool: the room's own beats plus the planks and opponents the world supplies. */
export function buildCues(skin: LiveSkin, context: WorldContext): PerformanceCue[] {
  const cues: PerformanceCue[] = [...skin.cues];
  if (skin.id !== 'election_debate') return cues;
  context.policyPlanks.slice(0, 2).forEach((plank, index) => {
    cues.push({
      id: `plank_${index}`,
      label: `Plank: ${plank}`,
      safeLabel: 'Defend the costing',
      showstopperLabel: 'Promise the full spend',
      kind: 'plank',
    });
  });
  context.rivals.slice(0, 1).forEach((rival, index) => {
    cues.push({
      id: `rival_${index}`,
      label: `${rival} and the money`,
      safeLabel: 'Let the moderator press',
      showstopperLabel: 'Name the donor on air',
      kind: 'scandal',
    });
  });
  return cues;
}

/** Side-panel tag: seat/city plus the opponents, planks or crew the world supplied. */
export function liveTagLine(state: LiveState): string {
  return state.skin.id === 'election_debate'
    ? `${state.showLabel} · ${state.context.rivals.length} RIVALS · ${state.context.policyPlanks.length} PLANKS`
    : `${state.showLabel} · ${state.context.crew.length} CREW`;
}

export function createLiveState(input: MinigameInput, skin: LiveSkin, rng: RandomStream): LiveState {
  const config = createLiveConfig(input);
  const context = readWorldContext(input);
  const meters = openingMeters(context, skin);
  const showLabel =
    skin.id === 'election_debate'
      ? `${context.constituency.toUpperCase()} · ${humanizeId(context.city).toUpperCase()} ${context.year}`
      : `${humanizeId(context.city).toUpperCase()} ${context.year}`;
  const state: LiveState = {
    skin,
    config,
    context,
    showLabel,
    cues: buildCues(skin, context),
    activeCue: null,
    hype: meters.hype,
    composure: meters.composure,
    stamina: 88,
    budgetRisk: 0,
    speed: 1,
    cueTimerMs: config.cueIntervalMs * 0.35,
    elapsedMs: 0,
    nextCueId: 1,
    stats: {
      safe: 0,
      showstoppers: 0,
      showstopperHits: 0,
      showstopperMisses: 0,
      missed: 0,
      recovered: 0,
      promised: 0,
      streak: 0,
      bestStreak: 0,
    },
    risk: createRiskTrack(),
    momentum: [0],
    status: `${skin.role} steps into ${skin.venue}. ${showLabel}.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };
  spawnCue(state, rng);
  return state;
}

export function spawnCue(state: LiveState, rng: RandomStream): LiveCueState {
  const cue = rng.pick(state.cues);
  const active: LiveCueState = {
    ...cue,
    instanceId: state.nextCueId++,
    windowTotalMs: state.config.cueWindowMs,
    windowMs: state.config.cueWindowMs,
  };
  state.activeCue = active;
  state.status = `CUE: ${active.label} — safe or showstopper?`;
  state.lastOutcome = 'neutral';
  return active;
}

export function availableLiveMoves(): readonly LiveMove[] {
  return ['safe', 'showstopper', 'gamble', 'recover'];
}

export function liveMoveLabel(move: LiveMove): string {
  return move === 'safe'
    ? 'SAFE'
    : move === 'showstopper'
      ? 'SHOWSTOPPER'
      : move === 'gamble'
        ? 'BIG SWING'
        : 'RECOVER';
}

/** HUD readout for the streak tier, e.g. `BLAZING ×9`. */
export function liveRiskLabel(state: LiveState): string {
  return riskLabel(state.risk);
}

function shift(state: LiveState, key: 'hype' | 'composure' | 'stamina', amount: number): void {
  state[key] = clamp(state[key] + amount, 0, 100);
}

function recordMomentum(state: LiveState): void {
  state.momentum.push(clamp((state.hype - 50) / 50, -1, 1));
  if (state.momentum.length > 48) state.momentum.shift();
}

/** Every debate answer is a promise; a bold one costs the budget headline more than a careful one. */
function applyPromise(state: LiveState, cue: PerformanceCue, bold: boolean): void {
  if (state.skin.id !== 'election_debate') return;
  const weight = cue.kind === 'budget' ? 1.6 : cue.kind === 'plank' ? 0.9 : 0.2;
  state.budgetRisk = clamp(state.budgetRisk + (bold ? 7 : 3) * weight, 0, 100);
  if (cue.kind === 'budget' || cue.kind === 'plank') state.stats.promised += 1;
}

function reject(state: LiveState, move: LiveMove, message: string): LiveOutcome {
  state.status = message;
  state.lastOutcome = 'bad';
  return { ok: false, move, message };
}

export interface LiveOutcome {
  readonly ok: boolean;
  readonly move: LiveMove;
  readonly message: string;
}

/** Take the reliable version of the cue; timing still matters for how much it lands. */
export function safeMove(state: LiveState): LiveOutcome {
  if (state.finished) return reject(state, 'safe', 'The show is over.');
  const cue = state.activeCue;
  if (!cue) return reject(state, 'safe', 'No cue is live yet.');
  const timing = clamp01(cue.windowMs / Math.max(1, cue.windowTotalMs));
  const gain = 5 + timing * 6 + (state.stamina > 40 ? 1 : 0);
  shift(state, 'hype', gain);
  shift(state, 'composure', 1.5);
  shift(state, 'stamina', -(4 + (1 - timing) * 3));
  state.stats.safe += 1;
  applyPromise(state, cue, false);
  awardStreak(state.risk, timing);
  state.activeCue = null;
  recordMomentum(state);
  state.status = `${cue.safeLabel}. The room stays with you.`;
  state.lastOutcome = 'good';
  return { ok: true, move: 'safe', message: state.status };
}

/** The swing. Success is composure, stamina, mastery and timing against difficulty. */
export function showstopperMove(state: LiveState, rng: RandomStream): LiveOutcome {
  if (state.finished) return reject(state, 'showstopper', 'The show is over.');
  const cue = state.activeCue;
  if (!cue) return reject(state, 'showstopper', 'No cue is live yet.');
  const timing = clamp01(cue.windowMs / Math.max(1, cue.windowTotalMs));
  const chance = clamp01(
    0.16 +
      (state.composure / 100) * 0.34 +
      (state.stamina / 100) * 0.22 +
      (state.config.mastery / 20) * 0.1 +
      timing * 0.12 -
      state.config.difficulty * 0.28,
  );
  state.stats.showstoppers += 1;
  state.activeCue = null;
  if (rng.next() < chance) {
    const gain = 11 + timing * 8;
    shift(state, 'hype', gain);
    shift(state, 'composure', -6);
    shift(state, 'stamina', -16);
    applyPromise(state, cue, true);
    state.stats.showstopperHits += 1;
    state.stats.streak += 1;
    state.stats.bestStreak = Math.max(state.stats.bestStreak, state.stats.streak);
    awardStreak(state.risk, timing);
    recordMomentum(state);
    state.status = `${cue.showstopperLabel}. It lands — the room erupts.`;
    state.lastOutcome = 'good';
    return { ok: true, move: 'showstopper', message: state.status };
  }
  shift(state, 'hype', -6);
  shift(state, 'composure', -14);
  shift(state, 'stamina', -8);
  state.stats.showstopperMisses += 1;
  state.stats.streak = 0;
  breakStreak(state.risk, 1.2);
  recordMomentum(state);
  state.status = `${cue.showstopperLabel}. It misses; you have to recover the room.`;
  state.lastOutcome = 'bad';
  return { ok: true, move: 'showstopper', message: state.status };
}

/**
 * BIG SWING — the high-stakes bet. It empties the cue without answering it and spends stamina
 * up front; a landed swing rides the streak multiplier into a crowd surge, a miss costs the room.
 */
export function gambleMove(state: LiveState, rng: RandomStream): LiveOutcome {
  if (state.finished) return reject(state, 'gamble', 'The show is over.');
  const cue = state.activeCue;
  if (!cue) return reject(state, 'gamble', 'Nothing to swing at yet.');
  if (state.stamina < 25) return reject(state, 'gamble', 'Too spent for a big swing.');
  if (state.composure < 15) return reject(state, 'gamble', 'The nerves are gone; play it safe.');

  const timing = clamp01(cue.windowMs / Math.max(1, cue.windowTotalMs));
  const answered = state.stats.safe + state.stats.showstopperHits + state.stats.showstopperMisses;
  const consistency = clamp01(state.stats.safe / Math.max(1, answered));
  const baseChance = clamp01(
    0.16 +
      (state.hype / 100) * 0.26 +
      (state.composure / 100) * 0.2 +
      consistency * 0.1 +
      timing * 0.1 -
      state.config.difficulty * 0.24,
  );
  state.activeCue = null;
  state.stats.showstoppers += 1;
  shift(state, 'stamina', -18);
  const outcome = resolveGamble(state.risk, rng, baseChance, { floor: 0.14, ceiling: 0.74 });

  if (outcome.win) {
    const surge = 12 + timing * 6 + momentumMultiplier(state.risk) * 5;
    shift(state, 'hype', surge);
    shift(state, 'composure', -4);
    applyPromise(state, cue, true);
    state.stats.showstopperHits += 1;
    state.stats.streak += 1;
    state.stats.bestStreak = Math.max(state.stats.bestStreak, state.stats.streak);
    recordMomentum(state);
    state.status = `${cue.label}: you swing for it and the room surges (clout ×${outcome.multiplier.toFixed(2)}).`;
    state.lastOutcome = 'good';
    return { ok: true, move: 'gamble', message: state.status };
  }

  shift(state, 'hype', -13);
  shift(state, 'composure', -16);
  shift(state, 'stamina', -6);
  state.stats.showstopperMisses += 1;
  state.stats.streak = 0;
  recordMomentum(state);
  state.status = `${cue.label}: the big swing misses and the room turns on you.`;
  state.lastOutcome = 'bad';
  return { ok: true, move: 'gamble', message: state.status };
}

/** Breathe, reset the shoulders and take a little air out of the room. */
export function recoverMove(state: LiveState): LiveOutcome {
  if (state.finished) return reject(state, 'recover', 'The show is over.');
  const hadCue = state.activeCue !== null;
  state.activeCue = null;
  shift(state, 'composure', 15);
  shift(state, 'stamina', 12);
  shift(state, 'hype', hadCue ? -3 : -1.5);
  state.stats.recovered += 1;
  recordMomentum(state);
  state.status = hadCue ? 'You let the cue pass and reset the room.' : 'You take a breath between beats.';
  state.lastOutcome = 'neutral';
  return { ok: true, move: 'recover', message: state.status };
}

/** Speed and pause are host controls; this is the deterministic 1×/2× toggle for long shows. */
export function toggleLiveSpeed(state: LiveState): LiveOutcome {
  if (!state.config.speedEnabled) return reject(state, 'recover', 'Short set: speed control locked.');
  state.speed = state.speed === 1 ? 2 : 1;
  state.status = `Show speed ${state.speed}×.`;
  return { ok: true, move: 'recover', message: state.status };
}

export function executeLiveMove(state: LiveState, move: LiveMove, rng: RandomStream): LiveOutcome {
  switch (move) {
    case 'safe':
      return safeMove(state);
    case 'showstopper':
      return showstopperMove(state, rng);
    case 'gamble':
      return gambleMove(state, rng);
    case 'recover':
      return recoverMove(state);
  }
}

function missCue(state: LiveState): void {
  const cue = state.activeCue;
  if (!cue) return;
  state.activeCue = null;
  shift(state, 'hype', -4);
  shift(state, 'composure', -7);
  shift(state, 'stamina', -3);
  state.stats.missed += 1;
  breakStreak(state.risk, 0.8);
  recordMomentum(state);
  state.status = `${cue.label} passes unanswered. The room cools.`;
  state.lastOutcome = 'bad';
}

function finish(state: LiveState, reason: LiveEnding): void {
  state.finished = true;
  state.reason = reason;
  state.status = reason === 'walkout' ? 'The room has emptied. The show is over.' : `Finale: ${state.skin.winLabel}.`;
  state.lastOutcome = reason === 'walkout' ? 'bad' : 'neutral';
}

export function tickLive(
  state: LiveState,
  deltaMs: number,
  rng: RandomStream,
): { finished: boolean; reason: LiveEnding | null } {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_LIVE_STEP_MS) * state.speed;
  if (step <= 0) return { finished: false, reason: null };
  state.elapsedMs += step;
  decayMomentum(state.risk, (step / 1000) * 0.02);

  if (state.activeCue) {
    state.activeCue.windowMs = Math.max(0, state.activeCue.windowMs - step);
    if (state.activeCue.windowMs <= 0) missCue(state);
  } else {
    state.cueTimerMs -= step;
    if (state.cueTimerMs <= 0) {
      spawnCue(state, rng);
      state.cueTimerMs = state.config.cueIntervalMs * (0.82 + rng.next() * 0.4);
    }
  }

  if (state.composure <= 0 || state.stamina <= 0) {
    finish(state, 'walkout');
    return { finished: true, reason: 'walkout' };
  }
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    finish(state, 'finale');
    return { finished: true, reason: 'finale' };
  }
  return { finished: false, reason: null };
}

export function liveScore(state: LiveState): number {
  const hype = clamp01(state.hype / 100);
  const composure = clamp01(state.composure / 100);
  const stamina = clamp01(state.stamina / 100);
  const answered = state.stats.safe + state.stats.showstopperHits + state.stats.showstopperMisses;
  const consistency = clamp01(state.stats.safe / Math.max(1, answered));
  const risk = clamp01(state.stats.showstopperHits / Math.max(1, state.stats.showstoppers));
  const base = 0.5 * hype + 0.2 * composure + 0.15 * stamina + 0.1 * consistency + 0.05 * risk;
  if (state.skin.id !== 'election_debate') return clamp01(base);
  // Voters punish a manifesto that has spent the budget three times over.
  return clamp01(base + 0.05 * (state.context.reputation / 100) - 0.1 * (state.budgetRisk / 100));
}

/** Share of the room a debate performance is holding, 0–100; only the debate reports it. */
export function voterSwing(state: LiveState): number {
  const swing = state.hype * 0.6 + state.composure * 0.15 + (100 - state.budgetRisk) * 0.25;
  return Math.round(clamp(swing, 0, 100));
}

export interface LiveSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeLive(state: LiveState): LiveSummary {
  const score = round3(liveScore(state));
  const incidents: string[] = [];
  if (state.reason === 'walkout') incidents.push('walkout');
  if (state.reason === 'finale') incidents.push(state.hype >= 65 ? 'standing_ovation' : 'finale');
  if (state.stats.showstopperHits > 0) incidents.push('showstopper_landed');
  if (state.stats.showstopperMisses > 0) incidents.push('showstopper_missed');
  if (state.stats.missed > 0) incidents.push('cue_missed');
  for (const incident of riskIncidents(state.risk)) {
    if (!incidents.includes(incident)) incidents.push(incident);
  }
  if (state.skin.id === 'election_debate' && state.stats.promised > 0) incidents.push('promises_made');
  if (state.budgetRisk >= 60) incidents.push('budget_overrun');
  return {
    score,
    metrics: {
      hype: round2(state.hype),
      composure: round2(state.composure),
      stamina: round2(state.stamina),
      safe: state.stats.safe,
      showstoppers: state.stats.showstoppers,
      showstopperHits: state.stats.showstopperHits,
      showstopperMisses: state.stats.showstopperMisses,
      missed: state.stats.missed,
      recovered: state.stats.recovered,
      promised: state.stats.promised,
      budgetRisk: round2(state.budgetRisk),
      voterSwing: state.skin.id === 'election_debate' ? voterSwing(state) : 0,
      clout: state.context.clout,
      reputation: state.context.reputation,
      pressHeat: state.context.pressHeat,
      rivals: state.context.rivals.length,
      planks: state.context.policyPlanks.length,
      ...riskMetrics(state.risk),
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      speed: state.speed,
      finale: state.reason === 'finale' ? 1 : 0,
    },
    incidents,
    masteryGain: round3(clamp01(0.1 + 0.25 * score)),
  };
}

export function buildLiveResult(
  state: LiveState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeLive(state);
  const score = autoResolved ? Math.min(AUTO_RESOLVE_SCORE_CAP, summary.score) : summary.score;
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * score);
  }
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: autoResolved ? Math.min(summary.masteryGain, round3(0.1 + 0.25 * score)) : summary.masteryGain,
    metrics: summary.metrics,
    incidents: summary.incidents,
  });
}

export function createSessionState(
  input: MinigameInput,
  rng: RandomStream,
): { skin: LiveSkin; state: LiveState } {
  const skin = resolveLiveSkin(input);
  return { skin, state: createLiveState(input, skin, rng) };
}
