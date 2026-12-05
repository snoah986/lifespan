/**
 * Interrogation & Vetting — pure seeded pressure simulation.
 *
 * Every question can be answered five ways. Consistency, stress and suspicion move immediately;
 * hard proof makes a bluff very likely to be caught, and a traded favour leaves a quid-pro-quo
 * trail. World context seeds the case id, witnesses, clues, clause list and the starting heat.
 * No DOM is touched here.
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
import {
  awardStreak,
  breakStreak,
  createRiskTrack,
  decayMomentum,
  resolveGamble,
  riskIncidents,
  riskMetrics,
  type RiskTrack,
} from '../shared/risk';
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

export const MIN_INTERROGATION_SECONDS = 30;
export const MAX_INTERROGATION_SECONDS = 150;
/** Speed and pause controls are only offered once a session is long enough to need them. */
export const INTERROGATION_ASSIST_SECONDS = 60;

export interface InterrogationConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly promptIntervalMs: number;
  readonly patienceMs: number;
  readonly mastery: number;
  readonly speedEnabled: boolean;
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
  /** Bold bluffs: the streak-scaled gamble stance, tracked apart from the calculated one. */
  boldBluffs: number;
  boldLanded: number;
  favorsTraded: number;
  contradictions: number;
  timedOut: number;
}

export interface InterrogationState {
  readonly skin: InterrogationSkin;
  readonly config: InterrogationConfig;
  readonly context: WorldContext;
  readonly caseRef: string;
  readonly sceneLabel: string;
  readonly prompts: readonly InterrogationPrompt[];
  activePrompt: PromptState | null;
  consistency: number;
  stress: number;
  suspicion: number;
  /** Public standing carried into a press room; answers can repair or spend it. */
  reputation: number;
  /** Attention already on the story; a bad answer feeds it. */
  pressHeat: number;
  /** 0–100 trail left by traded favours; a full ledger exposes the room. */
  quidProQuo: number;
  speed: 1 | 2;
  promptTimerMs: number;
  elapsedMs: number;
  nextPromptId: number;
  stats: InterrogationStats;
  /** Streak, momentum and bold-bluff ledger for the shared risk loop. */
  risk: RiskTrack;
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
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, MIN_INTERROGATION_SECONDS, MAX_INTERROGATION_SECONDS));
  return {
    difficulty,
    intensity,
    sessionSeconds,
    promptIntervalMs: Math.round(clamp((6000 - difficulty * 1600) * pacing.prompt, 2200, 10000)),
    patienceMs: Math.round(clamp((11000 - difficulty * 3000) * pacing.patience, 4200, 18000)),
    mastery: clamp(input.mastery, 0, 20),
    speedEnabled: sessionSeconds >= INTERROGATION_ASSIST_SECONDS,
  };
}

/** World context pushes the opening heat: known face and good name cool the room, press heat warms it. */
export function initialSuspicion(context: WorldContext): number {
  const bias = (context.pressHeat - 50) * 0.2 - (context.clout - 50) * 0.08 - (context.reputation - 50) * 0.08;
  return Math.round(clamp(30 + bias, 10, 60));
}

/** Build the question pool: the room's own questions plus case-file and bill-clause material. */
export function buildPrompts(skin: InterrogationSkin, context: WorldContext): InterrogationPrompt[] {
  const pressureBias = (context.pressHeat - 50) / 400;
  const prompts: InterrogationPrompt[] = skin.prompts.map((prompt) => ({
    ...prompt,
    pressure: clamp01(prompt.pressure + pressureBias),
  }));

  if (skin.id === 'backroom_lobby') {
    context.billClauses.slice(0, 3).forEach((clause, index) => {
      prompts.push({
        id: `clause_${index}`,
        text: `Clause ${index + 3}: “${clause}”. Who asked for it?`,
        kind: 'clause',
        hasProof: index === 0,
        pressure: clamp01(0.6 + index * 0.08 + pressureBias),
        proofHint: `draft bill ${context.caseId}`,
      });
    });
  }

  const clueProofs = context.forensicClues.slice(0, skin.id === 'backroom_lobby' ? 1 : 2);
  clueProofs.forEach((clue, index) => {
    prompts.push({
      id: `case_clue_${index}`,
      text: `The file holds ${clue}. Explain that.`,
      kind: 'evidence',
      hasProof: true,
      pressure: clamp01(0.84 + pressureBias),
      proofHint: clue,
    });
  });

  if (skin.id === 'police_interview') {
    prompts.push({
      id: 'alibi_check',
      text: `You say ${context.alibi}. The file already agrees. Walk me through it.`,
      kind: 'alibi',
      hasProof: false,
      pressure: clamp01(0.38 + pressureBias),
      proofHint: 'corroborated alibi',
    });
  }

  if (skin.id === 'security_vetting') {
    prompts.push({
      id: 'counterpart_check',
      text: `${context.counterpart} wants to know who introduced you to your closest contact.`,
      kind: 'association',
      hasProof: false,
      pressure: clamp01(0.52 + pressureBias),
      proofHint: 'associations register',
    });
  }

  return prompts;
}

export function createInterrogationState(
  input: MinigameInput,
  skin: InterrogationSkin,
  rng: RandomStream,
): InterrogationState {
  const config = createInterrogationConfig(input);
  const context = readWorldContext(input);
  const caseRef = `${context.caseId} · ${context.suspectId}`;
  const sceneLabel =
    skin.id === 'backroom_lobby'
      ? `${context.constituency.toUpperCase()} · ${context.constituencyVotes >= 1000 ? `${(context.constituencyVotes / 1000).toFixed(1)}k` : context.constituencyVotes} V. · ${context.billClauses.length} CLAUSES`
      : `${humanizeId(context.city).toUpperCase()} ${context.year} · ${context.witnessIds.length} WITNESSES · ${context.forensicClues.length} CLUES`;
  const state: InterrogationState = {
    skin,
    config,
    context,
    caseRef,
    sceneLabel,
    prompts: buildPrompts(skin, context),
    activePrompt: null,
    consistency: 68,
    stress: 38,
    suspicion: initialSuspicion(context),
    reputation: context.reputation,
    pressHeat: context.pressHeat,
    quidProQuo: 0,
    speed: 1,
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
      boldBluffs: 0,
      boldLanded: 0,
      favorsTraded: 0,
      contradictions: 0,
      timedOut: 0,
    },
    risk: createRiskTrack(),
    history: [],
    status: `${skin.role} takes the seat opposite ${skin.subjectLabel}. ${context.counterpart}. ${caseRef}. The recorder is running.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };
  spawnPrompt(state, rng);
  return state;
}

export function spawnPrompt(state: InterrogationState, rng: RandomStream): PromptState {
  const prompt = rng.pick(state.prompts);
  const active: PromptState = {
    ...prompt,
    instanceId: state.nextPromptId++,
    patienceTotalMs: state.config.patienceMs,
    patienceMs: state.config.patienceMs,
  };
  state.activePrompt = active;
  state.status = `“${active.text}”`;
  state.lastOutcome = 'neutral';
  decayMomentum(state.risk, 0.01);
  return active;
}

/** Side-panel tag: case, suspect, city/year and the witness and clue counts behind the room. */
export function interrogationTagLine(state: InterrogationState): string {
  return `${state.caseRef} · ${state.context.counterpart} · ${state.sceneLabel}`;
}

/** Suspicion at or above this is close to enough; the HUD marks it. */
export const SUSPICION_DANGER = 70;
/** Consistency at or below this is close to collapse; the HUD marks it. */
export const CONSISTENCY_DANGER = 30;
/** At this trail length the ledger itself exposes the room. */
export const LEDGER_DANGER = 60;

export type SubjectTone = 'steady' | 'guarded' | 'sweating';

export interface SubjectTell {
  readonly tone: SubjectTone;
  readonly label: string;
  /** Composure, 0–100: the inverse of stress. */
  readonly composure: number;
}

/** Composure is how much of the story the subject can still hold together under pressure. */
export function subjectComposure(state: InterrogationState): number {
  return Math.round(clamp(100 - state.stress, 0, 100));
}

/** The subject's tell: the read that decides whether a bluff is worth playing. */
export function subjectTell(state: InterrogationState): SubjectTell {
  const composure = subjectComposure(state);
  if (state.stress >= 66 || state.suspicion >= 66) {
    return { tone: 'sweating', label: 'SWEATING', composure };
  }
  if (state.stress >= 42 || state.suspicion >= 45) {
    return { tone: 'guarded', label: 'GUARDED', composure };
  }
  return { tone: 'steady', label: 'STEADY', composure };
}

export type BoardLeanLabel = 'LEANING RELEASE' | 'UNDECIDED' | 'LEANING DENY';

export interface BoardLean {
  /** 0–100: how much the board is inclined to deny. */
  readonly deny: number;
  readonly label: BoardLeanLabel;
}

/**
 * A parole board reads the same three dials differently: a consistent, calm account is the release
 * plan, while suspicion and stress read as risk. The HUD shows this instead of a generic stress bar.
 */
export function boardLean(state: InterrogationState): BoardLean {
  const deny = Math.round(
    clamp(
      52 +
        (state.suspicion - 45) * 0.7 +
        (state.stress - 40) * 0.35 -
        (state.consistency - 60) * 0.5 +
        (state.quidProQuo >= LEDGER_DANGER ? 10 : 0),
      0,
      100,
    ),
  );
  return { deny, label: deny >= 66 ? 'LEANING DENY' : deny >= 38 ? 'UNDECIDED' : 'LEANING RELEASE' };
}

/** Chance a calculated bluff lands. The canvas shows this exact number, so the HUD cannot lie. */
export function calculatedBluffChance(state: InterrogationState, prompt: PromptState): number {
  const timing = clamp01(prompt.patienceMs / Math.max(1, prompt.patienceTotalMs));
  const base =
    0.12 +
    ((100 - state.stress) / 100) * 0.32 +
    (state.consistency / 100) * 0.2 +
    (state.config.mastery / 20) * 0.1 +
    (1 - state.config.difficulty) * 0.08 +
    timing * 0.05 -
    prompt.pressure * 0.18;
  return clamp01(prompt.hasProof ? base * 0.12 : base);
}

/** Chance the bold bluff lands, before the streak lift is applied. */
export function boldBluffChance(state: InterrogationState, prompt: PromptState): number {
  const leverage = state.context.clout / 100;
  const base =
    0.3 +
    leverage * 0.12 +
    (state.stress / 100) * 0.08 -
    prompt.pressure * 0.26 -
    (prompt.hasProof ? 0.26 : 0) -
    state.config.difficulty * 0.08;
  return clamp01(base);
}

export type BluffRead = 'strong' | 'even' | 'thin' | 'suicidal';

/** Plain read of a bluff chance, and whether hard proof turns it into a trap. */
export function bluffRead(chance: number, hasProof = false): BluffRead {
  if (hasProof) return 'suicidal';
  if (chance >= 0.55) return 'strong';
  if (chance >= 0.32) return 'even';
  return 'thin';
}

/** Leverage line: the proof, clauses and ledger the room can actually see. */
export function leverageTag(state: InterrogationState, prompt: PromptState | null): string {
  const parts: string[] = [];
  if (prompt?.hasProof) parts.push(`PROOF ${prompt.proofHint.toUpperCase()}`);
  else parts.push('NO PROOF');
  if (state.skin.id === 'backroom_lobby') parts.push(`${state.context.billClauses.length} CLAUSES`);
  if (state.skin.id === 'parole_board') parts.push(`BOARD ${boardLean(state).deny}%`);
  parts.push(state.quidProQuo >= LEDGER_DANGER ? 'LEDGER HOT' : 'LEDGER CLEAN');
  return parts.join(' · ');
}

export function availableStances(): readonly InterrogationStance[] {
  return ['no_comment', 'measured_truth', 'deflect', 'calculated_bluff', 'bluff', 'trade_favor'];
}

export { stanceLabel };

function shift(state: InterrogationState, key: 'consistency' | 'stress' | 'suspicion', amount: number): void {
  state[key] = clamp(state[key] + amount, 0, 100);
}

/** Press rooms carry two more dials: the public name and the heat already on the story. */
function shiftMedia(state: InterrogationState, reputation: number, pressHeat: number): void {
  state.reputation = clamp(state.reputation + reputation, 0, 100);
  state.pressHeat = clamp(state.pressHeat + pressHeat, 0, 100);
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
  shiftMedia(state, 0, 1);
  state.stats.noComment += 1;
  decayMomentum(state.risk, 0.03);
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
  shiftMedia(state, 1, -3);
  state.stats.measuredTruth += 1;
  awardStreak(state.risk, 0.9);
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
  shiftMedia(state, -1, contradiction ? 5 : 3);
  state.stats.deflections += 1;
  if (contradiction) {
    state.stats.contradictions += 1;
    breakStreak(state.risk, 1);
  } else {
    decayMomentum(state.risk, 0.03);
  }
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
  const chance = calculatedBluffChance(state, prompt);
  state.stats.bluffs += 1;
  if (rng.next() < chance) {
    shift(state, 'suspicion', -9);
    shift(state, 'consistency', 3);
    shift(state, 'stress', 9);
    shiftMedia(state, 1, -2);
    state.stats.bluffsLanded += 1;
    awardStreak(state.risk, 1.2);
    state.status = 'The bluff lands. The investigator changes tack.';
    state.lastOutcome = 'good';
    recordAnswer(state, 'calculated_bluff', prompt, false);
    return { ok: true, stance: 'calculated_bluff', message: state.status, contradiction: false };
  }
  shift(state, 'suspicion', 15);
  shift(state, 'consistency', -11);
  shift(state, 'stress', 12);
  shiftMedia(state, -3, 7);
  state.stats.bluffsCaught += 1;
  state.stats.contradictions += 1;
  breakStreak(state.risk, 1.3);
  state.status = prompt.hasProof
    ? 'The investigator produces the proof. Your bluff is caught cold.'
    : 'The bluff does not hold. The investigator circles back.';
  state.lastOutcome = 'bad';
  recordAnswer(state, 'calculated_bluff', prompt, true);
  return { ok: true, stance: 'calculated_bluff', message: state.status, contradiction: true };
}

/**
 * Call in a favour and trade a vote. Cheap on the record, expensive in the ledger: every trade
 * adds a quid-pro-quo trail, and a room holding hard proof doubles it. At 100 the trail exposes you.
 */
export function tradeFavor(state: InterrogationState): StanceOutcome {
  if (state.finished) return reject(state, 'trade_favor', 'The interview is over.');
  const prompt = state.activePrompt;
  if (!prompt) return reject(state, 'trade_favor', 'No question is live.');
  const backroom = state.skin.id === 'backroom_lobby';
  const leverage = state.context.clout / 100;
  const risk = (prompt.hasProof ? 14 : 7) * (backroom ? 1.35 : 1) * (1.2 - leverage * 0.4);
  state.quidProQuo = clamp(state.quidProQuo + risk, 0, 100);
  shift(state, 'consistency', backroom ? 3 : 1);
  shift(state, 'stress', -4);
  shift(state, 'suspicion', -(6 + leverage * 4));
  shiftMedia(state, -2, backroom ? 4 : 2);
  state.stats.favorsTraded += 1;
  if (state.quidProQuo >= 60) breakStreak(state.risk, 0.8);
  else decayMomentum(state.risk, 0.02);
  state.status = backroom
    ? 'A vote for a vote. The ledger in the room is thicker than the one on the table.'
    : 'You call in an old favour. Somebody will remember the price.';
  state.lastOutcome = state.quidProQuo > 55 ? 'bad' : 'neutral';
  recordAnswer(state, 'trade_favor', prompt, prompt.hasProof);
  if (state.quidProQuo >= 100 && !state.finished) {
    finish(state, 'exposed');
    state.status = 'The favour ledger surfaces. The room was never off the record.';
  }
  return { ok: true, stance: 'trade_favor', message: state.status, contradiction: prompt.hasProof };
}

/**
 * The bold bluff: the streak-scaled gamble. It reads as confidence, costs the ledger a little and
 * swings suspicion hard either way. Hard proof in the room and a thin account (consistency < 18)
 * shut it down, so it is never a free roll.
 */
export function boldBluff(state: InterrogationState, rng: RandomStream): StanceOutcome {
  if (state.finished) return reject(state, 'bluff', 'The interview is over.');
  const prompt = state.activePrompt;
  if (!prompt) return reject(state, 'bluff', 'No question is live.');
  if (state.consistency < 18) return reject(state, 'bluff', 'The account is too thin to bluff.');

  const roll = resolveGamble(state.risk, rng, boldBluffChance(state, prompt), { floor: 0.18, ceiling: 0.7 });
  state.stats.boldBluffs += 1;

  if (roll.win) {
    state.stats.boldLanded += 1;
    shift(state, 'suspicion', -(12 + 6 * roll.multiplier));
    shift(state, 'consistency', 4);
    shift(state, 'stress', 10);
    shiftMedia(state, 1, -1);
    state.quidProQuo = clamp(state.quidProQuo + 4, 0, 100);
    state.status = `You bluff the room and it holds. The investigator changes tack (${Math.round(roll.chance * 100)}% play).`;
    state.lastOutcome = 'good';
    recordAnswer(state, 'bluff', prompt, false);
    return { ok: true, stance: 'bluff', message: state.status, contradiction: false };
  }

  shift(state, 'suspicion', 18);
  shift(state, 'consistency', -14);
  shift(state, 'stress', 14);
  shiftMedia(state, -3, 8);
  state.quidProQuo = clamp(state.quidProQuo + 9, 0, 100);
  if (prompt.hasProof) state.stats.contradictions += 1;
  state.status = prompt.hasProof
    ? 'You swing. The proof is already on the table and the room closes around it.'
    : 'The bold answer does not survive the follow-up. The investigator circles back.';
  state.lastOutcome = 'bad';
  recordAnswer(state, 'bluff', prompt, prompt.hasProof);
  return { ok: true, stance: 'bluff', message: state.status, contradiction: prompt.hasProof };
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
    case 'bluff':
      return boldBluff(state, rng);
    case 'trade_favor':
      return tradeFavor(state);
  }
}

/** Speed and pause are host controls; this is the deterministic 1×/2× toggle for long sessions. */
export function toggleInterrogationSpeed(state: InterrogationState): StanceOutcome {
  if (!state.config.speedEnabled) return reject(state, 'measured_truth', 'Short interview: speed control locked.');
  state.speed = state.speed === 1 ? 2 : 1;
  state.status = `Interview speed ${state.speed}×.`;
  return { ok: true, stance: 'measured_truth', message: state.status, contradiction: false };
}

function timeoutPrompt(state: InterrogationState): void {
  const prompt = state.activePrompt;
  if (!prompt) return;
  state.activePrompt = null;
  state.promptTimerMs = state.config.promptIntervalMs;
  shift(state, 'suspicion', 5);
  shift(state, 'stress', 6);
  shift(state, 'consistency', -3);
  shiftMedia(state, -1, 2);
  state.stats.timedOut += 1;
  breakStreak(state.risk, 0.8);
  state.status = 'You hesitate too long. The investigator fills the silence.';
  state.lastOutcome = 'bad';
}

export function tickInterrogation(
  state: InterrogationState,
  deltaMs: number,
  rng: RandomStream,
): { finished: boolean; reason: InterrogationEnding | null } {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_INTERROGATION_STEP_MS) * state.speed;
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
  const cleanLedger = 1 - clamp01(state.quidProQuo / 100);
  const base = 0.45 * suspicion + 0.22 * consistency + 0.13 * composure + 0.1 * responseRate + 0.1 * cleanLedger;
  if (state.skin.id !== 'press_sting') return clamp01(base);
  // A press sting is not only a clean record: the name and the story's heat are part of the result.
  return clamp01(base * 0.85 + 0.08 * (state.reputation / 100) + 0.07 * (1 - state.pressHeat / 100));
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
  if (state.stats.favorsTraded > 0) incidents.push('favor_traded');
  if (state.quidProQuo >= 60) incidents.push('quid_pro_quo_risk');
  if (state.stats.contradictions > 0) incidents.push('contradiction');
  if (state.stats.timedOut > 0) incidents.push('hesitated');
  if (state.stats.measuredTruth >= 3) incidents.push('steady_account');
  for (const extra of riskIncidents(state.risk)) {
    if (!incidents.includes(extra)) incidents.push(extra);
  }
  return {
    score,
    metrics: {
      ...riskMetrics(state.risk),
      boldBluffs: state.stats.boldBluffs,
      boldLanded: state.stats.boldLanded,
      boldCaught: state.stats.boldBluffs - state.stats.boldLanded,
      consistency: round2(state.consistency),
      stress: round2(state.stress),
      suspicion: round2(state.suspicion),
      noComment: state.stats.noComment,
      measuredTruth: state.stats.measuredTruth,
      deflections: state.stats.deflections,
      bluffs: state.stats.bluffs,
      bluffsLanded: state.stats.bluffsLanded,
      bluffsCaught: state.stats.bluffsCaught,
      favorsTraded: state.stats.favorsTraded,
      quidProQuo: round2(state.quidProQuo),
      clout: state.context.clout,
      reputation: state.context.reputation,
      pressHeat: state.context.pressHeat,
      reputationNow: round2(state.reputation),
      pressHeatNow: round2(state.pressHeat),
      witnesses: state.context.witnessIds.length,
      clauses: state.context.billClauses.length,
      contradictions: state.stats.contradictions,
      timedOut: state.stats.timedOut,
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      speed: state.speed,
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
