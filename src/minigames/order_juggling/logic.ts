/**
 * The Rush: how hard the shift is, what it is worth, and the result the engine gets. Pure: no DOM, no clock.
 * The shift itself is played in sim.ts.
 */
import { INTENSITIES, MinigameResultSchema, gradeForScore, type Intensity, type MinigameInput, type MinigameResult } from '../types';
import type { VisibleAttributeId } from '../../engine/attributes';
import { resolveOrderSkin } from './skins';
import type { VenueDef } from './venues';

export const ORDER_JUGGLING_ID = 'order_juggling';

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const clamp01 = (v: number): number => clamp(Number.isFinite(v) ? v : 0, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp01(t);
const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/** When the trouble starts, and when everyone comes at once. */
export const TWIST_AT = 0.26;
export const CRUSH_AT = 0.74;

/** Weekly shifts, quiet months and busy ones: how many turn up and how long they will stand for it. */
const PACING: Readonly<Record<Intensity, { patience: number; arrivals: number }>> = {
  minimal: { patience: 1.15, arrivals: 1.15 },
  standard: { patience: 1, arrivals: 1 },
  intense: { patience: 0.92, arrivals: 0.88 },
};

export interface RushConfig {
  readonly venue: VenueDef;
  readonly seconds: number;
  readonly difficulty: number;
  readonly year: number;
  /** How long somebody will wait for one thing, in ms. */
  readonly patienceMs: number;
  readonly arrivalMs: number;
  /** How many people should wait at once in the middle of the shift. */
  readonly crowd: number;
  /** Customers a good hand serves in this time: the full marks for serving. */
  readonly target: number;
  readonly streakTarget: number;
  /** How far either side of the line still counts as a good pour, 0.09 to 0.12. */
  readonly pourSlack: number;
  /** Chance that a dash with a full glass spills it. */
  readonly spillChance: number;
  /** Memory: a regular's usual shows as they come through the door. */
  readonly knowsRegular: boolean;
}

/** 0 to 1: how much a visible attribute (or practice) forgives. Never more than a quarter of anything. */
function ease(input: MinigameInput, id: VisibleAttributeId): number {
  return clamp01(((input.attributes[id] ?? 10) - 1) / 19 * 0.75 + (input.mastery / 20) * 0.25);
}

export function createRushConfig(input: MinigameInput): RushConfig {
  const venue = resolveOrderSkin(input);
  const difficulty = clamp01(input.difficulty);
  const pacing = PACING[INTENSITIES.includes(input.intensity) ? input.intensity : 'standard'];
  const seconds = clamp(Math.round(input.targetDurationSec), 15, 900);
  const calm = ease(input, 'stressTolerance');
  const steady = ease(input, 'coordination');
  const target = Math.max(2, Math.round((seconds / venue.pace) * lerp(0.94, 1.06, difficulty)));
  return {
    venue, seconds, difficulty, year: input.year,
    patienceMs: lerp(17500, 11500, difficulty) * pacing.patience * lerp(0.94, 1.14, calm) * (venue.unhurried ?? 1),
    arrivalMs: lerp(3000, 1900, difficulty) * pacing.arrivals * (venue.unhurried ?? 1),
    crowd: difficulty >= 0.7 ? 4 : 3,
    target,
    streakTarget: Math.max(3, Math.round(target * 0.75)),
    pourSlack: 0.095 * lerp(1, 1.25, steady),
    spillChance: lerp(0.95, 0.7, steady),
    knowsRegular: (input.attributes.memory ?? 10) >= 12,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Scoring

export interface RushTally {
  /** Customers seen all the way through. */
  served: number;
  /** Customers still being seen to at the bell, as the share of the job already done for each. */
  underway: number;
  /** Customers who gave up. */
  lost: number;
  /** Customers who turned up and asked for something. */
  arrived: number;
  /** Things put into the right hands. */
  handed: number;
  streak: number;
  bestStreak: number;
  /** How the room feels, 0 to 1. */
  mood: number;
  spills: number;
  spoiled: number;
  /** Patience left (0 to 1), added up over everybody served. */
  patience: number;
  thievesStopped: number;
  stolen: number;
  /** Times the constable saw what you were selling. */
  seenSelling: number;
}

export const emptyTally = (): RushTally => ({
  served: 0, underway: 0, lost: 0, arrived: 0, handed: 0, streak: 0, bestStreak: 0, mood: 0.55, spills: 0, spoiled: 0, patience: 0, thievesStopped: 0, stolen: 0, seenSelling: 0,
});

/** The share of somebody's patience left when a good hand is done with them: full marks for being prompt. */
const PROMPT = 0.75;

/**
 * 40% served, 20% served promptly, 25% the mood of the room, 15% the best streak. A room you never looked after has no
 * mood to speak of.
 */
export function computeScore(t: RushTally, config: RushConfig): number {
  const served = clamp01((t.served + t.underway) / config.target);
  const looked = clamp01(t.served / (config.target * 0.4));
  const prompt = clamp01(t.patience / (config.target * PROMPT));
  return round3(clamp01(0.4 * served + 0.2 * prompt + 0.25 * clamp01(t.mood) * looked + 0.15 * clamp01(t.bestStreak / config.streakTarget) * looked));
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(t: RushTally, config: RushConfig): Record<string, number> {
  const patienceLeft = round3(t.served > 0 ? clamp01(t.patience / t.served) : 0);
  return {
    served: t.served, lost: t.lost, bestStreak: t.bestStreak,
    // The names earlier shifts were recorded under.
    ordersServed: t.served, ordersLost: t.lost, ordersSpawned: t.arrived, streakMax: t.bestStreak, expectedOrders: config.target,
    patienceLeft, roomMood: round3(clamp01(t.mood)), handedOver: t.handed, spills: t.spills, spoiled: t.spoiled,
    sessionSeconds: config.seconds,
  };
}

/** Only what really happened. */
export function incidentsFrom(t: RushTally, config: RushConfig): string[] {
  const out: string[] = [];
  if (t.lost >= 3) out.push('orders_walked_out');
  if (t.lost === 0 && t.spills === 0 && t.spoiled === 0 && t.served >= 3) out.push('clean_service');
  if (t.served >= 8) out.push('ran_off_their_feet');
  if (t.thievesStopped > 0) out.push('shoplifter_turned_back');
  if (config.venue.twist === 'copper' && t.seenSelling > 0) out.push('spotted_by_patrol');
  return out;
}

export function attributeGainsFor(score: number, venue: VenueDef): MinigameResult['attributeGains'] {
  return Object.fromEntries(venue.attributes.map((id, i) => [id, round3(0.2 - i * 0.05 + 0.3 * clamp01(score))]));
}

export function buildResult(input: MinigameInput, config: RushConfig, t: RushTally): MinigameResult {
  const score = computeScore(t, config);
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: true,
    autoResolved: false,
    durationMs: config.seconds * 1000,
    attributeGains: attributeGainsFor(score, config.venue),
    masteryGain: masteryGainFor(score),
    metrics: metricsFrom(t, config),
    incidents: incidentsFrom(t, config),
  });
}
