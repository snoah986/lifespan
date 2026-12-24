/**
 * Interrogation & Vetting â€” a conversation game.
 *
 * The player chooses what to say, then holds the breath line steady while saying it. The
 * interviewer has a tell: a glance at the folder means the proof is real, a tap means it is
 * not. Acts move from pleasantries to the folder and finally to the question at the door.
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
import { resolveInterrogationSkin, type InterrogationSkin } from './skins';

export const INTERROGATION_VETTING_ID = 'interrogation_vetting';
export const MAX_INTERROGATION_STEP_MS = 120;
export const MIN_INTERROGATION_SECONDS = 30;
export const MAX_INTERROGATION_SECONDS = 150;
export const INTERROGATION_ASSIST_SECONDS = 60;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}
export function clamp01(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type InterrogationEnding = 'cleared' | 'exposed' | 'collapse';
export type ReplyId = 'truth' | 'deflect' | 'bluff' | 'trade' | 'silence';
export type InterviewerTell = 'glance' | 'tap';

export interface ReplyOption {
  readonly id: ReplyId;
  readonly key: 'up' | 'right' | 'down' | 'left' | 'back';
  readonly text: string;
}

export interface QuestionState {
  readonly instanceId: number;
  readonly act: 1 | 2 | 3;
  readonly text: string;
  readonly replies: readonly ReplyOption[];
  readonly hasProof: boolean;
  readonly proofHint: string;
  readonly pressure: number;
  readonly tell: InterviewerTell;
  readonly startedAtMs: number;
  patienceMs: number;
  readonly patienceTotalMs: number;
}

export interface InterrogationConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly questionIntervalMs: number;
  readonly patienceMs: number;
  readonly mastery: number;
  readonly speedEnabled: boolean;
}

export interface InterrogationStats {
  truth: number;
  deflects: number;
  bluffs: number;
  bluffsLanded: number;
  bluffsCaught: number;
  trades: number;
  silences: number;
  missed: number;
  calledBluffs: number;
  calledBluffsRight: number;
}

export interface InterrogationState {
  readonly skin: InterrogationSkin;
  readonly config: InterrogationConfig;
  readonly context: WorldContext;
  readonly caseRef: string;
  readonly sceneLabel: string;
  readonly questions: readonly string[];
  activeQuestion: QuestionState | null;
  selectedReply: ReplyId | null;
  speaking: boolean;
  speakUntilMs: number;
  pulse: number;
  pulseTarget: number;
  pulseVelocity: number;
  pulseError: number;
  pulseSamples: number;
  heldConfirm: boolean;
  bluffCalled: boolean;
  facts: string[];
  consistency: number;
  stress: number;
  suspicion: number;
  reputation: number;
  pressHeat: number;
  quidProQuo: number;
  speed: 1 | 2;
  questionTimerMs: number;
  elapsedMs: number;
  nextQuestionId: number;
  questionIndex: number;
  stats: InterrogationStats;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: InterrogationEnding | null;
  caughtInLie: boolean;
  initialReputation: number;
}

const PACING: Readonly<Record<Intensity, { question: number; patience: number }>> = {
  minimal: { question: 1.15, patience: 1.2 },
  standard: { question: 1, patience: 1 },
  intense: { question: 0.78, patience: 0.8 },
};

export function createInterrogationConfig(input: MinigameInput): InterrogationConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = PACING[intensity];
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, MIN_INTERROGATION_SECONDS, MAX_INTERROGATION_SECONDS));
  return {
    difficulty,
    intensity,
    sessionSeconds,
    questionIntervalMs: Math.round(clamp((5200 - difficulty * 1500) * pacing.question, 2400, 9000)),
    patienceMs: Math.round(clamp((9000 - difficulty * 2200) * pacing.patience, 4200, 15000)),
    mastery: clamp(input.mastery, 0, 20),
    speedEnabled: sessionSeconds >= INTERROGATION_ASSIST_SECONDS,
  };
}

export function initialSuspicion(context: WorldContext): number {
  const bias = (context.pressHeat - 50) * 0.2 - (context.clout - 50) * 0.08 - (context.reputation - 50) * 0.08;
  return Math.round(clamp(30 + bias, 10, 60));
}

function questionStems(skin: InterrogationSkin): readonly string[] {
  const contextStems: Record<string, readonly string[]> = {
    police_interview: [
      'Where were you between the times in question',
      'Your phone places you near the scene',
      'Why did you call your brother at that hour',
      'A witness says you ran from the yard',
      'The custody record does not match your account',
      'You say you were alone, yet two coffees were bought',
      'The time clock at the print works says otherwise',
      'You changed your story after seeing the file',
      'The second statement differs from the first',
      'You had access to the yard that night',
      'The car was seen leaving your street',
      'Your alibi depends on one colleague',
      'The CCTV timestamp has been altered',
      'You knew the security code',
      'The door was opened from inside',
    ],
    security_vetting: [
      'Your travel record has a gap in 1973',
      'A contact in your file is undeclared',
      'The overseas trip was not on your form',
      'Your referees do not agree on dates',
      'The bank transfer has no stated source',
      'You met the foreign national twice',
      'The clearance form is signed but undated',
      'Your family connection is undisclosed',
      'The reference letter is copied',
      'You accessed the file after hours',
      'The donation came through a shell company',
      'Your explanation changed between interviews',
      'The associate is on a watch list',
      'The flat was paid for in cash',
      'The travel booking was made in another name',
    ],
    press_sting: [
      'The headline writes itself unless you answer',
      'You said off the record, then repeated it',
      'The donor was in the room before the vote',
      'The expenses claim does not match the receipt',
      'A source says you approved the story',
      'The quotation is attributed to you',
      'The photograph was taken at your flat',
      'The email was sent from your account',
      'The payment passed through your company',
      'You denied meeting them, then met them again',
      'The press office changed the line twice',
      'The quote is accurate, you say',
      'The donation arrived the day after the vote',
      'The interview was arranged by your aide',
      'The statement contradicts the recording',
    ],
    backroom_lobby: [
      'Clause four was rewritten overnight',
      'The whipping list does not match the division record',
      'The donor was in the room before the vote',
      'The union block arrived after your promise',
      'A colleague says there was a trade',
      'The lobby correspondent has the ledger',
      'The amendment was not in the draft',
      'The vote count changed after the meeting',
      'The constituency mail does not support your line',
      'The committee minutes are missing a page',
      'The donor funded the local party too',
      'The promise was made in a private room',
      'The bill was tabled without notice',
      'The vote was whipped after the deal',
      'The ledger shows a second payment',
    ],
    parole_board: [
      'The victim asked for no contact',
      'You have no approved address on release',
      'Two missed drug tests in six months',
      'Your co-defendant has been writing to you',
      'The garage offer is still unconfirmed',
      'The risk assessment is not favourable',
      'You breached the curfew last month',
      'The hostel place is not secured',
      'The employment reference is out of date',
      'You failed to report on time',
      'The exclusion zone was entered',
      'The licence conditions were not met',
      'The support worker has withdrawn',
      'The previous release failed',
      'The board needs a credible plan',
    ],
  };
  const base = (contextStems[skin.id] ?? contextStems.police_interview) as readonly string[];
  const contexts = [
    `${humanizeId(skin.id)} ${skin.role}`,
    humanizeId(skin.id.replace(/_/g, ' ')),
    `case ${Math.abs(hashText(skin.id)) % 900 + 100}`,
    `session ${Math.abs(hashText(skin.id + skin.role)) % 90 + 10}`,
  ];
  const out: string[] = [];
  for (let i = 0; i < base.length; i++) {
    for (let j = 0; j < contexts.length; j++) {
      out.push(`${base[i]} — ${contexts[j]}.`);
    }
  }
  return out.slice(0, 72);
}

function hashText(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function createInterrogationState(input: MinigameInput, skin: InterrogationSkin, rng: RandomStream): InterrogationState {
  const config = createInterrogationConfig(input);
  const context = readWorldContext(input);
  const state: InterrogationState = {
    skin,
    config,
    context,
    caseRef: `${context.caseId} · ${context.suspectId}`,
    sceneLabel: `${humanizeId(context.city).toUpperCase()} ${context.year} · ${context.witnessIds.length} WITNESSES · ${context.forensicClues.length} CLUES`,
    questions: questionStems(skin),
    activeQuestion: null,
    selectedReply: null,
    speaking: false,
    speakUntilMs: 0,
    pulse: 0.5,
    pulseTarget: 0.5,
    pulseVelocity: 0,
    pulseError: 0,
    pulseSamples: 0,
    heldConfirm: false,
    bluffCalled: false,
    facts: [],
    consistency: 68,
    stress: 38,
    suspicion: initialSuspicion(context),
    reputation: context.reputation,
    pressHeat: context.pressHeat,
    quidProQuo: 0,
    speed: 1,
    questionTimerMs: 1200,
    elapsedMs: 0,
    nextQuestionId: 1,
    questionIndex: 0,
    stats: { truth: 0, deflects: 0, bluffs: 0, bluffsLanded: 0, bluffsCaught: 0, trades: 0, silences: 0, missed: 0, calledBluffs: 0, calledBluffsRight: 0 },
    status: `${skin.role} takes the seat opposite ${skin.subjectLabel}. ${context.counterpart}. The recorder is running.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
    caughtInLie: false,
    initialReputation: context.reputation,
  };
  spawnQuestion(state, 0);
  return state;
}

function actFor(state: InterrogationState): 1 | 2 | 3 {
  const t = state.elapsedMs / Math.max(1, state.config.sessionSeconds * 1000);
  return t < 1 / 3 ? 1 : t < 2 / 3 ? 2 : 3;
}

function hasProofFor(state: InterrogationState, index: number, act: 1 | 2 | 3): boolean {
  if (act === 1) return index % 5 === 0 && index > 0;
  if (act === 2) return index % 2 === 0;
  return index % 3 !== 2;
}

function pressureFor(act: 1 | 2 | 3, index: number): number {
  return clamp01(0.32 + act * 0.16 + (index % 7) * 0.035);
}

export function spawnQuestion(state: InterrogationState, elapsedMs: number): QuestionState {
  const act = actFor(state);
  const index = state.questionIndex++;
  const proof = hasProofFor(state, index, act);
  const replies: ReplyOption[] = [
    { id: 'truth', key: 'up', text: 'I was where I said I was.' },
    { id: 'deflect', key: 'right', text: 'That is not what the record shows.' },
    { id: 'bluff', key: 'down', text: 'You have nothing on me.' },
    { id: 'trade', key: 'left', text: 'I can make this easier for both of us.' },
  ];
  if (act !== 1) replies.push({ id: 'silence', key: 'back', text: '...' });
  const question: QuestionState = {
    instanceId: state.nextQuestionId++,
    act,
    text: state.questions[index % state.questions.length]!,
    replies: replies.slice(0, act === 1 ? 3 : 5),
    hasProof: proof,
    proofHint: proof ? `file ${index + 1}` : 'no proof',
    pressure: pressureFor(act, index),
    tell: proof ? 'glance' : 'tap',
    startedAtMs: elapsedMs,
    patienceMs: state.config.patienceMs,
    patienceTotalMs: state.config.patienceMs,
  };
  state.activeQuestion = question;
  state.selectedReply = null;
  state.speaking = false;
  state.speakUntilMs = 0;
  state.pulseError = 0;
  state.pulseSamples = 0;
  state.bluffCalled = false;
  state.status = `“${question.text}”`;
  state.lastOutcome = 'neutral';
  return question;
}
function shift(state: InterrogationState, key: 'consistency' | 'stress' | 'suspicion', amount: number): void {
  state[key] = clamp(state[key] + amount, 0, 100);
}

export function callBluff(state: InterrogationState): { ok: boolean; right: boolean } {
  if (!state.activeQuestion || state.speaking || state.finished) return { ok: false, right: false };
  const right = !state.activeQuestion.hasProof;
  state.bluffCalled = true;
  state.stats.calledBluffs++;
  if (right) {
    state.stats.calledBluffsRight++;
    shift(state, 'suspicion', -7);
    shift(state, 'consistency', 4);
    state.status = 'The bluff is called. The folder stays closed.';
  } else {
    shift(state, 'suspicion', 9);
    shift(state, 'consistency', -5);
    state.status = 'You called it wrong. The proof is real.';
  }
  return { ok: true, right };
}

export function startReply(state: InterrogationState, reply: ReplyId): { ok: boolean } {
  if (!state.activeQuestion || state.speaking || state.finished) return { ok: false };
  if (!state.activeQuestion.replies.some((item) => item.id === reply)) return { ok: false };
  state.selectedReply = reply;
  state.speaking = true;
  state.speakUntilMs = state.elapsedMs + 1200;
  state.pulseError = 0;
  state.pulseSamples = 0;
  state.pulse = 0.5;
  state.pulseVelocity = 0;
  state.status = reply === 'silence' ? 'You say nothing. The recorder turns.' : 'You speak. Hold the breath line.';
  return { ok: true };
}

function resolveAnswer(state: InterrogationState, rng: RandomStream): void {
  const question = state.activeQuestion;
  const reply = state.selectedReply;
  if (!question || !reply) return;
  const nerve = state.pulseSamples > 0 ? clamp01(1 - state.pulseError / (state.pulseSamples * 0.5)) : 0.5;
  if (reply === 'truth') {
    state.stats.truth++;
    const nerve = state.pulseSamples > 0 ? clamp01(1 - state.pulseError / (state.pulseSamples * 0.5)) : 0.5;
    if (nerve < 0.30) {
      shift(state, 'consistency', -8 * (1 - nerve));
      shift(state, 'suspicion', 10 * (1 - nerve));
      shift(state, 'stress', 10 * (1 - nerve));
      state.status = 'The answer slips. The breath is wrong.';
    } else {
      shift(state, 'consistency', 1 + state.config.mastery * 0.05 + 7 * nerve * nerve);
      shift(state, 'suspicion', -(1 + 5 * nerve * nerve));
      shift(state, 'stress', 0);
    }
    if (state.skin.id === 'press_sting') state.reputation = clamp(state.reputation + 3, 0, 100);
    state.pressHeat = clamp(state.pressHeat - 3, 0, 100);
    if (state.facts.length < 8) state.facts.push(question.proofHint);
    state.lastOutcome = 'good';
    state.status = 'The answer holds. Nothing new is given away.';
  } else if (reply === 'deflect') {
    state.stats.deflects++;
    if (question.hasProof) {
      shift(state, 'consistency', -6);
      shift(state, 'suspicion', 8);
      shift(state, 'stress', 4);
      state.lastOutcome = 'bad';
      state.status = 'The file breaks the deflection.';
    } else {
      shift(state, 'consistency', -4);
      shift(state, 'suspicion', 5);
      shift(state, 'stress', 4);
      state.lastOutcome = 'neutral';
      state.status = 'The deflection buys time.';
    }
  } else if (reply === 'bluff') {
    state.stats.bluffs++;
    const chance = calculatedBluffChance(state, question);
    if (rng.next() < chance) {
      state.stats.bluffsLanded++;
      shift(state, 'suspicion', -11);
      shift(state, 'consistency', 4);
      shift(state, 'stress', 5);
      state.lastOutcome = 'good';
      state.status = 'The bluff lands. The room leans back.';
    } else {
      state.stats.bluffsCaught++;
      shift(state, 'consistency', -6);
      shift(state, 'suspicion', 8);
      shift(state, 'stress', 4);
      state.caughtInLie = true;
      state.lastOutcome = 'bad';
      state.status = 'The bluff is caught.';
    }
  } else if (reply === 'trade') {
    state.stats.trades++;
    shift(state, 'suspicion', -8);
    state.quidProQuo = clamp(state.quidProQuo + 12, 0, 100);
    shift(state, 'stress', -2);
    if (state.skin.id === 'press_sting') state.reputation = clamp(state.reputation - 2, 0, 100);
    state.lastOutcome = 'neutral';
    state.status = 'A favour is traded. The trail lengthens.';
  } else {
    state.stats.silences++;
    shift(state, 'consistency', 2);
    shift(state, 'suspicion', 4);
    shift(state, 'stress', 2);
    state.lastOutcome = 'neutral';
    state.status = 'Silence is an answer too.';
  }
  if (state.bluffCalled) {
    if (!question.hasProof) {
      shift(state, 'suspicion', -4);
      shift(state, 'consistency', 2);
    } else {
      shift(state, 'suspicion', 5);
      shift(state, 'consistency', -3);
    }
  }
  if (nerve < 0.45) {
    shift(state, 'stress', 8 * (1 - nerve));
    shift(state, 'consistency', -4 * (1 - nerve));
    state.status = `${state.status} The breath slipped.`;
  } else if (nerve > 0.75) {
    shift(state, 'stress', -2);
  }
  state.activeQuestion = null;
  state.selectedReply = null;
  state.speaking = false;
  state.speakUntilMs = 0;
  state.bluffCalled = false;
  state.questionTimerMs = state.config.questionIntervalMs;
}
export function tickInterrogation(state: InterrogationState, dt: number, rng: RandomStream): { finished: boolean } {
  if (state.finished) return { finished: true };
  const speed = state.speed;
  const step = dt * speed;
  state.elapsedMs = Math.min(state.config.sessionSeconds * 1000, state.elapsedMs + step);

  if (state.speaking && state.activeQuestion) {
    const target = 0.5 + 0.34 * Math.sin(state.elapsedMs / 850);
    const held = state.heldConfirm;
    state.pulseVelocity += (held ? 0.0000026 : -0.0000013) * step;
    state.pulseVelocity *= Math.pow(0.985, step / 16);
    state.pulse = clamp(state.pulse + state.pulseVelocity * step, 0, 1);
    state.pulseTarget = target;
    state.pulseError += Math.abs(state.pulse - target) * step;
    state.pulseSamples += step;
    if (state.elapsedMs >= state.speakUntilMs) {
      resolveAnswer(state, rng);
    }
  } else if (state.activeQuestion) {
    state.activeQuestion.patienceMs = Math.max(0, state.activeQuestion.patienceMs - step);
    if (state.activeQuestion.patienceMs <= 0) {
      state.stats.missed++;
      shift(state, 'suspicion', 4);
      shift(state, 'stress', 2);
      state.activeQuestion = null;
      state.questionTimerMs = state.config.questionIntervalMs * 0.6;
      state.status = 'The window closes. The investigator writes.';
      state.lastOutcome = 'bad';
    }
  } else {
    state.questionTimerMs = Math.max(0, state.questionTimerMs - step);
    if (state.questionTimerMs <= 0) spawnQuestion(state, state.elapsedMs);
  }

  if (state.suspicion >= 100 || state.consistency <= 0) {
    state.finished = true;
    state.reason = state.suspicion >= 100 ? 'exposed' : 'collapse';
    state.status = state.reason === 'exposed' ? 'You are exposed.' : 'The account collapses.';
  } else if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    state.finished = true;
    state.reason = state.suspicion < 70 && state.consistency > 30 ? 'cleared' : 'exposed';
    state.status = state.reason === 'cleared' ? 'The interview ends. You are cleared.' : 'The interview ends. You are exposed.';
  }
  return { finished: state.finished };
}

export function toggleInterrogationSpeed(state: InterrogationState): { ok: boolean } {
  if (!state.config.speedEnabled) return { ok: false };
  state.speed = state.speed === 1 ? 2 : 1;
  return { ok: true };
}

export function interrogationScore(state: InterrogationState): number {
  const story = state.consistency / 100;
  const giveaway = 1 - state.suspicion / 100;
  const nerve = (100 - state.stress) / 100 * clamp01(1 - (state.pulseSamples > 0 ? state.pulseError / (state.pulseSamples * 0.5) : 0.25));
  const missedPenalty = Math.min(0.35, state.stats.missed * 0.1);
  return clamp01(0.5 * story + 0.3 * giveaway + 0.2 * nerve - missedPenalty);
}

export function summarizeInterrogation(state: InterrogationState) {
  const score = interrogationScore(state);
  const cleared = state.suspicion < 70 && state.consistency > 30 && !state.caughtInLie ? 1 : 0;
  const metrics = {
    consistency: Math.round(state.consistency),
    stress: Math.round(state.stress),
    suspicion: Math.round(state.suspicion),
    reputationNow: Math.round(state.reputation),
    pressHeatNow: Math.round(state.pressHeat),
    quidProQuo: Math.round(state.quidProQuo),
    truth: state.stats.truth,
    deflects: state.stats.deflects,
    bluffs: state.stats.bluffs,
    bluffsLanded: state.stats.bluffsLanded,
    bluffsCaught: state.stats.bluffsCaught,
    trades: state.stats.trades,
    silences: state.stats.silences,
    missed: state.stats.missed,
    calledBluffs: state.stats.calledBluffs,
    calledBluffsRight: state.stats.calledBluffsRight,
    facts: state.facts.length,
    pulseError: Math.round((state.pulseSamples > 0 ? state.pulseError / state.pulseSamples : 0) * 1000) / 1000,
    cleared,
    sessionSeconds: state.config.sessionSeconds,
    speed: state.speed,
  };
  const incidents = new Set<string>();
  if (state.caughtInLie) incidents.add('exposed');
  if (cleared) incidents.add('cleared');
  if (state.stats.trades > 0) incidents.add('favor_traded');
  if (state.stats.bluffsLanded > 0) incidents.add('bluff_landed');
  if (state.stats.bluffsCaught > 0) incidents.add('bluff_missed');
  return { score, metrics, incidents: [...incidents] };
}

export function buildInterrogationResult(state: InterrogationState, input: MinigameInput, durationMs: number, autoResolved: boolean) {
  const summary = summarizeInterrogation(state);
  const reputationDelta = state.skin.id === 'press_sting' ? state.reputation - state.initialReputation : 0;
  return {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: summary.score,
    grade: gradeForScore(summary.score),
    completed: true,
    autoResolved,
    durationMs: Math.round(durationMs),
    attributeGains: autoResolved ? {} : Object.fromEntries(state.skin.attributes.map((attr) => [attr, Math.round((0.05 + summary.score * 0.12) * 1000) / 1000])),
    masteryGain: autoResolved ? 0 : Math.round((0.08 + 0.18 * summary.score) * 1000) / 1000,
    metrics: { ...summary.metrics, reputationDelta },
    incidents: summary.incidents,
    verdict: (summary.metrics.cleared ? 'acquitted' : 'convicted') as 'acquitted' | 'convicted',
  };
}

export function answerReply(state: InterrogationState, reply: ReplyId, rng: RandomStream): { ok: boolean } {
  const ok = startReply(state, reply).ok;
  if (!ok) return { ok: false };
  while (state.speaking && state.elapsedMs < state.speakUntilMs) tickInterrogation(state, 16, rng);
  if (state.speaking) tickInterrogation(state, 16, rng);
  return { ok: true };
}
export const noComment = (state: InterrogationState, rng: RandomStream = { next: () => 0.5 } as RandomStream) => answerReply(state, 'silence', rng);
export const measuredTruth = (state: InterrogationState, rng: RandomStream = { next: () => 0.5 } as RandomStream) => answerReply(state, 'truth', rng);
export const deflect = (state: InterrogationState, rng: RandomStream = { next: () => 0.5 } as RandomStream) => answerReply(state, 'deflect', rng);
export const calculatedBluff = (state: InterrogationState, rng: RandomStream = { next: () => 0.5 } as RandomStream) => answerReply(state, 'bluff', rng);
export const tradeFavor = (state: InterrogationState, rng: RandomStream = { next: () => 0.5 } as RandomStream) => answerReply(state, 'trade', rng);
export const bluff = calculatedBluff;
export function boldBluff(state: InterrogationState, rng: RandomStream): { ok: boolean; contradiction: boolean } {
  if (!state.activeQuestion || state.speaking || state.finished) return { ok: false, contradiction: false };
  state.stats.bluffs++;
  const chance = calculatedBluffChance(state, state.activeQuestion) + 0.12;
  const landed = rng.next() < chance;
  if (landed) {
    state.stats.bluffsLanded++;
    shift(state, 'suspicion', -14);
    shift(state, 'consistency', 5);
    state.lastOutcome = 'good';
  } else {
    state.stats.bluffsCaught++;
    shift(state, 'consistency', -16);
    shift(state, 'suspicion', 22);
    state.caughtInLie = true;
    state.lastOutcome = 'bad';
  }
  state.activeQuestion = null;
  state.selectedReply = null;
  state.speaking = false;
  state.questionTimerMs = state.config.questionIntervalMs;
  state.status = landed ? 'Bold bluff lands.' : 'Bold bluff is caught.';
  return { ok: true, contradiction: !landed };
}
export function executeStance(state: InterrogationState, stance: string, rng: RandomStream): { ok: boolean } {
  const map: Record<string, ReplyId> = { no_comment: 'silence', measured_truth: 'truth', deflect: 'deflect', calculated_bluff: 'bluff', bluff: 'bluff', trade_favor: 'trade' };
  const reply = map[stance];
  if (!reply) return { ok: false };
  return answerReply(state, reply, rng);
}
export function buildPrompts(skin: InterrogationSkin, context: WorldContext): string[] {
  return [...questionStems(skin)];
}
export function interrogationTagLine(state: InterrogationState): string {
  return `${state.caseRef} Â· ${state.context.counterpart} Â· ${state.sceneLabel}`;
}
export function subjectComposure(state: InterrogationState): number { return Math.round(clamp(100 - state.stress, 0, 100)); }
export function subjectTell(state: InterrogationState): { tone: 'steady' | 'guarded' | 'sweating'; label: string; composure: number } {
  const composure = subjectComposure(state);
  if (state.stress >= 66 || state.suspicion >= 66) return { tone: 'sweating', label: 'SWEATING', composure };
  if (state.stress >= 42 || state.suspicion >= 45) return { tone: 'guarded', label: 'GUARDED', composure };
  return { tone: 'steady', label: 'STEADY', composure };
}
export const SUSPICION_DANGER = 70;
export const CONSISTENCY_DANGER = 30;
export const LEDGER_DANGER = 60;
export function boardLean(state: InterrogationState): { deny: number; label: 'LEANING RELEASE' | 'UNDECIDED' | 'LEANING DENY' } {
  const deny = Math.round(clamp(52 + (state.suspicion - 45) * 0.7 + (state.stress - 40) * 0.35 - (state.consistency - 60) * 0.5 + (state.quidProQuo >= LEDGER_DANGER ? 10 : 0), 0, 100));
  return { deny, label: deny >= 66 ? 'LEANING DENY' : deny >= 38 ? 'UNDECIDED' : 'LEANING RELEASE' };
}
export function leverageTag(state: InterrogationState, _question: QuestionState | null): string {
  const parts = [state.activeQuestion?.hasProof ? `PROOF ${state.activeQuestion.proofHint.toUpperCase()}` : 'NO PROOF'];
  if (state.skin.id === 'backroom_lobby') parts.push(`${state.context.billClauses.length} CLAUSES`);
  if (state.skin.id === 'parole_board') parts.push(`BOARD ${boardLean(state).deny}%`);
  parts.push(state.quidProQuo >= LEDGER_DANGER ? 'LEDGER HOT' : 'LEDGER CLEAN');
  return parts.join(' Â· ');
}
export function calculatedBluffChance(state: InterrogationState, question: QuestionState): number {
  const base = 0.18 + ((100 - state.stress) / 100) * 0.3 + (state.consistency / 100) * 0.18 + (state.config.mastery / 20) * 0.1 + (1 - state.config.difficulty) * 0.08 - question.pressure * 0.2;
  return clamp01(question.hasProof ? base * 0.1 : base);
}
export function bluffRead(chance: number, hasProof = false): 'strong' | 'even' | 'thin' | 'suicidal' {
  if (hasProof) return 'suicidal';
  if (chance >= 0.55) return 'strong';
  if (chance >= 0.32) return 'even';
  return 'thin';
}
export type { InterrogationStance } from './skins';

export function spawnPrompt(state: InterrogationState, elapsedMs = state.elapsedMs): QuestionState {
  return spawnQuestion(state, elapsedMs);
}
