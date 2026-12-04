/**
 * Interrogation & Vetting — pure seeded pressure simulation.
 *
 * Every question can be answered four ways. Consistency, stress and suspicion move immediately;
 * hard proof makes a bluff very likely to be caught. No DOM is touched here.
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
import {
  resolveInterrogationSkin,
  stanceLabel,
  type InterrogationPrompt,
  type InterrogationSkin,
  type InterrogationStance,
} from './skins';

export const INTERROGATION_VETTING_ID = 'interrogation_vetting';
export const MAX_INTERROGATION_STEP_MS = 120;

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

export type InterrogationEnding = 'cleared' | 'exposed' | 'collapse';

export interface InterrogationConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly promptIntervalMs: number;
  readonly patienceMs: number;
  readonly mastery: number;
}

export interface PromptState extends InterrogationPrompt {
  readonly instanceId: number;
  patienceTotalMs: number;
  patienceMs: number;
}

export interface AnswerRecord {
  readonly promptId: number;
  readonly stance: InterrogationStance;
  readonly consistency: number;
  readonly stress: number;
  readonly suspicion: number;
  readonly contradiction: boolean;
}

export interface InterrogationStats {
  noComment: number;
  measuredTruth: number;
  deflections: number;
  bluffs: number;
  bluffsLanded: number;
  bluffsCaught: number;
  contradictions: number;
  timedOut: number;
}

export interface InterrogationState {
  readonly skin: InterrogationSkin;
  readonly config: InterrogationConfig;
  activePrompt: PromptState | null;
  consistency: number;
  stress: number;
  suspicion: number;
  promptTimerMs: number;
  elapsedMs: number;
  nextPromptId: number;
  stats: InterrogationStats;
  history: AnswerRecord[];
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: InterrogationEnding | null;
}

const PACING: Readonly<Record<Intensity, { prompt: number; patience: number }>> = {
  minimal: { prompt: 1.15, patience: 1.2 },
  standard: { prompt: 1, patience: 1 },
  intense: { prompt: 0.78, patience: 0.8 },
};

export function createInterrogationConfig(input: MinigameInput): InterrogationConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = PACING[intensity];
  return {
    difficulty,
    intensity,
    sessionSeconds: Math.round(clamp(input.targetDurationSec, 20, 300)),
    promptIntervalMs: Math.round(clamp((6000 - difficulty * 1600) * pacing.prompt, 2200, 10000)),
    patienceMs: Math.round(clamp((11000 - difficulty * 3000) * pacing.patience, 4200, 18000)),
    mastery: clamp(input.mastery, 0, 20),
  };
}

export function createInterrogationState(
  input: MinigameInput,
  skin: InterrogationSkin,
  rng: RandomStream,
): InterrogationState {
  const config = createInterrogationConfig(input);
  const state: InterrogationState = {
    skin,
    config,
    activePrompt: null,
    consistency: 68,
    stress: 38,
    suspicion: 30,
    promptTimerMs: config.promptIntervalMs * 0.3,
    elapsedMs: 0,
    nextPromptId: 1,
    stats: {
      noComment: 0,
      measuredTruth: 0,
      deflections: 0,
      bluffs: 0,
      bluffsLanded: 0,
      bluffsCaught: 0,
      contradictions: 0,
      timedOut: 0,
    },
    history: [],
    status: `${skin.role} takes the seat opposite ${skin.subjectLabel}. The recorder is running.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };
  spawnPrompt(state, rng);
  return state;
}

export function spawnPrompt(state: InterrogationState, rng: RandomStream): PromptState {
  const prompt = rng.pick(state.skin.prompts);
  const active: PromptState = {
    ...prompt,
    instanceId: state.nextPromptId++,
    patienceTotalMs: state.config.patienceMs,
    patienceMs: state.config.patienceMs,
  };
  state.activePrompt = active;
  state.status = `“${active.text}”`;
  state.lastOutcome = 'neutral';
  return active;
}

export function availableStances(): readonly InterrogationStance[] {
  return ['no_comment', 'measured_truth', 'deflect', 'calculated_bluff'];
}

export { stanceLabel };

function shift(state: InterrogationState, key: 'consistency' | 'stress' | 'suspicion', amount: number): void {
  state[key] = clamp(state[key] + amount, 0, 100);
}

function finish(state: InterrogationState, reason: InterrogationEnding): void {
  state.finished = true;
  state.reason = reason;
  state.status =
    reason === 'exposed'
      ? 'The investigator has enough. You are exposed.'
      : reason === 'collapse'
        ? 'Your account has fallen apart.'
        : 'The interview ends. The record is what it is.';
  state.lastOutcome = reason === 'cleared' ? 'neutral' : 'bad';
}

export interface StanceOutcome {
  readonly ok: boolean;
  readonly stance: InterrogationStance;
  readonly message: string;
  readonly contradiction: boolean;
}

function reject(state: InterrogationState, stance: InterrogationStance, message: string): StanceOutcome {
  state.status = message;
  state.lastOutcome = 'bad';
  return { ok: false, stance, message, contradiction: false };
}

function recordAnswer(
  state: InterrogationState,
  stance: InterrogationStance,
  prompt: PromptState,
  contradiction: boolean,
): void {
  state.activePrompt = null;
  state.promptTimerMs = state.config.promptIntervalMs;
  state.history.push({
    promptId: prompt.instanceId,
    stance,
    consistency: round2(state.consistency),
    stress: round2(state.stress),
    suspicion: round2(state.suspicion),
    contradiction,
  });
  if (state.history.length > 30) state.history.shift();
  if (state.suspicion >= 100) finish(state, 'exposed');
  else if (state.consistency <= 0) finish(state, 'collapse');
}

/** Say nothing. Safe on the record, but the investigator reads evasion. */
export function noComment(state: InterrogationState): StanceOutcome {
  if (state.finished) return reject(state, 'no_comment', 'The interview is over.');
  const prompt = state.activePrompt;
  if (!prompt) return reject(state, 'no_comment', 'No question is live.');
  shift(state, 'consistency', 1);
  shift(state, 'stress', -5);
  shift(state, 'suspicion', 3 + (prompt.hasProof ? 2 : 0));
  state.stats.noComment += 1;
  state.status = 'No comment. The solicitor’s note is clean; the silence is not.';
  state.lastOutcome = 'neutral';
  recordAnswer(state, 'no_comment', prompt, false);
  return { ok: true, stance: 'no_comment', message: state.status, contradiction: false };
}

/** Answer carefully. The strongest stance when you can keep the account straight. */
export function measuredTruth(state: InterrogationState): StanceOutcome {
  if (state.finished) return reject(state, 'measured_truth', 'The interview is over.');
  const prompt = state.activePrompt;
  if (!prompt) return reject(state, 'measured_truth', 'No question is live.');
  shift(state, 'consistency', 7 + (prompt.hasProof ? 3 : 0));
  shift(state, 'suspicion', -5);
  shift(state, 'stress', 6);
  state.stats.measuredTruth += 1;
  state.status = prompt.hasProof
    ? 'You meet the document head-on. The account holds.'
    : 'You give a measured answer. The investigator writes it down.';
  state.lastOutcome = 'good';
  recordAnswer(state, 'measured_truth', prompt, false);
  return { ok: true, stance: 'measured_truth', message: state.status, contradiction: false };
}

/** Turn the question aside. Low stress, but proof turns a deflection into a contradiction. */
export function deflect(state: InterrogationState): StanceOutcome {
  if (state.finished) return reject(state, 'deflect', 'The interview is over.');
  const prompt = state.activePrompt;
  if (!prompt) return reject(state, 'deflect', 'No question is live.');
  const contradiction = prompt.hasProof;
  shift(state, 'stress', -7);
  shift(state, 'consistency', contradiction ? -9 : -3);
  shift(state, 'suspicion', contradiction ? 9 : 4);
  state.stats.deflections += 1;
  if (contradiction) state.stats.contradictions += 1;
  state.status = contradiction
    ? 'You dodge the document. The investigator sets it down and marks the contradiction.'
    : 'You turn the question aside; the room lets it go for now.';
  state.lastOutcome = contradiction ? 'bad' : 'neutral';
  recordAnswer(state, 'deflect', prompt, contradiction);
  return { ok: true, stance: 'deflect', message: state.status, contradiction };
}

/** The calculated bluff: big relief if it lands, a disaster if the investigator has proof. */
export function calculatedBluff(state: InterrogationState, rng: RandomStream): StanceOutcome {
  if (state.finished) return reject(state, 'calculated_bluff', 'The interview is over.');
  const prompt = state.activePrompt;
  if (!prompt) return reject(state, 'calculated_bluff', 'No question is live.');
  const timing = clamp01(prompt.patienceMs / Math.max(1, prompt.patienceTotalMs));
  const base =
    0.12 +
    ((100 - state.stress) / 100) * 0.32 +
    (state.consistency / 100) * 0.2 +
    (state.config.mastery / 20) * 0.1 +
    (1 - state.config.difficulty) * 0.08 +
    timing * 0.05 -
    prompt.pressure * 0.18;
  const chance = clamp01(prompt.hasProof ? base * 0.12 : base);
  state.stats.bluffs += 1;
  if (rng.next() < chance) {
    shift(state, 'suspicion', -9);
    shift(state, 'consistency', 3);
    shift(state, 'stress', 9);
    state.stats.bluffsLanded += 1;
    state.status = 'The bluff lands. The investigator changes tack.';
    state.lastOutcome = 'good';
    recordAnswer(state, 'calculated_bluff', prompt, false);
    return { ok: true, stance: 'calculated_bluff', message: state.status, contradiction: false };
  }
  shift(state, 'suspicion', 15);
  shift(state, 'consistency', -11);
  shift(state, 'stress', 12);
  state.stats.bluffsCaught += 1;
  state.stats.contradictions += 1;
  state.status = prompt.hasProof
    ? 'The investigator produces the proof. Your bluff is caught cold.'
    : 'The bluff does not hold. The investigator circles back.';
  state.lastOutcome = 'bad';
  recordAnswer(state, 'calculated_bluff', prompt, true);
  return { ok: true, stance: 'calculated_bluff', message: state.status, contradiction: true };
}

export function executeStance(
  state: InterrogationState,
  stance: InterrogationStance,
  rng: RandomStream,
): StanceOutcome {
  switch (stance) {
    case 'no_comment':
      return noComment(state);
    case 'measured_truth':
      return measuredTruth(state);
    case 'deflect':
      return deflect(state);
    case 'calculated_bluff':
      return calculatedBluff(state, rng);
  }
}

function timeoutPrompt(state: InterrogationState): void {
  const prompt = state.activePrompt;
  if (!prompt) return;
  state.activePrompt = null;
  state.promptTimerMs = state.config.promptIntervalMs;
  shift(state, 'suspicion', 5);
  shift(state, 'stress', 6);
  shift(state, 'consistency', -3);
  state.stats.timedOut += 1;
  state.status = 'You hesitate too long. The investigator fills the silence.';
  state.lastOutcome = 'bad';
}

export function tickInterrogation(
  state: InterrogationState,
  deltaMs: number,
  rng: RandomStream,
): { finished: boolean; reason: InterrogationEnding | null } {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_INTERROGATION_STEP_MS);
  if (step <= 0) return { finished: false, reason: null };
  state.elapsedMs += step;

  if (state.activePrompt) {
    state.activePrompt.patienceMs = Math.max(0, state.activePrompt.patienceMs - step);
    if (state.activePrompt.patienceMs <= 0) timeoutPrompt(state);
  } else {
    state.promptTimerMs -= step;
    if (state.promptTimerMs <= 0) {
      spawnPrompt(state, rng);
      state.promptTimerMs = state.config.promptIntervalMs * (0.82 + rng.next() * 0.4);
    }
  }

  if (state.suspicion >= 100) {
    finish(state, 'exposed');
    return { finished: true, reason: 'exposed' };
  }
  if (state.consistency <= 0) {
    finish(state, 'collapse');
    return { finished: true, reason: 'collapse' };
  }
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    finish(state, 'cleared');
    return { finished: true, reason: 'cleared' };
  }
  return { finished: false, reason: null };
}

export function interrogationScore(state: InterrogationState): number {
  const suspicion = 1 - clamp01(state.suspicion / 100);
  const consistency = clamp01(state.consistency / 100);
  const composure = 1 - clamp01(state.stress / 100);
  const answered =
    state.stats.noComment +
    state.stats.measuredTruth +
    state.stats.deflections +
    state.stats.bluffs;
  const responseRate = clamp01(answered / Math.max(1, answered + state.stats.timedOut));
  return clamp01(0.5 * suspicion + 0.25 * consistency + 0.15 * composure + 0.1 * responseRate);
}

export interface InterrogationSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeInterrogation(state: InterrogationState): InterrogationSummary {
  const score = round3(interrogationScore(state));
  const incidents: string[] = [];
  if (state.reason === 'cleared') incidents.push('cleared');
  if (state.reason === 'exposed') incidents.push('exposed');
  if (state.reason === 'collapse') incidents.push('account_collapsed');
  if (state.stats.bluffsLanded > 0) incidents.push('bluff_landed');
  if (state.stats.bluffsCaught > 0) incidents.push('bluff_caught');
  if (state.stats.contradictions > 0) incidents.push('contradiction');
  if (state.stats.timedOut > 0) incidents.push('hesitated');
  if (state.stats.measuredTruth >= 3) incidents.push('steady_account');
  return {
    score,
    metrics: {
      consistency: round2(state.consistency),
      stress: round2(state.stress),
      suspicion: round2(state.suspicion),
      noComment: state.stats.noComment,
      measuredTruth: state.stats.measuredTruth,
      deflections: state.stats.deflections,
      bluffs: state.stats.bluffs,
      bluffsLanded: state.stats.bluffsLanded,
      bluffsCaught: state.stats.bluffsCaught,
      contradictions: state.stats.contradictions,
      timedOut: state.stats.timedOut,
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      cleared: state.reason === 'cleared' ? 1 : 0,
    },
    incidents,
    masteryGain: round3(clamp01(0.1 + 0.25 * score)),
  };
}

export function buildInterrogationResult(
  state: InterrogationState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeInterrogation(state);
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
): { skin: InterrogationSkin; state: InterrogationState } {
  const skin = resolveInterrogationSkin(input);
  return { skin, state: createInterrogationState(input, skin, rng) };
}
