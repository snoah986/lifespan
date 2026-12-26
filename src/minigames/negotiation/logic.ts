/** The Table — settings, the score and the result. Pure: no drawing, no clock. */
import { MinigameResultSchema, gradeForScore, type MinigameInput, type MinigameResult } from '../types';
import type { Tally } from './core';
import { clamp, clamp01 } from './pen';
import { resolveNegotiationSkin, type NegotiationSkin } from './skins';

export const NEGOTIATION_ID = 'negotiation';
export const MIN_SECONDS = 30;
export const MAX_SECONDS = 150;

export interface NegotiationConfig {
  readonly skin: NegotiationSkin; readonly seconds: number; readonly difficulty: number; readonly pace: number; readonly year: number; readonly city: MinigameInput['city'];
  /** 0 to 1 each: friendlier silences (charisma), a heavier line (assertiveness), plainer faces (empathy). They only ever help. */
  readonly charm: number; readonly weight: number; readonly insight: number;
}
const PACE = { minimal: 0.92, standard: 1, intense: 1.08 } as const;
const share = (v: number | undefined): number => clamp01(((v ?? 10) - 1) / 19);

export function createConfig(input: MinigameInput): NegotiationConfig {
  const a = input.attributes; const learned = (input.mastery / 20) * 0.25; const difficulty = clamp01(input.difficulty);
  return {
    skin: resolveNegotiationSkin(input), difficulty, seconds: Math.round(clamp(input.targetDurationSec, MIN_SECONDS, MAX_SECONDS)), pace: (0.9 + difficulty * 0.2) * PACE[input.intensity], year: input.year, city: input.city,
    charm: clamp01(share(a.charisma) * 0.75 + learned), weight: clamp01(share(a.assertiveness) * 0.75 + learned), insight: clamp01(share(a.empathy) * 0.75 + learned),
  };
}

export const nerveOf = (t: Tally): number => clamp01((t.hushAll > 0 ? t.hushGood / t.hushAll : t.good > 0 ? 0.6 : 0) - t.eager * 0.04 - t.offended * 0.15) * (t.good > 0 ? 1 : 0);
/** 70% what you won, 20% whether they would sit down with you again, 10% nerve. No deal is worth very little. */
export function scoreOf(t: Tally): number {
  if (t.deal === false) return t.walked ? 0.5 : 0.2;
  return Math.round(clamp01(0.7 * clamp01((t.line - 0.05) / 0.9) + 0.2 * t.warmth + 0.1 * nerveOf(t)) * 1000) / 1000;
}
/** They would shake on it again. Taking everything from somebody who could not say no is remembered. */
export function metricsOf(t: Tally, c: NegotiationConfig): Record<string, number> {
  const pct = (v: number): number => Math.round(v * 100);
  return { dealShare: t.deal === false ? 0 : pct(t.line), rounds: t.rounds, accepted: t.deal ? 1 : 0, goodwill: pct(t.warmth), nerve: pct(nerveOf(t)), momentsRead: t.good, momentsOffered: t.asks, spokeTooSoon: t.eager, cardsPlayed: t.cards, bluffed: t.bluffed ? 1 : 0, sessionSeconds: c.seconds };
}
export const round3 = (v: number): number => Math.round(v * 1000) / 1000;
export const greedy = (t: Tally): boolean => t.deal === true && t.line > 0.9;
export function buildResult(input: MinigameInput, c: NegotiationConfig, t: Tally, durationMs: number): MinigameResult {
  const score = scoreOf(t); const incidents: string[] = [t.deal ? 'deal_closed' : t.walked ? 'walked_away' : 'deal_collapsed'];
  if (t.bluffed) incidents.push('called_the_bluff'); if (nerveOf(t) > 0.8) incidents.push('held_the_silence'); if (greedy(t)) incidents.push('took_everything');
  return MinigameResultSchema.parse({
    sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false, durationMs: Math.round(durationMs),
    attributeGains: Object.fromEntries(c.skin.attributes.map((a) => [a, round3(0.05 + 0.3 * score)])), masteryGain: round3(0.1 + 0.25 * score), metrics: metricsOf(t, c), incidents, reputationDelta: reputationFor(score, greedy(t)),
  });
}
export const reputationFor = (score: number, tookAll: boolean): number => round3(clamp((score - 0.5) * 0.4 - (tookAll ? 0.12 : 0), -1, 1));
