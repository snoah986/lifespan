/**
 * Heist Ops — pure seeded district simulation.
 *
 * Crews work nodes over time. Noise, heat and the response clock are the real opposition; the
 * detective skin turns the same machinery into an evidence file. No DOM touches this file.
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
import { readWorldContext, type WorldContext } from '../shared/worldContext';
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
  resolveHeistSkin,
  type HeistCrewRole,
  type HeistCrewTemplate,
  type HeistNodeTemplate,
  type HeistSkin,
} from './skins';

export const HEIST_OPS_ID = 'heist_ops';
export const MAX_HEIST_STEP_MS = 120;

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

export type HeistAction = 'assign' | 'special' | 'push' | 'abort' | 'speed';
export type HeistEnding = 'success' | 'busted' | 'aborted' | 'timeout';

export interface HeistConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly responseSeconds: number;
  readonly phaseCount: number;
  readonly speedEnabled: boolean;
}

export interface HeistCrewState extends HeistCrewTemplate {
  readonly id: string;
  readonly name: string;
  assignedNodeId: string | null;
  /** 0 … 1 rattled state from a blown push; slows their work and recovers slowly. */
  stress: number;
}

export interface HeistNodeState extends HeistNodeTemplate {
  label: string;
  progress: number;
  secured: boolean;
  collected: boolean;
  assignedCrewId: string | null;
}

export interface HeistCaseFile {
  readonly caseId: string;
  readonly suspectId: string;
  readonly witnessIds: readonly string[];
  readonly forensicClues: readonly string[];
  evidenceStrength: number;
  warrants: number;
  arrestable: boolean;
}

export interface HeistStats {
  assignments: number;
  pushes: number;
  secured: number;
  collected: number;
  specials: number;
  bribes: number;
  /** Contraband nodes hauled off the floor. */
  contraband: number;
  noiseSpikes: number;
  warrants: number;
  aborted: number;
}

export interface HeistState {
  readonly skin: HeistSkin;
  readonly context: WorldContext;
  readonly config: HeistConfig;
  readonly nodes: HeistNodeState[];
  readonly crew: HeistCrewState[];
  readonly caseFile: HeistCaseFile;
  selectedNode: number;
  selectedCrew: number;
  speed: 1 | 2;
  noise: number;
  heat: number;
  trace: number;
  responseMs: number;
  loot: number;
  evidence: number;
  elapsedMs: number;
  phase: number;
  alarm: boolean;
  stats: HeistStats;
  /** Shared streak/momentum/gamble loop. */
  risk: RiskTrack;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: HeistEnding | null;
}

const PACING: Readonly<Record<Intensity, { response: number; work: number }>> = {
  minimal: { response: 1.18, work: 0.9 },
  standard: { response: 1, work: 1 },
  intense: { response: 0.82, work: 1.14 },
};

const BASE_RESPONSE: Readonly<Record<HeistSkin['id'], number>> = {
  street_hustle: 24,
  syndicate_heist: 84,
  turf_launder: 54,
  detective_case: 78,
  prison_break: 66,
  yard_contraband: 50,
};

export function createHeistConfig(input: MinigameInput, skin: HeistSkin): HeistConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const paced = PACING[intensity];
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, skin.minSeconds, skin.maxSeconds));
  const responseSeconds = Math.max(
    10,
    Math.round((BASE_RESPONSE[skin.id] - difficulty * 12) * paced.response),
  );
  return {
    difficulty,
    intensity,
    sessionSeconds,
    responseSeconds,
    phaseCount: skin.phaseLabels.length,
    speedEnabled: sessionSeconds >= 60,
  };
}

function nodeLabel(template: HeistNodeTemplate, skin: HeistSkin, context: WorldContext, index: number): string {
  if (skin.id === 'turf_launder' && (template.kind === 'front' || template.kind === 'shell')) {
    return context.businesses[index % context.businesses.length] ?? template.label;
  }
  if (skin.id === 'street_hustle' && template.id === 'patrol') {
    return `${context.districts[0] ?? 'local'} patrol`;
  }
  return template.label;
}

export function createHeistState(input: MinigameInput, skin: HeistSkin): HeistState {
  const context = readWorldContext(input);
  const config = createHeistConfig(input, skin);
  const crew: HeistCrewState[] = skin.crew.map((template, index) => ({
    ...template,
    id: `crew_${index}`,
    name: context.crew[index] ?? template.defaultName,
    assignedNodeId: null,
    stress: 0,
  }));
  const nodes: HeistNodeState[] = skin.nodes.map((template, index) => ({
    ...template,
    label: nodeLabel(template, skin, context, index),
    progress: 0,
    secured: false,
    collected: false,
    assignedCrewId: null,
  }));
  return {
    skin,
    context,
    config,
    nodes,
    crew,
    caseFile: {
      caseId: context.caseId,
      suspectId: context.suspectId,
      witnessIds: context.witnessIds,
      forensicClues: context.forensicClues,
      evidenceStrength: 0,
      warrants: 0,
      arrestable: false,
    },
    selectedNode: 0,
    selectedCrew: 0,
    speed: 1,
    noise: skin.id === 'detective_case' ? 6 : 12,
    heat: skin.id === 'detective_case' ? 4 : 10,
    trace: skin.id === 'turf_launder' ? 24 : 12,
    responseMs: config.responseSeconds * 1000,
    loot: 0,
    evidence: 0,
    elapsedMs: 0,
    phase: 0,
    alarm: false,
    stats: {
      assignments: 0,
      pushes: 0,
      secured: 0,
      collected: 0,
      specials: 0,
      bribes: 0,
      contraband: 0,
      noiseSpikes: 0,
      warrants: 0,
      aborted: 0,
    },
    risk: createRiskTrack(),
    status: `${skin.role} enters ${context.districts[0] ?? 'the district'}. ${context.caseId} is live.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };
}

export function selectedHeistNode(state: HeistState): HeistNodeState {
  return state.nodes[clamp(state.selectedNode, 0, state.nodes.length - 1)] ?? state.nodes[0]!;
}

export function selectedHeistCrew(state: HeistState): HeistCrewState {
  return state.crew[clamp(state.selectedCrew, 0, state.crew.length - 1)] ?? state.crew[0]!;
}

export function selectHeistNode(state: HeistState, delta: number): number {
  state.selectedNode = (state.selectedNode + delta + state.nodes.length * 4) % state.nodes.length;
  return state.selectedNode;
}

export function selectHeistCrew(state: HeistState, delta: number): number {
  state.selectedCrew = (state.selectedCrew + delta + state.crew.length * 4) % state.crew.length;
  return state.selectedCrew;
}

export function availableHeistActions(): readonly HeistAction[] {
  return ['assign', 'special', 'push', 'abort', 'speed'];
}

export function heistActionLabel(action: HeistAction): string {
  return action === 'assign'
    ? 'ASSIGN / TAKE'
    : action === 'special'
      ? 'USE SPECIAL'
      : action === 'push'
        ? 'PUSH THE LINE'
        : action === 'abort'
          ? 'ABORT / CLOSE'
          : 'SPEED';
}

/** Chance a push lands: low-risk nodes and skilled crews are kinder, heat is not. */
export function pushChance(state: HeistState, node: HeistNodeState = selectedHeistNode(state)): number {
  const crew = state.crew.find((entry) => entry.id === node.assignedCrewId);
  const skill = crew ? clamp01((crew.skill - 40) / 40) : 0.4;
  // A node inside a camera or patrol cone is harder to push cleanly.
  return clamp(
    0.56 - node.risk * 0.38 - state.config.difficulty * 0.1 + skill * 0.12 - state.heat * 0.0012 -
      nodeExposure(state, node) * 0.14,
    0.2,
    0.68,
  );
}

export function objectiveTotal(state: HeistState): number {
  return state.nodes.filter((node) => node.loot > 0 || node.evidence > 0).length;
}

export function requiredObjectives(state: HeistState): number {
  return Math.max(2, Math.ceil(objectiveTotal(state) * 0.6));
}

export function totalPotentialLoot(state: HeistState): number {
  return Math.max(1, state.nodes.reduce((sum, node) => sum + node.loot, 0));
}

export function totalPotentialEvidence(state: HeistState): number {
  return Math.max(1, state.nodes.reduce((sum, node) => sum + node.evidence, 0));
}

/** Node kinds that watch the floor instead of holding the haul. */
const WATCH_KINDS: ReadonlySet<string> = new Set([
  'sightline',
  'security',
  'surveillance',
  'cctv',
  'audit',
  'tower',
  'searchlight',
]);
/** Half-angle of a watcher cone in radians. */
const SIGHT_SPREAD = 0.62;
/** Cone reach in normalised floorplan units. */
const SIGHT_RANGE = 0.55;
/** A guarded tower sees further but narrower; a searchlight sweeps a long, tight beam. */
const SIGHT_PROFILE: Readonly<Record<string, { spread: number; range: number }>> = {
  tower: { spread: 0.46, range: 0.66 },
  searchlight: { spread: 0.4, range: 0.74 },
};
/** Exposure at or above this reads as watched on the HUD. */
export const WATCH_EXPOSURE = 0.3;

export interface HeistSightline {
  readonly nodeId: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  /** Cone centre, pointing toward the middle of the floor. */
  readonly heading: number;
  readonly spread: number;
  readonly range: number;
}

/** The camera and patrol cones on this floor, in normalised coordinates. */
export function heistSightlines(state: HeistState): HeistSightline[] {
  return state.nodes
    .filter((node) => WATCH_KINDS.has(node.kind))
    .map((node) => {
      const dx = 0.5 - node.x;
      const dy = 0.5 - node.y;
      const heading = Math.abs(dx) + Math.abs(dy) < 1e-6 ? Math.PI / 4 : Math.atan2(dy, dx);
      const profile = SIGHT_PROFILE[node.kind] ?? { spread: SIGHT_SPREAD, range: SIGHT_RANGE };
      return {
        nodeId: node.id,
        label: node.label,
        x: node.x,
        y: node.y,
        heading,
        spread: profile.spread,
        range: profile.range,
      };
    });
}

function angleDelta(a: number, b: number): number {
  let delta = a - b;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta);
}

/**
 * How much of a node sits in a watcher cone, 0–1. Secured nodes are already locked down, so they
 * only carry a quarter of the exposure.
 */
export function nodeExposure(state: HeistState, node: HeistNodeState): number {
  let exposure = 0;
  for (const line of heistSightlines(state)) {
    if (line.nodeId === node.id) continue;
    const dx = node.x - line.x;
    const dy = node.y - line.y;
    const distance = Math.hypot(dx, dy);
    if (distance > line.range || distance < 1e-6) continue;
    const delta = angleDelta(Math.atan2(dy, dx), line.heading);
    if (delta > line.spread) continue;
    const reach = 1 - distance / line.range;
    const aim = 1 - delta / line.spread;
    exposure = Math.max(exposure, clamp01(reach * (0.4 + aim * 0.6)));
  }
  return node.secured ? exposure * 0.25 : exposure;
}

export function nodeWatched(state: HeistState, node: HeistNodeState): boolean {
  return nodeExposure(state, node) >= WATCH_EXPOSURE;
}

/** The lock a node is gated behind, if it is still shut. */
export function lockingNode(state: HeistState, node: HeistNodeState): HeistNodeState | null {
  if (!node.unlockedBy) return null;
  const gate = state.nodes.find((entry) => entry.id === node.unlockedBy);
  if (!gate || gate.secured) return null;
  return gate;
}

/** A tunnel behind a cell lock cannot be worked until the lock is picked. */
export function isNodeLocked(state: HeistState, node: HeistNodeState): boolean {
  return lockingNode(state, node) !== null;
}

/** The route off the floor: the wall gate on a break, the delivery dock in the yard. */
export function escapeNode(state: HeistState): HeistNodeState | null {
  return state.nodes.find((node) => node.kind === 'escape') ?? state.nodes.find((node) => node.kind === 'tunnel') ?? null;
}

export function isPrisonSkin(skin: HeistSkin): boolean {
  return skin.id === 'prison_break' || skin.id === 'yard_contraband';
}

export interface NoiseTelegraph {
  readonly level: number;
  /** Points of noise left before the patrols converge. */
  readonly headroom: number;
  /** True once the spike is close enough to warn about. */
  readonly imminent: boolean;
  readonly alarm: boolean;
}

/** Noise readout for the HUD: the spike lands at 100 and warns from 78. */
export function noiseTelegraph(state: HeistState): NoiseTelegraph {
  const level = clamp(state.noise, 0, 100);
  return {
    level,
    headroom: Math.max(0, 100 - level),
    imminent: state.alarm || level >= 78,
    alarm: state.alarm,
  };
}

export type NodeRiskBand = 'low' | 'mid' | 'high';

/** Three-band risk readout for the node card. */
export function nodeRiskBand(node: HeistNodeTemplate): NodeRiskBand {
  return node.risk >= 0.55 ? 'high' : node.risk >= 0.32 ? 'mid' : 'low';
}

/** What taking this node is worth, in the skin's own currency. */
export function nodeBounty(state: HeistState, node: HeistNodeState): string {
  if (node.kind === 'contraband' && node.loot > 0) {
    return `£${Math.round(node.loot).toLocaleString('en-GB')} +HEAT`;
  }
  if (state.skin.id === 'detective_case' || node.evidence > node.loot) {
    return node.evidence > 0 ? `+${node.evidence} EV` : 'NO PROOF';
  }
  return node.loot > 0 ? `£${Math.round(node.loot).toLocaleString('en-GB')}` : 'NO HAUL';
}

function shift(state: HeistState, key: 'noise' | 'heat' | 'trace' | 'loot' | 'evidence', amount: number): void {
  state[key] = key === 'loot' || key === 'evidence'
    ? Math.max(0, state[key] + amount)
    : clamp(state[key] + amount, 0, 100);
}

function finish(state: HeistState, reason: HeistEnding): void {
  state.finished = true;
  state.reason = reason;
  if (reason === 'success') {
    state.caseFile.arrestable = state.skin.id === 'detective_case';
    state.status = state.skin.id === 'detective_case'
      ? `Case ${state.context.caseId} is arrestable.`
      : `${state.skin.winLabel}. ${state.context.caseId} closes clean.`;
    state.lastOutcome = 'good';
  } else if (reason === 'busted') {
    state.status = `${state.skin.lossLabel}. The response closes every exit.`;
    state.lastOutcome = 'bad';
  } else if (reason === 'aborted') {
    state.status = `${state.skin.abortLabel}. You leave the rest on the table.`;
    state.lastOutcome = 'neutral';
  } else {
    state.status = `The window closes. ${state.skin.lossLabel}.`;
    state.lastOutcome = 'bad';
  }
}

function secureNode(state: HeistState, node: HeistNodeState): void {
  if (node.secured || node.progress < node.required) return;
  node.secured = true;
  state.stats.secured += 1;
  state.status = `${node.label} is secured. ${state.skin.id === 'detective_case' ? 'Evidence is ready to collect.' : 'The haul is ready to take.'}`;
  state.lastOutcome = 'good';
  awardStreak(state.risk, 1);
  // Prison floors: picking a lock cools the block and opens the tunnel; contraband is loud money.
  if (node.kind === 'lock') {
    shift(state, 'heat', -7);
    shift(state, 'noise', -6);
    state.status = `${node.label} is picked. The bolt slides and the block goes quiet.`;
  } else if (node.kind === 'contraband') {
    shift(state, 'heat', 6);
    state.status = `${node.label} is packed. Someone will miss it before the count.`;
  } else if (node.kind === 'tunnel') {
    state.status = `${node.label} breaks through. The wall is one gate away.`;
  }
}

function updatePhase(state: HeistState): void {
  const ratio = state.stats.secured / Math.max(1, state.nodes.length);
  state.phase = Math.min(state.skin.phaseLabels.length - 1, Math.floor(ratio * state.skin.phaseLabels.length));
}

export interface HeistOutcome {
  readonly ok: boolean;
  readonly action: HeistAction;
  readonly message: string;
}

function reject(state: HeistState, action: HeistAction, message: string): HeistOutcome {
  state.status = message;
  state.lastOutcome = 'bad';
  return { ok: false, action, message };
}

/** Assign the selected crew to the selected node, or take a secured haul. */
export function assignOrTake(state: HeistState): HeistOutcome {
  if (state.finished) return reject(state, 'assign', 'The operation is over.');
  const node = selectedHeistNode(state);
  const crew = selectedHeistCrew(state);
  if (node.secured) {
    if (node.collected) return reject(state, 'assign', `${node.label} has already been taken.`);
    node.collected = true;
    state.stats.collected += 1;
    shift(state, 'loot', node.loot);
    shift(state, 'evidence', node.evidence);
    shift(state, 'heat', node.risk * 8);
    shift(state, 'noise', node.risk * 5);
    if (node.kind === 'contraband') {
      shift(state, 'heat', 10);
      shift(state, 'noise', 5);
      state.stats.contraband += 1;
    }
    state.caseFile.evidenceStrength = state.evidence;
    state.status = `${node.label} taken: £${node.loot.toLocaleString('en-GB')}${node.evidence ? ` · ${node.evidence} evidence` : ''}${state.risk.streak > 1 ? ` · streak ×${state.risk.streak}` : ''}.`;
    state.lastOutcome = 'good';
    awardStreak(state.risk, 0.8);
    updatePhase(state);
    return { ok: true, action: 'assign', message: state.status };
  }
  const gate = lockingNode(state, node);
  if (gate) return reject(state, 'assign', `${node.label} is sealed. Pick the ${gate.label.toLowerCase()} first.`);
  if (node.assignedCrewId === crew.id) {
    node.progress = clamp(node.progress + 7 + state.config.difficulty * 4, 0, node.required);
    shift(state, 'noise', 3.5);
    shift(state, 'heat', 1.5);
    state.stats.pushes += 1;
    secureNode(state, node);
    updatePhase(state);
    state.status = `${crew.name} pushes ${node.label}. Progress ${Math.round(node.progress)}/${node.required}.`;
    state.lastOutcome = 'neutral';
    return { ok: true, action: 'assign', message: state.status };
  }
  const previous = node.assignedCrewId;
  if (previous) {
    const old = state.crew.find((entry) => entry.id === previous);
    if (old) old.assignedNodeId = null;
  }
  if (crew.assignedNodeId && crew.assignedNodeId !== node.id) {
    const oldNode = state.nodes.find((entry) => entry.id === crew.assignedNodeId);
    if (oldNode) oldNode.assignedCrewId = null;
  }
  crew.assignedNodeId = node.id;
  node.assignedCrewId = crew.id;
  state.stats.assignments += 1;
  state.status = `${crew.name} (${crew.role}) assigned to ${node.label}.`;
  state.lastOutcome = 'neutral';
  return { ok: true, action: 'assign', message: state.status };
}

/** Skin-specific pressure valve: snatch, crack, bribe/cool or file a warrant. */
export function useSpecial(state: HeistState): HeistOutcome {
  if (state.finished) return reject(state, 'special', 'The operation is over.');
  state.stats.specials += 1;
  const node = selectedHeistNode(state);
  if (state.skin.id === 'prison_break') {
    // The lockpicking kit: force the cell lock, the tunnel or the gate, at the cost of noise.
    const sealed = lockingNode(state, node);
    if (sealed) return reject(state, 'special', `${node.label} is sealed. Pick the ${sealed.label.toLowerCase()} first.`);
    node.progress = clamp(node.progress + 24, 0, node.required);
    shift(state, 'noise', 6);
    shift(state, 'heat', 2);
    secureNode(state, node);
    updatePhase(state);
    state.status = `Tools out on ${node.label}. Noise ${Math.round(state.noise)}.`;
    state.lastOutcome = 'neutral';
    return { ok: true, action: 'special', message: state.status };
  }
  if (state.skin.id === 'yard_contraband') {
    state.stats.bribes += 1;
    shift(state, 'heat', -12);
    shift(state, 'noise', -4);
    shift(state, 'loot', -400);
    state.status = `A screw looks the other way. Heat ${Math.round(state.heat)} · stash down £400.`;
    state.lastOutcome = 'good';
    return { ok: true, action: 'special', message: state.status };
  }
  if (state.skin.id === 'detective_case') {
    if (state.evidence >= state.skin.caseThreshold) {
      state.stats.warrants += 1;
      state.caseFile.warrants += 1;
      state.caseFile.evidenceStrength = state.evidence;
      awardStreak(state.risk, 1.2);
      finish(state, 'success');
      return { ok: true, action: 'special', message: state.status };
    }
    shift(state, 'evidence', 22);
    state.caseFile.evidenceStrength = state.evidence;
    state.status = `Warrant pack thickened: ${Math.round(state.evidence)}/${state.skin.caseThreshold} evidence.`;
    state.lastOutcome = 'neutral';
    return { ok: true, action: 'special', message: state.status };
  }
  if (state.skin.id === 'turf_launder') {
    state.stats.bribes += 1;
    shift(state, 'heat', -13);
    shift(state, 'trace', -15);
    shift(state, 'loot', -250);
    state.status = `Bribe paid. Heat ${Math.round(state.heat)} · audit trace ${Math.round(state.trace)}.`;
    state.lastOutcome = 'good';
    return { ok: true, action: 'special', message: state.status };
  }
  if (state.skin.id === 'syndicate_heist') {
    node.progress = clamp(node.progress + 16, 0, node.required);
    shift(state, 'noise', 7);
    shift(state, 'heat', 3);
    secureNode(state, node);
    updatePhase(state);
    state.status = `Security layer forced on ${node.label}. Noise ${Math.round(state.noise)}.`;
    state.lastOutcome = 'neutral';
    return { ok: true, action: 'special', message: state.status };
  }
  node.progress = clamp(node.progress + 20, 0, node.required);
  shift(state, 'noise', 8);
  shift(state, 'trace', 5);
  secureNode(state, node);
  updatePhase(state);
  state.status = `Quick snatch on ${node.label}. Noise ${Math.round(state.noise)}.`;
  state.lastOutcome = 'neutral';
  return { ok: true, action: 'special', message: state.status };
}

/**
 * Push the line: a seeded gamble that trades heat and crew nerves for a big progress surge.
 * Momentum and the streak warm the odds and the payout; a blown push rattles the crew.
 */
export function pushTheCrew(state: HeistState, rng: RandomStream): HeistOutcome {
  if (state.finished) return reject(state, 'push', 'The operation is over.');
  const node = selectedHeistNode(state);
  const crew = state.crew.find((entry) => entry.id === node.assignedCrewId);
  if (!crew) return reject(state, 'push', `Assign a crew to ${node.label} before pushing the line.`);
  if (node.secured) return reject(state, 'push', `${node.label} is already secured. Shift the push elsewhere.`);
  if (state.alarm) return reject(state, 'push', 'The alarm is up. Pushing now would end the operation.');

  const outcome = resolveGamble(state.risk, rng, pushChance(state, node), { floor: 0.18, ceiling: 0.72 });
  const skill = clamp01((crew.skill - 40) / 40);

  if (outcome.win) {
    const surge = Math.round((10 + skill * 10) * outcome.multiplier);
    node.progress = clamp(node.progress + surge, 0, node.required);
    shift(state, 'noise', 5 + node.risk * 8);
    shift(state, 'heat', 2 + node.risk * 5);
    crew.stress = clamp01(crew.stress - 0.1);
    if (node.progress >= node.required) secureNode(state, node);
    updatePhase(state);
    state.status = `PUSH LANDS on ${node.label}: +${surge} progress · ${Math.round(outcome.chance * 100)}% odds · streak ×${state.risk.streak}.`;
    state.lastOutcome = 'good';
    return { ok: true, action: 'push', message: state.status };
  }

  shift(state, 'noise', 15 + node.risk * 14);
  shift(state, 'heat', 8 + node.risk * 9);
  shift(state, 'trace', state.skin.id === 'turf_launder' ? 6 : 2);
  crew.stress = clamp01(crew.stress + 0.22 + node.risk * 0.18);
  state.status = `PUSH BLOWN on ${node.label}: noise ${Math.round(state.noise)} · ${crew.name} is rattled.`;
  state.lastOutcome = 'bad';
  return { ok: true, action: 'push', message: state.status };
}

/** Leave with what is already taken; a complete objective set counts as a clean exit. */
export function abortOrExtract(state: HeistState): HeistOutcome {
  if (state.finished) return reject(state, 'abort', 'The operation is over.');
  const complete = state.stats.collected >= requiredObjectives(state);
  if (state.skin.id === 'detective_case') {
    if (state.evidence >= state.skin.caseThreshold) {
      finish(state, 'success');
      return { ok: true, action: 'abort', message: state.status };
    }
    finish(state, 'aborted');
    state.stats.aborted += 1;
    return { ok: true, action: 'abort', message: state.status };
  }
  if (state.skin.id === 'syndicate_heist' && !state.nodes.find((node) => node.id === 'exit')?.secured) {
    state.status = 'The loading bay is not secure. Finish the exit before you extract.';
    state.lastOutcome = 'bad';
    return { ok: false, action: 'abort', message: state.status };
  }
  if (isPrisonSkin(state.skin)) {
    const exit = escapeNode(state);
    if (!exit?.secured) {
      state.status = `The ${exit ? exit.label.toLowerCase() : 'wall'} is not open. Secure it before you run.`;
      state.lastOutcome = 'bad';
      return { ok: false, action: 'abort', message: state.status };
    }
  }
  if (complete) {
    finish(state, 'success');
    return { ok: true, action: 'abort', message: state.status };
  }
  finish(state, 'aborted');
  state.stats.aborted += 1;
  return { ok: true, action: 'abort', message: state.status };
}

/** One-line context tag for the header: case, suspect (detective work) and file counts. */
export function heistTagLine(state: HeistState): string {
  return [
    state.context.caseId,
    state.skin.id === 'detective_case' ? state.context.suspectId : null,
    `WIT ${state.context.witnessIds.length}`,
    `CLUE ${state.context.forensicClues.length}`,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

/** Pause/speed is handled by the host; this is the deterministic speed toggle. */
export function toggleSpeed(state: HeistState): HeistOutcome {
  if (!state.config.speedEnabled) return reject(state, 'speed', 'Short operation: speed control locked.');
  state.speed = state.speed === 1 ? 2 : 1;
  state.status = `Operation speed ${state.speed}×.`;
  return { ok: true, action: 'speed', message: state.status };
}

export function executeHeistAction(
  state: HeistState,
  action: HeistAction,
  rng: RandomStream,
): HeistOutcome {
  switch (action) {
    case 'assign':
      return assignOrTake(state);
    case 'special':
      return useSpecial(state);
    case 'push':
      return pushTheCrew(state, rng);
    case 'abort':
      return abortOrExtract(state);
    case 'speed':
      return toggleSpeed(state);
  }
}

function hasWon(state: HeistState): boolean {
  if (isPrisonSkin(state.skin)) {
    return state.stats.collected >= requiredObjectives(state) && Boolean(escapeNode(state)?.secured);
  }
  if (state.skin.id === 'detective_case') return state.evidence >= state.skin.caseThreshold;
  if (state.skin.id === 'syndicate_heist') {
    return state.stats.collected >= requiredObjectives(state) && Boolean(state.nodes.find((node) => node.id === 'exit')?.secured);
  }
  return state.stats.collected >= requiredObjectives(state);
}

function responseDrain(state: HeistState, seconds: number): void {
  const pressure = 0.55 + state.heat / 100 + (state.alarm ? 0.8 : 0);
  state.responseMs = Math.max(0, state.responseMs - seconds * 1000 * pressure);
}

/** Advance work, cooling and the response clock. */
export function tickHeist(
  state: HeistState,
  deltaMs: number,
): { finished: boolean; reason: HeistEnding | null } {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_HEIST_STEP_MS);
  if (step <= 0) return { finished: false, reason: null };
  const effective = step * state.speed;
  const seconds = effective / 1000;
  state.elapsedMs += effective;

  for (const node of state.nodes) {
    if (!node.assignedCrewId || node.secured) continue;
    if (isNodeLocked(state, node)) continue;
    const crew = state.crew.find((entry) => entry.id === node.assignedCrewId);
    if (!crew) {
      node.assignedCrewId = null;
      continue;
    }
    const roleMatch = crew.role === node.role ? 1.28 : 0.68;
    const stressDrag = 1 - clamp01(crew.stress) * 0.3;
    crew.stress = clamp01(crew.stress - 0.01 * seconds);
    const rate = (12 * (crew.skill / 70) * roleMatch * PACING[state.config.intensity].work * stressDrag) /
      (1 + state.config.difficulty * 0.3);
    // Working in a watcher cone is loud and hot: the camera sees the crew do it.
    const watched = 1 + nodeExposure(state, node) * 0.7;
    node.progress = clamp(node.progress + rate * seconds, 0, node.required);
    shift(state, 'noise', node.risk * 1.05 * seconds * watched);
    shift(state, 'heat', node.risk * 0.55 * seconds * watched);
    shift(state, 'trace', (state.skin.id === 'turf_launder' ? 0.34 : 0.16) * seconds);
    if (node.progress >= node.required) secureNode(state, node);
  }

  decayMomentum(state.risk, 0.012 * seconds);
  shift(state, 'noise', -0.55 * seconds);
  shift(state, 'heat', -0.1 * seconds);
  state.trace = clamp(state.trace + (state.skin.id === 'turf_launder' ? 0.16 : 0.05) * seconds, 0, 100);
  responseDrain(state, seconds);
  updatePhase(state);

  if (state.noise >= 100 && !state.alarm) {
    state.alarm = true;
    state.stats.noiseSpikes += 1;
    state.responseMs = Math.max(0, state.responseMs - 6000);
    state.status = 'NOISE SPIKE. Patrols are converging; the response clock jumps and the streak breaks.';
    state.lastOutcome = 'bad';
    breakStreak(state.risk, 1.4);
    state.noise = 92;
  }

  if (state.responseMs <= 0 || state.heat >= 100 || state.trace >= 100) {
    breakStreak(state.risk, 2);
    finish(state, 'busted');
    return { finished: true, reason: 'busted' };
  }
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    if (hasWon(state)) finish(state, 'success');
    else finish(state, 'timeout');
    return { finished: true, reason: state.reason };
  }
  return { finished: false, reason: null };
}

export function heistScore(state: HeistState): number {
  const collected = clamp01(state.stats.collected / Math.max(1, requiredObjectives(state)));
  const loot = state.skin.id === 'detective_case'
    ? clamp01(state.evidence / Math.max(1, state.skin.caseThreshold))
    : clamp01(state.loot / totalPotentialLoot(state));
  const stealth = clamp01((100 - state.heat) / 100) * 0.6 + clamp01((100 - state.noise) / 100) * 0.4;
  const response = clamp01(state.responseMs / (state.config.responseSeconds * 1000));
  const success = state.reason === 'success' ? 1 : 0;
  return clamp01(0.34 * collected + 0.22 * loot + 0.2 * stealth + 0.14 * response + 0.1 * success);
}

export interface HeistSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeHeist(state: HeistState): HeistSummary {
  const score = round3(heistScore(state));
  const incidents: string[] = [];
  if (state.reason === 'success') incidents.push('clean_getaway');
  if (state.reason === 'busted') incidents.push('busted');
  if (state.reason === 'aborted') incidents.push('aborted');
  if (state.reason === 'timeout') incidents.push('window_closed');
  if (state.skin.id === 'detective_case' && state.caseFile.arrestable) incidents.push('case_file_opened');
  if (state.stats.warrants > 0) incidents.push('warrant_filed');
  if (state.stats.noiseSpikes > 0) incidents.push('noise_spike');
  if (state.skin.id === 'turf_launder' && state.stats.bribes > 0) incidents.push('bribe_paid');
  if (state.stats.collected >= requiredObjectives(state)) incidents.push('objectives_met');
  incidents.push(...riskIncidents(state.risk).filter((tag) => !incidents.includes(tag)));

  return {
    score,
    metrics: {
      loot: round2(state.loot),
      evidence: round2(state.evidence),
      evidenceStrength: round2(state.caseFile.evidenceStrength),
      noise: round2(state.noise),
      heat: round2(state.heat),
      trace: round2(state.trace),
      responseSeconds: round2(state.responseMs / 1000),
      collected: state.stats.collected,
      objectives: requiredObjectives(state),
      objectiveTotal: objectiveTotal(state),
      secured: state.stats.secured,
      watched: state.nodes.filter((node) => nodeExposure(state, node) >= WATCH_EXPOSURE).length,
      sightlines: heistSightlines(state).length,
      guardPosts: state.nodes.filter((node) => WATCH_KINDS.has(node.kind)).length,
      locked: state.nodes.filter((node) => isNodeLocked(state, node)).length,
      contraband: state.stats.contraband,
      assignments: state.stats.assignments,
      specials: state.stats.specials,
      bribes: state.stats.bribes,
      noiseSpikes: state.stats.noiseSpikes,
      warrants: state.stats.warrants,
      caseOpened: state.caseFile.arrestable ? 1 : 0,
      aborted: state.stats.aborted,
      speed: state.speed,
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      success: state.reason === 'success' ? 1 : 0,
      ...riskMetrics(state.risk),
    },
    incidents,
    masteryGain: round3(clamp01(0.1 + 0.25 * score)),
  };
}

export function buildHeistResult(
  state: HeistState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeHeist(state);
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

export function createSessionState(input: MinigameInput, _rng: RandomStream): { skin: HeistSkin; state: HeistState } {
  const skin = resolveHeistSkin(input);
  return { skin, state: createHeistState(input, skin) };
}
