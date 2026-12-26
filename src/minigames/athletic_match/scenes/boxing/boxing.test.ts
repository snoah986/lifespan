/**
 * Boxing scene tests (§8a): bots, determinism, reporting, mechanics, layout and drawing.
 */
import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../../../types';
import { Camera, InputState, SoundBoard, createBot, type BotKind } from '../../../kit';
import { makeFakeCtx } from '../../../kit/testCtx';
import { buildResult, chooseScene, createSceneContext, helpAlphaAt, targetDurationMs } from '../../logic';
import { resolveAthleticSkin } from '../../skins';
import { sampleInput, seeded, ALL_LENGTHS } from '../../testFixtures';
import sceneModule, { auto, create, debug, draw, result, step, warnings } from './index';
import {
  OPPONENT_ORDER,
  OPPONENTS,
  buildTimeline,
  chooseOpponent,
  clamp01,
  createBoxing,
  currentRoundShare,
  habitActive,
  roundPhase,
  tellWindupMs,
  type BoxState,
} from './logic';
import { computeBoxingLayout } from './draw';

const STEP_MS = 1000 / 120;
const SPORT_ID = 'boxing' as const;

interface RunOptions {
  readonly bot: BotKind;
  readonly botSeed?: string;
  readonly difficulty?: number;
  readonly targetDurationSec?: number;
  readonly sessionId?: string;
  readonly opponent?: string;
  readonly form?: number;
  readonly mastery?: number;
}

function runBoxing(options: RunOptions) {
  const params: Record<string, unknown> = { sportId: SPORT_ID, form: options.form ?? 60 };
  if (options.opponent) params.opponent = options.opponent;
  const input: MinigameInput = sampleInput({
    sessionId: options.sessionId ?? `box-${SPORT_ID}-${options.bot}-${options.botSeed ?? 's'}-${options.opponent ?? 'auto'}`,
    difficulty: options.difficulty ?? 0.5,
    targetDurationSec: options.targetDurationSec ?? 30,
    mastery: options.mastery ?? 0,
    params,
  });
  const skin = resolveAthleticSkin(input);
  const key = chooseScene(input.params.sportId);
  expect(key).toBe('boxing');
  const context = createSceneContext(input, skin, key, new SoundBoard({ headless: true }), new Camera(), seeded(input.sessionId));
  const state = sceneModule.create(context) as BoxState;
  const kitInput = new InputState();
  const bot = createBot(options.bot, { seed: options.botSeed ?? 'bot' });
  const duration = targetDurationMs(input);
  let elapsed = 0;
  let steps = 0;
  const maxSteps = Math.ceil(duration / STEP_MS) + 20;
  for (let i = 0; i < maxSteps && elapsed < duration - 1e-6; i++) {
    const botWarnings = sceneModule.warnings?.(state);
    for (const move of bot.poll(elapsed, { warnings: botWarnings })) {
      if (move.pressed) kitInput.press(move.action);
      else kitInput.release(move.action);
    }
    kitInput.update(STEP_MS);
    elapsed = Math.min(duration, elapsed + STEP_MS);
    steps += 1;
    const asked = sceneModule.step(state, { input: kitInput, elapsedMs: elapsed, durationMs: duration, stepMs: STEP_MS });
    if (asked === true) {
      if (elapsed < duration * 0.9) throw new Error(`boxing asked to finish too early at ${Math.round(elapsed)} ms`);
      break;
    }
  }
  const raw = sceneModule.result(state, context);
  const built = buildResult(input, context, raw, { autoResolved: false, durationMs: elapsed });
  return { duration, elapsed, result: built, raw, context, state, steps, input };
}

function scoreTable(seconds: number, difficulty: number, opponent?: string) {
  const rows: Record<string, number> = {};
  for (const bot of ['idle', 'one_button', 'masher', 'sensible'] as const) {
    const run = runBoxing({
      bot,
      botSeed: 'tbl',
      difficulty,
      targetDurationSec: seconds,
      opponent,
      sessionId: `tbl-${bot}-${seconds}-${difficulty}-${opponent ?? 'auto'}`,
    });
    rows[bot] = run.result.score;
  }
  return rows;
}

/* -------------------------------------------------------------- mechanics harness */

function contextFor(overrides: Record<string, unknown> = {}, options: { width?: number; height?: number } = {}) {
  const params: Record<string, unknown> = { sportId: SPORT_ID, form: 60, ...overrides };
  const input = sampleInput({ sessionId: 'unit', difficulty: 0.5, targetDurationSec: 30, params });
  const skin = resolveAthleticSkin(input);
  const context = createSceneContext(
    input,
    skin,
    'boxing',
    new SoundBoard({ headless: true }),
    new Camera({ width: options.width ?? 1280, height: options.height ?? 720 }),
    seeded('unit'),
  );
  return { context, input };
}

function drive(
  state: BoxState,
  context: ReturnType<typeof contextFor>['context'],
  durationMs: number,
  onStep: (ctx: { input: InputState; elapsed: number; state: BoxState }) => void,
  stop?: (state: BoxState) => boolean,
): number {
  const input = new InputState();
  let elapsed = 0;
  const maxSteps = Math.ceil(durationMs / STEP_MS) + 30;
  for (let i = 0; i < maxSteps && elapsed < durationMs - 1e-6; i++) {
    onStep({ input, elapsed, state });
    input.update(STEP_MS);
    elapsed = Math.min(durationMs, elapsed + STEP_MS);
    const asked = step(state, { input, elapsedMs: elapsed, durationMs, stepMs: STEP_MS });
    if (asked === true) break;
    if (stop?.(state)) break;
  }
  return elapsed;
}

describe('boxing scene — bots', () => {
  it('idle, one-button and masher play all stay under 0.35', () => {
    for (const seconds of [30, 75] as const) {
      for (const bot of ['idle', 'one_button', 'masher'] as const) {
        for (const botSeed of ['a', 'b']) {
          if (bot === 'idle' && botSeed === 'b') continue;
          const run = runBoxing({ bot, botSeed, targetDurationSec: seconds, sessionId: `low-${bot}-${seconds}-${botSeed}` });
          expect(run.result.score, `${bot} ${seconds}s seed ${botSeed}`).toBeLessThan(0.35);
          expect(run.result.score).toBeGreaterThanOrEqual(0);
        }
      }
    }
  }, 60_000);

  it('a sensible human scores between 0.45 and 0.9 in every length and difficulty', () => {
    for (const seconds of [30, 75, 150] as const) {
      for (const difficulty of [0.15, 0.5, 0.9] as const) {
        const run = runBoxing({
          bot: 'sensible',
          botSeed: 'human-1',
          difficulty,
          targetDurationSec: seconds,
          sessionId: `human-${seconds}-${difficulty}`,
        });
        expect(run.result.score, `${seconds}s difficulty ${difficulty}`).toBeGreaterThanOrEqual(0.45);
        expect(run.result.score, `${seconds}s difficulty ${difficulty}`).toBeLessThanOrEqual(0.9);
      }
    }
  }, 60_000);

  it('stays fair and readable for every opponent', () => {
    for (const opponent of OPPONENT_ORDER) {
      const human = runBoxing({ bot: 'sensible', botSeed: 'all-opp', targetDurationSec: 30, opponent, sessionId: `opp-human-${opponent}` });
      const idle = runBoxing({ bot: 'idle', targetDurationSec: 30, opponent, sessionId: `opp-idle-${opponent}` });
      expect(human.result.score, `${opponent} human`).toBeGreaterThanOrEqual(0.45);
      expect(human.result.score, `${opponent} human`).toBeLessThanOrEqual(0.9);
      expect(idle.result.score, `${opponent} idle`).toBeLessThan(0.35);
    }
  }, 60_000);

  it('a different bot seed can give a different performance; the same seed gives the same result', () => {
    const a = runBoxing({ bot: 'sensible', botSeed: 'same', sessionId: 'det-a' });
    const b = runBoxing({ bot: 'sensible', botSeed: 'same', sessionId: 'det-b' });
    expect({ ...a.result, sessionId: 'x' }).toEqual({ ...b.result, sessionId: 'x' });
    expect(a.raw).toEqual(b.raw);
    const scores = new Set<string>();
    for (const seed of ['s1', 's2', 's3', 's4', 's5', 's6']) {
      const run = runBoxing({ bot: 'sensible', botSeed: seed, sessionId: `diff-${seed}` });
      scores.add(`${run.result.score}|${run.result.metrics.counters}|${run.result.metrics.hitsTaken}`);
    }
    expect(scores.size).toBeGreaterThan(1);
  }, 40_000);
});

describe('boxing scene — length, contract and reporting', () => {
  it('ends within 10% of the target for every supported length', () => {
    for (const seconds of ALL_LENGTHS) {
      const run = runBoxing({ bot: 'idle', targetDurationSec: seconds, sessionId: `len-${seconds}` });
      const duration = seconds * 1000;
      expect(Math.abs(run.elapsed - duration), `${seconds}s`).toBeLessThanOrEqual(duration * 0.1);
      expect(run.result.durationMs).toBeGreaterThanOrEqual(duration * 0.9);
      expect(run.result.durationMs).toBeLessThanOrEqual(duration * 1.1);
      expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
      expect(run.result.completed).toBe(true);
    }
  }, 60_000);

  it('reports rounds, a win flag that agrees with the score, and only real incidents', () => {
    for (const bot of ['idle', 'one_button', 'masher', 'sensible'] as const) {
      const run = runBoxing({ bot, botSeed: 'flags', sessionId: `flags-${bot}` });
      const m = run.result.metrics;
      expect(m.rounds).toBeGreaterThan(0);
      expect(m.win).toBe(run.result.score >= 0.6 ? 1 : 0);
      expect(m.form).toBe(60);
      expect(m.counters).toBeGreaterThanOrEqual(0);
      if (run.result.incidents.includes('match_injury')) {
        expect((m.knockdownsAgainst ?? 0) >= 2 || run.state.stopped, `${bot} match_injury needs a real cause`).toBe(true);
      }
      expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
    }
  });

  it('reveals nothing hidden: debug is safe at elapsed zero and has a status', () => {
    const { context } = contextFor();
    const state = createBoxing(context);
    const raw = result(state, context);
    expect(Number.isFinite(raw.score)).toBe(true);
    expect(raw.score).toBeGreaterThanOrEqual(0);
    expect(raw.score).toBeLessThanOrEqual(1);
    const snap = debug(state, context);
    expect(snap.status).toBeTruthy();
    expect(Object.keys(snap.metrics).length).toBeGreaterThan(0);
    expect(Array.isArray(warnings(state))).toBe(true);
  });

  it('auto-resolves deterministically with honest boxing metrics', () => {
    const { context } = contextFor({}, {});
    const a = auto(context, 0.62);
    const b = auto(context, 0.62);
    expect(a).toEqual(b);
    expect(a.score).toBeCloseTo(0.62, 5);
    expect(a.metrics.rounds).toBeGreaterThan(0);
    expect(a.metrics.win).toBe(1);
    expect(a.incidents).not.toContain('match_injury');
    const low = auto(context, 0.2);
    expect(low.metrics.win).toBe(0);
  });

  it('chooses opponents deterministically and respects an explicit override', () => {
    const { input } = contextFor();
    const first = chooseOpponent(input);
    const second = chooseOpponent(input);
    expect(second).toEqual(first);
    for (const opponent of OPPONENT_ORDER) {
      const { context } = contextFor({ opponent });
      expect(chooseOpponent(context.input).id).toBe(opponent);
    }
  });
});

describe('boxing scene — mechanics', () => {
  it('telegraphs every punch: wind-up is at least 450 ms at difficulty 0 and 260 ms at 1', () => {
    for (const opponent of OPPONENT_ORDER) {
      for (const difficulty of [0, 0.25, 0.5, 0.75, 1]) {
        const { context } = contextFor({ opponent }, {});
        const input = sampleInput({ sessionId: 'wind', difficulty, targetDurationSec: 30, params: { sportId: SPORT_ID, opponent, form: 60 } });
        const ctx = createSceneContext(
          input,
          resolveAthleticSkin(input),
          'boxing',
          new SoundBoard({ headless: true }),
          new Camera(),
          seeded('wind'),
        );
        const state = createBoxing(ctx);
        const windup = tellWindupMs(state);
        expect(windup, `${opponent} d=${difficulty}`).toBeGreaterThanOrEqual(difficulty === 0 ? 450 : 260);
        expect(context.difficulty).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('a slip opens a counter window, ducks the right way, and punishes the wrong read', () => {
    const { context } = contextFor({ opponent: 'swarmer' });
    const state = createBoxing(context);
    const input = new InputState();
    let elapsed = 0;
    // wait for the first tell
    let guard = 0;
    while (!state.oppTell && guard < 2000) {
      input.update(STEP_MS);
      elapsed += STEP_MS;
      step(state, { input, elapsedMs: elapsed, durationMs: 30000, stepMs: STEP_MS });
      guard += 1;
    }
    const tell = state.oppTell!;
    expect(tell).not.toBeNull();
    const wrong = tell.kind === 'body' ? 'up' : 'down';
    const right = tell.kind === 'body' ? 'down' : 'up';
    // wrong direction: take the hit
    const hpBefore = state.hitsTaken;
    input.press(wrong);
    while (elapsed < tell.impactMs + 20) {
      if (elapsed > tell.startMs + 30) input.release(wrong);
      input.update(STEP_MS);
      elapsed += STEP_MS;
      step(state, { input, elapsedMs: elapsed, durationMs: 30000, stepMs: STEP_MS });
    }
    expect(state.hitsTaken).toBe(hpBefore + 1);
    expect(state.slipsMade).toBe(0);

    // next tell: right direction opens a counter
    const input2 = new InputState();
    const state2 = createBoxing(context);
    let t2 = 0;
    let g2 = 0;
    while (!state2.oppTell && g2 < 2000) {
      input2.update(STEP_MS);
      t2 += STEP_MS;
      step(state2, { input: input2, elapsedMs: t2, durationMs: 30000, stepMs: STEP_MS });
      g2 += 1;
    }
    const tell2 = state2.oppTell!;
    const good = tell2.kind === 'body' ? 'down' : 'up';
    input2.press(good);
    let released = false;
    while (t2 < tell2.impactMs + 30) {
      if (t2 > tell2.startMs + 120 && !released) {
        input2.release(good);
        released = true;
      }
      input2.update(STEP_MS);
      t2 += STEP_MS;
      step(state2, { input: input2, elapsedMs: t2, durationMs: 30000, stepMs: STEP_MS });
    }
    expect(state2.slipsMade).toBe(1);
    expect(state2.oppOpenKind).toBe('counter');
    // counter: a confirm tap inside the window lands double
    input2.press('confirm');
    const before = state2.playerRoundPts;
    for (let i = 0; i < 6; i++) {
      input2.update(STEP_MS);
      t2 += STEP_MS;
      step(state2, { input: input2, elapsedMs: t2, durationMs: 30000, stepMs: STEP_MS });
      if (i === 2) input2.release('confirm');
    }
    expect(state2.countersLanded).toBe(1);
    expect(state2.playerRoundPts - before).toBeGreaterThan(1);
  });

  it('holding guard blocks a punch, and punching spends breath', () => {
    const { context } = contextFor({ opponent: 'swarmer' });
    const state = createBoxing(context);
    const input = new InputState();
    let elapsed = 0;
    let guard = 0;
    while (!state.oppTell && guard < 2000) {
      input.update(STEP_MS);
      elapsed += STEP_MS;
      step(state, { input, elapsedMs: elapsed, durationMs: 30000, stepMs: STEP_MS });
      guard += 1;
    }
    const tell = state.oppTell!;
    input.press('alt');
    while (elapsed < tell.impactMs + 30) {
      input.update(STEP_MS);
      elapsed += STEP_MS;
      step(state, { input, elapsedMs: elapsed, durationMs: 30000, stepMs: STEP_MS });
    }
    input.release('alt');
    expect(state.blocksMade).toBeGreaterThanOrEqual(1);
    expect(state.hitsTaken).toBe(0);

    // throw a jab: breath drops
    const breathBefore = state.breath;
    input.press('confirm');
    input.update(STEP_MS);
    elapsed += STEP_MS;
    step(state, { input, elapsedMs: elapsed, durationMs: 30000, stepMs: STEP_MS });
    input.release('confirm');
    input.update(STEP_MS);
    elapsed += STEP_MS;
    step(state, { input, elapsedMs: elapsed, durationMs: 30000, stepMs: STEP_MS });
    expect(state.punchesThrown).toBeGreaterThanOrEqual(1);
    expect(state.breath).toBeLessThan(breathBefore);
  });

  it('mouse: click the opponent to punch, click yourself to guard, drag to lean', () => {
    const { context } = contextFor({ opponent: 'swarmer' }, { width: 1920, height: 1080 });
    const state = createBoxing(context);
    const input = new InputState();
    let elapsed = 0;
    const tick = (n = 1) => {
      for (let i = 0; i < n; i++) {
        input.update(STEP_MS);
        elapsed += STEP_MS;
        step(state, { input, elapsedMs: elapsed, durationMs: 30000, stepMs: STEP_MS });
      }
    };
    // click high on the opponent
    input.setPointer({ x: 1150, y: 420, kind: 'down' }, context.camera);
    tick(1);
    input.setPointer({ x: 1150, y: 420, kind: 'up' }, context.camera);
    tick(2);
    expect(state.punchesThrown).toBeGreaterThanOrEqual(1);
    // hold on yourself to guard
    input.setPointer({ x: 620, y: 640, kind: 'down' }, context.camera);
    tick(1);
    expect(state.pointerGuard).toBe(true);
    input.setPointer({ x: 620, y: 640, kind: 'up' }, context.camera);
    tick(1);
    expect(state.pointerGuard).toBe(false);
    // drag up to lean (slip), starting in open space above the fighters
    input.setPointer({ x: 1000, y: 360, kind: 'down' }, context.camera);
    tick(1);
    input.setPointer({ x: 1000, y: 200, kind: 'move' }, context.camera);
    tick(1);
    expect(state.lastUpPressMs).toBeGreaterThan(0);
    input.setPointer({ x: 1000, y: 200, kind: 'up' }, context.camera);
    tick(1);
  });

  it('scoring semantics: stopped caps at 0.3, stoppage win is at least 0.85, rounds count', () => {
    const { context } = contextFor({ opponent: 'heavy' });
    const state = createBoxing(context);
    state.roundShares.push(0.9, 0.9);
    state.roundOpen = false;
    state.stopped = true;
    expect(result(state, context).score).toBeLessThanOrEqual(0.3);
    state.stopped = false;
    state.stoppageWin = true;
    expect(result(state, context).score).toBeGreaterThanOrEqual(0.85);
    expect(result(state, context).metrics.win).toBe(1);
    state.stoppageWin = false;
    expect(() => MinigameResultSchema.parse(buildResult(context.input, context, result(state, context), { autoResolved: false, durationMs: 30000 }))).not.toThrow();
  });

  it('three acts: calm, twist and finish appear across rounds and the final phase swings', () => {
    for (const seconds of [30, 60, 75, 150]) {
      const timeline = buildTimeline(seconds * 1000);
      expect(timeline.roundCount).toBe(seconds <= 45 ? 1 : 3);
      expect(timeline.slots[timeline.slots.length - 1]!.endMs).toBeCloseTo(seconds * 1000, 5);
      const { context } = contextFor({}, {});
      const state = createBoxing(context);
      state.durationMs = seconds * 1000;
      state.timeline = timeline;
      state.roundCount = timeline.roundCount;
      state.elapsedMs = 0;
      expect(roundPhase(state)).toBe('calm');
      expect(habitActive(state)).toBe(false);
      state.elapsedMs = timeline.roundCount === 1 ? seconds * 1000 * 0.5 : timeline.slots[1]!.startMs + 500;
      if (state.roundCount > 1) state.roundIndex = 1;
      expect(roundPhase(state)).toBe('twist');
      expect(habitActive(state)).toBe(true);
      state.elapsedMs = timeline.roundCount === 1 ? seconds * 1000 * 0.9 : timeline.slots[2]!.startMs + 500;
      if (state.roundCount > 1) state.roundIndex = 2;
      expect(roundPhase(state)).toBe('finish');
    }
  });
});

describe('boxing scene — layout and drawing', () => {
  const SIZES: Array<[number, number]> = [
    [1280, 720],
    [1920, 1080],
    [2560, 1600],
    [3840, 2160],
  ];

  it('keeps every part of the layout on screen at every supported resolution', () => {
    for (const [w, h] of SIZES) {
      const l = computeBoxingLayout(w, h);
      const inside = (x: number, y: number): boolean => x >= 0 && x <= w + 1e-6 && y >= 0 && y <= h + 1e-6;
      expect(inside(l.playerBaseX, l.floorY)).toBe(true);
      expect(inside(l.playerBaseX - l.stepOut, l.floorY)).toBe(true);
      expect(inside(l.oppX, l.floorY)).toBe(true);
      expect(inside(l.corner.x, l.corner.y)).toBe(true);
      expect(inside(l.ref.x, l.ref.y)).toBe(true);
      expect(inside(l.clock.cx - l.clock.radius, l.clock.cy - l.clock.radius)).toBe(true);
      expect(inside(l.clock.cx + l.clock.radius, l.clock.cy + l.clock.radius)).toBe(true);
      expect(inside(l.breath.x - l.breath.radius, l.breath.y + l.breath.radius)).toBe(true);
      expect(l.ringLeft > 0 && l.ringRight < w).toBe(true);
      expect(l.matTopY < l.floorY && l.floorY < h).toBe(true);
      expect(l.ropeYs[0]! > l.crowdTop && l.ropeYs[2]! < l.matTopY).toBe(true);
      expect(l.scale).toBeGreaterThan(40);
      expect(l.ui).toBeGreaterThan(0);
      expect(l.bubble.x - l.bubble.maxWidth / 2).toBeGreaterThanOrEqual(0);
      expect(l.bubble.x + l.bubble.maxWidth / 2).toBeLessThanOrEqual(w);
    }
  });

  it('draws playing, intermission, knockdown and ending pictures at every resolution', () => {
    const run = runBoxing({ bot: 'sensible', botSeed: 'draw', targetDurationSec: 30, sessionId: 'draw' });
    const readable: BoxState[] = [run.state];
    const { context } = contextFor({});
    const mid = createBoxing(context);
    mid.elapsedMs = 12000;
    mid.playerDown = { serial: 1, startMs: 11000, count: 5, nextCountAtMs: 12000, progress: 2, nextAction: 'left' };
    mid.oppTired = true;
    readable.push(mid);
    const corner = createBoxing(context);
    corner.roundShares.push(0.6);
    corner.roundIndex = 1;
    corner.roundOpen = false;
    corner.intermissionActive = true;
    corner.cornerLine = OPPONENTS.swarmer.corner[0]!;
    corner.elapsedMs = 30500;
    readable.push(corner);

    for (const state of readable) {
      for (const [width, height] of SIZES) {
        for (const ending of [false, true]) {
          const fake = makeFakeCtx();
          const view = {
            width,
            height,
            ui: Math.min(4, Math.max(0.35, height / 1080)),
            palette: run.context.palette,
            skin: run.context.skin,
            sportId: 'boxing' as const,
            event: '',
            elapsedMs: ending ? run.duration : Math.min(state.elapsedMs || 15000, 15000),
            durationMs: 30000,
            ending,
            helpAlpha: ending ? 0 : helpAlphaAt(3000),
          };
          expect(() => draw(fake.ctx, state, view), `${width}x${height} ending=${ending}`).not.toThrow();
          expect(fake.ops.length).toBeGreaterThan(60);
        }
      }
    }
  });

  it('shows short text only (no ids or codes)', () => {
    const run = runBoxing({ bot: 'sensible', botSeed: 'text', targetDurationSec: 30, sessionId: 'text' });
    const fake = makeFakeCtx();
    const view = {
      width: 1920,
      height: 1080,
      ui: 1,
      palette: run.context.palette,
      skin: run.context.skin,
      sportId: 'boxing' as const,
      event: '',
      elapsedMs: 5000,
      durationMs: 30000,
      ending: false,
      helpAlpha: helpAlphaAt(5000),
    };
    draw(fake.ctx, run.state, view);
    for (const text of fake.texts) {
      expect(text.length, text).toBeLessThanOrEqual(90);
      expect(text, text).not.toMatch(/[a-z]+_[a-z0-9]+/);
      expect(text, text).not.toMatch(/[A-Z]{2,}-\d/);
    }
    expect(fake.texts.join(' ')).toContain('THE ');
  });
});

// keep imports used for future tuning helpers
void create;
void currentRoundShare;
void clamp01;
