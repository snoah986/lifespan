/**
 * Courtroom Trial — pure seeded case simulation.
 *
 * The player presents exhibits, cross-examines witnesses and reacts to opposing claims inside an
 * objection window. The room never touches the DOM; the host feeds frames and normalised actions.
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
  type MinigameVerdict,
} from '../types';
import { readWorldContext, type WorldContext } from '../shared/worldContext';
import {
  awardStreak,
  breakStreak,
  createRiskTrack,
  decayMomentum,
  momentumMultiplier,
  resolveGamble,
  riskIncidents,
  riskMetrics,
  type RiskTrack,
} from '../shared/risk';
import {
  resolveCourtSkin,
  type CourtClaimTemplate,
  type CourtExhibit,
  type CourtSkin,
  type CourtWitness,
} from './skins';

export const COURTROOM_TRIAL_ID = 'courtroom_trial';
export const MAX_COURT_STEP_MS = 120;
const EPSILON = 1e-9;
const MAX_CLAIMS = 8;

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

export type CourtPanel = 'exhibits' | 'witnesses';
export type CourtAction = 'present' | 'cross' | 'object' | 'plea' | 'swing';
export type CourtEnding = 'verdict' | 'mistrial' | 'plea';

export interface CourtConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly claimIntervalMs: number;
  readonly objectionWindowMs: number;
  readonly maxClaims: number;
  readonly speedEnabled: boolean;
}

export interface CourtCaseFile {
  readonly caseId: string;
  readonly suspectId: string;
  readonly witnessIds: readonly string[];
  readonly forensicClues: readonly string[];
  evidenceStrength: number;
}

export interface CourtExhibitState extends CourtExhibit {
  used: boolean;
}

export interface CourtWitnessState extends CourtWitness {
  pressure: number;
  credibilityNow: number;
  examined: number;
  broken: boolean;
  /** Line of testimony currently under examination. */
  currentLine: number;
  /** Deterministic testimony lines for this witness. */
  lines: string[];
  /** Exhibit id that contradicts each line, or null. */
  contradictions: (string | null)[];
}

export interface CourtClaimState {
  readonly id: number;
  readonly text: string;
  readonly impact: number;
  readonly objectionable: boolean;
  readonly kind: string;
  readonly windowTotalMs: number;
  windowMs: number;
  resolved: boolean;
}

export interface CourtStats {
  presented: number;
  crossExams: number;
  objections: number;
  sustained: number;
  overruled: number;
  pleas: number;
  claimsLanded: number;
  claimsMissed: number;
  witnessBreaks: number;
  swings: number;
  swingsLanded: number;
  /** Objections made inside the gold band of the window. */
  goldObjections: number;
  /** Exhibits tied to a witness already slipping. */
  tellPunished: number;
  /** Appeal exhibits that qualify as fresh grounds for the conviction review. */
  freshGrounds: number;
}

export interface CourtState {
  readonly skin: CourtSkin;
  readonly config: CourtConfig;
  readonly context: WorldContext;
  readonly caseFile: CourtCaseFile;
  caseLabel: string;
  readonly exhibits: CourtExhibitState[];
  readonly witnesses: CourtWitnessState[];
  readonly claims: CourtClaimState[];
  activeClaim: CourtClaimState | null;
  jurySway: number;
  /** Signed sway change from the last action, for the momentum readout. */
  lastSwayDelta: number;
  composure: number;
  speed: 1 | 2;
  claimTimerMs: number;
  elapsedMs: number;
  nextClaimId: number;
  selectedPanel: CourtPanel;
  selectedIndex: number;
  stats: CourtStats;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  pleaEntered: boolean;
  verdict: MinigameVerdict | null;
  sentenceMultiplier: number;
  payoutMultiplier: number;
  reputationDelta: number;
  /** Streak/momentum state behind the SWING gamble. */
  risk: RiskTrack;
  finished: boolean;
  reason: CourtEnding | null;
}

export interface CourtQuote {
  readonly claim: CourtClaimState | null;
  readonly windowPct: number;
}

const PACING: Readonly<Record<Intensity, { claim: number; window: number; pressure: number }>> = {
  minimal: { claim: 1.15, window: 1.2, pressure: 0.85 },
  standard: { claim: 1, window: 1, pressure: 1 },
  intense: { claim: 0.78, window: 0.82, pressure: 1.18 },
};

export function createCourtConfig(input: MinigameInput): CourtConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = PACING[intensity];
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, 30, 150));
  return {
    difficulty,
    intensity,
    sessionSeconds,
    claimIntervalMs: Math.round(clamp((8200 - difficulty * 2400) * pacing.claim, 2800, 14000)),
    objectionWindowMs: Math.round(clamp((2800 - difficulty * 700) * pacing.window, 900, 4200)),
    maxClaims: Math.min(MAX_CLAIMS, Math.max(3, Math.round(sessionSeconds / 12))),
    speedEnabled: sessionSeconds >= 60,
  };
}

function witnessLines(witness: CourtWitness, exhibits: readonly CourtExhibit[]): { lines: string[]; contradictions: (string | null)[] } {
  const lines: string[] = [
    `${witness.name} says they were in the room when the event happened.`,
    `${witness.name} says the times in the file are accurate.`,
    `${witness.name} says they never saw the exhibit in question.`,
    `${witness.name} says nothing in their account has changed.`,
  ];
  const contradictions: (string | null)[] = [null, exhibits[0]?.id ?? null, exhibits[1]?.id ?? null, null];
  return { lines, contradictions };
}

function makeWitness(witness: CourtWitness, exhibits: readonly CourtExhibit[]): CourtWitnessState {
  const generated = witnessLines(witness, exhibits);
  return {
    ...witness,
    pressure: 0,
    credibilityNow: witness.credibility,
    examined: 0,
    broken: false,
    currentLine: 0,
    lines: generated.lines,
    contradictions: generated.contradictions,
  };
}

export function createCourtState(input: MinigameInput, skin: CourtSkin, rng: RandomStream): CourtState {
  const config = createCourtConfig(input);
  const context = readWorldContext(input);
  const caseLabel =
    typeof context.raw.caseLabel === 'string' && context.raw.caseLabel.trim().length > 0
      ? context.raw.caseLabel.trim()
      : `${context.caseId} · ${context.suspectId}`;
  const contextExhibits = context.forensicClues
    .slice(0, Math.max(0, 6 - skin.exhibits.length))
    .map((clue, index) => ({
      id: `case_clue_${index}`,
      label: clue,
      detail: `Drawn from case file ${context.caseId}.`,
      strength: 0.58 + index * 0.05,
      relevance: 0.78,
      kind: 'case_file',
    }));
  const state: CourtState = {
    skin,
    config,
    context,
    caseFile: {
      caseId: context.caseId,
      suspectId: context.suspectId,
      witnessIds: context.witnessIds,
      forensicClues: context.forensicClues,
      evidenceStrength: 0,
    },
    caseLabel,
    exhibits: [...skin.exhibits, ...contextExhibits].map((exhibit) => ({ ...exhibit, used: false })),
    witnesses: skin.witnesses.map((witness) => makeWitness(witness, skin.exhibits)),
    claims: [],
    activeClaim: null,
    jurySway: 50,
    lastSwayDelta: 0,
    composure: 100,
    speed: 1,
    claimTimerMs: config.claimIntervalMs * 0.45,
    elapsedMs: 0,
    nextClaimId: 1,
    selectedPanel: 'exhibits',
    selectedIndex: 0,
    stats: {
      presented: 0,
      crossExams: 0,
      objections: 0,
      sustained: 0,
      overruled: 0,
      pleas: 0,
      claimsLanded: 0,
      claimsMissed: 0,
      witnessBreaks: 0,
      swings: 0,
      swingsLanded: 0,
      goldObjections: 0,
      tellPunished: 0,
      freshGrounds: 0,
    },
    status: `${skin.role} rises. ${caseLabel} is called.`,
    lastOutcome: 'neutral',
    pleaEntered: false,
    verdict: null,
    sentenceMultiplier: 1,
    payoutMultiplier: 1,
    reputationDelta: 0,
    risk: createRiskTrack(),
    finished: false,
    reason: null,
  };
  spawnClaim(state, rng);
  return state;
}

export function selectedExhibit(state: CourtState): CourtExhibitState {
  const index = clamp(state.selectedIndex, 0, state.exhibits.length - 1);
  return state.exhibits[index] ?? state.exhibits[0]!;
}

export function selectedWitness(state: CourtState): CourtWitnessState {
  const index = clamp(state.selectedIndex, 0, state.witnesses.length - 1);
  return state.witnesses[index] ?? state.witnesses[0]!;
}

export function currentSelection(state: CourtState): CourtExhibitState | CourtWitnessState {
  return state.selectedPanel === 'exhibits' ? selectedExhibit(state) : selectedWitness(state);
}

export function currentWitnessLine(state: CourtState): string {
  const witness = selectedWitness(state);
  return witness.lines[witness.currentLine] ?? '';
}

export function advanceWitnessLine(state: CourtState, delta: number): void {
  if (state.finished) return;
  const witness = selectedWitness(state);
  witness.currentLine = clamp(witness.currentLine + (delta > 0 ? 1 : -1), 0, Math.max(0, witness.lines.length - 1));
  state.status = `Witness: ${currentWitnessLine(state)}`;
  state.lastOutcome = 'neutral';
}

export function askMore(state: CourtState): CourtActionOutcome {
  if (state.finished) return reject(state, 'cross', 'The court has risen.');
  const witness = selectedWitness(state);
  if (witness.currentLine < witness.lines.length - 1) {
    witness.currentLine += 1;
    state.status = `Witness adds: ${currentWitnessLine(state)}`;
    state.lastOutcome = 'neutral';
    return { ok: true, action: 'cross', message: state.status };
  }
  state.status = 'The witness has nothing further to add.';
  state.lastOutcome = 'neutral';
  return { ok: true, action: 'cross', message: state.status };
}

/** Header tag: the case label plus the witness and clue count behind it. */
export function courtTagLine(state: CourtState): string {
  return `${state.caseLabel} · WIT ${state.caseFile.witnessIds.length} · CLUE ${state.caseFile.forensicClues.length}`;
}

export type WitnessTellState = 'none' | 'slipping' | 'cracked';

export interface WitnessTell {
  readonly state: WitnessTellState;
  /** Pressure as a share of the witness resistance, clamped to 0–1. */
  readonly ratio: number;
  readonly label: string;
}

/**
 * A witness starts to slip at 60% of their resistance. That is the window where a matching exhibit
 * reads as a contradiction instead of a document, so the HUD must say so before the player uses it.
 */
export function witnessTell(witness: CourtWitnessState): WitnessTell {
  const ratio = clamp01(witness.pressure / Math.max(1, witness.resistance));
  if (witness.broken) return { state: 'cracked', ratio, label: 'CONCEDED' };
  if (ratio >= 0.6) return { state: 'slipping', ratio, label: 'SLIPPING — PRESENT NOW' };
  return { state: 'none', ratio, label: 'STEADY' };
}

export type ObjectionBand = 'gold' | 'clean' | 'late' | 'closed';

/** The objection window is banded: gold is the first third, and it is worth the most. */
export function objectionBand(claim: CourtClaimState | null): ObjectionBand {
  if (!claim || claim.resolved || claim.windowMs <= 0) return 'closed';
  const fraction = clamp01(claim.windowMs / Math.max(1, claim.windowTotalMs));
  if (fraction >= 0.62) return 'gold';
  if (fraction >= 0.3) return 'clean';
  return 'late';
}

export function objectionSway(band: ObjectionBand): number {
  return band === 'gold' ? 9 : band === 'clean' ? 6 : band === 'late' ? 3 : 0;
}

export function availableCourtActions(state?: CourtState): readonly CourtAction[] {
  // The swing only makes sense while opposing counsel has a live point.
  if (state && state.activeClaim && !state.activeClaim.resolved && !state.finished) {
    return ['present', 'cross', 'object', 'plea'];
  }
  return ['present', 'cross', 'object', 'plea'];
}

export function courtActionLabel(action: CourtAction): string {
  return action === 'present'
    ? 'PRESENT EXHIBIT'
    : action === 'cross'
      ? 'CROSS-EXAMINE'
      : action === 'object'
        ? 'OBJECT'
        : action === 'swing'
          ? 'SWING JURY'
          : 'PLEA / SETTLEMENT';
}

/** Spawn the next opposing point; it becomes the live objection window. */
export function spawnClaim(state: CourtState, rng: RandomStream): CourtClaimState {
  const template: CourtClaimTemplate = rng.pick(state.skin.claims);
  const claim: CourtClaimState = {
    id: state.nextClaimId++,
    text: template.text,
    impact: template.impact,
    objectionable: template.objectionable,
    kind: template.kind,
    windowTotalMs: state.config.objectionWindowMs,
    windowMs: state.config.objectionWindowMs,
    resolved: false,
  };
  state.activeClaim = claim;
  state.claims.push(claim);
  if (state.claims.length > MAX_CLAIMS) state.claims.shift();
  state.status = `Opposing counsel: ${claim.text}`;
  state.lastOutcome = 'neutral';
  return claim;
}

function shiftSway(state: CourtState, amount: number): void {
  const next = clamp(state.jurySway + amount, 0, 100);
  state.lastSwayDelta = Math.round((next - state.jurySway) * 10) / 10;
  state.jurySway = next;
}

function shiftComposure(state: CourtState, amount: number): void {
  state.composure = clamp(state.composure + amount, 0, 100);
}

export interface CourtActionOutcome {
  readonly ok: boolean;
  readonly action: CourtAction;
  readonly message: string;
}

function reject(state: CourtState, action: CourtAction, message: string): CourtActionOutcome {
  state.status = message;
  state.lastOutcome = 'bad';
  return { ok: false, action, message };
}

/** Relevance at or above this counts as fresh grounds on an appeal. */
export const FRESH_GROUND_RELEVANCE = 0.8;

/** Present the selected exhibit: strength × relevance moves the jury, weak documents can hurt. */
export function presentExhibit(state: CourtState): CourtActionOutcome {
  if (state.finished) return reject(state, 'present', 'The court has risen.');
  const exhibit = selectedExhibit(state);
  if (exhibit.used) {
    return reject(state, 'present', `${exhibit.label} is already in evidence.`);
  }
  exhibit.used = true;
  state.stats.presented += 1;
  const quality = exhibit.strength * exhibit.relevance;
  // A witness who is already slipping gives the document a contradiction to land on.
  const witness = selectedWitness(state);
  const tell = witnessTell(witness);
  const synergy = tell.state === 'slipping' ? 4 : tell.state === 'cracked' ? 2 : 0;
  if (tell.state === 'slipping') state.stats.tellPunished += 1;
  const contradiction = witness.contradictions[witness.currentLine] === exhibit.id;
  if (contradiction) state.stats.tellPunished += 1;
  // An appeal turns a highly relevant document into a fresh ground for the conviction review.
  const fresh = state.skin.id === 'prison_appeal' && exhibit.relevance >= FRESH_GROUND_RELEVANCE;
  if (fresh) state.stats.freshGrounds += 1;
  const move = (quality - 0.32) * 18 + synergy + (fresh ? 2 : 0) + (contradiction ? 7 : 0);
  shiftSway(state, move);
  state.caseFile.evidenceStrength = clamp(state.caseFile.evidenceStrength + quality * 22 + synergy * 2, 0, 100);
  state.status = synergy > 0
    ? `${exhibit.label} entered against ${witness.name}, who is already slipping.`
    : fresh
      ? `${exhibit.label} entered as fresh grounds. The bench takes note.`
      : `${exhibit.label} entered. ${quality > 0.55 ? 'The jury leans in.' : 'The judge looks unimpressed.'}`;
  state.lastOutcome = move >= 0 ? 'good' : 'bad';
  if (quality > 0.55) awardStreak(state.risk, 0.9);
  else if (move < 0) breakStreak(state.risk, 0.7);
  return { ok: true, action: 'present', message: state.status };
}

/** Cross-examine the selected witness: pressure builds until a concession or badgering. */
export function crossWitness(state: CourtState): CourtActionOutcome {
  if (state.finished) return reject(state, 'cross', 'The court has risen.');
  const witness = selectedWitness(state);
  if (witness.broken) return reject(state, 'cross', `${witness.name} has already conceded the point.`);
  const pressure = (10 + state.config.difficulty * 8) * PACING[state.config.intensity].pressure;
  witness.pressure = clamp(witness.pressure + pressure, 0, 120);
  witness.examined += 1;
  state.stats.crossExams += 1;

  if (witness.pressure >= witness.resistance && !witness.broken) {
    witness.broken = true;
    witness.credibilityNow = Math.max(0, witness.credibilityNow - 18);
    shiftSway(state, 9);
    state.stats.witnessBreaks += 1;
    awardStreak(state.risk, 1);
    state.status = `${witness.name} concedes the timeline under pressure.`;
    state.lastOutcome = 'good';
    return { ok: true, action: 'cross', message: state.status };
  }
  if (witness.pressure > 100) {
    witness.credibilityNow = Math.max(0, witness.credibilityNow - 8);
    shiftSway(state, -6);
    shiftComposure(state, -6);
    breakStreak(state.risk, 0.9);
    state.status = `Badgering: ${witness.name} holds firm and the judge warns you.`;
    state.lastOutcome = 'bad';
    return { ok: true, action: 'cross', message: state.status };
  }
  witness.credibilityNow = Math.max(0, witness.credibilityNow - 3);
  shiftSway(state, 1.5);
  state.status = `${witness.name} is pressed; credibility now ${Math.round(witness.credibilityNow)}.`;
  state.lastOutcome = 'neutral';
  return { ok: true, action: 'cross', message: state.status };
}

/** Object inside the live window. A bad objection costs credibility. */
export function objectToClaim(state: CourtState): CourtActionOutcome {
  if (state.finished) return reject(state, 'object', 'The court has risen.');
  const claim = state.activeClaim;
  if (!claim || claim.resolved) return reject(state, 'object', 'There is nothing to object to.');
  if (claim.windowMs <= 0) return reject(state, 'object', 'The window has closed — the point stands.');
  state.stats.objections += 1;
  const band = objectionBand(claim);
  if (!claim.objectionable) {
    state.stats.overruled += 1;
    shiftSway(state, -4);
    shiftComposure(state, -4);
    breakStreak(state.risk, 0.8);
    claim.resolved = true;
    state.activeClaim = null;
    state.status = 'Objection overruled. That point was not objectionable.';
    state.lastOutcome = 'bad';
    return { ok: true, action: 'object', message: state.status };
  }
  state.stats.sustained += 1;
  if (band === 'gold') state.stats.goldObjections += 1;
  shiftSway(state, objectionSway(band));
  awardStreak(state.risk, 0.7);
  claim.resolved = true;
  state.activeClaim = null;
  state.status = band === 'gold'
    ? 'Objection sustained before the point lands. The jury heard it struck.'
    : 'Objection sustained. The point is struck from the record.';
  state.lastOutcome = 'good';
  return { ok: true, action: 'object', message: state.status };
}

/** Odds of the rhetorical swing: strong evidence helps, difficulty and a weak point cool it. */
export function swingChance(state: CourtState): number {
  const evidence = clamp01(state.caseFile.evidenceStrength / 100);
  const claim = state.activeClaim;
  const pressure = claim ? clamp01(Math.abs(claim.impact) / 12) : 0.4;
  return clamp(0.32 + evidence * 0.26 - state.config.difficulty * 0.1 + pressure * 0.08, 0.22, 0.74);
}

/** Deterministic rng-free roll for headless callers that do not pass a stream. */
function swingWithoutRng(state: CourtState, chance: number): { win: boolean; multiplier: number } {
  const seed = ((state.elapsedMs + state.risk.streak * 977 + state.risk.gambles * 313) * 9301) % 233280;
  const roll = seed / 233280;
  state.risk.gambles += 1;
  if (roll < chance) {
    state.risk.gambleWins += 1;
    awardStreak(state.risk, 1.4);
    return { win: true, multiplier: momentumMultiplier(state.risk) };
  }
  state.risk.gambleLosses += 1;
  breakStreak(state.risk, 1.5);
  return { win: false, multiplier: 1 };
}

/**
 * SWING THE JURY: a high-stakes rhetorical play on the live point. A win strikes the point
 * and swings the room hard, scaled by streak momentum; a loss is sustained against you and
 * costs composure and credibility.
 */
export function swingJury(state: CourtState, rng?: RandomStream): CourtActionOutcome {
  if (state.finished) return reject(state, 'swing', 'The court has risen.');
  const claim = state.activeClaim;
  if (!claim || claim.resolved) return reject(state, 'swing', 'There is no live point to swing at.');
  if (claim.windowMs <= 0) return reject(state, 'swing', 'The window has closed — the point stands.');
  state.stats.swings += 1;
  const chance = swingChance(state);
  const outcome = rng ? resolveGamble(state.risk, rng, chance) : swingWithoutRng(state, chance);
  claim.resolved = true;
  state.activeClaim = null;
  if (outcome.win) {
    state.stats.swingsLanded += 1;
    const evidence = clamp01(state.caseFile.evidenceStrength / 100);
    const gain = round2((7 + evidence * 9) * outcome.multiplier);
    shiftSway(state, gain);
    shiftComposure(state, 3);
    state.caseFile.evidenceStrength = clamp(state.caseFile.evidenceStrength + 4, 0, 100);
    state.status = `The swing lands: +${gain} jury sway.`;
    state.lastOutcome = 'good';
  } else {
    shiftSway(state, -7);
    shiftComposure(state, -9);
    state.status = 'Sustained — the swing falls flat. Credibility dented.';
    state.lastOutcome = 'bad';
  }
  return { ok: true, action: 'swing', message: state.status };
}

/** Accept a plea or settlement: end the case and lock the verdict economics. */
export function enterPlea(state: CourtState): CourtActionOutcome {
  if (state.finished) return reject(state, 'plea', 'The court has risen.');
  state.stats.pleas += 1;
  state.pleaEntered = true;
  state.verdict = state.jurySway >= 50 ? state.skin.verdictWin : state.skin.verdictLoss;
  finish(state, 'plea');
  return { ok: true, action: 'plea', message: state.status };
}

export function executeCourtAction(
  state: CourtState,
  action: CourtAction,
  rng?: RandomStream,
): CourtActionOutcome {
  switch (action) {
    case 'present':
      return presentExhibit(state);
    case 'cross':
      return crossWitness(state);
    case 'object':
      return objectToClaim(state);
    case 'swing':
      return swingJury(state, rng);
    case 'plea':
      return enterPlea(state);
  }
}

/** Long hearings can run at 2×; routine sessions keep the control locked. */
export function toggleCourtSpeed(state: CourtState): CourtActionOutcome {
  if (!state.config.speedEnabled) return reject(state, 'plea', 'Short hearing: speed control locked.');
  state.speed = state.speed === 1 ? 2 : 1;
  state.status = `Hearing speed ${state.speed}×.`;
  return { ok: true, action: 'plea', message: state.status };
}

export function selectPanel(state: CourtState, panel: CourtPanel): void {
  state.selectedPanel = panel;
  state.selectedIndex = 0;
}

export function selectCourtItem(state: CourtState, delta: number): number {
  const length = state.selectedPanel === 'exhibits' ? state.exhibits.length : state.witnesses.length;
  state.selectedIndex = (state.selectedIndex + delta + length * 4) % length;
  return state.selectedIndex;
}

function applyClaim(state: CourtState, claim: CourtClaimState, missed: boolean): void {
  shiftSway(state, claim.impact);
  state.stats.claimsLanded += 1;
  if (missed) state.stats.claimsMissed += 1;
  claim.resolved = true;
  state.activeClaim = null;
  state.status = `${missed ? 'The point lands unanswered' : 'The point lands'}: ${claim.text}`;
  state.lastOutcome = 'bad';
}

function applyVerdictEconomics(state: CourtState): void {
  const score = courtScore(state);
  const verdict = state.verdict ?? state.skin.verdictLoss;
  switch (verdict) {
    case 'convicted':
      state.sentenceMultiplier = clamp(1.05 + (1 - score) * 0.4, 0, 5);
      break;
    case 'denied':
      state.sentenceMultiplier = clamp(1.0 + (1 - score) * 0.3, 0, 5);
      break;
    case 'settled':
      state.sentenceMultiplier = 0.55;
      break;
    case 'paroled':
      state.sentenceMultiplier = 0.25;
      break;
    case 'acquitted':
      state.sentenceMultiplier = 0;
      break;
  }
  const payoutBase: Record<MinigameVerdict, number> = {
    acquitted: 1,
    settled: 1.1,
    paroled: 0.75,
    convicted: 0.4,
    denied: 0.2,
  };
  state.payoutMultiplier = clamp(payoutBase[verdict] + score * 0.15, 0, 1.5);
  const favourable = verdict === 'acquitted' || verdict === 'settled' || verdict === 'paroled';
  state.reputationDelta = clamp((favourable ? score : score - 1) * 0.6, -1, 1);
}

function finish(state: CourtState, reason: CourtEnding): void {
  state.finished = true;
  state.reason = reason;
  if (reason === 'mistrial') {
    state.verdict = state.skin.verdictLoss;
    state.status = 'Mistrial. The room is lost.';
    state.lastOutcome = 'bad';
    breakStreak(state.risk, 2);
  } else {
    if (!state.verdict) {
      const won = state.jurySway >= 55;
      state.verdict = won ? state.skin.verdictWin : state.skin.verdictLoss;
    }
    state.status = `Verdict: ${state.verdict}.`;
  }
  applyVerdictEconomics(state);
}

/** Advance the claim clock; claims land if the objection window is allowed to close. */
export function tickCourt(state: CourtState, deltaMs: number, rng: RandomStream): { finished: boolean; reason: CourtEnding | null } {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_COURT_STEP_MS) * state.speed;
  if (step <= 0) return { finished: false, reason: null };
  state.elapsedMs += step;
  decayMomentum(state.risk, 0.004 * (step / MAX_COURT_STEP_MS));

  if (state.activeClaim) {
    state.activeClaim.windowMs = Math.max(0, state.activeClaim.windowMs - step);
    if (state.activeClaim.windowMs <= 0) applyClaim(state, state.activeClaim, true);
  } else {
    state.claimTimerMs -= step;
    if (state.claimTimerMs <= 0 && state.stats.claimsLanded + state.stats.sustained < state.config.maxClaims) {
      spawnClaim(state, rng);
      state.claimTimerMs = state.config.claimIntervalMs * (0.8 + rng.next() * 0.45);
    }
  }

  if (state.jurySway <= 0 || state.composure <= 0) {
    finish(state, 'mistrial');
    return { finished: true, reason: 'mistrial' };
  }
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    finish(state, 'verdict');
    return { finished: true, reason: 'verdict' };
  }
  return { finished: false, reason: null };
}

export function courtScore(state: CourtState): number {
  const sway = clamp01(state.jurySway / 100);
  const composure = clamp01(state.composure / 100);
  const totalClaims = Math.max(1, state.stats.claimsLanded + state.stats.sustained);
  const answered = clamp01((state.stats.sustained + state.stats.pleas * 0.5) / totalClaims);
  const exhibitUse = clamp01(state.stats.presented / Math.max(1, state.exhibits.length));
  const evidence = clamp01(state.caseFile.evidenceStrength / 100);
  return clamp01(0.45 * sway + 0.18 * composure + 0.15 * answered + 0.1 * exhibitUse + 0.12 * evidence);
}

export interface CourtSummary {
  score: number;
  verdict: MinigameVerdict;
  sentenceMultiplier: number;
  payoutMultiplier: number;
  reputationDelta: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeCourt(state: CourtState): CourtSummary {
  const score = round3(courtScore(state));
  const incidents: string[] = [];
  if (state.reason === 'mistrial' && !incidents.includes('mistrial')) incidents.push('mistrial');
  if (state.reason === 'verdict') incidents.push(state.jurySway >= 55 ? 'verdict_won' : 'verdict_lost');
  if (state.stats.witnessBreaks > 0) incidents.push('witness_broken');
  if (state.stats.sustained > 0) incidents.push('objection_sustained');
  if (state.stats.overruled > 0) incidents.push('objection_overruled');
  if (state.stats.claimsMissed > 0) incidents.push('claim_landed');
  if (state.stats.presented > 0) incidents.push('exhibit_used');
  if (state.pleaEntered && !incidents.includes('plea_entered')) incidents.push('plea_entered');
  for (const tag of riskIncidents(state.risk)) {
    if (!incidents.includes(tag)) incidents.push(tag);
  }
  const verdict = state.verdict ?? state.skin.verdictLoss;
  const verdictCode: Record<MinigameVerdict, number> = {
    acquitted: 1,
    convicted: 2,
    settled: 3,
    paroled: 4,
    denied: 5,
  };

  return {
    score,
    verdict,
    sentenceMultiplier: round2(state.sentenceMultiplier),
    payoutMultiplier: round2(state.payoutMultiplier),
    reputationDelta: round2(state.reputationDelta),
    metrics: {
      jurySway: round2(state.jurySway),
      composure: round2(state.composure),
      presented: state.stats.presented,
      freshGrounds: state.stats.freshGrounds,
      crossExams: state.stats.crossExams,
      objections: state.stats.objections,
      sustained: state.stats.sustained,
      overruled: state.stats.overruled,
      pleas: state.stats.pleas,
      verdictCode: verdictCode[verdict],
      sentenceMultiplier: round2(state.sentenceMultiplier),
      payoutMultiplier: round2(state.payoutMultiplier),
      reputationDelta: round2(state.reputationDelta),
      claimsLanded: state.stats.claimsLanded,
      claimsMissed: state.stats.claimsMissed,
      witnessBreaks: state.stats.witnessBreaks,
      goldObjections: state.stats.goldObjections,
      tellPunished: state.stats.tellPunished,
      lastSwayDelta: round2(state.lastSwayDelta),
      swings: state.stats.swings,
      swingsLanded: state.stats.swingsLanded,
      ...riskMetrics(state.risk),
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      won: state.reason === 'verdict' && state.jurySway >= 55 ? 1 : 0,
    },
    incidents,
    masteryGain: round3(clamp01(0.1 + 0.25 * score)),
  };
}

export function buildCourtResult(
  state: CourtState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeCourt(state);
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
    verdict: summary.verdict,
    sentenceMultiplier: summary.sentenceMultiplier,
    payoutMultiplier: summary.payoutMultiplier,
    reputationDelta: summary.reputationDelta,
    metrics: summary.metrics,
    incidents: summary.incidents,
  });
}

/** Resolve a skin and create a playable state in one call. */
export function createSessionState(
  input: MinigameInput,
  rng: RandomStream,
): { skin: CourtSkin; state: CourtState } {
  const skin = resolveCourtSkin(input);
  return { skin, state: createCourtState(input, skin, rng) };
}
