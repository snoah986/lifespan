/** The Room — settings, the score and the result. Pure: no drawing, no clock. */
import { MinigameResultSchema, gradeForScore, type MinigameInput, type MinigameResult } from '../types';
import { readWorldContext, type WorldContext } from '../shared/worldContext';
import { clamp, clamp01, type Ending, type Tally } from './core';
import { resolveInterrogationSkin, type InterrogationSkin } from './skins';

export const INTERROGATION_VETTING_ID = 'interrogation_vetting';
export const MIN_INTERROGATION_SECONDS = 30;
export const MAX_INTERROGATION_SECONDS = 150;

export interface InterrogationConfig {
  readonly skin: InterrogationSkin;
  readonly seconds: number;
  readonly difficulty: number;
  /** Everything quick is this much quicker, 0.85 to 1.2. */
  readonly pace: number;
  /** 0 to 1: how steady your hands are (stress tolerance, resilience, mastery). */
  readonly steady: number;
  /** 0 to 1: how plain their tells are to you (empathy). */
  readonly insight: number;
  /** How many of your last answers you have scribbled on your cuff. */
  readonly pins: number;
  /** 0 to 1: how sure they are of you when you walk in. */
  readonly doubt: number;
  readonly year: number;
  readonly city: MinigameInput['city'];
  readonly context: WorldContext;
}

const PACE = { minimal: 0.92, standard: 1, intense: 1.08 } as const;
const share = (v: number | undefined): number => clamp01(((v ?? 10) - 1) / 19);

export function createConfig(input: MinigameInput): InterrogationConfig {
  const a = input.attributes; const context = readWorldContext(input);
  const known = input.context !== undefined || input.seedPayload !== undefined;
  const difficulty = clamp01(input.difficulty);
  const memory = share(a.memory) + input.mastery / 60;
  return {
    skin: resolveInterrogationSkin(input), difficulty, context,
    seconds: Math.round(clamp(input.targetDurationSec, MIN_INTERROGATION_SECONDS, MAX_INTERROGATION_SECONDS)),
    pace: (0.88 + difficulty * 0.24) * PACE[input.intensity],
    steady: clamp01(share(a.stressTolerance) * 0.6 + share(a.resilience) * 0.15 + (input.mastery / 20) * 0.25),
    insight: clamp01(share(a.empathy ?? a.charisma) * 0.8 + (input.mastery / 20) * 0.2),
    pins: memory > 0.85 ? 3 : memory > 0.4 ? 2 : 1,
    doubt: known ? clamp01(0.3 + (context.pressHeat - 50) / 250 - (context.reputation - 50) / 300) : 0.3,
    year: input.year, city: input.city,
  };
}

const part = (good: number, all: number): number => (all > 0 ? clamp01(good / all) : 0);

/** 50% the story still standing, 30% what you did not give away, 20% nerve. */
export function scoreOf(t: Tally): number {
  const story = part(t.storyGood, t.storyAll);
  const spoke = part(t.answered, t.asked);
  // Keeping a secret by saying nothing at all, behind a story in pieces or with a shaking hand, keeps little.
  const nerve = clamp01(part(t.nerveGood, t.nerveAll) - Math.max(0, t.fidgets - 3) * 0.05);
  const kept = (t.keptAll > 0 ? part(t.keptGood, t.keptAll) : 1) * spoke * Math.min(1, story / 0.62) * (0.5 + 0.5 * Math.min(1, nerve / 0.4));
  return Math.round(clamp01(0.5 * story * (0.8 + 0.2 * Math.min(1, nerve / 0.4)) + 0.3 * kept + 0.2 * nerve) * 1000) / 1000;
}

/** Slips you never talked your way out of. */
export const loose = (t: Tally): number => Math.max(0, t.caught - t.mended);

export function endingOf(t: Tally): Ending {
  // Caught means caught in a lie: two different answers to one question, and nothing mended since.
  if (t.lies > 0 && (loose(t) >= 2 + Math.floor(t.recalls / 7) || (t.lastCaught && loose(t) >= 1))) return 'caught';
  return scoreOf(t) >= 0.6 && !t.lastCaught ? 'clear' : 'doubt';
}

export function metricsOf(t: Tally, c: InterrogationConfig): Record<string, number> {
  const pct = (v: number) => Math.round(v * 100);
  return {
    cleared: endingOf(t) === 'caught' ? 0 : 1,
    consistency: pct(part(t.storyGood, t.storyAll)), secretsKept: pct(t.keptAll > 0 ? part(t.keptGood, t.keptAll) : 1), nerve: pct(part(t.nerveGood, t.nerveAll)),
    questions: t.asked, answers: t.answered, measuredTruth: t.truths, noComment: t.silences, bluffs: t.lies, bluffsLanded: t.liesHeld, bluffsCaught: t.caught,
    contradictions: t.caught, mended: t.mended, bluffsFaced: t.bluffs, bluffsCalled: t.bluffsRead, counsel: t.counsel,
    headlines: t.headlines, favorsTraded: t.promises, doublePromises: t.doublePromises, pictures: t.pictures, goodPictures: t.goodPictures, fidgets: Math.round(t.fidgets),
    clout: c.context.clout, reputation: c.context.reputation, pressHeat: c.context.pressHeat, sessionSeconds: c.seconds,
  };
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

export function buildResult(input: MinigameInput, c: InterrogationConfig, t: Tally, durationMs: number): MinigameResult {
  const score = scoreOf(t); const end = endingOf(t);
  const incidents: string[] = [end === 'caught' ? 'exposed' : 'cleared'];
  if (t.caught > 0) incidents.push('contradiction');
  if (t.mended > 0) incidents.push('slip_mended');
  if (t.bluffsRead > 0) incidents.push('bluff_called');
  if (t.liesHeld >= 2 && t.caught === 0) incidents.push('steady_account');
  if (t.counsel > 0 && c.skin.venue === 'police') incidents.push('asked_for_counsel');
  if (t.headlines > 0) incidents.push('made_the_headline');
  if (t.promises > 0) incidents.push('favor_traded');
  if (t.doublePromises > 0) incidents.push('promised_twice');
  return MinigameResultSchema.parse({
    sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false, durationMs: Math.round(durationMs),
    attributeGains: Object.fromEntries(c.skin.attributes.map((a) => [a, round3(0.05 + 0.3 * score)])),
    masteryGain: round3(0.1 + 0.25 * score), metrics: metricsOf(t, c), incidents,
    reputationDelta: reputationFor(score, end === 'caught'),
  });
}
export const reputationFor = (score: number, exposed: boolean): number => round3(clamp((score - 0.5) * 0.4 - (exposed ? 0.15 : 0), -1, 1));
