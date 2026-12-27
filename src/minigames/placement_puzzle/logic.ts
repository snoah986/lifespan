/**
 * Placement Puzzle — pure bay-packing simulation.
 *
 * Each load gives a 6×4 bay and eight pieces with sizes, values and an optional rule: F (fragile)
 * must have nothing stacked above it, H (heavy) must sit on the floor. Place pieces, rotate them,
 * leave out what does not fit, and seal the load when its clock runs out. Nothing here touches the
 * DOM or a clock: the host feeds frames and normalised actions, and the seeded rng rolls loads.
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
import type { PlacementSkin } from './skins';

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

export const PLACEMENT_PUZZLE_ID = 'placement_puzzle';
export const MAX_STEP_MS = 100;
export const BAY_COLS = 6;
export const BAY_ROWS = 4;
export const BAY_AREA = BAY_COLS * BAY_ROWS;
export const TRAY_SIZE = 8;

/** The pool shuffled for each load: areas total 34 cells against a 24-cell bay. */
export const PIECE_TEMPLATES: readonly (readonly [number, number])[] = [
  [1, 1],
  [2, 1],
  [3, 1],
  [4, 1],
  [2, 2],
  [3, 2],
  [2, 3],
  [4, 2],
];

export const PLACEMENT_PACING: Readonly<Record<Intensity, { loadMult: number }>> = {
  minimal: { loadMult: 1.2 },
  standard: { loadMult: 1 },
  intense: { loadMult: 0.8 },
};

export type PlacementTag = 'none' | 'fragile' | 'heavy';

export interface PlacementConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly loadsTotal: number;
  readonly loadMs: number;
  readonly totalMs: number;
  readonly bayCols: number;
  readonly bayRows: number;
  readonly bayArea: number;
  readonly referenceTarget: number;
}

export interface PlacementPiece {
  id: string;
  label: string;
  baseW: number;
  baseH: number;
  value: number;
  tag: PlacementTag;
  rotated: boolean;
  placed: { x: number; y: number } | null;
}

export interface PlacementStats {
  loadsSealed: number;
  targetsMet: number;
  valueSum: number;
  targetSum: number;
  piecesPlaced: number;
  rejects: number;
  /** Presses beyond what one piece could reasonably need: button mashing, not a different plan. */
  misinputs: number;
  /** For each van filled: the share of its clock still left, by how good the load was. */
  spareClock: number;
  removed: number;
  packedArea: number;
  bestLoadValue: number;
}

export interface PlacementState {
  readonly config: PlacementConfig;
  readonly skin: PlacementSkin;
  elapsedMs: number;
  loadIndex: number;
  loadRemainingMs: number;
  /** The last load that filled its van. */
  fullAt?: number;
  loadName: string;
  pieces: PlacementPiece[];
  targetValue: number;
  selectedIndex: number;
  cursor: { x: number; y: number };
  stats: PlacementStats;
  lastMessage: string | null;
  finished: boolean;
}

export interface PlacementTick {
  finished: boolean;
}

export type PlacementOutcomeKind = 'placed' | 'invalid' | 'idle';

export interface PlacementOutcome {
  readonly kind: PlacementOutcomeKind;
  readonly value: number;
  readonly message: string;
}

export interface PlacementCheck {
  readonly valid: boolean;
  readonly reason?: string;
}

export interface PlacementSummary {
  readonly stats: PlacementStats;
  readonly config: PlacementConfig;
  readonly skinId: PlacementSkin['id'];
  readonly elapsedMs: number;
}

/* ------------------------------------------------------------------ setup */

export function createPlacementConfig(input: MinigameInput): PlacementConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));
  const pacing = PLACEMENT_PACING[intensity];
  const baseLoadMs = Math.max(6000, lerp(24000, 15000, difficulty) * pacing.loadMult);
  const loadsTotal = Math.max(1, Math.round((sessionSeconds * 1000) / baseLoadMs));
  const loadMs = Math.max(5000, Math.round(sessionSeconds * 1000 / loadsTotal));
  const referenceTarget = Math.max(1, Math.round(BAY_AREA * 1.35));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    loadsTotal,
    loadMs,
    totalMs: loadMs * loadsTotal,
    bayCols: BAY_COLS,
    bayRows: BAY_ROWS,
    bayArea: BAY_AREA,
    referenceTarget,
  };
}

/* ------------------------------------------------------------------ pieces */

export function dimsOf(piece: PlacementPiece): { w: number; h: number; area: number } {
  const w = piece.rotated ? piece.baseH : piece.baseW;
  const h = piece.rotated ? piece.baseW : piece.baseH;
  return { w, h, area: w * h };
}

function rollLoad(state: PlacementState, rng: RandomStream): void {
  const cfg = state.config;
  const templates = PIECE_TEMPLATES.map(([w, h]) => [w, h] as [number, number]);
  for (let i = templates.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = templates[i]!;
    templates[i] = templates[j]!;
    templates[j] = tmp;
  }

  const fragileChance = 0.14 + 0.2 * cfg.difficulty;
  const heavyChance = 0.1 + 0.18 * cfg.difficulty;
  const pieces: PlacementPiece[] = [];
  let areaSum = 0;
  let valueSum = 0;

  for (let i = 0; i < TRAY_SIZE; i++) {
    let [w, h] = templates[i] ?? [1, 1];
    if (rng.next() < 0.45) {
      const tmp = w;
      w = h;
      h = tmp;
    }
    const area = w * h;
    const tagRoll = rng.next();
    const tag: PlacementTag =
      tagRoll < fragileChance ? 'fragile' : tagRoll < fragileChance + heavyChance ? 'heavy' : 'none';
    const value = Math.max(1, Math.round(area * (1.1 + rng.next() * 0.6) + (tag !== 'none' ? 1 : 0)));
    const names = state.skin.itemNames;
    const label = names[rng.int(0, names.length - 1)] ?? 'Item';
    pieces.push({
      id: `piece-${state.loadIndex}-${i}`,
      label,
      baseW: w,
      baseH: h,
      value,
      tag,
      rotated: false,
      placed: null,
    });
    areaSum += area;
    valueSum += value;
  }

  state.pieces = pieces;
  state.targetValue = Math.max(1, Math.round(cfg.bayArea * (valueSum / Math.max(1, areaSum)) * 0.95));
  const loadNames = state.skin.loadNames;
  state.loadName = loadNames[state.loadIndex % loadNames.length] ?? `Load ${state.loadIndex + 1}`;
  state.selectedIndex = 0;
  state.cursor = { x: Math.floor(cfg.bayCols / 2) - 1, y: Math.max(0, Math.floor(cfg.bayRows / 2) - 1) };
  state.lastMessage = `Load ${state.loadIndex + 1}: ${state.loadName} — target value ${state.targetValue}`;
}

export function createPlacementState(
  config: PlacementConfig,
  skin: PlacementSkin,
  rng: RandomStream,
): PlacementState {
  const state: PlacementState = {
    config,
    skin,
    elapsedMs: 0,
    loadIndex: 0,
    loadRemainingMs: config.loadMs,
    loadName: '',
    pieces: [],
    targetValue: 1,
    selectedIndex: 0,
    cursor: { x: 2, y: 1 },
    stats: {
      loadsSealed: 0,
      targetsMet: 0,
      valueSum: 0,
      targetSum: 0,
      piecesPlaced: 0,
      rejects: 0,
      misinputs: 0,
      spareClock: 0,
      removed: 0,
      packedArea: 0,
      bestLoadValue: 0,
    },
    lastMessage: null,
    finished: false,
  };
  rollLoad(state, rng);
  return state;
}

export function selectedPiece(state: PlacementState): PlacementPiece | null {
  if (state.selectedIndex < 0) return null;
  const piece = state.pieces[state.selectedIndex];
  return piece && !piece.placed ? piece : null;
}

/* ------------------------------------------------------------------ actions */

export function moveCursor(state: PlacementState, dx: number, dy: number): void {
  if (state.finished) return;
  state.cursor.x = clamp(state.cursor.x + dx, 0, state.config.bayCols - 1);
  state.cursor.y = clamp(state.cursor.y + dy, 0, state.config.bayRows - 1);
}

export function setCursorCell(state: PlacementState, x: number, y: number): void {
  if (state.finished) return;
  state.cursor.x = clamp(Math.round(x), 0, state.config.bayCols - 1);
  state.cursor.y = clamp(Math.round(y), 0, state.config.bayRows - 1);
}

/** Select an unplaced piece by index; a placed piece is passed over. */
export function selectPiece(state: PlacementState, index: number): boolean {
  if (state.finished) return false;
  const piece = state.pieces[index];
  if (!piece || piece.placed) return false;
  state.selectedIndex = index;
  return true;
}

/** Cycle the selection through the pieces still on the tray. */
export function cycleSelection(state: PlacementState, delta: 1 | -1): PlacementPiece | null {
  if (state.finished) return null;
  const available = state.pieces.map((piece, index) => (piece.placed ? -1 : index)).filter((index) => index >= 0);
  if (available.length === 0) {
    state.selectedIndex = -1;
    return null;
  }
  const current = available.indexOf(state.selectedIndex);
  const next = current < 0 ? (delta > 0 ? 0 : available.length - 1) : (current + delta + available.length) % available.length;
  state.selectedIndex = available[next] ?? available[0] ?? -1;
  return state.pieces[state.selectedIndex] ?? null;
}

/** Rotate the selected piece if it is not square. Returns true when its shape changed. */
export function toggleRotation(state: PlacementState): boolean {
  if (state.finished) return false;
  const piece = selectedPiece(state);
  if (!piece) return false;
  if (piece.baseW === piece.baseH) {
    state.lastMessage = `${piece.label} is square — turning it changes nothing`;
    return false;
  }
  piece.rotated = !piece.rotated;
  const dims = dimsOf(piece);
  state.lastMessage = `${piece.label} turned to ${dims.w}×${dims.h}`;
  return true;
}

function occupancyFrom(state: PlacementState): { occupied: boolean[]; keepClear: boolean[] } {
  const { bayCols: cols, bayRows: rows } = state.config;
  const occupied = new Array<boolean>(cols * rows).fill(false);
  const keepClear = new Array<boolean>(cols * rows).fill(false);
  for (const piece of state.pieces) {
    if (!piece.placed) continue;
    const { w, h } = dimsOf(piece);
    const px = piece.placed.x;
    const py = piece.placed.y;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const c = px + dx;
        const r = py + dy;
        if (c >= 0 && c < cols && r >= 0 && r < rows) occupied[r * cols + c] = true;
      }
    }
    if (piece.tag === 'fragile') {
      for (let r = 0; r < py; r++) {
        for (let dx = 0; dx < w; dx++) {
          const c = px + dx;
          if (c >= 0 && c < cols && r >= 0 && r < rows) keepClear[r * cols + c] = true;
        }
      }
    }
  }
  return { occupied, keepClear };
}

/** Check a piece (with its current rotation) at a top-left cell. */
export function evaluatePlacement(state: PlacementState, pieceIndex: number, x: number, y: number): PlacementCheck {
  const piece = state.pieces[pieceIndex];
  if (!piece) return { valid: false, reason: 'No such piece' };
  if (piece.placed) return { valid: false, reason: `${piece.label} is already in the bay` };
  const { bayCols: cols, bayRows: rows } = state.config;
  const { w, h } = dimsOf(piece);

  if (x < 0 || y < 0 || x + w > cols || y + h > rows) {
    return { valid: false, reason: 'Outside the bay' };
  }
  if (piece.tag === 'heavy' && y + h !== rows) {
    return { valid: false, reason: 'Heavy pieces must sit on the floor' };
  }

  const { occupied, keepClear } = occupancyFrom(state);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const index = (y + dy) * cols + (x + dx);
      if (occupied[index]) return { valid: false, reason: 'That space is taken' };
      if (keepClear[index]) return { valid: false, reason: 'Nothing may sit on a fragile piece' };
    }
  }
  if (piece.tag === 'fragile') {
    for (let r = 0; r < y; r++) {
      for (let dx = 0; dx < w; dx++) {
        if (occupied[r * cols + (x + dx)]) {
          return { valid: false, reason: 'Fragile pieces must stay topmost' };
        }
      }
    }
  }
  return { valid: true };
}

/** Place the selected piece at the cursor. Invalid tries are counted, not hidden. */
export function placeSelected(state: PlacementState): PlacementOutcome {
  if (state.finished) return { kind: 'idle', value: 0, message: 'Session complete' };
  const piece = selectedPiece(state);
  if (!piece) return { kind: 'idle', value: 0, message: 'Every piece is already in the bay' };

  const check = evaluatePlacement(state, state.selectedIndex, state.cursor.x, state.cursor.y);
  if (!check.valid) {
    state.stats.rejects += 1;
    const message = check.reason ?? 'It does not fit';
    state.lastMessage = message;
    return { kind: 'invalid', value: 0, message };
  }

  piece.placed = { x: state.cursor.x, y: state.cursor.y };
  state.stats.piecesPlaced += 1;
  noteFullVan(state);
  const message = `${piece.label} placed — value ${piece.value}`;
  state.lastMessage = message;

  const next = cycleSelection(state, 1);
  if (!next) state.selectedIndex = -1;
  return { kind: 'placed', value: piece.value, message };
}

/** Whether any piece still in the tray would go in somewhere, either way round. */
export function anythingFits(state: PlacementState): boolean {
  return state.pieces.some((piece, index) => {
    if (piece.placed) return false;
    const was = piece.rotated;
    try {
      for (const rotated of [false, true]) {
        piece.rotated = rotated;
        for (let y = 0; y < state.config.bayRows; y++) for (let x = 0; x < state.config.bayCols; x++) if (evaluatePlacement(state, index, x, y).valid) return true;
      }
      return false;
    } finally { piece.rotated = was; }
  });
}

/** A full van with time left on its clock counts for a little more, by how good the load is. Once for each load. */
function noteFullVan(state: PlacementState): void {
  if (state.fullAt === state.loadIndex || anythingFits(state)) return;
  state.fullAt = state.loadIndex;
  const loaded = state.pieces.reduce((sum, p) => sum + (p.placed ? p.value : 0), 0);
  state.stats.spareClock += clamp01(state.loadRemainingMs / Math.max(1, state.config.loadMs)) * clamp01(loaded / Math.max(1, state.targetValue));
}

/** Take a placed piece out of the bay and put it back in hand. */
export function removePiece(state: PlacementState, index: number): PlacementPiece | null {
  if (state.finished) return null;
  const piece = state.pieces[index];
  if (!piece || !piece.placed) return null;
  piece.placed = null;
  state.stats.removed += 1;
  state.selectedIndex = index;
  state.lastMessage = `${piece.label} returned to the tray`;
  return piece;
}

export function placedAtCursor(state: PlacementState): PlacementPiece | null {
  const { bayCols: cols } = state.config;
  for (const piece of state.pieces) {
    if (!piece.placed) continue;
    const { w, h } = dimsOf(piece);
    const dx = state.cursor.x - piece.placed.x;
    const dy = state.cursor.y - piece.placed.y;
    if (dx >= 0 && dx < w && dy >= 0 && dy < h) return piece;
  }
  void cols;
  return null;
}

/** Remove whichever placed piece covers the cursor cell. */
export function removeAtCursor(state: PlacementState): PlacementPiece | null {
  if (state.finished) return null;
  const piece = placedAtCursor(state);
  if (!piece) {
    state.lastMessage = 'No piece to remove here';
    return null;
  }
  const index = state.pieces.indexOf(piece);
  return removePiece(state, index);
}

/* ----------------------------------------------------------------- advance */

export function sealCurrentLoad(state: PlacementState): { value: number; target: number; area: number } {
  let value = 0;
  let area = 0;
  for (const piece of state.pieces) {
    if (!piece.placed) continue;
    value += piece.value;
    area += dimsOf(piece).area;
  }
  const stats = state.stats;
  stats.loadsSealed += 1;
  stats.valueSum += value;
  stats.targetSum += state.targetValue;
  stats.packedArea += area;
  stats.bestLoadValue = Math.max(stats.bestLoadValue, value);
  if (value >= state.targetValue) stats.targetsMet += 1;
  return { value, target: state.targetValue, area };
}

export function advancePlacement(state: PlacementState, dtMs: number, rng: RandomStream): PlacementTick {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const totalMs = state.config.totalMs;
  let remaining = Math.min(dtMs, MAX_STEP_MS, Math.max(0, totalMs - state.elapsedMs));
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }

  while (remaining > 0 && !state.finished) {
    const step = Math.min(remaining, state.loadRemainingMs);
    state.elapsedMs += step;
    state.loadRemainingMs -= step;
    remaining -= step;
    if (state.loadRemainingMs <= 1e-6) {
      sealCurrentLoad(state);
      if (state.loadIndex + 1 >= state.config.loadsTotal) {
        state.elapsedMs = totalMs;
        state.loadRemainingMs = 0;
        state.finished = true;
      } else {
        state.loadIndex += 1;
        rollLoad(state, rng);
        state.loadRemainingMs = state.config.loadMs;
      }
    }
  }
  return { finished: state.finished };
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: PlacementState): PlacementSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.totalMs),
  };
}

export function valueRate(summary: PlacementSummary): number {
  return summary.stats.targetSum > 0 ? clamp01(summary.stats.valueSum / summary.stats.targetSum) : 0;
}

export function fillRate(summary: PlacementSummary): number {
  return clamp01(summary.stats.packedArea / Math.max(1, summary.config.loadsTotal * summary.config.bayArea));
}

export function precisionRate(summary: PlacementSummary): number {
  const total = summary.stats.piecesPlaced + summary.stats.rejects + summary.stats.misinputs;
  return total > 0 ? clamp01(summary.stats.piecesPlaced / total) : 0;
}

export function targetRate(summary: PlacementSummary): number {
  return summary.stats.loadsSealed > 0 ? clamp01(summary.stats.targetsMet / summary.stats.loadsSealed) : 0;
}

export function computeScore(summary: PlacementSummary): number {
  const precision = precisionRate(summary);
  const workScore =
    0.6 * valueRate(summary) +
      0.15 * fillRate(summary) +
      0.15 * precision +
      0.1 * targetRate(summary);
  // A good load still matters most, but chaotic inputs should lose more than tidy, deliberate work.
  // A full van with time to spare is worth a little more.
  const quick = clamp01(summary.stats.spareClock / Math.max(1, summary.config.loadsTotal));
  return clamp01(workScore * (0.55 + 0.45 * precision) + 0.12 * quick);
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: PlacementSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    loadsSealed: stats.loadsSealed,
    loadsTotal: config.loadsTotal,
    targetsMet: stats.targetsMet,
    valueSum: round3(stats.valueSum),
    targetSum: round3(stats.targetSum),
    valueRate: round3(valueRate(summary)),
    fillRate: round3(fillRate(summary)),
    precision: round3(precisionRate(summary)),
    targetRate: round3(targetRate(summary)),
    piecesPlaced: stats.piecesPlaced,
    rejects: stats.rejects,
    misinputs: stats.misinputs,
    spareClock: round3(stats.spareClock),
    removed: stats.removed,
    packedArea: stats.packedArea,
    bestLoadValue: round3(stats.bestLoadValue),
    loadMs: config.loadMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: PlacementSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: PlacementSummary): string[] {
  const { stats } = summary;
  const incidents: string[] = [];
  if (stats.loadsSealed > 0 && stats.targetsMet === stats.loadsSealed) incidents.push('targets_met_all');
  if (stats.rejects === 0 && stats.piecesPlaced >= Math.max(1, stats.loadsSealed * 2)) incidents.push('clean_pack');
  if (stats.rejects >= Math.max(3, stats.loadsSealed * 2)) incidents.push('clumsy_hands');
  if (stats.loadsSealed > 0 && stats.piecesPlaced === 0) incidents.push('empty_bay');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: PlacementSummary,
  skin: PlacementSkin,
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
