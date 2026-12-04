import { describe, expect, it } from 'vitest';
import { ManualClock, installManualClock } from './clock';
import { HarnessSession } from './session';
import {
  capAutoResolve,
  gradeForScore,
  type MinigameHandle,
  type MinigameInput,
  type MinigameModule,
  type MinigameResult,
} from '../types';
import { buildHarnessInput, HARNESS_GAMES } from './catalog';

const input: MinigameInput = buildHarnessInput(HARNESS_GAMES[0]!, HARNESS_GAMES[0]!.skins[0]!.id, {
  intensity: 'standard',
  difficulty: 0.5,
  targetDurationSec: 30,
});

function manualResult(source: MinigameInput, score: number): MinigameResult {
  return {
    sessionId: source.sessionId,
    archetype: source.archetype,
    score,
    grade: gradeForScore(score),
    completed: true,
    autoResolved: false,
    durationMs: 1000,
    attributeGains: {},
    masteryGain: 0,
    metrics: { frames: 10 },
    incidents: [],
  };
}

/** A DOM-free module that advances one "frame" per rAF and finishes after ten. */
function fakeModule(): MinigameModule<HTMLElement> {
  return {
    id: 'fake',
    archetype: 'conveyor_rhythm',
    autoResolve: (source) => capAutoResolve(source, 0.42),
    mount(_host: HTMLElement, source: MinigameInput, callbacks): MinigameHandle {
      const schedule = requestAnimationFrame as unknown as (cb: (time: number) => void) => number;
      const cancel = cancelAnimationFrame as unknown as (id: number) => void;
      let frames = 0;
      let raf = 0;
      let last = performance.now();
      const tick = (now: number): void => {
        last = now;
        frames += 1;
        callbacks.onProgress?.(Math.min(1, frames / 10));
        if (frames >= 10) {
          callbacks.onFinish(manualResult(source, 0.61));
          return;
        }
        raf = schedule(tick);
      };
      raf = schedule(tick);
      return {
        handleAction(): void {},
        handlePointer(): void {},
        resize(): void {},
        pause(): void {},
        resume(): void {},
        destroy(): void {
          cancel(raf);
          void last;
        },
      };
    },
  };
}

describe('manual clock', () => {
  it('runs queued frames only when stepped, at the clock timestamp', () => {
    const clock = new ManualClock();
    const seen: number[] = [];
    clock.requestFrame((now) => seen.push(now));
    clock.requestFrame((now) => seen.push(now));
    expect(clock.pendingFrames).toBe(2);
    expect(seen).toEqual([]);

    clock.step(250);
    expect(seen).toEqual([250, 250]);
    expect(clock.pendingFrames).toBe(0);
    expect(clock.now()).toBe(250);

    clock.step(250);
    expect(seen).toEqual([250, 250]);
  });

  it('cancels frames and advances spans in fixed frames', () => {
    const clock = new ManualClock();
    let runs = 0;
    const id = clock.requestFrame(() => (runs += 1));
    clock.cancelFrame(id);
    clock.step(100);
    expect(runs).toBe(0);

    for (let i = 0; i < 10; i++) clock.requestFrame(() => (runs += 1));
    clock.advance(1000, 100);
    expect(runs).toBe(10);
    expect(clock.now()).toBe(1100);
  });

  it('replaces and restores the global clock and frame scheduler', () => {
    const clock = new ManualClock();
    const installed = installManualClock(clock);
    expect(performance.now()).toBe(0);
    expect(typeof requestAnimationFrame).toBe('function');

    clock.step(500);
    expect(performance.now()).toBe(500);
    installed.restore();

    expect(performance.now()).not.toBe(500);
    expect(globalThis.requestAnimationFrame === clock.requestFrame).toBe(false);
  });
});

describe('harness session', () => {
  it('mounts, steps deterministically, forwards input and compares auto-resolve', async () => {
    const session = new HarnessSession(fakeModule, input);
    await session.mount({} as HTMLElement);
    expect(session.snapshot.mounted).toBe(true);
    expect(session.snapshot.elapsedMs).toBe(0);

    session.advance(900, 100);
    expect(session.snapshot.progress).toBeCloseTo(0.9, 5);
    expect(session.snapshot.finished).toBe(false);
    expect(session.snapshot.elapsedMs).toBe(900);

    session.action('confirm');
    session.pointer(10, 20);
    session.resize(800, 600);
    session.pause();
    session.resume();

    session.step(100);
    expect(session.snapshot.finished).toBe(true);
    expect(session.snapshot.result?.score).toBe(0.61);
    expect(session.snapshot.result?.autoResolved).toBe(false);
    expect(session.snapshot.progress).toBe(1);

    const auto = await session.autoResolve();
    expect(auto?.score).toBe(0.42);
    expect(auto?.autoResolved).toBe(true);
    expect(session.snapshot.autoResult).toEqual(auto);

    session.destroy();
    expect(session.snapshot.mounted).toBe(false);
    expect(globalThis.requestAnimationFrame === session.clock.requestFrame).toBe(false);
  });

  it('is deterministic for the same seed and input', async () => {
    const run = async () => {
      const session = new HarnessSession(fakeModule, input, { seed: 'fixed' });
      await session.mount({} as HTMLElement);
      session.advance(1000, 100);
      const result = session.snapshot.result;
      session.destroy();
      return result;
    };
    expect(await run()).toEqual(await run());
  });
});
