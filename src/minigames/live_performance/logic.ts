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
import { readWorldContext, type WorldContext } from '../shared/worldContext';
import {
  awardStreak,
  breakStreak,
  createRiskTrack,
  decayMomentum,
  riskIncidents,
  riskMetrics,
  type RiskTrack,
} from '../shared/risk';
import { resolveGamble } from "../shared/risk";
import { timingBonus, timingGrade, type TimingGrade } from '../shared/flash';
import { resolveLiveSkin, type LiveSkin, type PerformanceCue } from './skins';

export const LIVE_PERFORMANCE_ID = 'live_performance';
export const MAX_LIVE_STEP_MS = 120;
export const MIN_LIVE_SECONDS = 30;
export const MAX_LIVE_SECONDS = 150;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}
export function clamp01(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
export type LiveMove = 'safe' | 'showstopper' | 'gamble' | 'recover';
export type LiveEnding = 'finale' | 'walkout';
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
  readonly lane: number;
  readonly windowTotalMs: number;
  windowMs: number;
  readonly startedAtMs: number;
}
export interface LiveStats {
  safe: number;
  showstoppers: number;
  showstopperHits: number;
  showstopperMisses: number;
  missed: number;
  recovered: number;
  promised: number;
  bestStreak: number;
  gambles: number;
  gambleWins: number;
  gambleLosses: number;
}
export interface LiveState {
  readonly skin: LiveSkin;
  readonly config: LiveConfig;
  readonly context: WorldContext;
  readonly showLabel: string;
  readonly cues: readonly PerformanceCue[];
  activeCue: LiveCueState | null;
  crowd: number;
  composure: number;
  stamina: number;
  momentum: number;
  streak: number;
  bestStreak: number;
  budgetRisk: number;
  speed: 1 | 2;
  cueTimerMs: number;
  elapsedMs: number;
  nextCueId: number;
  stats: LiveStats;
  readonly risk: RiskTrack;
  targetZone: number;
  targetZoneSetAtMs: number;
  lastTiming: TimingGrade;
  finished: boolean;
  reason: LiveEnding | null;
  promised: number;
  rivalPressure: number;
}
const PACING: Readonly<Record<Intensity, { cue: number; window: number }>> = {
  minimal: { cue: 1.22, window: 1.25 },
  standard: { cue: 1, window: 1 },
  intense: { cue: 0.82, window: 0.82 },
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
    cueIntervalMs: Math.round(clamp((5200 - difficulty * 1800) * pacing.cue, 2600, 9500)),
    cueWindowMs: Math.round(clamp((900 - difficulty * 350) * pacing.window, 520, 1800)),
    mastery: clamp(input.mastery, 0, 20),
    speedEnabled: sessionSeconds >= 60,
  };
}
export function openingMeters(context: WorldContext, skin: LiveSkin): { crowd: number; composure: number } {
  const buzz = skin.id === 'election_debate' ? 1 : 0.62;
  return {
    crowd: Math.round(clamp(40 + (context.clout - 50) * 0.16 * buzz + (context.reputation - 50) * 0.12, 16, 84)),
    composure: Math.round(clamp(76 - (context.pressHeat - 50) * 0.16, 42, 94)),
  };
}
export function buildCues(skin: LiveSkin, context: WorldContext): PerformanceCue[] {
  const cues: PerformanceCue[] = [...skin.cues];
  if (skin.id !== 'election_debate') return cues;
  context.policyPlanks.slice(0, 2).forEach((plank, index) => {
    cues.push({ id: `plank_${index}`, label: `Plank: ${plank}`, safeLabel: 'Defend the costing', showstopperLabel: 'Promise the full spend', kind: 'plank' });
  });
  context.rivals.slice(0, 1).forEach((rival, index) => {
    cues.push({ id: `rival_${index}`, label: `${rival} and the money`, safeLabel: 'Let the moderator press', showstopperLabel: 'Name the donor on air', kind: 'scandal' });
  });
  return cues;
}
export function liveTagLine(state: LiveState): string {
  return state.skin.id === 'election_debate'
    ? `${state.showLabel} · ${state.context.rivals.length} RIVALS · ${state.context.policyPlanks.length} PLANKS`
    : `${state.showLabel} · ${state.context.crew.length} CREW`;
}
export type CrowdTier = 'hostile' | 'cold' | 'warm' | 'hot' | 'ecstatic';
export const CROWD_TIERS: readonly CrowdTier[] = ['hostile', 'cold', 'warm', 'hot', 'ecstatic'];
export function crowdTier(crowd: number): CrowdTier {
  const value = clamp(crowd, 0, 100);
  if (value >= 78) return 'ecstatic';
  if (value >= 60) return 'hot';
  if (value >= 42) return 'warm';
  if (value >= 22) return 'cold';
  return 'hostile';
}
export function crowdLabel(crowd: number): string {
  const tier = crowdTier(crowd);
  return tier === 'ecstatic' ? 'ECSTATIC' : tier === 'hot' ? 'LIFTED' : tier === 'warm' ? 'WARM' : tier === 'cold' ? 'COOLING' : 'TURNING';
}
function humanizeId(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}
export function rivalName(state: LiveState): string {
  const rival = state.context.rivals[0];
  if (rival) return humanizeId(rival).toUpperCase();
  return state.skin.id === 'championship_match' ? 'THE OPPOSITION' : 'THE ROOM';
}
export interface RivalTelegraph { readonly pressure: number; readonly headroom: number; readonly imminent: boolean; }
export function rivalTelegraph(state: LiveState): RivalTelegraph {
  const pressure = clamp(state.rivalPressure, 0, 100);
  return { pressure, headroom: Math.max(0, 100 - pressure), imminent: pressure >= 75 };
}
export function cueTiming(cue: LiveCueState | null): TimingGrade {
  if (!cue) return 'closed';
  return timingGrade(cue.windowMs / Math.max(1, cue.windowTotalMs));
}
function cueLane(instanceId: number, skinId: string): number {
  let hash = 2166136261;
  const text = `${skinId}:${instanceId}`;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 4;
}

function spawnCue(state: LiveState): void {
  const base = state.cues[state.nextCueId % Math.max(1, state.cues.length)] as PerformanceCue;
  const instanceId = state.nextCueId++;
  state.activeCue = {
    ...base,
    instanceId,
    lane: cueLane(instanceId, state.skin.id),
    windowTotalMs: state.config.cueWindowMs,
    windowMs: state.config.cueWindowMs,
    startedAtMs: state.elapsedMs,
  };
  state.cueTimerMs = state.config.cueIntervalMs;
}
function missCue(state: LiveState): void {
  if (!state.activeCue) return;
  state.stats.missed += 1;
  state.crowd = clamp(state.crowd - (5 + state.config.difficulty * 3), 0, 100);
  state.composure = clamp(state.composure - 8, 0, 100);
  state.stamina = clamp(state.stamina + 2, 0, 100);
  breakStreak(state.risk, 1.1);
  state.lastTiming = 'closed';
  state.activeCue = null;
  state.cueTimerMs = state.config.cueIntervalMs;
}
function scheduleNext(state: LiveState, factor = 1): void {
  state.cueTimerMs = Math.max(700, Math.round(state.config.cueIntervalMs * factor));
}
function finishIfNeeded(state: LiveState): void {
  if (state.finished) return;
  if (state.elapsedMs + 1e-6 < state.config.sessionSeconds * 1000) return;
  state.finished = true;
  state.reason = state.crowd >= 65 ? 'finale' : 'walkout';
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
    crowd: meters.crowd,
    composure: meters.composure,
    stamina: 86,
    momentum: 0.12,
    streak: 0,
    bestStreak: 0,
    budgetRisk: 0,
    speed: 1,
    cueTimerMs: 1200,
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
      bestStreak: 0,
      gambles: 0,
      gambleWins: 0,
      gambleLosses: 0,
    },
    risk: createRiskTrack(),
    targetZone: 0,
    targetZoneSetAtMs: -1000,
    lastTiming: 'clean',
    finished: false,
    reason: null,
    promised: 0,
    rivalPressure: 34,
  };
  return state;
}
export function tickLive(state: LiveState, deltaMs: number, rng: RandomStream): void {
  if (state.finished) return;
  const dt = Math.max(0, Math.min(MAX_LIVE_STEP_MS, Number.isFinite(deltaMs) ? deltaMs : 0));
  state.elapsedMs = Math.min(state.config.sessionSeconds * 1000, state.elapsedMs + dt);
  state.composure = clamp(state.composure + dt * 0.006, 0, 100);
  state.stamina = clamp(state.stamina + dt * 0.008, 0, 100);
  state.momentum = clamp(state.momentum - dt * 0.00004, 0, 1);
  decayMomentum(state.risk, dt * 0.00003);
  state.crowd = clamp(state.crowd - dt * 0.00012, 0, 100);
  state.rivalPressure = clamp(state.rivalPressure + dt * 0.0008 * (1 - state.crowd / 130), 0, 100);
  if (state.activeCue) {
    state.activeCue.windowMs = Math.max(0, state.activeCue.windowMs - dt);
    if (state.activeCue.windowMs <= 0) missCue(state);
  } else {
    state.cueTimerMs -= dt;
    if (state.cueTimerMs <= 0) spawnCue(state);
  }
  finishIfNeeded(state);
}
export function safeMove(state: LiveState): { ok: boolean } {
  if (!state.activeCue || state.finished) return { ok: false };
  if (state.targetZone !== state.activeCue.lane) return { ok: false };
  if (state.elapsedMs - state.targetZoneSetAtMs > 250) return { ok: false };
  const grade = cueTiming(state.activeCue);
  const charisma = (state.context.clout + state.context.reputation) / 200;
  const boost = 2.5 + timingBonus(grade) * 0.5 + charisma * 1.0 + state.momentum * 0.5;
  state.crowd = clamp(state.crowd + boost, 0, 100);
  state.composure = clamp(state.composure + 2, 0, 100);
  state.stamina = clamp(state.stamina - 4, 0, 100);
  awardStreak(state.risk, 1);
  state.streak += 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  state.stats.safe += 1;
  state.lastTiming = grade;
  if (state.skin.id === 'election_debate' && state.activeCue.kind !== 'opening') {
    state.budgetRisk = clamp(state.budgetRisk + 3, 0, 100);
    state.promised += state.activeCue.kind === 'budget' || state.activeCue.kind === 'plank' ? 1 : 0;
    state.stats.promised = state.promised;
  }
  state.activeCue = null;
  scheduleNext(state, 0.45);
  return { ok: true };
}
export function showstopperMove(state: LiveState, rng: RandomStream): { ok: boolean } {
  if (!state.activeCue || state.finished) return { ok: false };
  const chance = clamp(
    0.52 + state.momentum * 0.16 + state.composure / 260 + state.config.mastery / 45 - state.config.difficulty * 0.16,
    0.2,
    0.84,
  );
  const hit = rng.next() < chance;
  state.stats.showstoppers += 1;
  if (hit) {
    const grade = cueTiming(state.activeCue);
    state.crowd = clamp(state.crowd + 2 + timingBonus(grade) * 0.5 + state.momentum, 0, 100);
    state.composure = clamp(state.composure - 6, 0, 100);
    state.stamina = clamp(state.stamina - 10, 0, 100);
    awardStreak(state.risk, 1.4);
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.stats.showstopperHits += 1;
    state.lastTiming = grade;
  } else {
    state.crowd = clamp(state.crowd - 2, 0, 100);
    state.composure = clamp(state.composure - 12, 0, 100);
    state.stamina = clamp(state.stamina - 6, 0, 100);
    breakStreak(state.risk, 1.3);
    state.streak = 0;
    state.stats.showstopperMisses += 1;
    state.lastTiming = 'late';
  }
  if (state.skin.id === 'election_debate') {
    state.budgetRisk = clamp(state.budgetRisk + (hit ? 6 : 2), 0, 100);
    state.promised += hit && (state.activeCue.kind === 'budget' || state.activeCue.kind === 'plank') ? 1 : 0;
    state.stats.promised = state.promised;
  }
  state.activeCue = null;
  scheduleNext(state, 0.5);
  return { ok: true };
}
export function gambleMove(state: LiveState, rng: RandomStream): { ok: boolean } {
  if (!state.activeCue || state.finished) return { ok: false };
  const baseChance = 0.44 + state.momentum * 0.16 + state.composure / 320 - state.config.difficulty * 0.1;
  const outcome = resolveGamble(state.risk, rng, baseChance, { floor: 0.2, ceiling: 0.78 });
  state.stats.gambles += 1;
  if (outcome.win) {
    state.crowd = clamp(state.crowd + 3 + state.momentum * 2, 0, 100);
    state.composure = clamp(state.composure - 4, 0, 100);
    state.stamina = clamp(state.stamina - 8, 0, 100);
    state.stats.gambleWins += 1;
    state.lastTiming = 'perfect';
  } else {
    state.crowd = clamp(state.crowd - 3, 0, 100);
    state.composure = clamp(state.composure - 10, 0, 100);
    state.stamina = clamp(state.stamina - 4, 0, 100);
    state.stats.gambleLosses += 1;
    state.lastTiming = 'late';
  }
  state.activeCue = null;
  scheduleNext(state, 0.55);
  return { ok: true };
}
export function recoverMove(state: LiveState): { ok: boolean } {
  if (state.finished) return { ok: false };
  state.composure = clamp(state.composure + 13, 0, 100);
  state.stamina = clamp(state.stamina + 18, 0, 100);
  state.crowd = clamp(state.crowd - 1.4, 0, 100);
  state.momentum = clamp(state.momentum - 0.05, 0, 1);
  state.stats.recovered += 1;
  return { ok: true };
}
export function executeLiveMove(state: LiveState, move: LiveMove, rng: RandomStream): { ok: boolean } {
  switch (move) {
    case 'safe': return safeMove(state);
    case 'showstopper': return showstopperMove(state, rng);
    case 'gamble': return gambleMove(state, rng);
    case 'recover': return recoverMove(state);
  }
}
export function availableLiveMoves(): readonly LiveMove[] {
  return ['safe', 'showstopper', 'gamble', 'recover'];
}
export function toggleLiveSpeed(state: LiveState): void {
  if (state.config.speedEnabled) state.speed = state.speed === 1 ? 2 : 1;
}
export function warnings(state: LiveState): import('../kit/bot').BotWarning[] {
  if (!state.activeCue) return [];
  const dirs = ['up', 'right', 'down', 'left'] as const;
  return [{ id: state.activeCue.instanceId, atMs: state.activeCue.startedAtMs, action: 'confirm', withAction: dirs[state.activeCue.lane], holdMs: 90, alternatives: ['alt', 'up'] }];
}
export function voterSwing(state: LiveState): number {
  return clamp01(state.crowd / 100 - state.budgetRisk / 220 + state.composure / 500);
}
export function liveScore(state: LiveState): number {
  const resolved = state.stats.safe + state.stats.showstoppers + state.stats.gambles + state.stats.missed;
  const accuracy = resolved > 0 ? (state.stats.safe + state.stats.showstopperHits + state.stats.gambleWins) / resolved : 0;
  const finale = state.finished ? (state.crowd >= 65 && state.reason !== 'walkout' ? 1 : 0) : state.crowd >= 65 ? 1 : 0;
  return clamp01(0.6 * Math.min(0.8, state.crowd / 100) + 0.25 * accuracy + 0.15 * finale);
}

export function summarizeLive(state: LiveState): { score: number; metrics: Record<string, number>; incidents: string[] } {
  const resolved = state.stats.safe + state.stats.showstoppers + state.stats.gambles + state.stats.missed;
  const hits = state.stats.safe + state.stats.showstopperHits + state.stats.gambleWins;
  const accuracy = resolved > 0 ? hits / resolved : 0;
  const finale = state.finished ? (state.crowd >= 65 && state.reason !== 'walkout' ? 1 : 0) : state.crowd >= 65 ? 1 : 0;
  const incidents: string[] = [];
  if (state.crowd < 20) incidents.push('walkout');
  if (finale === 1) incidents.push('standing_ovation');
  if (state.stats.showstopperHits > 0) incidents.push('showstopper_landed');
  incidents.push(...riskIncidents(state.risk));
  if (state.skin.id === 'election_debate' && state.promised > 0) incidents.push('promises_made');
  if (state.skin.id === 'election_debate' && state.budgetRisk > 60) incidents.push('budget_overrun');
  const metrics: Record<string, number> = {
    crowd: Math.round(state.crowd),
    composure: Math.round(state.composure),
    stamina: Math.round(state.stamina),
    safe: state.stats.safe,
    showstoppers: state.stats.showstoppers,
    showstopperHits: state.stats.showstopperHits,
    showstopperMisses: state.stats.showstopperMisses,
    missed: state.stats.missed,
    recovered: state.stats.recovered,
    promised: state.stats.promised,
    budgetRisk: Math.round(state.budgetRisk),
    voterSwing: Math.round(voterSwing(state) * 100),
    clout: state.context.clout,
    reputation: state.context.reputation,
    pressHeat: state.context.pressHeat,
    rivals: state.context.rivals.length,
    planks: state.context.policyPlanks.length,
    bestStreak: state.bestStreak,
    streak: state.streak,
    momentum: round2(state.momentum),
    tier: riskMetrics(state.risk).tier,
    gambles: state.stats.gambles,
    gambleWins: state.stats.gambleWins,
    gambleLosses: state.stats.gambleLosses,
    gambleRate: state.stats.gambles === 0 ? 0 : round2(state.stats.gambleWins / state.stats.gambles),
    finale,
    sessionSeconds: state.config.sessionSeconds,
    accuracy: round2(accuracy),
  };
  return { score: liveScore(state), metrics, incidents };
}
export function buildLiveResult(state: LiveState, input: MinigameInput, _wallMs: number, autoResolved: boolean): MinigameResult {
  const summary = summarizeLive(state);
  const score = autoResolved ? Math.min(AUTO_RESOLVE_SCORE_CAP, summary.score) : summary.score;
  const attributeGains: Record<string, number> = {};
  if (!autoResolved) {
    for (const attr of state.skin.attributes) {
      attributeGains[attr] = Math.round((0.04 + 0.12 * score) * 1000) / 1000;
    }
  }
  return {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: clamp01(score),
    grade: gradeForScore(clamp01(score)),
    completed: true,
    autoResolved,
    durationMs: Math.round(state.elapsedMs),
    attributeGains,
    masteryGain: autoResolved ? 0 : Math.round((0.06 + 0.16 * score) * 1000) / 1000,
    metrics: summary.metrics,
    incidents: summary.incidents,
    reputationDelta: state.skin.id === 'election_debate' ? Math.round((score - 0.5) * 8) : undefined,
  };
}
