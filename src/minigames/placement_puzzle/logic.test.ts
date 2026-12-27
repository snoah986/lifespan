import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  BAY_AREA,
  MAX_STEP_MS,
  PLACEMENT_PUZZLE_ID,
  advancePlacement,
  buildResult,
  computeScore,
  createPlacementConfig,
  createPlacementState,
  cycleSelection,
  dimsOf,
  evaluatePlacement,
  moveCursor,
  placeSelected,
  placedAtCursor,
  removeAtCursor,
  removePiece,
  selectPiece,
  setCursorCell,
  summarize,
  toggleRotation,
  type PlacementState,
  type PlacementStats,
  type PlacementSummary,
} from './logic';
import { PLACEMENT_SKINS, resolvePlacementSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function runFrames(state: PlacementState, ms: number, rng: ReturnType<typeof seeded>): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advancePlacement(state, dt, rng);
    left -= dt;
  }
}

function makeState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolvePlacementSkin(input);
  const rng = seeded(seed);
  const state = createPlacementState(createPlacementConfig(input), skin, rng);
  return { state, rng, skin };
}

function shapePiece(state: PlacementState, index: number, patch: Partial<PlacementState['pieces'][number]>): void {
  const piece = state.pieces[index];
  if (!piece) throw new Error(`missing test piece ${index}`);
  Object.assign(piece, { placed: null, rotated: false }, patch);
}

function setCursor(state: PlacementState, x: number, y: number): void {
  setCursorCell(state, x, y);
}

/** Deterministic greedy packer: tries every piece, rotation and cell, picks the best value density. */
function packBest(state: PlacementState): void {
  for (let guard = 0; guard < 20; guard++) {
    let best: { i: number; rot: boolean; x: number; y: number; density: number; value: number } | null = null;
    for (let i = 0; i < state.pieces.length; i++) {
      const piece = state.pieces[i]!;
      if (piece.placed) continue;
      const original = piece.rotated;
      for (const rot of [original, !original]) {
        piece.rotated = rot;
        const dims = dimsOf(piece);
        for (let y = 0; y < 4; y++) {
          for (let x = 0; x < 6; x++) {
            if (!evaluatePlacement(state, i, x, y).valid) continue;
            const density = piece.value / dims.area;
            if (
              !best ||
              density > best.density + 1e-9 ||
              (Math.abs(density - best.density) <= 1e-9 && piece.value > best.value)
            ) {
              best = { i, rot, x, y, density, value: piece.value };
            }
          }
        }
      }
      piece.rotated = original;
    }
    if (!best) break;
    const piece = state.pieces[best.i]!;
    piece.rotated = best.rot;
    state.selectedIndex = best.i;
    state.cursor = { x: best.x, y: best.y };
    if (placeSelected(state).kind !== 'placed') break;
  }
}

function playSession(input = sampleInput(), seed: number | string = 2): PlacementState {
  const { state, rng } = makeState(input, seed);
  let guard = 0;
  while (!state.finished && guard++ < 20) {
    packBest(state);
    runFrames(state, state.config.loadMs, rng);
  }
  return state;
}

describe('placement puzzle config', () => {
  it('scales load length and load count with difficulty and intensity', () => {
    const easy = createPlacementConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createPlacementConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.loadMs).toBeLessThanOrEqual(easy.loadMs);
    expect(hard.loadsTotal).toBeGreaterThanOrEqual(easy.loadsTotal);

    const minimal = createPlacementConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createPlacementConfig(sampleInput({ intensity: 'standard' }));
    const intense = createPlacementConfig(sampleInput({ intensity: 'intense' }));
    expect(standard.loadsTotal).toBeGreaterThanOrEqual(minimal.loadsTotal);
    expect(intense.loadsTotal).toBeGreaterThan(standard.loadsTotal);
    expect(intense.loadMs).toBeLessThan(standard.loadMs);
  });

  it('honours the target duration and clamps it into a playable window', () => {
    const short = createPlacementConfig(sampleInput({ targetDurationSec: 30 }));
    const long = createPlacementConfig(sampleInput({ targetDurationSec: 150 }));
    expect(short.sessionSeconds).toBe(30);
    expect(long.sessionSeconds).toBe(150);
    expect(long.totalMs).toBeGreaterThan(short.totalMs);
    expect(short.totalMs).toBeLessThanOrEqual(short.sessionSeconds * 1000 + short.loadsTotal * 100);
    expect(createPlacementConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createPlacementConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('loads and pieces', () => {
  it('rolls eight pieces whose area exceeds the bay, deterministically per seed', () => {
    const a = makeState(sampleInput(), 7);
    const b = makeState(sampleInput(), 7);
    expect(a.state.pieces).toHaveLength(8);
    expect(a.state.pieces.map((p) => dimsOf(p).area).reduce((sum, area) => sum + area, 0)).toBe(34);
    expect(a.state.pieces).toEqual(b.state.pieces);
    expect(a.state.targetValue).toBe(b.state.targetValue);
    expect(a.state.targetValue).toBeGreaterThan(0);
    expect(a.state.loadName).toBeTruthy();
    expect(a.state.pieces.every((piece) => piece.value >= 1)).toBe(true);
  });

  it('starts at load one with a full clock and rolls the next load when sealed', () => {
    const { state, rng } = makeState(sampleInput(), 3);
    expect(state.loadIndex).toBe(0);
    expect(state.loadRemainingMs).toBe(state.config.loadMs);
    const firstIds = state.pieces.map((piece) => piece.id);
    runFrames(state, state.config.loadMs, rng);
    expect(state.stats.loadsSealed).toBe(1);
    expect(state.elapsedMs).toBe(state.config.loadMs);
    if (state.config.loadsTotal > 1) {
      expect(state.finished).toBe(false);
      expect(state.loadIndex).toBe(1);
      expect(state.loadRemainingMs).toBe(state.config.loadMs);
      expect(state.pieces.map((piece) => piece.id)).not.toEqual(firstIds);
      expect(state.pieces.every((piece) => piece.placed === null)).toBe(true);
    }
  });

  it('seals every load and finishes at the end of the last one', () => {
    const { state, rng } = makeState(sampleInput(), 4);
    runFrames(state, state.config.totalMs + 500, rng);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(state.config.totalMs);
    expect(state.stats.loadsSealed).toBe(state.config.loadsTotal);
    expect(state.loadRemainingMs).toBe(0);
    const sealed = state.stats.loadsSealed;
    runFrames(state, 1000, rng);
    expect(state.stats.loadsSealed).toBe(sealed);
    expect(placeSelected(state).kind).toBe('idle');
  });
});

describe('controls and placement rules', () => {
  it('moves the cursor inside the bay and rotates non-square pieces', () => {
    const { state } = makeState(sampleInput(), 5);
    setCursor(state, 0, 0);
    moveCursor(state, -1, -1);
    expect(state.cursor).toEqual({ x: 0, y: 0 });
    moveCursor(state, 20, 20);
    expect(state.cursor).toEqual({ x: 5, y: 3 });

    shapePiece(state, 0, { baseW: 3, baseH: 1 });
    selectPiece(state, 0);
    expect(toggleRotation(state)).toBe(true);
    expect(dimsOf(state.pieces[0]!)).toMatchObject({ w: 1, h: 3, area: 3 });
    expect(toggleRotation(state)).toBe(true);
    expect(dimsOf(state.pieces[0]!)).toMatchObject({ w: 3, h: 1, area: 3 });

    shapePiece(state, 1, { baseW: 2, baseH: 2 });
    selectPiece(state, 1);
    expect(toggleRotation(state)).toBe(false);
  });

  it('places the selected piece, counts value, and advances the selection', () => {
    const { state } = makeState(sampleInput(), 6);
    shapePiece(state, 0, { baseW: 2, baseH: 1, value: 7, tag: 'none' });
    shapePiece(state, 1, { baseW: 1, baseH: 1, value: 3, tag: 'none' });
    selectPiece(state, 0);
    setCursor(state, 1, 1);
    const outcome = placeSelected(state);
    expect(outcome.kind).toBe('placed');
    expect(outcome.value).toBe(7);
    expect(state.stats.piecesPlaced).toBe(1);
    expect(state.pieces[0]!.placed).toEqual({ x: 1, y: 1 });
    expect(state.selectedIndex).toBe(1);
    expect(evaluatePlacement(state, 1, 1, 1).valid).toBe(false);
  });

  it('rejects out-of-bounds and overlapping tries without moving the piece', () => {
    const { state } = makeState(sampleInput(), 8);
    shapePiece(state, 0, { baseW: 2, baseH: 2, value: 6, tag: 'none' });
    shapePiece(state, 1, { baseW: 1, baseH: 1, value: 2, tag: 'none' });
    selectPiece(state, 0);
    setCursor(state, 5, 3);
    expect(placeSelected(state).kind).toBe('invalid');
    expect(state.stats.rejects).toBe(1);
    expect(state.pieces[0]!.placed).toBeNull();

    setCursor(state, 0, 0);
    expect(placeSelected(state).kind).toBe('placed');
    selectPiece(state, 1);
    setCursor(state, 1, 1);
    const overlap = placeSelected(state);
    expect(overlap.kind).toBe('invalid');
    expect(overlap.message).toBe('That space is taken');
    expect(state.stats.rejects).toBe(2);
  });

  it('keeps heavy pieces on the floor', () => {
    const { state } = makeState(sampleInput(), 9);
    shapePiece(state, 0, { baseW: 2, baseH: 1, value: 5, tag: 'heavy' });
    selectPiece(state, 0);
    setCursor(state, 0, 2);
    const high = placeSelected(state);
    expect(high.kind).toBe('invalid');
    expect(high.message).toBe('Heavy pieces must sit on the floor');
    expect(state.stats.rejects).toBe(1);
    setCursor(state, 0, 3);
    expect(placeSelected(state).kind).toBe('placed');
    expect(state.pieces[0]!.placed).toEqual({ x: 0, y: 3 });
  });

  it('stops anything being stacked above a fragile piece', () => {
    const { state } = makeState(sampleInput(), 10);
    shapePiece(state, 0, { baseW: 1, baseH: 1, value: 6, tag: 'fragile' });
    shapePiece(state, 1, { baseW: 1, baseH: 1, value: 4, tag: 'none' });
    shapePiece(state, 2, { baseW: 1, baseH: 1, value: 3, tag: 'none' });
    selectPiece(state, 0);
    setCursor(state, 2, 2);
    expect(placeSelected(state).kind).toBe('placed');

    expect(evaluatePlacement(state, 1, 2, 1)).toMatchObject({ valid: false, reason: 'Nothing may sit on a fragile piece' });
    expect(evaluatePlacement(state, 1, 2, 0)).toMatchObject({ valid: false });
    expect(evaluatePlacement(state, 1, 3, 1).valid).toBe(true);
    expect(evaluatePlacement(state, 1, 2, 3).valid).toBe(true);

    // A fragile piece cannot be tucked under an existing piece.
    shapePiece(state, 2, { baseW: 1, baseH: 1, value: 3, tag: 'fragile' });
    selectPiece(state, 1);
    setCursor(state, 0, 0);
    expect(placeSelected(state).kind).toBe('placed');
    expect(evaluatePlacement(state, 2, 0, 1)).toMatchObject({ valid: false, reason: 'Fragile pieces must stay topmost' });
    expect(evaluatePlacement(state, 2, 4, 3).valid).toBe(true);
  });

  it('removes a placed piece with the cursor and clears its keep-clear zone', () => {
    const { state } = makeState(sampleInput(), 11);
    shapePiece(state, 0, { baseW: 1, baseH: 1, value: 6, tag: 'fragile' });
    shapePiece(state, 1, { baseW: 1, baseH: 1, value: 4, tag: 'none' });
    selectPiece(state, 0);
    setCursor(state, 2, 2);
    placeSelected(state);
    selectPiece(state, 1);
    setCursor(state, 2, 2);
    expect(placedAtCursor(state)).toBe(state.pieces[0]);
    const removed = removeAtCursor(state);
    expect(removed).toBe(state.pieces[0]);
    expect(state.stats.removed).toBe(1);
    expect(state.selectedIndex).toBe(0);
    expect(evaluatePlacement(state, 1, 2, 1).valid).toBe(true);
    expect(removeAtCursor(state)).toBeNull();
  });

  it('cycles selection past placed pieces and supports removing by card', () => {
    const { state } = makeState(sampleInput(), 12);
    shapePiece(state, 0, { baseW: 1, baseH: 1, value: 5, tag: 'none' });
    selectPiece(state, 0);
    setCursor(state, 0, 0);
    placeSelected(state);
    expect(selectPiece(state, 0)).toBe(false);
    selectPiece(state, 1);
    const next = cycleSelection(state, 1);
    expect(next).not.toBeNull();
    expect(state.pieces[0]!.placed).toEqual({ x: 0, y: 0 });
    removePiece(state, 0);
    expect(state.pieces[0]!.placed).toBeNull();
    expect(state.selectedIndex).toBe(0);
  });
});

describe('packing, scoring and result', () => {
  it('a greedy packer scores well and an idle shift scores zero', () => {
    const idle = makeState(sampleInput(), 1).state;
    runFrames(idle, idle.config.totalMs + 100, makeState(sampleInput(), 1).rng);
    expect(computeScore(summarize(idle))).toBe(0);
    expect(idle.stats.piecesPlaced).toBe(0);

    const played = playSession(sampleInput(), 2);
    expect(played.finished).toBe(true);
    expect(played.stats.loadsSealed).toBe(played.config.loadsTotal);
    expect(played.stats.piecesPlaced).toBeGreaterThanOrEqual(played.config.loadsTotal * 2);
    expect(played.stats.rejects).toBe(0);
    const score = computeScore(summarize(played));
    expect(score).toBeGreaterThan(0.5);
    expect(score).toBeLessThanOrEqual(1);
  });

  it('rewards a fuller, more accurate bay than a messy one', () => {
    const base = makeState(sampleInput(), 13).state;
    const summaryWith = (stats: Partial<PlacementStats>): PlacementSummary => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.totalMs,
    });
    const good = computeScore(
      summaryWith({ loadsSealed: 4, targetsMet: 4, valueSum: 128, targetSum: 128, piecesPlaced: 16, rejects: 0, packedArea: 90 }),
    );
    const messy = computeScore(
      summaryWith({ loadsSealed: 4, targetsMet: 1, valueSum: 30, targetSum: 128, piecesPlaced: 5, rejects: 12, packedArea: 20 }),
    );
    const distracted = computeScore(
      summaryWith({ loadsSealed: 4, targetsMet: 4, valueSum: 128, targetSum: 128, piecesPlaced: 16, rejects: 0, misinputs: 8, packedArea: 90 }),
    );
    expect(good).toBeGreaterThan(0.9);
    expect(good).toBeGreaterThan(messy + 0.4);
    expect(distracted).toBeLessThan(good);
    expect(messy).toBeGreaterThan(0);
    expect(computeScore(summaryWith({}))).toBe(0);
  });

  it('builds a schema-valid result with skin attributes and incidents', () => {
    const input = sampleInput();
    const state = playSession(input, 4);
    const result = buildResult(input, summarize(state), state.skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0);
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(Object.keys(result.attributeGains)).toEqual([...state.skin.attributes]);
    expect(result.metrics.loadsSealed).toBe(state.config.loadsTotal);
    expect(result.metrics.valueRate).toBeGreaterThan(0);
    expect(result.metrics.sessionSeconds).toBeGreaterThan(0);
    expect(PLACEMENT_PUZZLE_ID).toBe('placement_puzzle');
  });

  it('names incidents for clean packing, missed targets and clumsy hands', () => {
    const base = makeState(sampleInput(), 14).state;
    const summaryWith = (stats: Partial<PlacementStats>): PlacementSummary => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.totalMs,
    });

    const clean = buildResult(
      sampleInput(),
      summaryWith({ loadsSealed: 4, targetsMet: 4, valueSum: 130, targetSum: 128, piecesPlaced: 16, rejects: 0, packedArea: 90 }),
      PLACEMENT_SKINS.loading,
      { autoResolved: false },
    );
    expect(clean.incidents).toContain('clean_pack');
    expect(clean.incidents).toContain('targets_met_all');

    const clumsy = buildResult(
      sampleInput(),
      summaryWith({ loadsSealed: 4, targetsMet: 0, valueSum: 10, targetSum: 128, piecesPlaced: 2, rejects: 12, packedArea: 6 }),
      PLACEMENT_SKINS.loading,
      { autoResolved: false },
    );
    expect(clumsy.incidents).toContain('clumsy_hands');

    const empty = buildResult(
      sampleInput(),
      summaryWith({ loadsSealed: 4, piecesPlaced: 0 }),
      PLACEMENT_SKINS.loading,
      { autoResolved: false },
    );
    expect(empty.incidents).toContain('empty_bay');
  });

  it('keeps the bay area constant', () => {
    expect(BAY_AREA).toBe(24);
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1950s') =>
    resolvePlacementSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

  it('routes trades to their own workplace', () => {
    expect(skinFor('warehouse_loading_1950s', 'warehouse_hand').id).toBe('loading');
    expect(skinFor('cargo_packing_1990s', 'freight_handler', '1990s').id).toBe('loading');
    expect(skinFor('shop_window_1960s', 'window_dresser', '1960s').id).toBe('window');
    expect(skinFor('composing_room_1970s', 'typesetter', '1970s').id).toBe('layout');
    expect(skinFor('circuit_board_1980s', 'electronics_assembler', '1980s').id).toBe('board');
  });

  it('gives each trade its own wording and a palette by decade', () => {
    const loading = skinFor('warehouse_loading_1950s', 'warehouse_hand', '1950s');
    const board = skinFor('circuit_board_1980s', 'electronics_assembler', '1980s');
    expect(loading.venue).toBe('THE LOADING BAY');
    expect(board.venue).toBe('THE CIRCUIT BENCH');
    expect(loading.hint).toMatch(/F must stay clear above/);
    expect(loading.itemNames.join(' ')).not.toMatch(/module|headline|mannequin/i);
    expect(loading.palette.bg).not.toBe(board.palette.bg);
  });

  it('has four skins covering the decades from the 1950s to the 2020s', () => {
    expect(Object.keys(PLACEMENT_SKINS).sort()).toEqual(['board', 'layout', 'loading', 'window']);
    const decades = ['1950s', '1960s', '1970s', '1980s', '1990s', '2020s'];
    const colours = new Set(
      decades.map((decade) => skinFor(`warehouse_loading_${decade}`, 'warehouse_hand', decade).palette.bg),
    );
    expect(colours.size).toBeGreaterThanOrEqual(5);
  });
});
