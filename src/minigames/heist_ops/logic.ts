/** The Break-In: how hard the job is, what it was worth, and the result the engine gets. Pure. */
import { MinigameResultSchema, gradeForScore, type MinigameInput, type MinigameResult } from '../types';
import type { VisibleAttributeId } from '../../engine/attributes';
import { resolveVenue, type HeistMode, type Venue } from './skins';

export const HEIST_OPS_ID = 'heist_ops';
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const round3 = (v: number): number => Math.round(v * 1000) / 1000;

export interface JobConfig {
  readonly venue: Venue; readonly mode: HeistMode; readonly seconds: number; readonly difficulty: number; readonly year: number;
  /** 0 to 1 each: quiet feet, steady hands, a cool head, and an eye for other people's habits. */
  readonly feet: number; readonly hands: number; readonly nerve: number; readonly wits: number;
  /** What a good night's work brings out. */
  readonly target: number;
}
function ease(input: MinigameInput, id: VisibleAttributeId): number { return clamp01((((input.attributes[id] ?? 10) - 1) / 19) * 0.75 + (input.mastery / 20) * 0.25); }

export function createJob(input: MinigameInput): JobConfig {
  const venue = resolveVenue(input);
  const seconds = Math.max(15, Math.min(900, Math.round(input.targetDurationSec)));
  return {
    venue, mode: venue.mode, seconds, difficulty: clamp01(input.difficulty), year: input.year,
    feet: ease(input, 'coordination'), hands: (ease(input, 'coordination') + ease(input, 'stressTolerance')) / 2, nerve: Math.max(ease(input, 'courage'), ease(input, 'stressTolerance')), wits: ease(input, 'analytical'),
    target: Math.max(4, Math.round((seconds < 75 ? seconds : 75 + (seconds - 75) * 0.8) * venue.pace)),
  };
}

/** What a job comes to, whichever way it was played. */
export interface Report {
  /** Share of a fair haul that came out, 0 up. */
  readonly haul: number;
  /** 1 for never noticed, down to 0. */
  readonly unseen: number;
  /** Got out, with nobody behind you. */
  readonly clean: boolean;
  /** Still in there, or in somebody's grip, when time ran out. */
  readonly caught: boolean;
  /** Something that spoils it whatever came out: a shot fired. */
  readonly spoiled?: boolean;
  /** Did anything at all. */
  readonly tried: boolean;
  readonly noise: number;
  readonly spotted: boolean; readonly alarm: boolean; readonly hurt: boolean;
  readonly extra?: Readonly<Record<string, number>>;
}
export const CAUGHT_CAP = 0.3;

/** 50% what you came out with, 35% nobody the wiser, 15% a clean exit. Doing nothing quietly is not a skill. */
export function scoreOf(r: Report): number {
  const haul = clamp01(r.haul); const part = r.tried ? 0.45 + 0.55 * clamp01(haul * 2.2) : 0.25;
  const score = 0.5 * haul + 0.35 * clamp01(r.unseen) * part + (r.clean ? 0.15 * part : 0);
  return round3(clamp01(r.caught || r.spoiled ? Math.min(CAUGHT_CAP, score) : score));
}
export function metricsFrom(r: Report, job: JobConfig): Record<string, number> {
  return { loot: Math.round(clamp01(r.haul) * 1000), noise: Math.round(Math.min(100, r.noise)), haul: round3(Math.min(2, r.haul)), unseen: round3(clamp01(r.unseen)), clean: r.clean ? 1 : 0, sessionSeconds: job.seconds, ...(r.extra ?? {}) };
}
export function incidentsFrom(r: Report): string[] {
  return [...(r.alarm ? ['alarm_tripped'] : []), ...(r.spotted ? ['spotted_by_witness'] : []), ...(r.caught ? ['caught_inside'] : []), ...(r.hurt ? ['escape_injury'] : []), ...(r.clean && !r.spotted && !r.alarm && r.haul >= 0.8 ? ['clean_getaway'] : [])];
}
/** What came out, in money, when the engine said what the place was worth. */
export function worth(input: MinigameInput, haul: number): number {
  const c = { ...(input.seedPayload ?? {}), ...(input.context ?? {}) }.stolenAmount;
  return Math.round(clamp01(haul) * (typeof c === 'number' && Number.isFinite(c) && c > 0 ? c : 1000));
}
export function buildResult(input: MinigameInput, job: JobConfig, r: Report): MinigameResult {
  const score = scoreOf(r);
  return MinigameResultSchema.parse({
    sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false, durationMs: job.seconds * 1000,
    attributeGains: Object.fromEntries(job.venue.attributes.map((id, i) => [id, round3(Math.max(0.05, 0.18 - i * 0.04) + 0.28 * score)])), masteryGain: round3(0.18 + 0.42 * score), metrics: { ...metricsFrom(r, job), loot: worth(input, r.haul) }, incidents: incidentsFrom(r),
  });
}
