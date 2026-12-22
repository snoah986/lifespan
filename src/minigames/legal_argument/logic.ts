/**
 * Legal Argument — pure hearing-room simulation.
 *
 * Each challenge shows one case, four candidate points of law and four candidate pieces of proof.
 * The player picks one from each column and submits before the court clock runs out. A correct
 * rule with the right proof scores a full mark; one right and one wrong scores a small part.
 * Nothing here touches the DOM or a clock: the game feeds real frame times and normalised
 * selections, and the seeded rng only decides which cases appear and the order of the options.
 */
import type { RandomStream } from '../../engine/rng';
import {
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import type { LegalChallenge, LegalOption, LegalSkin, LegalSkinId } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const LEGAL_ARGUMENT_ID = 'legal_argument';

/** Largest frame step accepted from the host (survives tab stalls). */
export const MAX_STEP_MS = 100;
/** How long the explanation stays on screen before the next challenge, ms. */
export const FEEDBACK_MS = 3200;
/** Focus positions: 0–3 are the law rows, 4–7 the evidence rows, 8 is the submit button. */
export const LAW_ROWS = 4;
export const EVIDENCE_ROWS = 4;
export const SUBMIT_POS = 8;
export const FOCUS_COUNT = 9;

export const QUALITY_BOTH = 1;
export const QUALITY_LAW_ONLY = 0.45;
export const QUALITY_EVIDENCE_ONLY = 0.3;
export const QUALITY_NEITHER = 0;

/** How each intensity changes the room. Pay/mastery scaling stays in the contract. */
export const LEGAL_PACING: Readonly<
  Record<Intensity, { timeMultiplier: number; roundBonus: number }>
> = {
  minimal: { timeMultiplier: 1.18, roundBonus: -1 },
  standard: { timeMultiplier: 1, roundBonus: 0 },
  intense: { timeMultiplier: 0.88, roundBonus: 1 },
};

export interface LegalConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  /** Total time the court clock allows for reading and submitting, in seconds. */
  readonly sessionSeconds: number;
  /** Challenges planned for this session. */
  readonly plannedRounds: number;
  readonly secondsPerRound: number;
  readonly poolSize: number;
}

export type LegalOutcome = 'both' | 'law_only' | 'evidence_only' | 'neither' | 'missed';

export interface LegalRound {
  readonly challengeId: string;
  readonly issue: string;
  readonly challenge: string;
  readonly laws: readonly LegalOption[];
  readonly proofs: readonly LegalOption[];
  readonly lawAnswer: number;
  readonly evidenceAnswer: number;
  readonly why: string;
}

export interface LegalStats {
  /** Challenges submitted (right or wrong). */
  answered: number;
  /** Both rule and proof right. */
  bothMatched: number;
  /** Rule right (includes both-matched). */
  lawMatched: number;
  /** Proof right (includes both-matched). */
  evidenceMatched: number;
  /** Challenges left unanswered when the clock ran out. */
  missed: number;
}

export interface RoundRecord {
  readonly challengeId: string;
  readonly lawCorrect: boolean;
  readonly evidenceCorrect: boolean;
  readonly quality: number;
  readonly chosenLaw: number | null;
  readonly chosenEvidence: number | null;
}

export interface LegalFeedback {
  readonly outcome: LegalOutcome;
  readonly quality: number;
  readonly lawCorrect: boolean;
  readonly evidenceCorrect: boolean;
  readonly title: string;
  readonly why: string;
}

export type LegalPhase = 'select' | 'feedback' | 'finished';

export interface LegalState {
  readonly config: LegalConfig;
  readonly skinId: LegalSkinId;
  readonly rounds: LegalRound[];
  roundIndex: number;
  phase: LegalPhase;
  /** Time spent reading and choosing; frozen while the explanation is shown. */
  elapsedMs: number;
  feedbackElapsedMs: number;
  lawChoice: number | null;
  evidenceChoice: number | null;
  /** 0–8: law rows, evidence rows, then submit. */
  focus: number;
  /** Hovered focus position from the pointer, or -1. */
  hover: number;
  message: string | null;
  stats: LegalStats;
  records: RoundRecord[];
  feedback: LegalFeedback | null;
  finished: boolean;
}

export interface LegalTick {
  readonly expired: boolean;
  readonly advanced: boolean;
  readonly finished: boolean;
}

export interface LegalSummary {
  readonly stats: LegalStats;
  readonly config: LegalConfig;
  readonly skinId: LegalSkinId;
  readonly plannedRounds: number;
  readonly answeredRounds: number;
  readonly qualitySum: number;
  readonly elapsedMs: number;
}

const OUTCOME_TITLES: Readonly<Record<LegalOutcome, string>> = {
  both: 'Both matched',
  law_only: 'Right rule, weak proof',
  evidence_only: 'Proof fits, wrong rule',
  neither: 'Wrong on both',
  missed: 'Time ran out',
};

/* ------------------------------------------------------------------ setup */

export function createLegalConfig(input: MinigameInput, poolSize: number): LegalConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = LEGAL_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));
  const pool = Math.max(2, Math.round(Number.isFinite(poolSize) ? poolSize : 2));
  const secondsPerRound = clamp(lerp(42, 38, difficulty) * pacing.timeMultiplier, 12, 50);
  const rawRounds = Math.round(sessionSeconds / secondsPerRound) + pacing.roundBonus;
  const plannedRounds = Math.round(clamp(rawRounds, 1, pool));
  return { difficulty, intensity, sessionSeconds, plannedRounds, secondsPerRound, poolSize: pool };
}

function shuffle<T>(items: readonly T[], rng: RandomStream): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const a = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = a;
  }
  return copy;
}

function buildRound(challenge: LegalChallenge, rng: RandomStream): LegalRound {
  const laws = shuffle(challenge.laws, rng);
  const proofs = shuffle(challenge.evidence, rng);
  const lawAnswer = laws.findIndex((option) => option.correct === true);
  const evidenceAnswer = proofs.findIndex((option) => option.correct === true);
  return {
    challengeId: challenge.id,
    issue: challenge.issue,
    challenge: challenge.challenge,
    laws,
    proofs,
    lawAnswer: lawAnswer < 0 ? 0 : lawAnswer,
    evidenceAnswer: evidenceAnswer < 0 ? 0 : evidenceAnswer,
    why: challenge.why,
  };
}

/** Shuffle the case pool, take the planned number and shuffle each pair of option lists. */
export function planRounds(skin: LegalSkin, config: LegalConfig, rng: RandomStream): LegalRound[] {
  const order = shuffle(skin.challenges, rng);
  const count = Math.min(config.plannedRounds, order.length);
  return order.slice(0, count).map((challenge) => buildRound(challenge, rng));
}

export function createLegalState(input: MinigameInput, skin: LegalSkin, rng: RandomStream): LegalState {
  const config = createLegalConfig(input, skin.challenges.length);
  const rounds = planRounds(skin, config, rng);
  const empty = rounds.length === 0;
  return {
    config,
    skinId: skin.id,
    rounds,
    roundIndex: 0,
    phase: empty ? 'finished' : 'select',
    elapsedMs: 0,
    feedbackElapsedMs: 0,
    lawChoice: null,
    evidenceChoice: null,
    focus: 0,
    hover: -1,
    message: null,
    stats: { answered: 0, bothMatched: 0, lawMatched: 0, evidenceMatched: 0, missed: 0 },
    records: [],
    feedback: null,
    finished: empty,
  };
}

/* ------------------------------------------------------------------ queries */

export function currentRound(state: LegalState): LegalRound | null {
  return state.rounds[state.roundIndex] ?? null;
}

export function focusPanel(state: LegalState): 'law' | 'evidence' | 'submit' {
  if (state.focus < LAW_ROWS) return 'law';
  if (state.focus < SUBMIT_POS) return 'evidence';
  return 'submit';
}

export function outcomeFor(lawCorrect: boolean, evidenceCorrect: boolean): LegalOutcome {
  if (lawCorrect && evidenceCorrect) return 'both';
  if (lawCorrect) return 'law_only';
  if (evidenceCorrect) return 'evidence_only';
  return 'neither';
}

export function qualityFor(lawCorrect: boolean, evidenceCorrect: boolean): number {
  if (lawCorrect && evidenceCorrect) return QUALITY_BOTH;
  if (lawCorrect) return QUALITY_LAW_ONLY;
  if (evidenceCorrect) return QUALITY_EVIDENCE_ONLY;
  return QUALITY_NEITHER;
}

/* ------------------------------------------------------------------ actions */

export function moveFocus(state: LegalState, delta: 1 | -1): void {
  if (state.finished || state.phase !== 'select') return;
  state.focus = (state.focus + delta + FOCUS_COUNT) % FOCUS_COUNT;
  state.message = null;
}

/** Jump between the two option columns; from the submit button, step back into evidence. */
export function switchSide(state: LegalState): void {
  if (state.finished || state.phase !== 'select') return;
  state.message = null;
  if (state.focus < LAW_ROWS) state.focus = LAW_ROWS + state.focus;
  else if (state.focus < SUBMIT_POS) state.focus = state.focus - LAW_ROWS;
  else state.focus = LAW_ROWS + (state.evidenceChoice ?? 0);
}

export function clearChoice(state: LegalState): void {
  if (state.finished || state.phase !== 'select') return;
  state.lawChoice = null;
  state.evidenceChoice = null;
  state.focus = 0;
  state.message = null;
}

/**
 * Focus a row (0–3 law, 4–7 evidence) or the submit button (8). Picking an option moves focus to
 * the other column when it is still empty, or to the submit button once both picks are in.
 */
export function selectAt(state: LegalState, pos: number): LegalFeedback | null {
  if (state.finished || state.phase !== 'select') return null;
  if (!Number.isInteger(pos) || pos < 0 || pos >= FOCUS_COUNT) return null;
  if (pos === SUBMIT_POS) {
    state.focus = SUBMIT_POS;
    return submitArgument(state);
  }
  state.message = null;
  state.focus = pos;
  if (pos < LAW_ROWS) {
    state.lawChoice = pos;
    state.focus = state.evidenceChoice === null ? LAW_ROWS + pos : SUBMIT_POS;
  } else {
    const row = pos - LAW_ROWS;
    state.evidenceChoice = row;
    state.focus = state.lawChoice === null ? row : SUBMIT_POS;
  }
  return null;
}

/** Submit the current pair. Returns the feedback when both columns are chosen. */
export function submitArgument(state: LegalState): LegalFeedback | null {
  if (state.finished || state.phase !== 'select') return null;
  const round = currentRound(state);
  if (!round) return null;
  if (state.lawChoice === null || state.evidenceChoice === null) {
    state.message = 'Pick one rule and one piece of proof first.';
    return null;
  }

  const lawCorrect = state.lawChoice === round.lawAnswer;
  const evidenceCorrect = state.evidenceChoice === round.evidenceAnswer;
  const outcome = outcomeFor(lawCorrect, evidenceCorrect);
  const quality = qualityFor(lawCorrect, evidenceCorrect);

  state.stats.answered += 1;
  if (lawCorrect) state.stats.lawMatched += 1;
  if (evidenceCorrect) state.stats.evidenceMatched += 1;
  if (lawCorrect && evidenceCorrect) state.stats.bothMatched += 1;
  state.records.push({
    challengeId: round.challengeId,
    lawCorrect,
    evidenceCorrect,
    quality,
    chosenLaw: state.lawChoice,
    chosenEvidence: state.evidenceChoice,
  });

  const feedback: LegalFeedback = {
    outcome,
    quality,
    lawCorrect,
    evidenceCorrect,
    title: OUTCOME_TITLES[outcome],
    why: round.why,
  };
  state.feedback = feedback;
  state.phase = 'feedback';
  state.feedbackElapsedMs = 0;
  state.message = null;
  return feedback;
}

/** Leave the explanation and open the next challenge, or close the session. */
export function advanceFeedback(state: LegalState): boolean {
  if (state.phase !== 'feedback') return false;
  state.roundIndex += 1;
  state.feedbackElapsedMs = 0;
  state.feedback = null;
  state.lawChoice = null;
  state.evidenceChoice = null;
  state.focus = 0;
  state.hover = -1;
  state.message = null;
  if (state.roundIndex >= state.rounds.length) {
    state.roundIndex = state.rounds.length;
    state.phase = 'finished';
    state.finished = true;
  } else {
    state.phase = 'select';
  }
  return true;
}

/** Confirm the focused row or submit button; during feedback it moves on. */
export function confirmFocus(state: LegalState): LegalFeedback | null {
  if (state.finished) return null;
  if (state.phase === 'feedback') {
    advanceFeedback(state);
    return null;
  }
  return selectAt(state, state.focus);
}

function expireSession(state: LegalState): void {
  const remaining = Math.max(0, state.rounds.length - state.roundIndex);
  state.stats.missed += remaining;
  state.roundIndex = state.rounds.length;
  state.phase = 'finished';
  state.finished = true;
  state.lawChoice = null;
  state.evidenceChoice = null;
  state.feedback = null;
  state.focus = 0;
  state.message = null;
}

/* ----------------------------------------------------------------- advance */

export function tickLegal(state: LegalState, dtMs: number): LegalTick {
  const tick: LegalTick = { expired: false, advanced: false, finished: state.finished };
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return tick;

  if (state.phase === 'feedback') {
    state.feedbackElapsedMs += Math.min(dtMs, MAX_STEP_MS);
    if (state.feedbackElapsedMs >= FEEDBACK_MS) {
      advanceFeedback(state);
      return { expired: false, advanced: true, finished: state.finished };
    }
    return tick;
  }
  if (state.phase !== 'select') return tick;

  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 1e-6) {
    expireSession(state);
    return { expired: true, advanced: false, finished: true };
  }
  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs = Math.min(sessionMs, state.elapsedMs + step);
  if (state.elapsedMs >= sessionMs - 1e-6) {
    state.elapsedMs = sessionMs;
    expireSession(state);
    return { expired: true, advanced: false, finished: true };
  }
  return tick;
}

/* ----------------------------------------------------------------- scoring */

export function summarizeLegal(state: LegalState): LegalSummary {
  const qualitySum = state.records.reduce((sum, record) => sum + record.quality, 0);
  const sessionMs = state.config.sessionSeconds * 1000;
  return {
    stats: { ...state.stats },
    config: state.config,
    skinId: state.skinId,
    plannedRounds: state.rounds.length,
    answeredRounds: state.records.length,
    qualitySum,
    elapsedMs: Math.min(state.elapsedMs, sessionMs),
  };
}

/** Full marks per challenge averaged over every planned challenge; missed ones count as zero. */
export function computeScore(summary: LegalSummary): number {
  if (summary.plannedRounds <= 0) return 0;
  return clamp01(summary.qualitySum / summary.plannedRounds);
}

export function masteryGainFor(score: number): number {
  return Math.round(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6) * 1000) / 1000;
}

export function metricsFrom(summary: LegalSummary): Record<string, number> {
  const { stats, config, plannedRounds } = summary;
  const resolved = stats.answered + stats.missed;
  return {
    roundsPlanned: plannedRounds,
    roundsAnswered: stats.answered,
    bothMatched: stats.bothMatched,
    lawMatched: stats.lawMatched,
    evidenceMatched: stats.evidenceMatched,
    missed: stats.missed,
    accuracy: round3(stats.answered > 0 ? stats.bothMatched / stats.answered : 0),
    qualityAvg: round3(computeScore(summary)),
    timeUsedSec: round3(summary.elapsedMs / 1000),
    sessionSeconds: config.sessionSeconds,
    resolvedRate: round3(plannedRounds > 0 ? resolved / plannedRounds : 0),
  };
}

export function incidentsFrom(summary: LegalSummary): string[] {
  const { stats, plannedRounds } = summary;
  const incidents: string[] = [];
  if (plannedRounds > 0 && stats.bothMatched === plannedRounds && stats.missed === 0) {
    incidents.push('clean_advocacy');
  }
  if (stats.missed > 0 && stats.missed >= Math.min(2, plannedRounds)) incidents.push('let_the_clock_run_out');
  if (
    stats.missed === 0 &&
    stats.lawMatched === plannedRounds &&
    stats.evidenceMatched < plannedRounds
  ) {
    incidents.push('right_rule_wrong_proof');
  }
  return incidents;
}

export function attributeGainsFor(score: number, skin: LegalSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function buildResult(
  input: MinigameInput,
  summary: LegalSummary,
  skin: LegalSkin,
  options: { autoResolved: boolean; completed?: boolean; durationMs?: number; score?: number },
): MinigameResult {
  const score = round3(clamp01(options.score ?? computeScore(summary)));
  const durationMs = Math.max(0, Math.round(options.durationMs ?? summary.elapsedMs));
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: options.completed ?? true,
    autoResolved: options.autoResolved,
    durationMs,
    attributeGains: options.autoResolved ? {} : attributeGainsFor(score, skin),
    masteryGain: masteryGainFor(score),
    metrics: metricsFrom(summary),
    incidents: incidentsFrom(summary),
  });
}
