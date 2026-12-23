/**
 * Boxing scene logic — pure simulation for design book §8a.
 *
 * Side-on boxing: read the opponent's tells, slip or duck, guard, counter, manage breath,
 * survive knockdowns and win rounds on the judges' cards. No DOM, no clock, no Math.random:
 * everything is deterministic from the input and elapsed simulation time.
 */
import { Fx, type BotWarning, type InputState } from '../../../kit';
import type { MinigameInput } from '../../../types';
import type { SceneContext, SceneDebug, SceneFrame, SceneResult } from '../contract';

export type OpponentId = 'swarmer' | 'counter' | 'dancer' | 'old_pro' | 'heavy';
export type PunchKind = 'jab' | 'cross' | 'body' | 'feint';
export type PlayerPunchKind = 'jab' | 'big' | 'hook' | 'body';
export type RoundPhase = 'calm' | 'twist' | 'finish';

export interface OpponentDef {
  readonly id: OpponentId;
  readonly name: string;
  readonly corner: readonly string[];
  readonly gapMod: number;
  readonly windupMod: number;
  readonly breathCostMod: number;
  readonly recoverMod: number;
  readonly evadeBreath: number;
  readonly counterWindowMod: number;
}

export const OPPONENT_ORDER: readonly OpponentId[] = ['swarmer', 'counter', 'dancer', 'old_pro', 'heavy'];

export const OPPONENTS: Readonly<Record<OpponentId, OpponentDef>> = {
  swarmer: {
    id: 'swarmer',
    name: 'THE SWARMER',
    corner: ['He never stops. Make him miss and he tires.', 'He swings wide when he is tired. Step in.'],
    gapMod: 0.72,
    windupMod: 1,
    breathCostMod: 1.45,
    recoverMod: 0.72,
    evadeBreath: 0.05,
    counterWindowMod: 1,
  },
  counter: {
    id: 'counter',
    name: 'THE COUNTER-PUNCHER',
    corner: ['He waits for wild swings. Jab and step out.', 'He drops his left after he misses. Counter.'],
    gapMod: 1.02,
    windupMod: 1,
    breathCostMod: 1,
    recoverMod: 1,
    evadeBreath: 0.03,
    counterWindowMod: 1,
  },
  dancer: {
    id: 'dancer',
    name: 'THE DANCER',
    corner: ['He circles left all night. Step in and cut him off.', 'He always circles the same way. Do not chase.'],
    gapMod: 0.95,
    windupMod: 1,
    breathCostMod: 0.95,
    recoverMod: 1.1,
    evadeBreath: 0.03,
    counterWindowMod: 1.2,
  },
  old_pro: {
    id: 'old_pro',
    name: 'THE OLD PRO',
    corner: ['He fakes every third punch. Do not bite.', 'He cannot take a body shot. Go low.'],
    gapMod: 1,
    windupMod: 1,
    breathCostMod: 0.9,
    recoverMod: 1.15,
    evadeBreath: 0.03,
    counterWindowMod: 1,
  },
  heavy: {
    id: 'heavy',
    name: 'THE HEAVY',
    corner: ['One big right hand. Watch the shoulder.', 'He is slow. Make him work and he fades.'],
    gapMod: 1.28,
    windupMod: 1.18,
    breathCostMod: 0.9,
    recoverMod: 1,
    evadeBreath: 0.02,
    counterWindowMod: 1.05,
  },
};

interface OppPunchSpec {
  readonly high: boolean;
  readonly points: number;
  readonly damage: number;
  readonly cost: number;
}
export const OPP_PUNCH: Readonly<Record<PunchKind, OppPunchSpec>> = {
  jab: { high: true, points: 0.85, damage: 1, cost: 0.055 },
  cross: { high: true, points: 1.5, damage: 1.55, cost: 0.09 },
  body: { high: false, points: 1, damage: 1.25, cost: 0.07 },
  feint: { high: true, points: 0, damage: 0, cost: 0.02 },
};

interface PlayerPunchSpec {
  readonly gain: number;
  readonly damage: number;
  readonly cost: number;
  readonly cooldownMs: number;
}
export const PLAYER_PUNCH: Readonly<Record<PlayerPunchKind, PlayerPunchSpec>> = {
  jab: { gain: 0.5, damage: 1, cost: 0.07, cooldownMs: 210 },
  big: { gain: 1, damage: 1.8, cost: 0.15, cooldownMs: 430 },
  hook: { gain: 0.82, damage: 1.5, cost: 0.12, cooldownMs: 330 },
  body: { gain: 0.62, damage: 1.15, cost: 0.09, cooldownMs: 260 },
};

/* -------------------------------------------------------------- tuning */

export const BIG_RIGHT_HOLD_MS = 180;
export const TAP_WINDOW_MS = 150;
export const EVADE_EARLY_FRACTION = 0.3;
export const EVADE_LATE_GRACE_MS = 45;
export const BASE_COUNTER_WINDOW_MS = 500;
export const PLAYER_DOWN_BASE = 5;
export const PLAYER_DOWN_STEP = 1;
export const OPP_DOWN_BASE = 12;
export const OPP_DOWN_STEP = 5;
export const RISE_NEED = 4;
export const COUNT_STEP_MS = 540;
export const COUNT_START_MS = 600;
export const COUNT_TO_KO = 10;
export const STOP_FRACTION = 0.9;
export const TIRED_ON = 0.28;
export const TIRED_OFF = 0.42;
export const TIRED_OPEN_MS = 900;
export const TIRED_DROP_EVERY_MS = 2100;
export const AGGRESSION_PTS = 0.28;
export const BLOCK_PENALTY = 0.5;
export const WHIFF_PENALTY = 0.45;
export const COUNTER_PENALTY = 0.65;
export const COUNTER_BONUS_PER = 0.01;
export const COUNTER_BONUS_CAP = 0.06;

/* -------------------------------------------------------------- virtual fx coords (1920x1080) */
export const V_PLAYER_X = 768;
export const V_OPP_X = 1152;
export const V_PLAYER_HEAD_X = 790;
export const V_OPP_HEAD_X = 1140;
export const V_HEAD_Y = 380;
export const V_CHEST_Y = 560;
export const V_CENTER_X = 960;
export const V_CENTER_Y = 540;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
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

export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function hash01(seed: number): number {
  let x = (Math.trunc(seed) | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export function chooseOpponent(input: MinigameInput): { id: OpponentId; index: number } {
  const raw = input.params?.opponent;
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase();
    const match = OPPONENT_ORDER.find(
      (id) => id === key || id.replace('_', ' ') === key || OPPONENTS[id].name.toLowerCase().includes(key),
    );
    if (match) return { id: match, index: OPPONENT_ORDER.indexOf(match) };
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const index = ((Math.trunc(raw) % OPPONENT_ORDER.length) + OPPONENT_ORDER.length) % OPPONENT_ORDER.length;
    return { id: OPPONENT_ORDER[index]!, index };
  }
  const h = hashText(`${input.skin.id}|${input.skin.jobId}|${input.year}|${input.city}`);
  const index = h % OPPONENT_ORDER.length;
  return { id: OPPONENT_ORDER[index]!, index };
}

export function playerAid(input: MinigameInput, form: number): number {
  const attrs = (input.attributes ?? {}) as Record<string, unknown>;
  const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const attrAvg = clamp01((num(attrs.coordination, 10) + num(attrs.resilience, 10) + num(attrs.stamina, 10)) / 3 / 20);
  const mastery = clamp01(num(input.mastery, 0) / 8);
  const formPart = clamp01(form / 100);
  return clamp01(0.55 * attrAvg + 0.25 * mastery + 0.2 * formPart);
}

/* -------------------------------------------------------------- timeline */

export interface RoundSlot {
  readonly index: number;
  readonly startMs: number;
  readonly activeEndMs: number;
  readonly endMs: number;
}
export interface Timeline {
  readonly durationMs: number;
  readonly roundCount: number;
  readonly intermissionMs: number;
  readonly activeMs: number;
  readonly slots: readonly RoundSlot[];
}

export function roundCountFor(durationMs: number): number {
  return durationMs <= 45000 ? 1 : 3;
}

export function buildTimeline(durationMs: number): Timeline {
  const roundCount = roundCountFor(durationMs);
  const intermissionMs = roundCount > 1 ? Math.min(2200, Math.max(1500, Math.round(durationMs * 0.03))) : 0;
  const activeMs = (durationMs - (roundCount - 1) * intermissionMs) / roundCount;
  const slots: RoundSlot[] = [];
  let t = 0;
  for (let i = 0; i < roundCount; i++) {
    const startMs = t;
    const activeEndMs = startMs + activeMs;
    const endMs = activeEndMs + (i < roundCount - 1 ? intermissionMs : 0);
    slots.push({ index: i, startMs, activeEndMs, endMs });
    t = endMs;
  }
  return { durationMs, roundCount, intermissionMs, activeMs, slots };
}

/* -------------------------------------------------------------- state */

export interface OppTell {
  readonly serial: number;
  readonly kind: PunchKind;
  readonly startMs: number;
  readonly impactMs: number;
  resolved: boolean;
  evaded: boolean;
  blocked: boolean;
  hit: boolean;
}

export interface DownState {
  readonly serial: number;
  readonly startMs: number;
  count: number;
  nextCountAtMs: number;
  progress: number;
  nextAction: 'left' | 'right';
}

export interface BoxState {
  readonly difficulty: number;
  readonly form: number;
  readonly aid: number;
  readonly opponent: OpponentDef;
  readonly opponentIndex: number;
  readonly camera: SceneContext['camera'];
  readonly sound: SceneContext['sound'];
  readonly fx: Fx;

  durationMs: number;
  timeline: Timeline;
  roundCount: number;

  elapsedMs: number;
  roundIndex: number;
  roundStartMs: number;
  roundOpen: boolean;
  intermissionActive: boolean;
  intermissionEndMs: number;
  cornerLine: string | null;
  fightOver: boolean;
  stopped: boolean;
  stoppageWin: boolean;
  stopAtMs: number;
  requestEnd: boolean;

  rangePos: number;
  breath: number;
  oppBreath: number;
  guardHeld: boolean;
  pointerGuard: boolean;
  pointerDownOnSelf: boolean;
  pointerDragY: number;
  pointerDragUsed: boolean;

  lastUpPressMs: number;
  lastDownPressMs: number;
  lastRightPressMs: number;
  lastAltPressMs: number;
  slipVisualUntilMs: number;
  duckVisualUntilMs: number;
  punchVisualUntilMs: number;
  punchVisualKind: PlayerPunchKind;
  hitVisualUntilMs: number;
  punchReadyAtMs: number;
  confirmUsed: boolean;

  oppTell: OppTell | null;
  oppNextTellAtMs: number;
  oppPunchCount: number;
  oppPoseUntilMs: number;
  oppTiredPoseUntilMs: number;
  oppOpenKind: 'none' | 'counter' | 'tired';
  oppOpenUntilMs: number;
  oppTired: boolean;
  oppTiredWarned: boolean;
  oppNextTiredOpenAtMs: number;
  oppDamage: number;
  oppDown: DownState | null;
  oppKnockdowns: number;
  lastCounterTellAtMs: number;

  playerDamage: number;
  playerDown: DownState | null;
  playerKnockdowns: number;

  roundShares: number[];
  playerRoundPts: number;
  oppRoundPts: number;
  playerTotalPts: number;
  oppTotalPts: number;
  oppDownThisRound: boolean;
  playerDownThisRound: boolean;
  roundHurt: boolean;
  countersLanded: number;
  punchesLanded: number;
  punchesThrown: number;
  punchesMissed: number;
  slipsMade: number;
  blocksMade: number;
  hitsTaken: number;
  knockdownsFor: number;
  knockdownsAgainst: number;

  crowd: number;
  lastCrowdSoundMs: number;

  warnings: BotWarning[];
  tellSerial: number;
  openSerial: number;
  downSerial: number;
}

/* -------------------------------------------------------------- helpers */

function addPlayerPts(state: BoxState, points: number): void {
  state.playerRoundPts += points;
  state.playerTotalPts += points;
}
function addOppPts(state: BoxState, points: number): void {
  state.oppRoundPts += points;
  state.oppTotalPts += points;
}

function pushWarning(state: BoxState, warning: BotWarning): void {
  state.warnings.push(warning);
}

function addCrowd(state: BoxState, amount: number): void {
  state.crowd = clamp01(state.crowd + amount);
}

export function roundPhase(state: BoxState): RoundPhase {
  if (state.roundCount > 1) {
    if (state.roundIndex <= 0) return 'calm';
    if (state.roundIndex === 1) return 'twist';
    return 'finish';
  }
  const slot = state.timeline.slots[state.roundIndex] ?? state.timeline.slots[0]!;
  const p = clamp01((state.elapsedMs - slot.startMs) / Math.max(1, slot.activeEndMs - slot.startMs));
  if (p < 0.4) return 'calm';
  if (p < 0.75) return 'twist';
  return 'finish';
}

export function habitActive(state: BoxState): boolean {
  return state.roundCount > 1 ? state.roundIndex >= 1 : roundPhase(state) !== 'calm';
}

function isFinalPhase(state: BoxState): boolean {
  if (state.roundCount > 1) return state.roundIndex >= state.roundCount - 1;
  return roundPhase(state) === 'finish';
}

function roundModifier(state: BoxState): number {
  if (state.roundCount > 1) return state.roundIndex === 0 ? 1.12 : state.roundIndex === 1 ? 0.97 : 0.84;
  const phase = roundPhase(state);
  return phase === 'calm' ? 1.1 : phase === 'twist' ? 0.96 : 0.84;
}

function oppSwing(state: BoxState): { gap: number; points: number } {
  if (!isFinalPhase(state)) return { gap: 1, points: 1 };
  const behind = state.oppTotalPts + 0.001 < state.playerTotalPts;
  return behind ? { gap: 0.86, points: 1.1 } : { gap: 1, points: 1 };
}

function playerComeback(state: BoxState): number {
  if (!isFinalPhase(state)) return 1;
  return state.playerTotalPts + 0.001 < state.oppTotalPts ? 1.12 : 1;
}

export function tellWindupMs(state: BoxState): number {
  const base = 620 - 280 * state.difficulty;
  return Math.max(280, Math.round(base * state.opponent.windupMod));
}

function nextGapMs(state: BoxState): number {
  const base = lerp(950, 500, state.difficulty);
  const tiredMod = state.opponent.id === 'swarmer' && state.oppTired ? 1.4 : state.oppTired ? 1.12 : 1;
  const variation = 0.88 + 0.24 * hash01(state.tellSerial * 131 + state.roundIndex * 977 + state.opponentIndex * 53 + 7);
  return Math.max(220, Math.round(base * state.opponent.gapMod * roundModifier(state) * oppSwing(state).gap * tiredMod * variation));
}

function chooseTellKind(state: BoxState): PunchKind {
  const n = state.oppPunchCount;
  const habit = habitActive(state);
  const op = state.opponent.id;
  if (habit) {
    if (op === 'old_pro' && n % 3 === 2) return 'feint';
    if (op === 'heavy') return n % 3 === 1 ? 'body' : 'cross';
    if (op === 'dancer') return n % 4 === 3 ? 'cross' : n % 2 === 0 ? 'jab' : 'body';
  }
  const r = hash01(n * 37 + state.tellSerial * 17 + state.opponentIndex * 211 + state.roundIndex * 53 + Math.floor(state.difficulty * 97));
  if (!habit || op === 'swarmer') {
    if (r < 0.58) return 'jab';
    if (r < 0.82) return 'body';
    return 'cross';
  }
  if (r < 0.4) return 'jab';
  if (r < 0.66) return 'cross';
  if (r < 0.92) return 'body';
  return 'cross';
}

export function isOpponentOpen(state: BoxState): boolean {
  if (state.oppDown || state.stopped || state.stoppageWin || state.fightOver) return false;
  if (state.oppOpenKind === 'counter') return state.elapsedMs <= state.oppOpenUntilMs;
  if (state.oppOpenKind === 'tired') return state.oppTired && state.elapsedMs <= state.oppOpenUntilMs;
  return false;
}

export function playerDownThreshold(state: BoxState): number {
  return PLAYER_DOWN_BASE + PLAYER_DOWN_STEP * state.difficulty;
}
export function oppDownThreshold(state: BoxState): number {
  return OPP_DOWN_BASE + OPP_DOWN_STEP * state.oppKnockdowns;
}

/* -------------------------------------------------------------- create */

export function createBoxing(ctx: SceneContext): BoxState {
  const { id, index } = chooseOpponent(ctx.input);
  const timeline = buildTimeline(ctx.durationMs);
  const form = ctx.form;
  const fx = new Fx({ seed: 0xb0a1 + hashText(id) + timeline.roundCount, max: 320 });
  const state: BoxState = {
    durationMs: ctx.durationMs,
    difficulty: clamp01(ctx.difficulty),
    form,
    aid: playerAid(ctx.input, form),
    opponent: OPPONENTS[id],
    opponentIndex: index,
    timeline,
    roundCount: timeline.roundCount,
    camera: ctx.camera,
    sound: ctx.sound,
    fx,
    elapsedMs: 0,
    roundIndex: 0,
    roundStartMs: 0,
    roundOpen: true,
    intermissionActive: false,
    intermissionEndMs: 0,
    cornerLine: null,
    fightOver: false,
    stopped: false,
    stoppageWin: false,
    stopAtMs: 0,
    requestEnd: false,
    rangePos: 1,
    breath: 1,
    oppBreath: 1,
    guardHeld: false,
    pointerGuard: false,
    pointerDownOnSelf: false,
    pointerDragY: 0,
    pointerDragUsed: false,
    lastUpPressMs: -100000,
    lastDownPressMs: -100000,
    lastRightPressMs: -100000,
    lastAltPressMs: -100000,
    slipVisualUntilMs: 0,
    duckVisualUntilMs: 0,
    punchVisualUntilMs: 0,
    punchVisualKind: 'jab',
    hitVisualUntilMs: 0,
    punchReadyAtMs: 0,
    confirmUsed: false,
    oppTell: null,
    oppNextTellAtMs: 760,
    oppPunchCount: 0,
    oppPoseUntilMs: 0,
    oppTiredPoseUntilMs: 0,
    oppOpenKind: 'none',
    oppOpenUntilMs: 0,
    oppTired: false,
    oppTiredWarned: false,
    oppNextTiredOpenAtMs: 0,
    oppDamage: 0,
    oppDown: null,
    oppKnockdowns: 0,
    lastCounterTellAtMs: -100000,
    playerDamage: 0,
    playerDown: null,
    playerKnockdowns: 0,
    roundShares: [],
    playerRoundPts: 0,
    oppRoundPts: 0,
    playerTotalPts: 0,
    oppTotalPts: 0,
    oppDownThisRound: false,
    playerDownThisRound: false,
    roundHurt: false,
    countersLanded: 0,
    punchesLanded: 0,
    punchesThrown: 0,
    punchesMissed: 0,
    slipsMade: 0,
    blocksMade: 0,
    hitsTaken: 0,
    knockdownsFor: 0,
    knockdownsAgainst: 0,
    crowd: 0.3,
    lastCrowdSoundMs: -1000,
    warnings: [],
    tellSerial: 0,
    openSerial: 0,
    downSerial: 0,
  };
  state.fx.setBounds({ x: 0, y: 0, w: 1920, h: 1080 });
  return state;
}

/* -------------------------------------------------------------- openings / tired */

function pushOpenWarning(state: BoxState): void {
  state.openSerial += 1;
  const oldPro = state.opponent.id === 'old_pro';
  pushWarning(
    state,
    oldPro
      ? { id: `open-${state.openSerial}`, atMs: state.elapsedMs, action: 'confirm', withAction: 'down' }
      : { id: `open-${state.openSerial}`, atMs: state.elapsedMs, action: 'confirm' },
  );
  state.fx.popup('GUARD DOWN', V_OPP_HEAD_X, V_HEAD_Y - 46, { color: '#ffe9a8', size: 32 });
  addCrowd(state, 0.06);
}

function updateTired(state: BoxState): void {
  const was = state.oppTired;
  if (!was && state.oppBreath <= TIRED_ON) {
    state.oppTired = true;
    state.oppTiredWarned = false;
    state.oppNextTiredOpenAtMs = state.elapsedMs;
    state.oppTiredPoseUntilMs = state.elapsedMs;
  } else if (was && state.oppBreath >= TIRED_OFF) {
    state.oppTired = false;
    state.oppTiredWarned = false;
    if (state.oppOpenKind === 'tired') state.oppOpenKind = 'none';
  }
}

function updateOpenings(state: BoxState): void {
  if (state.oppOpenKind !== 'none' && state.elapsedMs > state.oppOpenUntilMs) {
    state.oppOpenKind = 'none';
    state.oppOpenUntilMs = 0;
  }
  // A tired boxer drops his guard in short spells: a real opening, not a permanent free hit.
  if (state.oppTired && !state.oppDown && state.oppOpenKind === 'none' && state.elapsedMs >= state.oppNextTiredOpenAtMs) {
    state.oppOpenKind = 'tired';
    state.oppOpenUntilMs = state.elapsedMs + TIRED_OPEN_MS;
    state.oppNextTiredOpenAtMs = state.elapsedMs + TIRED_DROP_EVERY_MS;
    state.oppTiredWarned = true;
    pushOpenWarning(state);
  }
  if (!state.oppTired && state.oppOpenKind === 'tired') state.oppOpenKind = 'none';
}

/* -------------------------------------------------------------- floor work */

function startTell(state: BoxState, kindOverride?: PunchKind): void {
  if (state.oppTell || state.oppDown || state.playerDown || state.fightOver) return;
  const kind = kindOverride ?? chooseTellKind(state);
  state.oppPunchCount += 1;
  state.tellSerial += 1;
  const serial = state.tellSerial;
  const start = state.elapsedMs;
  const impact = start + tellWindupMs(state);
  state.oppTell = { serial, kind, startMs: start, impactMs: impact, resolved: false, evaded: false, blocked: false, hit: false };
  const spec = OPP_PUNCH[kind];
  addOppPts(state, kind === 'feint' ? 0.05 : AGGRESSION_PTS * oppSwing(state).points);
  state.oppNextTellAtMs = impact + nextGapMs(state);
  if (kind === 'feint') {
    pushWarning(state, { id: `punch-${serial}`, atMs: start, action: 'alt', holdMs: 140, alternatives: ['up'] });
  } else if (spec.high) {
    pushWarning(state, { id: `punch-${serial}`, atMs: start, action: 'up', alternatives: ['alt'] });
  } else {
    pushWarning(state, { id: `punch-${serial}`, atMs: start, action: 'down', alternatives: ['alt'] });
  }
  addCrowd(state, 0.015);
}

function startPlayerDown(state: BoxState): void {
  if (state.playerDown || state.fightOver) return;
  state.downSerial += 1;
  state.playerDown = {
    serial: state.downSerial,
    startMs: state.elapsedMs,
    count: 0,
    nextCountAtMs: state.elapsedMs + COUNT_START_MS,
    progress: 0,
    nextAction: 'left',
  };
  state.playerDownThisRound = true;
  state.playerKnockdowns += 1;
  state.knockdownsAgainst += 1;
  state.oppTell = null;
  state.oppOpenKind = 'none';
  state.oppOpenUntilMs = 0;
  state.oppNextTellAtMs = state.elapsedMs + 6600;
  state.camera.freeze(85);
  state.camera.shake(15, 190);
  state.sound.play('thud', { volume: 1 });
  state.sound.play('hit', { volume: 0.9 });
  state.fx.sweat(V_PLAYER_HEAD_X, V_HEAD_Y, { count: 8 });
  state.fx.dust(V_PLAYER_X - 40, 980, { count: 8 });
  state.fx.popup('DOWN!', V_PLAYER_X - 20, V_HEAD_Y - 40, { color: '#ff9d7a', size: 52 });
  addCrowd(state, -0.1);
  pushWarning(state, { id: `rise-${state.downSerial}-0`, atMs: state.elapsedMs, action: 'left' });
}

function startOppDown(state: BoxState): void {
  if (state.oppDown || state.fightOver) return;
  state.downSerial += 1;
  state.oppDown = {
    serial: state.downSerial,
    startMs: state.elapsedMs,
    count: 0,
    nextCountAtMs: state.elapsedMs + COUNT_START_MS,
    progress: 0,
    nextAction: 'left',
  };
  state.oppDownThisRound = true;
  state.oppKnockdowns += 1;
  state.knockdownsFor += 1;
  state.oppTell = null;
  state.oppOpenKind = 'none';
  state.oppOpenUntilMs = 0;
  state.oppNextTellAtMs = state.elapsedMs + 6600;
  state.camera.freeze(85);
  state.camera.shake(16, 200);
  state.sound.play('thud', { volume: 1 });
  state.sound.play('bell', { volume: 0.55, pitch: 0.8 });
  state.fx.sweat(V_OPP_HEAD_X, V_HEAD_Y, { count: 8 });
  state.fx.dust(V_OPP_X, 980, { count: 8 });
  state.fx.popup('DOWN!', V_OPP_X - 40, V_HEAD_Y - 40, { color: '#ffe066', size: 52 });
  addCrowd(state, 0.28);
}

function risePlayer(state: BoxState): void {
  state.playerDown = null;
  state.playerDamage = 0;
  state.breath = Math.min(1, state.breath + 0.35);
  state.oppNextTellAtMs = state.elapsedMs + 950;
  state.sound.play('pop', { volume: 0.6 });
  state.fx.popup('UP!', V_PLAYER_X - 10, V_HEAD_Y - 20, { color: '#ffe9a8', size: 44 });
  addCrowd(state, 0.08);
}

function resolveFailedGetup(state: BoxState): void {
  state.playerDown = null;
  state.playerDamage = 0;
  const late = state.elapsedMs >= state.durationMs * STOP_FRACTION - 1e-6;
  if (late) {
    state.stopped = true;
    state.fightOver = true;
    state.stopAtMs = state.elapsedMs;
    state.requestEnd = true;
    state.sound.play('bell', { volume: 0.9 });
    state.fx.popup('COUNTED OUT', V_CENTER_X, V_CENTER_Y - 120, { color: '#ffd166', size: 56 });
    addCrowd(state, -0.15);
  } else {
    state.roundHurt = true;
    state.playerDownThisRound = true;
    state.breath = Math.min(1, state.breath + 0.3);
    state.oppNextTellAtMs = state.elapsedMs + 1100;
    state.fx.popup('HURT BADLY', V_PLAYER_HEAD_X, V_HEAD_Y - 30, { color: '#ff9d7a', size: 40 });
    state.sound.play('boo', { volume: 0.35 });
  }
}

function resolveTell(state: BoxState): void {
  const tell = state.oppTell;
  if (!tell || tell.resolved) return;
  tell.resolved = true;
  const op = state.opponent;
  const kind = tell.kind;
  if (kind === 'feint') {
    state.oppPoseUntilMs = state.elapsedMs + 180;
    state.sound.play('swish', { volume: 0.32 });
    state.fx.popup('FAKE', V_OPP_HEAD_X, V_HEAD_Y - 30, { color: '#d8d2c2', size: 30 });
    return;
  }
  const spec = OPP_PUNCH[kind];
  const windup = tell.impactMs - tell.startMs;
  const grace = EVADE_LATE_GRACE_MS * (1 + 0.3 * state.aid);
  // Empty lungs make slow hands: a gassed boxer must time the slip late and cannot counter.
  const gassedNow = state.breath <= 0.02;
  const minPress = gassedNow ? tell.impactMs - (120 + 60 * state.aid) : tell.startMs - 15;
  const upTimed = state.lastUpPressMs >= minPress && state.lastUpPressMs <= tell.impactMs + grace;
  const downTimed = state.lastDownPressMs >= minPress && state.lastDownPressMs <= tell.impactMs + grace;
  const outOfRange = state.rangePos < 0.5;
  const guardActive = state.guardHeld || state.pointerGuard;
  const parry = state.lastAltPressMs >= tell.startMs && state.lastAltPressMs <= tell.impactMs + grace;
  const high = spec.high;
  const cleanEvade = !outOfRange && ((high && upTimed) || (!high && downTimed));

  if (cleanEvade) {
    tell.evaded = true;
    state.slipsMade += 1;
    if (high) state.slipVisualUntilMs = state.elapsedMs + 280;
    else state.duckVisualUntilMs = state.elapsedMs + 280;
    if (!gassedNow) {
      const windowMs = Math.round(BASE_COUNTER_WINDOW_MS * op.counterWindowMod * (1 + 0.2 * state.aid) * playerComeback(state));
      state.oppOpenKind = 'counter';
      state.oppOpenUntilMs = state.elapsedMs + windowMs;
      pushWarning(state, { id: `counter-${tell.serial}`, atMs: state.elapsedMs, action: 'confirm' });
      state.sound.play('swish', { volume: 0.5 });
      state.fx.popup(high ? 'SLIP!' : 'DUCK!', V_OPP_HEAD_X, V_HEAD_Y - 20, { color: '#ffe9a8', size: 40 });
      state.camera.slowMo(0.4, 0.22);
      addCrowd(state, 0.1);
    } else {
      state.sound.play('swish', { volume: 0.35 });
      state.fx.popup('GASSED', V_PLAYER_HEAD_X, V_HEAD_Y - 30, { color: '#c9c2b2', size: 32 });
    }
    state.oppBreath = Math.max(0, state.oppBreath - op.evadeBreath);
  } else if (outOfRange) {
    state.fx.popup('MISS', V_OPP_HEAD_X, V_HEAD_Y - 20, { color: '#d8d2c2', size: 28 });
  } else if (guardActive || parry) {
    tell.blocked = true;
    state.blocksMade += 1;
    addOppPts(state, spec.points * 0.22 * oppSwing(state).points);
    state.camera.freeze(45);
    state.camera.shake(4, 70);
    state.sound.play('thud', { volume: 0.45 });
    state.fx.popup('BLOCK', V_PLAYER_HEAD_X + 40, V_CHEST_Y, { color: '#cfe8ff', size: 30 });
    state.breath = Math.max(0, state.breath - 0.012);
  } else {
    tell.hit = true;
    state.hitsTaken += 1;
    const heavyMul = op.id === 'heavy' && kind === 'cross' ? 1.25 : 1;
    const tiredMul = state.oppTired ? 0.55 : 1;
    addOppPts(state, spec.points * heavyMul * tiredMul * oppSwing(state).points);
    const dmg = spec.damage * heavyMul * (state.oppTired ? 0.75 : 1);
    state.breath = Math.max(0, state.breath - (kind === 'body' ? 0.13 : 0.05));
    state.playerDamage += dmg;
    state.hitVisualUntilMs = state.elapsedMs + 260;
    state.camera.freeze(75);
    state.camera.shake(11, 150);
    state.sound.play('hit', { volume: 0.8 });
    state.fx.sweat(V_PLAYER_HEAD_X, V_HEAD_Y, { count: 5 });
    state.fx.popup(
      kind === 'body' ? 'BODY!' : heavyMul > 1 ? 'BIG RIGHT!' : 'HIT',
      V_PLAYER_HEAD_X + 30,
      V_CHEST_Y,
      { color: '#ff9d7a', size: heavyMul > 1 ? 42 : 36 },
    );
    addCrowd(state, -0.06);
    if (state.playerDamage >= playerDownThreshold(state)) startPlayerDown(state);
  }
  state.oppBreath = Math.max(0, state.oppBreath - spec.cost * op.breathCostMod);
}

function maybeCounterPunch(state: BoxState): void {
  if (state.opponent.id !== 'counter' || !habitActive(state)) return;
  if (state.playerDown || state.oppDown || state.fightOver) return;
  if (state.oppTell && !state.oppTell.resolved) return;
  if (state.elapsedMs - state.lastCounterTellAtMs < 900) return;
  if (state.elapsedMs < state.roundStartMs + 450) return;
  state.lastCounterTellAtMs = state.elapsedMs;
  state.oppTell = null;
  startTell(state, 'cross');
}

/* -------------------------------------------------------------- player */

function triggerSlip(state: BoxState, action: 'up' | 'down'): void {
  const cost = 0.02 * (1 - 0.15 * state.aid);
  state.breath = Math.max(0, state.breath - cost);
  if (action === 'up') {
    state.lastUpPressMs = state.elapsedMs;
    state.slipVisualUntilMs = state.elapsedMs + 280;
  } else {
    state.lastDownPressMs = state.elapsedMs;
    state.duckVisualUntilMs = state.elapsedMs + 280;
  }
  state.sound.play('step', { volume: 0.25, pitch: 1.4 });
}

function throwPlayerPunch(state: BoxState, kind: PlayerPunchKind): void {
  if (state.fightOver || state.playerDown || state.oppDown || state.stoppageWin || state.stopped) return;
  if (state.elapsedMs < state.punchReadyAtMs) return;
  if (state.guardHeld || state.pointerGuard) return;
  const spec = PLAYER_PUNCH[kind];
  const aid = state.aid;
  const comeback = playerComeback(state);
  const gassed = state.breath <= 0.02;
  state.punchReadyAtMs = state.elapsedMs + spec.cooldownMs * (gassed ? 1.9 : 1) * (1 - 0.1 * aid);
  state.breath = Math.max(0, state.breath - spec.cost * (1 - 0.15 * aid));
  state.punchesThrown += 1;
  state.punchVisualUntilMs = state.elapsedMs + 170;
  state.punchVisualKind = kind;
  state.sound.play('swish', { volume: gassed ? 0.3 : 0.45, pitch: kind === 'big' ? 0.8 : 1.1 });
  const inRange = state.rangePos >= 0.5;
  const open = isOpponentOpen(state);
  if (!inRange) {
    state.punchesMissed += 1;
    addOppPts(state, WHIFF_PENALTY * oppSwing(state).points);
    state.fx.popup('AIR', V_PLAYER_X - 90, V_CHEST_Y - 60, { color: '#d8d2c2', size: 28 });
    maybeCounterPunch(state);
    return;
  }
  if (!open) {
    state.punchesMissed += 1;
    const penalty = state.opponent.id === 'counter' ? COUNTER_PENALTY : BLOCK_PENALTY;
    addOppPts(state, penalty * oppSwing(state).points);
    state.camera.freeze(35);
    state.sound.play('thud', { volume: 0.42 });
    state.fx.popup('BLOCKED', V_OPP_HEAD_X - 30, V_CHEST_Y, { color: '#d8d2c2', size: 28 });
    maybeCounterPunch(state);
    return;
  }
  const isCounter = state.oppOpenKind === 'counter' && state.elapsedMs <= state.oppOpenUntilMs;
  let gain = spec.gain * (gassed ? 0.3 : 1) * (1 + 0.12 * aid) * comeback * (isCounter ? 2 : 1);
  let dmg = spec.damage * (gassed ? 0.3 : 1) * (isCounter ? 1.25 : 1);
  let breathSteal = kind === 'body' ? 0.16 : 0;
  if (state.opponent.id === 'old_pro' && kind === 'body') {
    dmg *= 1.8;
    breathSteal *= 1.8;
    gain *= 1.25;
  }
  if (state.opponent.id === 'dancer' && isCounter) gain *= 1.1;
  state.punchesLanded += 1;
  // empty lungs mean slow hands: a gassed punch cannot really hurt or floor anyone
  state.oppDamage += gassed ? dmg * 0.2 : dmg;
  state.oppBreath = Math.max(0, state.oppBreath - breathSteal);
  addPlayerPts(state, gain);
  state.oppPoseUntilMs = state.elapsedMs + 230;
  // any clean landed punch closes the opening (one good shot per opening)
  if (!isCounter) {
    state.oppOpenKind = 'none';
    state.oppOpenUntilMs = 0;
  }
  if (isCounter) {
    state.countersLanded += 1;
    state.oppOpenKind = 'none';
    state.oppOpenUntilMs = 0;
    state.camera.freeze(80);
    state.camera.shake(12, 150);
    state.sound.play('hit', { volume: 0.95 });
    state.sound.play('pop', { volume: 0.5 });
    state.fx.popup(gassed ? 'WEAK COUNTER' : 'COUNTER!', V_OPP_HEAD_X - 40, V_HEAD_Y - 20, {
      color: gassed ? '#c9c2b2' : '#ffe066',
      size: 42,
    });
    state.fx.sparks(V_OPP_X - 130, V_CHEST_Y, { count: 10 });
    state.fx.sweat(V_OPP_HEAD_X, V_HEAD_Y, { count: 5 });
    addCrowd(state, 0.16);
  } else {
    state.camera.freeze(65);
    state.camera.shake(kind === 'big' ? 11 : 7, 120);
    state.sound.play(kind === 'body' ? 'thud' : 'hit', { volume: 0.85 });
    const label = gassed ? 'GASSED' : kind === 'big' ? 'BIG RIGHT!' : kind === 'hook' ? 'HOOK!' : kind === 'body' ? 'BODY!' : 'CLEAN';
    state.fx.popup(label, V_OPP_HEAD_X - 30, V_HEAD_Y - 20, { color: gassed ? '#c9c2b2' : '#ffd166', size: kind === 'big' ? 42 : 36 });
    if (kind !== 'body') state.fx.sweat(V_OPP_HEAD_X, V_HEAD_Y, { count: 3 });
    addCrowd(state, kind === 'big' ? 0.12 : 0.06);
  }
  if (state.oppDamage >= oppDownThreshold(state) && !state.oppDown) startOppDown(state);
}

function handlePlayerPresses(state: BoxState, input: InputState, dtSec: number): void {
  if (input.wasPressed('up')) triggerSlip(state, 'up');
  if (input.wasPressed('down')) triggerSlip(state, 'down');
  if (input.wasPressed('alt')) {
    state.lastAltPressMs = state.elapsedMs;
    state.breath = Math.max(0, state.breath - 0.02 * (1 - 0.15 * state.aid));
  }
  if (input.wasPressed('right')) state.lastRightPressMs = state.elapsedMs;
  const mv = input.moveX();
  if (mv !== 0) state.rangePos = clamp01(state.rangePos + mv * dtSec * 1.7);

  const ptr = input.pointer;
  const camW = Math.max(1, state.camera.width);
  const camH = Math.max(1, state.camera.height);
  if (ptr.justDown) {
    const fx = ptr.x / camW;
    const fy = ptr.y / camH;
    state.pointerDragY = fy;
    state.pointerDragUsed = false;
    const onSelf = fx >= 0.16 && fx <= 0.48 && fy >= 0.3 && fy <= 0.95;
    const onOpp = fx >= 0.5 && fx <= 0.84 && fy >= 0.28 && fy <= 0.95;
    if (onSelf) {
      state.pointerGuard = true;
      state.pointerDownOnSelf = true;
      state.lastAltPressMs = state.elapsedMs;
      state.breath = Math.max(0, state.breath - 0.02 * (1 - 0.15 * state.aid));
    } else if (onOpp) {
      state.breath = Math.max(0, state.breath - 0.02 * (1 - 0.15 * state.aid));
      throwPlayerPunch(state, fy < 0.56 ? 'jab' : 'body');
    }
  }
  if (ptr.down && !state.pointerDownOnSelf && !state.pointerDragUsed) {
    const fy = ptr.y / camH;
    if (fy < state.pointerDragY - 0.07) {
      state.pointerDragUsed = true;
      triggerSlip(state, 'up');
    } else if (fy > state.pointerDragY + 0.07) {
      state.pointerDragUsed = true;
      triggerSlip(state, 'down');
    }
  }
  if (!ptr.down) {
    state.pointerGuard = false;
    state.pointerDownOnSelf = false;
  }
}

function handlePlayerPunch(state: BoxState, input: InputState): void {
  if (input.wasPressed('confirm')) {
    state.confirmUsed = false;
    if (!state.guardHeld && !state.pointerGuard) state.breath = Math.max(0, state.breath - 0.02 * (1 - 0.15 * state.aid));
  }
  if (state.guardHeld || state.pointerGuard) return;
  if (input.holding('confirm', BIG_RIGHT_HOLD_MS)) {
    if (!state.confirmUsed) {
      state.confirmUsed = true;
      throwPlayerPunch(state, 'big');
    }
  } else if (input.wasTapped('confirm')) {
    if (!state.confirmUsed) {
      state.confirmUsed = true;
      const now = state.elapsedMs;
      let kind: PlayerPunchKind = 'jab';
      if (now - state.lastDownPressMs <= TAP_WINDOW_MS) kind = 'body';
      else if (now - state.lastRightPressMs <= TAP_WINDOW_MS) kind = 'hook';
      throwPlayerPunch(state, kind);
    }
  } else if (input.wasHoldReleased('confirm')) {
    if (!state.confirmUsed) {
      state.confirmUsed = true;
      throwPlayerPunch(state, 'big');
    }
  }
}

function stepPlayerDown(state: BoxState, input: InputState): void {
  const down = state.playerDown;
  if (!down) return;
  let press: 'left' | 'right' | null = null;
  if (input.wasPressed('left')) press = 'left';
  else if (input.wasPressed('right')) press = 'right';
  if (input.pointer.justDown) {
    const fx = input.pointer.x / Math.max(1, state.camera.width);
    press = fx < 0.5 ? 'left' : 'right';
  }
  if (press) {
    if (press === down.nextAction) {
      down.progress += 1;
      down.nextAction = down.nextAction === 'left' ? 'right' : 'left';
      state.sound.play('step', { volume: 0.6, pitch: 1.2 });
      if (down.progress >= RISE_NEED) {
        risePlayer(state);
        return;
      }
    } else {
      state.sound.play('click', { volume: 0.35 });
    }
  }
  if (state.elapsedMs >= down.nextCountAtMs) {
    down.count += 1;
    down.nextCountAtMs += COUNT_STEP_MS;
    state.sound.play('tick', { volume: 0.6 });
    if (down.count >= COUNT_TO_KO) {
      resolveFailedGetup(state);
      return;
    }
    if (down.count <= 8) {
      pushWarning(state, { id: `rise-${down.serial}-${down.count}`, atMs: state.elapsedMs, action: down.nextAction });
    }
  }
}

function stepOppDown(state: BoxState): void {
  const down = state.oppDown;
  if (!down) return;
  if (state.elapsedMs >= down.nextCountAtMs) {
    down.count += 1;
    down.nextCountAtMs += COUNT_STEP_MS;
    state.sound.play('tick', { volume: 0.7 });
    if (down.count >= COUNT_TO_KO) {
      state.oppDown = null;
      const late = state.elapsedMs >= state.durationMs * STOP_FRACTION - 1e-6;
      if (late) {
        state.stoppageWin = true;
        state.fightOver = true;
        state.stopAtMs = state.elapsedMs;
        state.requestEnd = true;
        state.sound.play('bell', { volume: 0.95 });
        state.fx.popup('STOPPAGE!', V_CENTER_X, V_CENTER_Y - 120, { color: '#ffe066', size: 58 });
        addCrowd(state, 0.3);
      } else {
        state.oppDamage = 0;
        state.oppBreath = Math.min(1, state.oppBreath + 0.4);
        state.oppTired = false;
        state.oppNextTellAtMs = state.elapsedMs + 1000;
        state.fx.popup('HE BEATS THE COUNT!', V_CENTER_X, V_CENTER_Y - 110, { color: '#fff2c4', size: 40 });
        state.sound.play('pop', { volume: 0.5 });
      }
    }
  }
}

/* -------------------------------------------------------------- rounds */

export function currentRoundShare(state: BoxState): number {
  const sum = state.playerRoundPts + state.oppRoundPts;
  let share = sum <= 1e-9 ? (state.elapsedMs <= 0 ? 0 : 0.2) : clamp01(state.playerRoundPts / sum);
  if (state.playerDownThisRound && !state.oppDownThisRound) share = Math.min(share, 0.15);
  if (state.roundHurt) share = Math.min(share, 0.1);
  if (state.oppDownThisRound && !state.playerDownThisRound) share = Math.max(share, 0.72);
  return share;
}

function closeRound(state: BoxState): void {
  state.roundShares.push(currentRoundShare(state));
  state.roundOpen = false;
  state.playerDown = null;
  state.oppDown = null;
  state.oppTell = null;
  state.oppOpenKind = 'none';
  state.oppOpenUntilMs = 0;
  state.playerDamage = 0;
  state.oppDamage = 0;
  state.playerRoundPts = 0;
  state.oppRoundPts = 0;
  state.oppDownThisRound = false;
  state.playerDownThisRound = false;
  state.roundHurt = false;
  state.guardHeld = false;
  state.pointerGuard = false;
  state.pointerDownOnSelf = false;
  state.punchVisualUntilMs = 0;
  state.hitVisualUntilMs = 0;
  if (state.roundIndex < state.roundCount - 1) {
    state.intermissionActive = true;
    state.intermissionEndMs = state.timeline.slots[state.roundIndex]!.endMs;
    state.cornerLine = state.opponent.corner[state.roundIndex] ?? null;
    state.breath = Math.min(1, state.breath + 0.3);
    state.oppBreath = Math.min(1, state.oppBreath + 0.45);
    state.oppTired = false;
    state.oppTiredWarned = false;
    state.sound.play('bell', { volume: 0.8 });
    state.fx.popup('BELL', V_CENTER_X, V_CENTER_Y - 90, { color: '#fff2c4', size: 40 });
    addCrowd(state, 0.08);
  } else {
    state.sound.play('bell', { volume: 0.9 });
    state.fx.popup('FINAL BELL', V_CENTER_X, V_CENTER_Y - 90, { color: '#fff2c4', size: 44 });
  }
}

function beginRound(state: BoxState): void {
  state.roundStartMs = state.elapsedMs;
  state.roundOpen = true;
  state.intermissionActive = false;
  state.playerRoundPts = 0;
  state.oppRoundPts = 0;
  state.oppDamage = 0;
  state.playerDamage = 0;
  state.oppDownThisRound = false;
  state.playerDownThisRound = false;
  state.roundHurt = false;
  state.oppTell = null;
  state.playerDown = null;
  state.oppDown = null;
  state.oppOpenKind = 'none';
  state.oppOpenUntilMs = 0;
  state.oppTired = false;
  state.oppTiredWarned = false;
  state.oppPunchCount = 0;
  state.cornerLine = null;
  state.oppNextTellAtMs = state.elapsedMs + 820;
  state.guardHeld = false;
  state.pointerGuard = false;
  state.pointerDownOnSelf = false;
  state.punchReadyAtMs = state.elapsedMs;
  state.confirmUsed = true;
  state.fx.popup(`ROUND ${state.roundIndex + 1}`, V_CENTER_X, V_CENTER_Y - 90, { color: '#fff2c4', size: 46 });
}

function handleTimeline(state: BoxState): void {
  if (state.intermissionActive) {
    if (state.elapsedMs >= state.intermissionEndMs - 1e-6) {
      state.roundIndex += 1;
      beginRound(state);
    }
    return;
  }
  if (!state.roundOpen) return;
  const slot = state.timeline.slots[state.roundIndex];
  if (!slot) return;
  if (state.elapsedMs >= slot.activeEndMs - 1e-6) {
    closeRound(state);
  }
}

/* -------------------------------------------------------------- step */

export function stepBoxing(state: BoxState, frame: SceneFrame): boolean {
  state.elapsedMs = Math.min(frame.elapsedMs, state.durationMs);
  const dtSec = frame.stepMs / 1000;
  state.fx.update(dtSec);

  if (state.fightOver && (state.stopped || state.stoppageWin)) {
    maybeCrowdSound(state);
    if (state.requestEnd && state.elapsedMs >= state.durationMs * STOP_FRACTION - 1e-6) {
      state.requestEnd = false;
      return true;
    }
    return false;
  }

  handleTimeline(state);

  if (state.roundOpen && !state.intermissionActive && !state.fightOver) {
    const slot = state.timeline.slots[state.roundIndex];
    const input = frame.input;
    if (!state.playerDown && !state.oppDown) {
      const guard = input.held('alt') || state.pointerGuard;
      state.guardHeld = guard;
      handlePlayerPresses(state, input, dtSec);
      if (!state.fightOver && !state.playerDown && !state.oppDown) {
        const recovery = (state.guardHeld || state.pointerGuard ? 0.04 : 0.085) * (1 + 0.25 * state.aid) * playerComeback(state);
        state.breath = Math.min(1, state.breath + recovery * dtSec);
        state.oppBreath = Math.min(1, state.oppBreath + 0.04 * state.opponent.recoverMod * dtSec);
        updateTired(state);
        updateOpenings(state);
        handlePlayerPunch(state, input);
        if (!state.oppTell && state.elapsedMs >= state.oppNextTellAtMs) {
          startTell(state);
        } else if (state.oppTell && !state.oppTell.resolved && state.elapsedMs >= state.oppTell.impactMs) {
          resolveTell(state);
        } else if (state.oppTell && state.oppTell.resolved && state.elapsedMs >= state.oppNextTellAtMs) {
          state.oppTell = null;
          startTell(state);
        }
      }
    } else if (state.playerDown) {
      state.guardHeld = false;
      state.pointerGuard = false;
      state.oppBreath = Math.min(1, state.oppBreath + 0.04 * state.opponent.recoverMod * dtSec);
      stepPlayerDown(state, input);
    } else if (state.oppDown) {
      state.guardHeld = input.held('alt') || state.pointerGuard;
      state.breath = Math.min(1, state.breath + 0.085 * (1 + 0.25 * state.aid) * dtSec);
      stepOppDown(state);
    }
    // no punching during intermission or after the final bell
    void slot;
  } else if (state.intermissionActive) {
    state.guardHeld = false;
    state.pointerGuard = false;
  }

  maybeCrowdSound(state);

  if ((state.stopped || state.stoppageWin) && state.elapsedMs >= state.durationMs * STOP_FRACTION - 1e-6) {
    state.requestEnd = false;
    return true;
  }
  return false;
}

function maybeCrowdSound(state: BoxState): void {
  if (state.elapsedMs - state.lastCrowdSoundMs < 260) return;
  state.lastCrowdSoundMs = state.elapsedMs;
  if (state.fightOver && state.stoppageWin) {
    state.sound.setCrowd(0.95);
  } else if (state.fightOver && state.stopped) {
    state.sound.setCrowd(0.45);
  } else if (state.intermissionActive) {
    state.sound.setCrowd(0.35);
  } else {
    const phaseBoost = roundPhase(state) === 'finish' ? 0.15 : roundPhase(state) === 'twist' ? 0.07 : 0;
    state.sound.setCrowd(clamp(0.22 + state.crowd * 0.55 + phaseBoost, 0, 1));
  }
}

/* -------------------------------------------------------------- result */

export function boxingShares(state: BoxState): number[] {
  const shares = [...state.roundShares];
  if (state.roundOpen) shares.push(currentRoundShare(state));
  return shares;
}

export function boxingScore(state: BoxState): number {
  const shares = boxingShares(state);
  const avg = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 0;
  const bonus = Math.min(COUNTER_BONUS_CAP, state.countersLanded * COUNTER_BONUS_PER);
  let score = clamp01(avg + bonus);
  if (state.stopped) score = Math.min(score, 0.3);
  if (state.stoppageWin) score = Math.max(score, 0.85);
  return round3(score);
}

function headlineOf(state: BoxState, score: number): string {
  if (state.stoppageWin) return 'He stays down. The referee has seen enough.';
  if (state.stopped) return 'The count beats you tonight.';
  if (score >= 0.6) return 'The arm goes up. It is yours.';
  if (score >= 0.5) return 'Close. The judges looked the other way.';
  return 'The bell goes. Next time.';
}

export function boxingResult(state: BoxState, _ctx?: SceneContext): SceneResult {
  const shares = boxingShares(state);
  const score = boxingScore(state);
  const roundsWon = shares.filter((share) => share >= 0.55).length;
  const incidents: string[] = [];
  if (state.stopped || state.playerKnockdowns >= 2) incidents.push('match_injury');
  const metrics: Record<string, number> = {
    rounds: state.roundCount,
    roundsWon,
    roundShare: round3(shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 0),
    knockdowns: state.knockdownsFor,
    knockdownsAgainst: state.knockdownsAgainst,
    counters: state.countersLanded,
    landed: state.punchesLanded,
    thrown: state.punchesThrown,
    missed: state.punchesMissed,
    slips: state.slipsMade,
    blocks: state.blocksMade,
    hitsTaken: state.hitsTaken,
    form: state.form,
    win: score >= 0.6 ? 1 : 0,
  };
  return { score, metrics, incidents, headline: headlineOf(state, score) };
}

function statusOf(state: BoxState): string {
  if (state.stoppageWin) return 'stoppage win';
  if (state.stopped) return 'counted out';
  if (state.playerDown) return `down ${state.playerDown.count}`;
  if (state.oppDown) return `opponent down ${state.oppDown.count}`;
  if (state.intermissionActive) return 'corner';
  if (state.oppTell && !state.oppTell.resolved) return `incoming ${state.oppTell.kind}`;
  if (state.oppTired) return 'opponent tired';
  return `round ${Math.min(state.roundCount, state.roundIndex + 1)}`;
}

export function boxingDebug(state: BoxState, _ctx?: SceneContext): SceneDebug {
  const res = boxingResult(state);
  return { score: res.score, metrics: res.metrics, status: statusOf(state) };
}

export function boxingWarnings(state: BoxState): readonly BotWarning[] {
  return state.warnings;
}

export function boxingAuto(ctx: SceneContext, ability: number): SceneResult {
  const a = clamp01(ability);
  const roundCount = roundCountFor(ctx.durationMs);
  const { id } = chooseOpponent(ctx.input);
  const score = round3(Math.min(0.7, a));
  const metrics: Record<string, number> = {
    rounds: roundCount,
    roundsWon: Math.round(roundCount * clamp01(a / 0.65)),
    roundShare: round3(clamp01(a)),
    knockdowns: a >= 0.62 ? 1 : 0,
    knockdownsAgainst: a < 0.22 ? 1 : 0,
    counters: Math.round(8 * a),
    landed: Math.round(13 * a),
    thrown: 16,
    missed: Math.round(16 * (1 - a) * 0.6),
    slips: Math.round(9 * a),
    blocks: Math.round(2 * (1 - a)),
    hitsTaken: Math.round(6 * (1 - a)),
    form: ctx.form,
    win: score >= 0.6 ? 1 : 0,
    opponent: OPPONENT_ORDER.indexOf(id) + 1,
  };
  return {
    score,
    metrics,
    incidents: [],
    headline: score >= 0.6 ? 'A sharp night at the office.' : 'Not quite tonight.',
  };
}
