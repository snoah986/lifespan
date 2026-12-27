/** The rules of the court: what a hearing is made from, how it is marked, and what is sent back. */
import type { RandomStream } from '../../engine/rng';
import type { City } from '../../world/historyTypes';
import { gradeForScore, MinigameResultSchema, type MinigameInput, type MinigameResult, type MinigameVerdict } from '../types';
import type { Case, Mode } from './caseTypes';
import { DEFENCE, PROSECUTION } from './cases';
import { HEARINGS } from './hearings';
import { TRIBUNAL } from './papers';
import { resolveCourtSkin, speaksForSelf, type CourtSkin } from './skins';

export const COURTROOM_TRIAL_ID = 'courtroom_trial';
export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const clamp01 = (v: number): number => clamp(Number.isFinite(v) ? v : 0, 0, 1);

export interface CourtConfig {
  readonly skin: CourtSkin;
  readonly mode: Mode;
  readonly seconds: number;
  readonly difficulty: number;
  readonly year: number;
  readonly city: City;
  readonly self: boolean;
  /** 0 to 1: a sharp mind notices the line that rings false; a good voice carries; a cool head keeps the judge sweet. */
  readonly sharp: number;
  readonly voice: number;
  readonly cool: number;
}
export function createConfig(input: MinigameInput): CourtConfig {
  const skin = resolveCourtSkin(input); const a = input.attributes; const of = (v: number | undefined): number => clamp01(((v ?? 10) - 1) / 19);
  return {
    skin, mode: skin.mode, seconds: clamp(Math.round(input.targetDurationSec), 30, 150), difficulty: clamp01(input.difficulty), year: input.year, city: input.city, self: speaksForSelf(input),
    sharp: clamp01(of(a.analytical ?? a.intelligence ?? a.memory) * 0.8 + input.mastery / 100), voice: of(a.publicSpeaking ?? a.charisma ?? a.empathy), cool: of(a.stressTolerance),
  };
}

export const ALL_CASES: readonly Case[] = [...DEFENCE, ...PROSECUTION, ...TRIBUNAL, ...HEARINGS];
export function casesFor(config: Pick<CourtConfig, 'mode' | 'year' | 'skin'>): readonly Case[] {
  return ALL_CASES.filter((c) => c.mode === config.mode && (c.from ?? 0) <= config.year && (c.until ?? 9999) >= config.year && (c.mode !== 'hearing' || (c.board === 'appeal') === (config.skin.room === 'appeal')));
}
export const pickCase = (config: CourtConfig, rng: RandomStream): Case => rng.pick(casesFor(config));

/** Everything that happened, as numbers. */
export interface CourtTally {
  /** What was there to be won, and what was: lies caught, pictures pinned, questions answered straight. */
  challenges: number; landed: number;
  hits: number; flops: number; pins: number; slips: number; truths: number; glib: number;
  objections: number; sustained: number; overruled: number; letGo: number;
  closing: number; closingRounds: number;
  /** 0 to 1: how the people who decide feel about it. */
  favour: number;
  patience: number;
  streak: number; bestStreak: number;
  settled: boolean;
}
export const emptyTally = (): CourtTally => ({ challenges: 0, landed: 0, hits: 0, flops: 0, pins: 0, slips: 0, truths: 0, glib: 0, objections: 0, sustained: 0, overruled: 0, letGo: 0, closing: 0, closingRounds: 0, favour: 0.3, patience: 1, streak: 0, bestStreak: 0, settled: false });

export const WIN_AT = 0.5;
export const wonBy = (t: CourtTally): boolean => !t.settled && t.favour >= WIN_AT;
export function computeScore(t: CourtTally): number {
  const landed = t.challenges > 0 ? clamp01(t.landed / t.challenges) : 0;
  if (t.settled) return clamp01(0.3 + 0.2 * landed);
  const objected = t.objections > 0 ? clamp01((t.sustained - 0.5 * t.overruled) / t.objections) : landed;
  const closing = t.closingRounds > 0 ? clamp01(t.closing / t.closingRounds) : 0;
  return clamp01(0.56 * clamp01((t.favour - 0.12) / 0.83) + 0.2 * landed + 0.08 * objected + 0.16 * closing);
}
export function verdictFor(t: CourtTally, config: Pick<CourtConfig, 'skin'>): MinigameVerdict {
  const s = config.skin;
  if (t.settled) return 'settled';
  if (!wonBy(t)) return s.verdictLoss;
  // A regulator with nothing left to say drops the matter altogether.
  return s.mode === 'tribunal' && t.favour >= 0.8 ? 'acquitted' : s.verdictWin;
}
const SENTENCE: Readonly<Record<MinigameVerdict, (score: number) => number>> = { acquitted: () => 0, settled: () => 0.55, paroled: () => 0.25, convicted: (s) => 1.05 + (1 - s) * 0.4, denied: (s) => 1 + (1 - s) * 0.3 };
const PAYOUT: Readonly<Record<MinigameVerdict, number>> = { acquitted: 1, settled: 1.1, paroled: 0.75, convicted: 0.4, denied: 0.2 };
const CODE: Readonly<Record<MinigameVerdict, number>> = { acquitted: 1, convicted: 2, settled: 3, paroled: 4, denied: 5 };
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

export interface Outcome { readonly verdict: MinigameVerdict; readonly won: boolean; readonly sentenceMultiplier: number; readonly payoutMultiplier: number; readonly reputationDelta: number }
export function outcomeOf(t: CourtTally, config: Pick<CourtConfig, 'skin'>, score: number): Outcome {
  const verdict = verdictFor(t, config); const won = wonBy(t); const convictedForUs = won && verdict === 'convicted';
  return { verdict, won, sentenceMultiplier: r3(convictedForUs ? 1 + score * 0.4 : SENTENCE[verdict](score)), payoutMultiplier: r3(Math.min(1.5, (convictedForUs ? 1 : PAYOUT[verdict]) + score * 0.15)), reputationDelta: r3((won ? score : t.settled ? 0 : score - 1) * 0.6) };
}
export function metricsFrom(t: CourtTally, config: CourtConfig, score = computeScore(t)): Record<string, number> {
  const o = outcomeOf(t, config, score);
  return {
    won: o.won ? 1 : 0, verdictCode: CODE[o.verdict], jurySway: Math.round(t.favour * 100), composure: Math.round(t.patience * 100), presented: t.hits + t.flops + t.pins, contradictions: t.hits, picturesPinned: t.pins, truthsTold: t.truths,
    objections: t.sustained + t.overruled, sustained: t.sustained, overruled: t.overruled, closing: r3(t.closing), bestStreak: t.bestStreak,
    sentenceMultiplier: o.sentenceMultiplier, payoutMultiplier: o.payoutMultiplier, reputationDelta: o.reputationDelta, sessionSeconds: config.seconds,
  };
}
export function incidentsFrom(t: CourtTally, won: boolean): string[] {
  const out = [won ? 'verdict_won' : t.settled ? 'plea_agreed' : 'verdict_lost'];
  if (t.bestStreak >= 4) out.push('hot_streak');
  if (won && t.closingRounds > 0 && t.closing >= t.closingRounds * 0.95) out.push('closing_carried_the_room');
  if (t.flops + t.slips + t.glib >= 4) out.push('judge_lost_patience');
  return out;
}
export const masteryGainFor = (score: number): number => r3(0.1 + 0.25 * score);
export const attributeGainsFor = (score: number, skin: CourtSkin): MinigameResult['attributeGains'] => Object.fromEntries(skin.attributes.map((id) => [id, r3(0.05 + 0.3 * score)]));

export function buildResult(input: MinigameInput, config: CourtConfig, t: CourtTally, durationMs: number): MinigameResult {
  const score = computeScore(t); const o = outcomeOf(t, config, score);
  return MinigameResultSchema.parse({
    sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false, durationMs: Math.round(durationMs),
    attributeGains: attributeGainsFor(score, config.skin), masteryGain: masteryGainFor(score), metrics: metricsFrom(t, config, score), incidents: incidentsFrom(t, o.won),
    verdict: o.verdict, sentenceMultiplier: o.sentenceMultiplier, payoutMultiplier: o.payoutMultiplier, reputationDelta: o.reputationDelta,
  });
}
