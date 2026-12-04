/**
 * Negotiation — pure leverage and patience table.
 *
 * Four issues carry hidden weights. The player reads the room, plays an anchor, concession, probe,
 * pressure or walk-away bluff, and decides when to close. The counterpart's patience, the round
 * budget and the clock all end the talks. No DOM, no wall clock: the host feeds frames and actions.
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
import { ISSUE_KEYS, type IssueKey, type NegotiationSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const NEGOTIATION_ID = 'negotiation' as const;
export const MAX_STEP_MS = 100;
export const NEGOTIATION_WEIGHTS = { margin: 0.65, trust: 0.2, patience: 0.15 } as const;

export type Tactic = 'anchor' | 'concede' | 'probe' | 'pressure' | 'bluff';
export const TACTICS: readonly Tactic[] = ['anchor', 'concede', 'probe', 'pressure', 'bluff'];

export const TACTIC_LABELS: Readonly<Record<Tactic, string>> = {
  anchor: 'Anchor',
  concede: 'Concede',
  probe: 'Probe',
  pressure: 'Pressure',
  bluff: 'Walk-away bluff',
};

export const TACTIC_HINTS: Readonly<Record<Tactic, string>> = {
  anchor: 'Open high on the focused issue. They resist hardest where it matters most.',
  concede: 'Give ground to buy trust and patience. Costs you margin.',
  probe: 'Read the focused issue’s real weight and reveal a signal.',
  pressure: 'Push hard for leverage; burns patience and goodwill.',
  bluff: 'Threaten to walk. Wins big against weak resolve, badly backfires otherwise.',
};

export const NEGOTIATION_PACING: Readonly<
  Record<Intensity, { patience: number; drain: number; resistance: number; target: number; bluff: number }>
> = {
  minimal: { patience: 12, drain: 0, resistance: -0.03, target: 0, bluff: -0.05 },
  standard: { patience: 0, drain: 1, resistance: 0.04, target: 0.02, bluff: 0 },
  intense: { patience: -10, drain: 2, resistance: 0.12, target: 0.05, bluff: 0.08 },
};

export interface NegotiationConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly rounds: number;
  readonly patienceMax: number;
  readonly baseDrain: number;
  readonly resistance: number;
  readonly targetQuality: number;
  readonly bluffFrequency: number;
  readonly year: number;
}

export interface NegotiationIssue {
  readonly key: IssueKey;
  readonly label: string;
  /** 1 (nice to have) … 3 (the thing they actually care about). Hidden until probed. */
  /** Counterpart priority 1–3; hidden until probed or anchored. */
  weight: number;
  revealed: boolean;
  /** Player's share of this issue, 0–1. */
  share: number;
}

export type EndReason = 'agreed' | 'walkout' | 'exhausted' | 'timeout' | null;

export interface NegotiationStats {
  anchors: number;
  concessions: number;
  probes: number;
  pressures: number;
  bluffs: number;
  bluffsCalled: number;
  counterpartBluffs: number;
  concessionsMade: number;
}

export interface NegotiationState {
  readonly config: NegotiationConfig;
  readonly skin: NegotiationSkin;
  readonly counterpartName: string;
  /** How likely the counterpart is to call a bluff, 0–1. */
  resolve: number;
  readonly patienceMax: number;
  issues: NegotiationIssue[];
  round: number;
  patience: number;
  leverage: number;
  trust: number;
  selectedIssue: number;
  selectedTactic: number;
  stats: NegotiationStats;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  accepted: boolean;
  reason: EndReason;
  elapsedMs: number;
}

export type PlayResult =
  | 'played'
  | 'closed'
  | 'rejected'
  | 'walkout'
  | 'exhausted'
  | 'finished';

export interface NegotiationTick {
  finished: boolean;
  reason: EndReason;
}

/* ------------------------------------------------------------------ config */

export function createNegotiationConfig(input: MinigameInput): NegotiationConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = NEGOTIATION_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));
  const intensityRounds = intensity === 'intense' ? 2 : intensity === 'standard' ? 1 : 0;

  return {
    difficulty,
    intensity,
    sessionSeconds,
    rounds: Math.round(clamp(3 + Math.floor(sessionSeconds / 30) + intensityRounds, 4, 10)),
    patienceMax: Math.round(
      clamp(82 - difficulty * 25 + pacing.patience + Math.floor(sessionSeconds / 30) * 2, 55, 120),
    ),
    baseDrain: Math.round(clamp(2 + difficulty * 3 + pacing.drain, 2, 7) * 10) / 10,
    resistance: clamp(0.25 + difficulty * 0.45 + pacing.resistance, 0.15, 0.8),
    targetQuality: clamp(0.52 + difficulty * 0.2 + pacing.target, 0.5, 0.85),
    bluffFrequency: clamp(0.15 + difficulty * 0.3 + pacing.bluff, 0.08, 0.75),
    year: input.year,
  };
}

function shuffle<T>(values: T[], rng: RandomStream): T[] {
  for (let i = values.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const temp = values[i]!;
    values[i] = values[j]!;
    values[j] = temp;
  }
  return values;
}

export function createNegotiationState(
  input: MinigameInput,
  skin: NegotiationSkin,
  rng: RandomStream,
): NegotiationState {
  const config = createNegotiationConfig(input);
  const weights = shuffle([3, 2, 1, 1], rng);
  const issues: NegotiationIssue[] = ISSUE_KEYS.map((key, index) => ({
    key,
    label: skin.issueLabels[key],
    weight: weights[index]!,
    revealed: false,
    share: 0.5,
  }));
  const counterpartName = skin.counterparts[rng.int(0, skin.counterparts.length - 1)]!;
  const resolve = clamp(0.28 + config.difficulty * 0.55 + (rng.next() - 0.5) * 0.18, 0.1, 0.95);

  return {
    config,
    skin,
    counterpartName,
    resolve,
    patienceMax: config.patienceMax,
    issues,
    round: 1,
    patience: config.patienceMax,
    leverage: 12,
    trust: 50,
    selectedIssue: 0,
    selectedTactic: 0,
    stats: {
      anchors: 0,
      concessions: 0,
      probes: 0,
      pressures: 0,
      bluffs: 0,
      bluffsCalled: 0,
      counterpartBluffs: 0,
      concessionsMade: 0,
    },
    status: `${counterpartName} sits down. Probe an issue to learn what they really care about, then close.`,
    lastOutcome: 'neutral',
    finished: false,
    accepted: false,
    reason: null,
    elapsedMs: 0,
  };
}

export function packageQuality(state: NegotiationState): number {
  const total = state.issues.reduce((sum, issue) => sum + issue.weight, 0);
  const held = state.issues.reduce((sum, issue) => sum + issue.weight * issue.share, 0);
  return total === 0 ? 0 : clamp01(held / total);
}

/** The highest quality the counterpart would sign at the current leverage and trust. */
export function acceptableQuality(state: NegotiationState): number {
  return clamp(
    0.4 + 0.32 * (state.leverage / 100) + 0.18 * (state.trust / 100) - state.config.resistance * 0.18,
    0.3,
    0.95,
  );
}

export function selectedIssue(state: NegotiationState): NegotiationIssue {
  return state.issues[state.selectedIssue] ?? state.issues[0]!;
}

export function selectedTactic(state: NegotiationState): Tactic {
  return TACTICS[state.selectedTactic] ?? 'probe';
}

/* ------------------------------------------------------------------- moves */

export function selectIssue(state: NegotiationState, delta: number): void {
  if (state.finished) return;
  state.selectedIssue = (state.selectedIssue + delta + state.issues.length) % state.issues.length;
}

export function cycleTactic(state: NegotiationState, delta: number): void {
  if (state.finished) return;
  state.selectedTactic = (state.selectedTactic + delta + TACTICS.length) % TACTICS.length;
}

function reveal(state: NegotiationState, issue: NegotiationIssue): void {
  issue.revealed = true;
}

function revealNextHidden(state: NegotiationState): NegotiationIssue | null {
  const hidden = state.issues.filter((issue) => !issue.revealed);
  if (hidden.length === 0) return null;
  const next = hidden[0]!;
  next.revealed = true;
  return next;
}

function priorityIssue(state: NegotiationState): NegotiationIssue {
  return [...state.issues].sort((a, b) => b.weight - a.weight)[0]!;
}

function finish(state: NegotiationState, reason: Exclude<EndReason, null>, accepted: boolean): void {
  state.finished = true;
  state.accepted = accepted;
  state.reason = reason;
  if (accepted) {
    state.status = `${state.counterpartName} agrees. ${state.skin.closeLabel} — the ${state.skin.packageNoun} is done.`;
    state.lastOutcome = 'good';
  } else if (reason === 'walkout') {
    state.status = `${state.counterpartName} walks out. No ${state.skin.packageNoun} today.`;
    state.lastOutcome = 'bad';
  } else if (reason === 'timeout') {
    state.status = `Time is up and the ${state.skin.packageNoun} is not agreed.`;
    state.lastOutcome = 'bad';
  } else {
    state.status = `The rounds run out without a signature.`;
    state.lastOutcome = 'bad';
  }
}

/** Result of the counterpart's turn; may finish the session by walkout or round exhaustion. */
function counterpartTurn(
  state: NegotiationState,
  tactic: Tactic,
  rng: RandomStream,
): PlayResult {
  state.patience = clamp(state.patience - state.config.baseDrain, 0, state.patienceMax);

  // They always push back where it matters most.
  const pushback = priorityIssue(state);
  pushback.share = clamp(pushback.share - 0.035, 0, 1);

  if (state.round >= 2 && rng.chance(state.config.bluffFrequency)) {
    state.stats.counterpartBluffs++;
    if (tactic === 'pressure' || tactic === 'bluff') {
      state.leverage = clamp(state.leverage + 2, 0, 100);
      state.status += ` ${state.counterpartName} threatens to walk; you hold your nerve.`;
    } else {
      state.patience = clamp(state.patience - 5, 0, state.patienceMax);
      state.leverage = clamp(state.leverage - 2, 0, 100);
      state.status += ` ${state.counterpartName} threatens to walk — the room goes cold.`;
    }
  }

  state.round++;
  if (state.patience <= 0) {
    finish(state, 'walkout', false);
    state.patience = 0;
    return 'walkout';
  }
  if (state.round > state.config.rounds) {
    const accepted = packageQuality(state) <= acceptableQuality(state);
    finish(state, 'exhausted', accepted);
    return 'exhausted';
  }
  return 'played';
}

/**
 * Play a tactic on the focused issue. The counterpart answers with pushback, base patience drain
 * and (seeded) walk-away threats.
 */
export function playTactic(
  state: NegotiationState,
  tactic: Tactic,
  rng: RandomStream,
): PlayResult {
  if (state.finished) return 'finished';
  const issue = selectedIssue(state);
  const priority = issue.weight === 3;

  switch (tactic) {
    case 'anchor': {
      const gain = 0.18 * (priority ? 0.55 : 1) * (1 - issue.share * 0.45);
      issue.share = clamp(issue.share + gain, 0, 1);
      state.leverage = clamp(state.leverage + 6, 0, 100);
      state.patience = clamp(state.patience - 6, 0, state.patienceMax);
      state.trust = clamp(state.trust - 2, 0, 100);
      reveal(state, issue);
      state.stats.anchors++;
      state.status = `You anchor high on ${issue.label}. ${state.counterpartName} pushes back${
        priority ? ' hard — it is clearly central to them.' : '.'
      }`;
      state.lastOutcome = priority ? 'neutral' : 'good';
      break;
    }
    case 'concede': {
      const loss = 0.16 * (priority ? 1.25 : 1);
      issue.share = clamp(issue.share - loss, 0, 1);
      state.trust = clamp(state.trust + (priority ? 18 : 10), 0, 100);
      state.patience = clamp(state.patience + 8, 0, state.patienceMax);
      state.leverage = clamp(state.leverage - 3, 0, 100);
      state.stats.concessions++;
      state.stats.concessionsMade++;
      state.status = `You give ground on ${issue.label}. ${state.counterpartName} relaxes${
        priority ? ' — that was the issue they cared about.' : '.'
      }`;
      state.lastOutcome = 'neutral';
      break;
    }
    case 'probe': {
      if (issue.revealed) {
        const next = revealNextHidden(state);
        if (next) state.status = `You read the room again: ${next.label} matters ${next.weight}/3.`;
        else state.status = `You already know what ${state.counterpartName} wants.`;
      } else {
        reveal(state, issue);
        state.status = `You probe ${issue.label}: it matters ${issue.weight}/3 to ${state.counterpartName}.`;
      }
      state.leverage = clamp(state.leverage + 2, 0, 100);
      state.patience = clamp(state.patience - 3, 0, state.patienceMax);
      state.trust = clamp(state.trust + 1, 0, 100);
      state.stats.probes++;
      state.lastOutcome = 'neutral';
      break;
    }
    case 'pressure': {
      const gain = 0.09 * (priority ? 0.7 : 1);
      issue.share = clamp(issue.share + gain, 0, 1);
      state.leverage = clamp(state.leverage + 12, 0, 100);
      state.patience = clamp(state.patience - 13 * (priority ? 1.2 : 1), 0, state.patienceMax);
      state.trust = clamp(state.trust - 7, 0, 100);
      state.stats.pressures++;
      state.status = `You lean on ${issue.label}. ${state.counterpartName} concedes ground but the goodwill thins.`;
      state.lastOutcome = 'neutral';
      break;
    }
    case 'bluff': {
      state.stats.bluffs++;
      if (state.resolve < 0.45) {
        issue.share = clamp(issue.share + 0.14, 0, 1);
        state.leverage = clamp(state.leverage + 18, 0, 100);
        state.patience = clamp(state.patience - 4, 0, state.patienceMax);
        state.trust = clamp(state.trust - 2, 0, 100);
        state.stats.bluffsCalled++;
        state.status = `You gather your papers. ${state.counterpartName} flinches and improves the ${state.skin.packageNoun}.`;
        state.lastOutcome = 'good';
      } else {
        state.leverage = clamp(state.leverage - 5, 0, 100);
        state.patience = clamp(state.patience - 17, 0, state.patienceMax);
        state.trust = clamp(state.trust - 12, 0, 100);
        state.status = `${state.counterpartName} calls your bluff. The room sours.`;
        state.lastOutcome = 'bad';
      }
      break;
    }
    default:
      break;
  }

  return counterpartTurn(state, tactic, rng);
}

/** Close on the current package. Refused if it asks more than the counterpart will bear. */
export function closeDeal(state: NegotiationState): PlayResult {
  if (state.finished) return 'finished';
  const quality = packageQuality(state);
  const acceptable = acceptableQuality(state);
  if (quality <= acceptable) {
    finish(state, 'agreed', true);
    return 'closed';
  }

  state.patience = clamp(state.patience - 10, 0, state.patienceMax);
  state.trust = clamp(state.trust - 4, 0, 100);
  state.status = `${state.counterpartName} refuses ${Math.round(quality * 100)}% — they will not go above ${Math.round(
    acceptable * 100,
  )}%. Build leverage or give ground.`;
  state.lastOutcome = 'bad';
  if (state.patience <= 0) {
    finish(state, 'walkout', false);
    return 'walkout';
  }
  return 'rejected';
}

export function tickNegotiation(state: NegotiationState, deltaMs: number): NegotiationTick {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_STEP_MS);
  state.elapsedMs += step;
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    const accepted = packageQuality(state) <= acceptableQuality(state);
    finish(state, 'timeout', accepted);
    return { finished: true, reason: 'timeout' };
  }
  return { finished: false, reason: null };
}

/* ------------------------------------------------------------------ scoring */

export function dealScore(state: NegotiationState): number {
  if (!state.accepted) return round3(0.05 * (state.trust / 100));
  const quality = packageQuality(state);
  const margin = state.config.targetQuality === 0 ? 0 : clamp01(quality / state.config.targetQuality);
  const trust = state.trust / 100;
  const patience = state.patienceMax === 0 ? 0 : state.patience / state.patienceMax;
  return clamp01(
    NEGOTIATION_WEIGHTS.margin * margin +
      NEGOTIATION_WEIGHTS.trust * trust +
      NEGOTIATION_WEIGHTS.patience * patience,
  );
}

export interface NegotiationSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeNegotiation(state: NegotiationState): NegotiationSummary {
  const quality = packageQuality(state);
  const revealed = state.issues.filter((issue) => issue.revealed).length;
  const incidents: string[] = [];
  if (state.accepted) incidents.push('deal_closed');
  if (state.reason === 'walkout') incidents.push('walked_out');
  if (state.accepted && revealed === state.issues.length) incidents.push('read_the_room');
  if (state.accepted && state.stats.bluffsCalled > 0) incidents.push('called_the_bluff');
  if (state.accepted && state.stats.concessionsMade === 0) incidents.push('hard_ball');
  if (state.stats.counterpartBluffs >= 2) incidents.push('room_went_cold');

  return {
    score: round3(dealScore(state)),
    metrics: {
      quality: round3(quality),
      targetQuality: round3(state.config.targetQuality),
      acceptableQuality: round3(acceptableQuality(state)),
      accepted: state.accepted ? 1 : 0,
      leverage: state.leverage,
      trust: state.trust,
      patienceLeft: state.patience,
      patienceMax: state.patienceMax,
      roundsUsed: Math.max(0, state.round - 1),
      roundsBudget: state.config.rounds,
      revealedIssues: revealed,
      concessions: state.stats.concessionsMade,
      probes: state.stats.probes,
      pressures: state.stats.pressures,
      bluffs: state.stats.bluffs,
      bluffsCalled: state.stats.bluffsCalled,
      counterpartBluffs: state.stats.counterpartBluffs,
      resistance: round3(state.config.resistance),
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
    },
    incidents,
    masteryGain: state.accepted ? 0.28 : 0.12,
  };
}

export function buildNegotiationResult(
  state: NegotiationState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeNegotiation(state);
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * summary.score);
  }
  const result: MinigameResult = {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: summary.score,
    grade: gradeForScore(summary.score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: summary.masteryGain,
    metrics: summary.metrics,
    incidents: summary.incidents,
  };
  return MinigameResultSchema.parse(result);
}
