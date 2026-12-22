/**
 * Source Verification — pure verification desk simulation.
 *
 * Each claim shows three exhibits. In the source step the player chooses the exhibit that settles
 * the claim, or "No source". In the verdict step the player files Verified, False or Unverifiable.
 * Picking a verdict without a decisive record is an overclaim and scores nothing; a cautious
 * "Unverifiable" when a record does settle the matter earns only a small credit. Nothing here
 * touches the DOM or a clock.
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
import {
  CLAIM_BANK,
  FINDING_VERDICTS,
  findClaimTemplate,
  type ClaimTemplate,
  type FindingVerdict,
  type VerificationClaim,
} from './claims';
import type { SourceSkin } from './skins';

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
function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

export const SOURCE_VERIFICATION_ID = 'source_verification';
export const MAX_STEP_MS = 100;
export const LEAD_IN_MS = 700;
export const SOURCE_OPTION_COUNT = 4;
export const VERDICT_OPTION_COUNT = 3;

export const SOURCE_PACING: Readonly<Record<Intensity, { readMult: number }>> = {
  minimal: { readMult: 1.2 },
  standard: { readMult: 1 },
  intense: { readMult: 0.8 },
};

export type VerificationPhase = 'source' | 'verdict';

export interface SourceConfig {
  /** The year the session is set in: no exhibit is dated after it. */
  readonly year: number;
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly claimSeconds: number;
  readonly reviewMs: number;
  readonly expectedClaims: number;
}

export interface SourceStats {
  filed: number;
  verdictCorrect: number;
  sourceCorrect: number;
  overclaims: number;
  underclaims: number;
  timeouts: number;
  qualitySum: number;
  bestQuality: number;
}

export interface SourceState {
  readonly config: SourceConfig;
  readonly skin: SourceSkin;
  elapsedMs: number;
  leadInRemainingMs: number;
  claimElapsedMs: number;
  claimRemainingMs: number;
  phase: VerificationPhase;
  sourceSelection: number;
  verdictSelection: number;
  currentClaim: VerificationClaim;
  deck: string[];
  stats: SourceStats;
  lastMessage: string | null;
  finished: boolean;
}

export interface SourceTick {
  finished: boolean;
}

export type SourceOutcomeKind = 'advance' | 'filed' | 'blocked' | 'idle';

export interface SourceOutcome {
  readonly kind: SourceOutcomeKind;
  readonly quality: number;
  readonly message: string;
  readonly verdictCorrect?: boolean;
  readonly sourceCorrect?: boolean;
  readonly overclaim?: boolean;
  readonly underclaim?: boolean;
}

export interface ClaimEvaluation {
  readonly quality: number;
  readonly verdictCorrect: boolean;
  readonly sourceCorrect: boolean;
  readonly overclaim: boolean;
  readonly underclaim: boolean;
}

export interface SourceSummary {
  readonly stats: SourceStats;
  readonly config: SourceConfig;
  readonly skinId: SourceSkin['id'];
  readonly elapsedMs: number;
}

/* ------------------------------------------------------------------ setup */

export function createSourceConfig(input: MinigameInput): SourceConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));
  const claimSeconds = clamp(Math.round(lerp(22, 15, difficulty) * SOURCE_PACING[intensity].readMult), 6, 30);
  const reviewMs = Math.round(claimSeconds * 0.25 * 1000);
  const usable = Math.max(0, sessionSeconds * 1000 - LEAD_IN_MS);
  const expectedClaims = Math.max(1, Math.floor(usable / (claimSeconds * 600 + 800)));
  return {
    year: input.year,
    difficulty,
    intensity,
    sessionSeconds,
    claimSeconds,
    reviewMs,
    expectedClaims,
  };
}

function shuffled<T>(items: readonly T[], rng: RandomStream): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const a = copy[i]!;
    const b = copy[j]!;
    copy[i] = b;
    copy[j] = a;
  }
  return copy;
}

function claimWeight(id: string, difficulty: number): number {
  const template = findClaimTemplate(id);
  if (!template) return 0;
  return template.truth === 'unverifiable' ? 0.4 + 1.2 * difficulty : 1;
}

const YEAR = /\b(1[89]\d\d|20\d\d)\b/g;

const latestYear = (claim: ClaimTemplate): number =>
  Math.max(0, ...[claim.statement, ...claim.sources.flatMap((s) => [s.title, s.text])].flatMap((text) => (text.match(YEAR) ?? []).map(Number)));

/** Claims that can be put on the desk that year: all but the ones pinned to real inventions that have not happened yet. */
export function claimsFor(year: number): string[] {
  return CLAIM_BANK.filter((claim) => !claim.pinned || latestYear(claim) <= year).map((claim) => claim.id);
}

/** Every company here is invented, so a claim from the future moves back whole, keeping the gaps between its papers. */
export function datedFor(claim: ClaimTemplate, year: number): ClaimTemplate {
  const back = latestYear(claim) - year;
  if (claim.pinned || back <= 0) return claim;
  const move = (text: string): string => text.replace(YEAR, (found) => String(Number(found) - back));
  const sources = claim.sources.map((s) => ({ ...s, title: move(s.title), text: move(s.text) }));
  return { ...claim, statement: move(claim.statement), sources: [sources[0]!, sources[1]!, sources[2]!] };
}

function drawClaim(state: SourceState, rng: RandomStream): VerificationClaim {
  if (state.deck.length === 0) state.deck = shuffled(claimsFor(state.config.year), rng);
  const weights = state.deck.map((id) => claimWeight(id, state.config.difficulty));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = rng.next() * total;
  let picked = state.deck.length - 1;
  for (let i = 0; i < state.deck.length; i++) {
    roll -= weights[i] ?? 0;
    if (roll < 0) {
      picked = i;
      break;
    }
  }
  const id = state.deck.splice(picked, 1)[0]!;
  const template = datedFor(findClaimTemplate(id) ?? CLAIM_BANK[0]!, state.config.year);
  const mixed = shuffled(template.sources.map((source, order) => ({ ...source, order })), rng);
  const keySource = mixed.findIndex((source) => Boolean(source.key));
  return {
    id: template.id,
    statement: template.statement,
    truth: template.truth,
    sources: mixed.map((source) => ({ title: source.title, text: source.text })),
    keySource,
  };
}

function beginClaim(state: SourceState, rng: RandomStream): void {
  state.currentClaim = drawClaim(state, rng);
  state.phase = 'source';
  state.sourceSelection = 0;
  state.verdictSelection = 0;
  state.claimElapsedMs = 0;
  state.claimRemainingMs = state.config.claimSeconds * 1000;
}

export function createSourceState(config: SourceConfig, skin: SourceSkin, rng: RandomStream): SourceState {
  const state: SourceState = {
    config,
    skin,
    elapsedMs: 0,
    leadInRemainingMs: LEAD_IN_MS,
    claimElapsedMs: 0,
    claimRemainingMs: config.claimSeconds * 1000,
    phase: 'source',
    sourceSelection: 0,
    verdictSelection: 0,
    currentClaim: { id: '', statement: '', truth: 'unverifiable', sources: [], keySource: -1 },
    deck: shuffled(claimsFor(config.year), rng),
    stats: { filed: 0, verdictCorrect: 0, sourceCorrect: 0, overclaims: 0, underclaims: 0, timeouts: 0, qualitySum: 0, bestQuality: 0 },
    lastMessage: null,
    finished: false,
  };
  beginClaim(state, rng);
  return state;
}

/* ----------------------------------------------------------------- advance */

export function advanceVerification(state: SourceState, dtMs: number, rng: RandomStream): SourceTick {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }
  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs += step;

  if (state.leadInRemainingMs > 0) {
    state.leadInRemainingMs = Math.max(0, state.leadInRemainingMs - step);
  } else {
    state.claimElapsedMs += step;
    state.claimRemainingMs -= step;
  }

  if (state.elapsedMs >= sessionMs) {
    state.finished = true;
    return { finished: true };
  }

  if (state.leadInRemainingMs <= 0 && state.claimRemainingMs <= 0) {
    state.stats.timeouts += 1;
    state.lastMessage = 'Time called — the claim goes unchecked';
    beginClaim(state, rng);
  }
  return { finished: state.finished };
}

/* ----------------------------------------------------------------- actions */

export function moveSelection(state: SourceState, delta: number): number {
  if (state.finished || delta === 0) return state.phase === 'source' ? state.sourceSelection : state.verdictSelection;
  if (state.phase === 'source') {
    state.sourceSelection = wrap(state.sourceSelection + delta, SOURCE_OPTION_COUNT);
    return state.sourceSelection;
  }
  state.verdictSelection = wrap(state.verdictSelection + delta, VERDICT_OPTION_COUNT);
  return state.verdictSelection;
}

/** Returns to the source step. Returns false when already there. */
export function goBack(state: SourceState): boolean {
  if (state.finished || state.phase !== 'verdict') return false;
  state.phase = 'source';
  state.verdictSelection = 0;
  state.lastMessage = 'Pick the exhibit again';
  return true;
}

export function evaluateClaim(claim: VerificationClaim, selectedSource: number, verdict: FindingVerdict): ClaimEvaluation {
  const verdictCorrect = verdict === claim.truth;
  const sourceCorrect = selectedSource === claim.keySource;
  const overclaim = claim.truth === 'unverifiable' && verdict !== 'unverifiable';
  const underclaim = claim.truth !== 'unverifiable' && verdict === 'unverifiable';
  let quality: number;
  if (overclaim) quality = 0;
  else if (underclaim) quality = 0.1;
  else quality = (verdictCorrect ? 0.6 : 0) + (sourceCorrect ? 0.4 : 0);
  return { quality, verdictCorrect, sourceCorrect, overclaim, underclaim };
}

export function confirmSelection(state: SourceState, rng: RandomStream): SourceOutcome {
  if (state.finished) return { kind: 'idle', quality: 0, message: 'Session complete' };
  if (state.leadInRemainingMs > 0) {
    const message = 'Setting up the desk — one moment';
    state.lastMessage = message;
    return { kind: 'blocked', quality: 0, message };
  }
  if (state.phase === 'source') {
    if (state.claimElapsedMs < state.config.reviewMs) {
      const seconds = Math.ceil((state.config.reviewMs - state.claimElapsedMs) / 1000);
      const message = `Reviewing — ${seconds}s before you can lock a source`;
      state.lastMessage = message;
      return { kind: 'blocked', quality: 0, message };
    }
    state.phase = 'verdict';
    state.verdictSelection = 0;
    const message = 'Exhibit noted — now file your verdict';
    state.lastMessage = message;
    return { kind: 'advance', quality: 0, message };
  }

  const selectedSource = state.sourceSelection === 3 ? -1 : state.sourceSelection;
  const verdict = FINDING_VERDICTS[state.verdictSelection] ?? 'unverifiable';
  const result = evaluateClaim(state.currentClaim, selectedSource, verdict);
  const stats = state.stats;
  stats.filed += 1;
  if (result.verdictCorrect) stats.verdictCorrect += 1;
  if (result.sourceCorrect) stats.sourceCorrect += 1;
  if (result.overclaim) stats.overclaims += 1;
  if (result.underclaim) stats.underclaims += 1;
  stats.qualitySum += result.quality;
  stats.bestQuality = Math.max(stats.bestQuality, result.quality);

  let message: string;
  if (result.overclaim) message = 'Overclaimed — no exhibit settles that claim';
  else if (result.underclaim) message = 'Cautious — but a record does settle this claim';
  else if (result.quality >= 0.999) message = 'Filed — the record matches the verdict';
  else if (result.verdictCorrect) message = 'Filed — right verdict, wrong exhibit';
  else if (result.sourceCorrect) message = 'Filed — right exhibit, wrong verdict';
  else message = 'Filed — the record was against you';
  state.lastMessage = message;

  beginClaim(state, rng);
  return {
    kind: 'filed',
    quality: result.quality,
    message,
    verdictCorrect: result.verdictCorrect,
    sourceCorrect: result.sourceCorrect,
    overclaim: result.overclaim,
    underclaim: result.underclaim,
  };
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: SourceState): SourceSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
  };
}

export function evidenceRate(summary: SourceSummary): number {
  return clamp01(summary.stats.qualitySum / Math.max(0.0001, summary.config.expectedClaims));
}

export function accuracyOf(summary: SourceSummary): number {
  return summary.stats.filed > 0 ? clamp01(summary.stats.verdictCorrect / summary.stats.filed) : 0;
}

export function sourcingOf(summary: SourceSummary): number {
  return summary.stats.filed > 0 ? clamp01(summary.stats.sourceCorrect / summary.stats.filed) : 0;
}

export function overclaimRateOf(summary: SourceSummary): number {
  return summary.stats.filed > 0 ? clamp01(summary.stats.overclaims / summary.stats.filed) : 0;
}

export function computeScore(summary: SourceSummary): number {
  const evidence = evidenceRate(summary);
  const accuracy = accuracyOf(summary);
  const sourcing = sourcingOf(summary);
  const participation = clamp01(summary.stats.filed / Math.max(1, summary.config.expectedClaims * 0.3));
  const penalty = 0.15 * overclaimRateOf(summary) * participation;
  return clamp01(0.6 * evidence + (0.2 * sourcing + 0.2 * accuracy) * participation - penalty);
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: SourceSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    filed: stats.filed,
    verdictCorrect: stats.verdictCorrect,
    sourceCorrect: stats.sourceCorrect,
    overclaims: stats.overclaims,
    underclaims: stats.underclaims,
    timeouts: stats.timeouts,
    qualitySum: round3(Math.max(0, stats.qualitySum)),
    evidence: round3(evidenceRate(summary)),
    accuracy: round3(accuracyOf(summary)),
    sourcing: round3(sourcingOf(summary)),
    overclaimRate: round3(overclaimRateOf(summary)),
    bestQuality: round3(clamp01(stats.bestQuality)),
    expectedClaims: config.expectedClaims,
    claimSeconds: config.claimSeconds,
    reviewMs: config.reviewMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: SourceSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: SourceSummary): string[] {
  const { stats } = summary;
  const incidents: string[] = [];
  if (stats.filed >= 3 && stats.verdictCorrect === stats.filed && stats.sourceCorrect === stats.filed) {
    incidents.push('clean_desk');
  }
  if (stats.bestQuality >= 1) incidents.push('sharp_eye');
  if (stats.overclaims >= 2) incidents.push('overclaimed');
  if (stats.underclaims >= 2) incidents.push('missed_evidence');
  if (stats.timeouts >= 2) incidents.push('time_called');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: SourceSummary,
  skin: SourceSkin,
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
