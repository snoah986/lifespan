/** The Show — what the booking asks for, and what the night was worth. */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameResultSchema, gradeForScore, type MinigameInput, type MinigameResult } from '../types';
import { humanizeId, readWorldContext, type WorldContext } from '../shared/worldContext';
import { Show, clamp01, type Tuning } from './core';
import { writeScore } from './scripts';
import { resolveLiveSkin, resolvePlace, type LiveSkin, type Place } from './skins';

export const LIVE_PERFORMANCE_ID = 'live_performance';
export const MIN_LIVE_SECONDS = 30;
export const MAX_LIVE_SECONDS = 150;
const round = (v: number, p = 1000): number => Math.round(v * p) / p;

export interface LiveConfig {
  readonly skin: LiveSkin; readonly place: Place; readonly seconds: number; readonly year: number; readonly city: MinigameInput['city']; readonly tuning: Tuning; readonly context: WorldContext;
  /** What you are standing on, in a word or two each. Always three. */
  readonly planks: readonly string[];
}

/** Plain words, never ids, and short enough to paint on a placard. */
export function plankWords(planks: readonly string[]): string[] {
  const spare = ['Homes', 'Clinics', 'Buses']; const short = (p: string): string => { const w = humanizeId(p.toLowerCase()).split(' ').filter(Boolean); const cut = w.slice(0, 2).filter((x, i) => i === 0 || !/^(before|for|the|and|of|in|on|to|with|a)$/i.test(x)).join(' '); return cut.length > 14 ? w[0]!.slice(0, 14) : cut; };
  const out: string[] = []; for (const p of [...planks.map(short), ...spare]) if (p && out.length < 3 && !out.some((o) => o.toLowerCase() === p.toLowerCase())) out.push(p); return out;
}

export function createConfig(input: MinigameInput): LiveConfig {
  const skin = resolveLiveSkin(input); const place = resolvePlace(input); const context = readWorldContext(input); const A = input.attributes; const given = Object.values(A); const at = (v: number | undefined): number => clamp01(((v ?? 10) - 1) / 19);
  const seconds = Math.min(MAX_LIVE_SECONDS, Math.max(MIN_LIVE_SECONDS, Math.round(input.targetDurationSec))); const skill = given.length ? given.reduce((a, b) => a + at(b), 0) / given.length : 0.47;
  const known = input.context !== undefined || input.seedPayload !== undefined;
  // What they have heard about you gets you the first minute, and no more than that.
  const opening = known ? clamp01(0.16 + context.reputation * 0.0016 + context.clout * 0.0012 - context.pressHeat * 0.0005) : 0.3;
  return { skin, place, seconds, year: input.year, city: input.city, context, planks: plankWords(context.policyPlanks), tuning: { seconds, difficulty: clamp01(input.difficulty), forgive: 0.94 + 0.2 * skill + 0.11 * clamp01(input.mastery / 20), opening, wake: 0.95 + 0.2 * at(A.charisma), steady: 0.95 + 0.25 * at(A.stressTolerance) } };
}
export function createShow(config: LiveConfig, rng: RandomStream): Show {
  const seed = rng.int(0, 999_999); return new Show(writeScore(config.place.mode, createRng(`show-${seed}`, 'minigame'), config.tuning, { bpm: config.place.bpm, dark: config.place.dark }), config.tuning, config.place.mode === 'film');
}

export const accuracyOf = (s: Show): number => { const t = s.tally; const all = t.clean + t.loose + t.missed + t.spoiled + t.strays * 0.5 + t.gasps * 2; return all ? (t.clean + t.loose * 0.6) / all : 0; };
export const aliveOf = (s: Show): number => clamp01(s.lively) * (0.35 + 0.65 * s.fullness);
/** Did the ending land? There has to be somebody left to land it on. */
export const finaleLanded = (s: Show): boolean => s.tally.finalOf > 0 && s.tally.finalWon / s.tally.finalOf >= 0.45 && s.fullness > 0.2;
/** Nobody left but the person with the broom. */
export const walkedOut = (s: Show): boolean => s.fullness < 0.14;
/** 60% the room, 25% the playing, 15% the ending. */
export function scoreOf(s: Show): number {
  const finale = s.tally.finalOf > 0 ? s.tally.finalWon / s.tally.finalOf : 0;
  return round(clamp01(0.6 * aliveOf(s) * Math.min(1, 0.25 + s.ms / (s.end * 0.5)) + 0.25 * accuracyOf(s) + 0.15 * finale * (s.fullness > 0.2 ? 1 : 0.3)));
}

export function metricsOf(s: Show, c: LiveConfig): Record<string, number> {
  const t = s.tally; const debate = c.place.mode === 'debate';
  return {
    hype: round(s.lively * 100, 100), crowd: round(s.fullness * 100, 100), accuracy: round(accuracyOf(s)), clean: t.clean, late: t.loose, missed: t.missed + t.spoiled, strays: t.strays, silencesBroken: t.gasps, bestStreak: t.best,
    takes: c.place.mode === 'film' ? t.takes + 1 : 0, promised: debate ? t.planks : 0, voterSwing: debate ? Math.round(aliveOf(s) * 100) : 0, clout: c.context.clout, reputation: c.context.reputation, pressHeat: c.context.pressHeat, planks: c.context.policyPlanks.length,
    sessionSeconds: c.seconds, finale: finaleLanded(s) ? 1 : 0,
  };
}
export function incidentsOf(s: Show, c: LiveConfig): string[] {
  const out: string[] = []; const won = finaleLanded(s);
  if (walkedOut(s)) out.push('walkout'); else if (won) out.push(s.lively > 0.72 && s.fullness > 0.8 ? 'standing_ovation' : 'finale');
  if (won) out.push('showstopper_landed'); if (s.tally.missed + s.tally.spoiled > 0) out.push('cue_missed');
  if (c.place.mode === 'debate' && s.tally.planks > 0) out.push('promises_made');
  return out;
}
export function buildResult(input: MinigameInput, c: LiveConfig, s: Show, durationMs: number): MinigameResult {
  const score = scoreOf(s); const gains: Record<string, number> = {}; for (const a of c.skin.attributes) gains[a] = round(0.05 + 0.3 * score);
  return MinigameResultSchema.parse({ sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false, durationMs: Math.max(0, Math.round(durationMs)), attributeGains: gains, masteryGain: round(clamp01(0.1 + 0.25 * score)), metrics: metricsOf(s, c), incidents: incidentsOf(s, c) });
}
