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
} from '../types';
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
export type CourtAction = 'present' | 'cross' | 'object' | 'rebut';
export type CourtEnding = 'verdict' | 'mistrial';

export interface CourtConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly claimIntervalMs: number;
  readonly objectionWindowMs: number;
  readonly maxClaims: number;
}

export interface CourtExhibitState extends CourtExhibit {
  used: boolean;
}

export interface CourtWitnessState extends CourtWitness {
  pressure: number;
  credibilityNow: number;
  examined: number;
  broken: boolean;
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
  rebuttals: number;
  claimsLanded: number;
  claimsMissed: number;
  witnessBreaks: number;
}

export interface CourtState {
  readonly skin: CourtSkin;
  readonly config: CourtConfig;
  readonly exhibits: CourtExhibitState[];
  readonly witnesses: CourtWitnessState[];
  readonly claims: CourtClaimState[];
  activeClaim: CourtClaimState | null;
  jurySway: number;
  composure: number;
  claimTimerMs: number;
  elapsedMs: number;
  nextClaimId: number;
  selectedPanel: CourtPanel;
  selectedIndex: number;
  stats: CourtStats;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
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
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, 20, 300));
  return {
    difficulty,
    intensity,
    sessionSeconds,
    claimIntervalMs: Math.round(clamp((8200 - difficulty * 2400) * pacing.claim, 2800, 14000)),
    objectionWindowMs: Math.round(clamp((2800 - difficulty * 700) * pacing.window, 900, 4200)),
    maxClaims: Math.min(MAX_CLAIMS, Math.max(3, Math.round(sessionSeconds / 12))),
  };
}

function makeWitness(witness: CourtWitness): CourtWitnessState {
  return { ...witness, pressure: 0, credibilityNow: witness.credibility, examined: 0, broken: false };
}

export function createCourtState(input: MinigameInput, skin: CourtSkin, rng: RandomStream): CourtState {
  const config = createCourtConfig(input);
  const state: CourtState = {
    skin,
    config,
    exhibits: skin.exhibits.map((exhibit) => ({ ...exhibit, used: false })),
    witnesses: skin.witnesses.map(makeWitness),
    claims: [],
    activeClaim: null,
    jurySway: 50,
    composure: 100,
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
      rebuttals: 0,
      claimsLanded: 0,
      claimsMissed: 0,
      witnessBreaks: 0,
    },
    status: `${skin.role} rises. ${skin.caseLabel} is called.`,
    lastOutcome: 'neutral',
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

export function availableCourtActions(): readonly CourtAction[] {
  return ['present', 'cross', 'object', 'rebut'];
}

export function courtActionLabel(action: CourtAction): string {
  return action === 'present' ? 'PRESENT EXHIBIT' : action === 'cross' ? 'CROSS-EXAMINE' : action === 'object' ? 'OBJECT' : 'REBUT';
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
  state.jurySway = clamp(state.jurySway + amount, 0, 100);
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
  const move = (quality - 0.32) * 18;
  shiftSway(state, move);
  state.status = `${exhibit.label} entered. ${quality > 0.55 ? 'The jury leans in.' : 'The judge looks unimpressed.'}`;
  state.lastOutcome = move >= 0 ? 'good' : 'bad';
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
    state.status = `${witness.name} concedes the timeline under pressure.`;
    state.lastOutcome = 'good';
    return { ok: true, action: 'cross', message: state.status };
  }
  if (witness.pressure > 100) {
    witness.credibilityNow = Math.max(0, witness.credibilityNow - 8);
    shiftSway(state, -6);
    shiftComposure(state, -6);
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
  const early = claim.windowMs / Math.max(1, claim.windowTotalMs);
  if (!claim.objectionable) {
    state.stats.overruled += 1;
    shiftSway(state, -4);
    shiftComposure(state, -4);
    claim.resolved = true;
    state.activeClaim = null;
    state.status = 'Objection overruled. That point was not objectionable.';
    state.lastOutcome = 'bad';
    return { ok: true, action: 'object', message: state.status };
  }
  state.stats.sustained += 1;
  shiftSway(state, 4 + early * 4);
  claim.resolved = true;
  state.activeClaim = null;
  state.status = 'Objection sustained. The point is struck from the record.';
  state.lastOutcome = 'good';
  return { ok: true, action: 'object', message: state.status };
}

/** Rebut a live claim: softer than an objection, but usable outside the window. */
export function rebutClaim(state: CourtState): CourtActionOutcome {
  if (state.finished) return reject(state, 'rebut', 'The court has risen.');
  state.stats.rebuttals += 1;
  shiftComposure(state, -6);
  const claim = state.activeClaim;
  if (!claim || claim.resolved) {
    shiftSway(state, 1);
    state.status = 'You make a short rebuttal to the room.';
    state.lastOutcome = 'neutral';
    return { ok: true, action: 'rebut', message: state.status };
  }
  shiftSway(state, claim.impact * 0.45);
  claim.resolved = true;
  state.activeClaim = null;
  state.status = `Rebuttal lands: ${claim.text}`;
  state.lastOutcome = claim.impact > 0 ? 'good' : 'neutral';
  return { ok: true, action: 'rebut', message: state.status };
}

export function executeCourtAction(state: CourtState, action: CourtAction): CourtActionOutcome {
  switch (action) {
    case 'present':
      return presentExhibit(state);
    case 'cross':
      return crossWitness(state);
    case 'object':
      return objectToClaim(state);
    case 'rebut':
      return rebutClaim(state);
  }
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

function finish(state: CourtState, reason: CourtEnding): void {
  state.finished = true;
  state.reason = reason;
  if (reason === 'mistrial') {
    state.status = 'Mistrial. The room is lost.';
    state.lastOutcome = 'bad';
  } else {
    state.status = state.jurySway >= 55 ? `Verdict: ${state.skin.winVerdict}.` : `Verdict: ${state.skin.lossVerdict}.`;
  }
}

/** Advance the claim clock; claims land if the objection window is allowed to close. */
export function tickCourt(state: CourtState, deltaMs: number, rng: RandomStream): { finished: boolean; reason: CourtEnding | null } {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_COURT_STEP_MS);
  if (step <= 0) return { finished: false, reason: null };
  state.elapsedMs += step;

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
  const answered = clamp01((state.stats.sustained + state.stats.rebuttals * 0.5) / totalClaims);
  const exhibitUse = clamp01(state.stats.presented / Math.max(1, state.exhibits.length));
  return clamp01(0.55 * sway + 0.2 * composure + 0.15 * answered + 0.1 * exhibitUse);
}

export interface CourtSummary {
  score: number;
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

  return {
    score,
    metrics: {
      jurySway: round2(state.jurySway),
      composure: round2(state.composure),
      presented: state.stats.presented,
      crossExams: state.stats.crossExams,
      objections: state.stats.objections,
      sustained: state.stats.sustained,
      overruled: state.stats.overruled,
      rebuttals: state.stats.rebuttals,
      claimsLanded: state.stats.claimsLanded,
      claimsMissed: state.stats.claimsMissed,
      witnessBreaks: state.stats.witnessBreaks,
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
