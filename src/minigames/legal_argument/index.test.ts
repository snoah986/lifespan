import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema, type MinigameResult } from '../types';
import { ManualClock, installManualClock } from '../harness/clock';
import legalArgument, { LEGAL_ARGUMENT_ID } from './index';
import { computeLegalLayout } from './game';
import { sampleInput, seeded } from './testFixtures';

/* --------------------------------------------------------------- fake DOM */

class FakeCanvas {
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  width = 0;
  height = 0;
  parentNode: FakeHost | null = null;
  private readonly context: CanvasRenderingContext2D;

  constructor() {
    const gradient = { addColorStop: () => undefined };
    const target: Record<string, unknown> = {};
    this.context = new Proxy(target, {
      get: (store, prop) => {
        if (prop === 'canvas') return this;
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
        if (prop === 'measureText') return () => ({ width: 8 });
        if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
        if (prop in store) return store[prop as string];
        return () => undefined;
      },
      set: (store, prop, value) => {
        store[prop as string] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  }

  getContext(kind: string): CanvasRenderingContext2D | null {
    return kind === '2d' ? this.context : null;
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
let originalDpr: unknown;

beforeEach(() => {
  const globals = globalThis as Record<string, unknown>;
  originalDocument = globals.document;
  originalDpr = globals.devicePixelRatio;
  globals.document = {
    createElement(tag: string) {
      return tag === 'canvas' ? new FakeCanvas() : { style: {}, textContent: '' };
    },
  };
  globals.devicePixelRatio = 1;
});

afterEach(() => {
  const globals = globalThis as Record<string, unknown>;
  if (originalDocument === undefined) delete globals.document;
  else globals.document = originalDocument;
  if (originalDpr === undefined) delete globals.devicePixelRatio;
  else globals.devicePixelRatio = originalDpr;
});

/* ---------------------------------------------------------------- tests */

describe('legal argument module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(legalArgument.id).toBe(LEGAL_ARGUMENT_ID);
    expect(legalArgument.id).toBe('legal_argument');
    expect(legalArgument.archetype).toBe('legal_argument');
  });

  it('auto-resolves through the shared contract', () => {
    expect(typeof legalArgument.mount).toBe('function');
    expect(typeof legalArgument.autoResolve).toBe('function');
    const result = legalArgument.autoResolve(sampleInput(), seeded('contract'));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });

  it('times out cleanly, calls onFinish once, freezes on pause and frees the canvas on destroy', () => {
    const clock = new ManualClock();
    const installed = installManualClock(clock);
    try {
      let finishes = 0;
      let result: MinigameResult | null = null;
      const progress: number[] = [];
      const host = new FakeHost();
      const handle = legalArgument.mount(host as unknown as HTMLElement, sampleInput({ targetDurationSec: 30 }), {
        rng: seeded('mount-timeout'),
        onFinish: (value) => {
          finishes += 1;
          result = value;
        },
        onAbandon: () => undefined,
        onProgress: (value) => progress.push(value),
      });

      for (let i = 0; i < 5; i++) clock.step(100);
      let debug = handle.debugSnapshot?.();
      expect(debug).toBeDefined();
      expect(debug!.status).toBe('select');
      const usedBefore = debug!.metrics.timeUsedSec ?? 0;
      expect(usedBefore).toBeGreaterThan(0.4);
      expect(usedBefore).toBeLessThan(0.7);

      handle.pause();
      for (let i = 0; i < 50; i++) clock.step(100);
      const pausedDebug = handle.debugSnapshot?.();
      expect(pausedDebug!.status).toBe('paused');
      expect(pausedDebug!.metrics.timeUsedSec ?? -1).toBeCloseTo(usedBefore, 5);

      handle.resume();
      for (let i = 0; i < 400 && finishes === 0; i++) clock.step(100);
      expect(finishes).toBe(1);
      expect(result).not.toBeNull();
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(result!.completed).toBe(true);
      expect(result!.autoResolved).toBe(false);
      expect(result!.score).toBe(0);
      expect(result!.grade).toBe('fail');
      expect(result!.metrics.missed).toBe(result!.metrics.roundsPlanned);
      expect(result!.durationMs).toBeGreaterThanOrEqual(29_900);
      expect(result!.durationMs).toBeLessThanOrEqual(30_000);
      expect(progress.at(-1)).toBe(1);

      for (let i = 0; i < 20; i++) clock.step(100);
      expect(finishes).toBe(1);

      handle.resize(1920, 1080);
      handle.resize(2560, 1440);
      expect(handle.debugSnapshot?.().status).toBe('paused');
      handle.destroy();
      expect(clock.pendingFrames).toBe(0);
      expect(host.children).toHaveLength(0);
    } finally {
      installed.restore();
    }
  });

  it('plays a full session with pointer clicks and finishes exactly once', () => {
    const clock = new ManualClock();
    const installed = installManualClock(clock);
    try {
      let finishes = 0;
      let result: MinigameResult | null = null;
      const host = new FakeHost();
      const handle = legalArgument.mount(host as unknown as HTMLElement, sampleInput({ targetDurationSec: 75 }), {
        rng: seeded('mount-pointer'),
        onFinish: (value) => {
          finishes += 1;
          result = value;
        },
        onAbandon: () => undefined,
      });
      const layout = computeLegalLayout(host.clientWidth, host.clientHeight);
      const click = (x: number, y: number) => handle.handlePointer({ x, y, kind: 'down' });
      const centre = (rect: { x: number; y: number; w: number; h: number }) => ({
        x: rect.x + rect.w / 2,
        y: rect.y + rect.h / 2,
      });

      click(5, 5);
      expect(finishes).toBe(0);
      const law = centre(layout.lawRects[0]!);
      const proof = centre(layout.evidenceRects[0]!);
      const submit = centre(layout.submitRect);
      const planned = handle.debugSnapshot?.().metrics.roundsPlanned ?? 2;
      expect(planned).toBe(2);

      for (let round = 0; round < planned; round++) {
        // Submitting with nothing picked does nothing except show a message.
        click(submit.x, submit.y);
        expect(finishes).toBe(0);
        handle.handlePointer({ x: law.x, y: law.y, kind: 'move' });
        click(law.x, law.y);
        click(proof.x, proof.y);
        click(submit.x, submit.y);
        // Feedback lasts 3.2s; step the clock until the next challenge opens.
        for (let i = 0; i < 35; i++) clock.step(100);
      }

      expect(finishes).toBe(1);
      expect(result).not.toBeNull();
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(result!.completed).toBe(true);
      expect(result!.metrics.roundsAnswered).toBe(planned);
      expect(result!.metrics.missed).toBe(0);
      expect(result!.metrics.bothMatched).toBeGreaterThanOrEqual(0);
      expect(result!.score).toBeGreaterThanOrEqual(0);
      expect(result!.score).toBeLessThanOrEqual(1);
      expect(result!.durationMs).toBeLessThan(30_000);

      for (let i = 0; i < 10; i++) clock.step(100);
      expect(finishes).toBe(1);
      handle.destroy();
      expect(clock.pendingFrames).toBe(0);
    } finally {
      installed.restore();
    }
  });
});
