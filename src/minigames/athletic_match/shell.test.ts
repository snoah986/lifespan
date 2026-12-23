import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameAction, type MinigameHandle, type MinigameInput } from '../types';
import { createRng } from '../../engine/rng';
import { makeFakeCtx } from '../kit/testCtx';
import { HarnessSession } from '../harness/session';
import athleticMatch from './index';
import { sportInput, type TestSportId } from './testFixtures';

/* --------------------------------------------------------------- fake DOM */

let nullContext = false;

class FakeCanvas {
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  width = 0;
  height = 0;
  parentNode: FakeHost | null = null;
  private readonly context: CanvasRenderingContext2D;

  constructor() {
    this.context = makeFakeCtx().ctx;
  }

  getContext(kind: string): CanvasRenderingContext2D | null {
    if (kind !== '2d') return null;
    return nullContext ? null : this.context;
  }

  setAttribute(): void {}
}

class FakeHost {
  children: unknown[] = [];
  clientWidth = 1024;
  clientHeight = 640;

  appendChild<T>(child: T): T {
    (child as { parentNode?: FakeHost }).parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild<T>(child: T): T {
    this.children = this.children.filter((entry) => entry !== child);
    return child;
  }

  replaceChildren(): void {
    this.children = [];
  }

  getBoundingClientRect(): DOMRect {
    return {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: this.clientWidth,
      bottom: this.clientHeight,
      width: this.clientWidth,
      height: this.clientHeight,
      toJSON: () => ({}),
    } as DOMRect;
  }

  focus(): void {}
}

let originalDocument: unknown;

beforeAll(() => {
  const globals = globalThis as Record<string, unknown>;
  originalDocument = globals.document;
  globals.document = {
    createElement(tag: string) {
      return tag === 'canvas' ? new FakeCanvas() : { style: {}, textContent: '', parentNode: null };
    },
  };
});

afterAll(() => {
  const globals = globalThis as Record<string, unknown>;
  if (originalDocument === undefined) delete globals.document;
  else globals.document = originalDocument;
});

/* --------------------------------------------------------------- helpers */

function paramsFor(sportId: TestSportId | undefined): Record<string, unknown> {
  const params: Record<string, unknown> = { form: 60 };
  if (sportId !== undefined) params.sportId = sportId;
  if (sportId === 'athletics' || sportId === undefined) params.event = '100m';
  return params;
}

async function mountSession(sportId: TestSportId | undefined, options: { seed?: string; difficulty?: number } = {}): Promise<HarnessSession> {
  const input: MinigameInput = sportInput(sportId, {
    sessionId: `shell-${sportId ?? 'default'}`,
    difficulty: options.difficulty ?? 0.5,
    targetDurationSec: 30,
    params: paramsFor(sportId),
  });
  const session = new HarnessSession(() => athleticMatch, input, { seed: options.seed ?? `shell-${sportId ?? 'default'}` });
  await session.mount(new FakeHost() as unknown as HTMLElement);
  session.resize(1280, 720);
  return session;
}

/* --------------------------------------------------------------- tests */

describe('match play shell', () => {
  it('mounts every sport through the module contract and gives a live debug snapshot', async () => {
    for (const sportId of ['athletics', 'boxing', 'rugby_union', 'basketball', 'handball'] as const) {
      const session = await mountSession(sportId);
      expect(session.error, sportId).toBeNull();
      expect(session.snapshot.mounted).toBe(true);
      session.step(500);
      expect(session.snapshot.error, sportId).toBeNull();
      expect(session.snapshot.finished, sportId).toBe(false);
      const debug = session.snapshot.debug;
      expect(debug, sportId).not.toBeNull();
      expect(debug!.score).toBeGreaterThanOrEqual(0);
      expect(debug!.score).toBeLessThanOrEqual(1);
      expect(Object.keys(debug!.metrics).length).toBeGreaterThan(0);
      expect(typeof debug!.metrics.form).toBe('number');
      expect(debug!.status).toBeTruthy();
      session.destroy();
      expect(session.snapshot.mounted).toBe(false);
    }
  }, 20_000);

  it('runs a 30 s session to the end picture, holds it, then reports a valid result within 10%', async () => {
    for (const sportId of ['boxing', 'athletics', 'rugby_union'] as const) {
      const session = await mountSession(sportId);
      session.step(500);
      session.action('left');
      session.action('confirm', true);
      session.action('confirm', false);
      session.pointer(640, 360, 'move');
      session.pointer(640, 360, 'down');
      session.pointer(640, 360, 'up');
      session.advance(29000, 100);
      // leaving the room for 29 s of frames; the scene should not be finished before the hold
      expect(session.snapshot.finished, `${sportId} before hold`).toBe(false);
      // step past the target and the 1.5 s end-picture hold
      session.advance(3400, 100);
      const result = session.snapshot.result;
      expect(result, `${sportId} result`).not.toBeNull();
      expect(session.snapshot.finished).toBe(true);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(result!.autoResolved).toBe(false);
      expect(result!.completed).toBe(true);
      expect(result!.durationMs).toBeGreaterThanOrEqual(27000);
      expect(result!.durationMs).toBeLessThanOrEqual(33000);
      expect(Object.keys(result!.metrics).length).toBeGreaterThan(0);
      session.destroy();
    }
  }, 30_000);

  it('pausing stops simulation and sound and resumes on confirm', async () => {
    const session = await mountSession('boxing');
    session.advance(2000, 100);
    const before = session.snapshot.debug!.metrics.sessionSeconds ?? 0;
    expect(before).toBeGreaterThan(1);
    session.pause();
    expect(session.snapshot.paused).toBe(true);
    session.advance(2000, 100);
    const during = session.snapshot.debug!.metrics.sessionSeconds ?? 0;
    expect(during).toBeCloseTo(before, 5);
    expect(session.snapshot.finished).toBe(false);
    session.resume();
    session.advance(1000, 100);
    const after = session.snapshot.debug!.metrics.sessionSeconds ?? 0;
    expect(after).toBeGreaterThan(during + 0.5);
    session.destroy();
  });

  it('ignores gameplay input while paused and accepts confirm/back to resume', async () => {
    const session = await mountSession('athletics');
    session.advance(1000, 100);
    session.pause();
    const before = session.snapshot.debug!.metrics.sessionSeconds ?? 0;
    session.advance(1000, 100);
    expect(session.snapshot.debug!.metrics.sessionSeconds ?? 0).toBeCloseTo(before, 5);
    session.action('confirm', true);
    session.action('confirm', false);
    session.advance(1000, 100);
    // confirm resumes the shell; time moves again
    expect(session.snapshot.debug!.metrics.sessionSeconds ?? 0).toBeGreaterThan(before + 0.5);
    session.destroy();
  });

  it('gives the same result for the same seed and the same scripted inputs', async () => {
    const run = async (): Promise<unknown> => {
      const session = await mountSession('rugby_union', { seed: 'repeatable' });
      const script = new Set([1000, 2400, 3600, 5200, 7000, 9100, 11000]);
      for (let t = 0; t < 36000; t += 100) {
        const press = script.has(t);
        if (press) session.action('confirm', true);
        if (script.has(t - 100)) session.action('confirm', false);
        session.step(100);
        if (session.snapshot.finished) break;
      }
      const result = session.snapshot.result;
      session.destroy();
      return result;
    };
    const a = await run();
    const b = await run();
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
  }, 30_000);

  it('mounts without a 2D context, still answers the handle and destroys cleanly', () => {
    nullContext = true;
    try {
      const host = new FakeHost();
      const input = sportInput('boxing', { sessionId: 'no-ctx', params: paramsFor('boxing') });
      let finished = false;
      let handle: MinigameHandle | null = null;
      expect(() => {
        handle = athleticMatch.mount(host as unknown as HTMLElement, input, {
          rng: createRng('no-ctx', 'minigame'),
          onFinish: () => {
            finished = true;
          },
          onAbandon: () => undefined,
        });
      }).not.toThrow();
      expect(handle).not.toBeNull();
      expect(finished).toBe(false);
      expect(host.children.length).toBeGreaterThanOrEqual(2); // canvas + fallback message
      expect(() => handle!.resize(1024, 640)).not.toThrow();
      expect(() => handle!.handleAction('left' as MinigameAction, true)).not.toThrow();
      expect(() => handle!.handleAction('left' as MinigameAction, false)).not.toThrow();
      expect(() => handle!.handlePointer({ x: 10, y: 10, kind: 'move' })).not.toThrow();
      expect(handle!.debugSnapshot?.().score).toBe(0);
      expect(() => handle!.destroy()).not.toThrow();
    } finally {
      nullContext = false;
    }
  });

  it('accepts resize between 16:9 and 16:10 sizes without crashing', async () => {
    const session = await mountSession('handball');
    session.resize(1280, 720);
    session.step(100);
    session.resize(1920, 1080);
    session.step(100);
    session.resize(2560, 1600);
    session.step(100);
    session.resize(3840, 2160);
    session.step(100);
    expect(session.snapshot.error).toBeNull();
    expect(session.snapshot.debug?.score).toBeGreaterThanOrEqual(0);
    session.destroy();
  });

  it('pauses through handleAction("pause") and resumes with pause again', async () => {
    const session = await mountSession('athletics');
    session.step(500);
    const before = session.snapshot.debug!.metrics.sessionSeconds ?? 0;
    session.action('pause', true);
    session.action('pause', false);
    session.advance(500, 100);
    expect(session.snapshot.debug!.metrics.sessionSeconds ?? 0).toBeCloseTo(before, 5);
    session.action('pause', true);
    session.action('pause', false);
    session.advance(500, 100);
    expect(session.snapshot.debug!.metrics.sessionSeconds ?? 0).toBeGreaterThan(before + 0.2);
    expect(session.snapshot.finished).toBe(false);
    session.destroy();
  });
});
