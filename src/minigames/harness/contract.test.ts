import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AUTO_RESOLVE_SCORE_CAP,
  MINIGAME_ARCHETYPES,
  MinigameResultSchema,
  type MinigameModule,
} from '../types';
import { createRng } from '../../engine/rng';
import { HARNESS_GAMES, TARGET_DURATIONS, buildHarnessInput } from './catalog';
import { loadRegisteredModules, registeredModules } from './registry';
import { HarnessSession } from './session';

const INTENSITIES = ['minimal', 'standard', 'intense'] as const;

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
let originalDpr: unknown;

beforeAll(() => {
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

afterAll(() => {
  const globals = globalThis as Record<string, unknown>;
  if (originalDocument === undefined) delete globals.document;
  else globals.document = originalDocument;
  if (originalDpr === undefined) delete globals.devicePixelRatio;
  else globals.devicePixelRatio = originalDpr;
});

/* ---------------------------------------------------------------- tests */

describe('harness catalog', () => {
  it('lists every registered minigame with skins that build valid input', () => {
    expect(HARNESS_GAMES).toHaveLength(11);
    expect(new Set(HARNESS_GAMES.map((game) => game.archetype)).size).toBe(HARNESS_GAMES.length);
    expect(new Set(HARNESS_GAMES.map((game) => game.moduleId)).size).toBe(HARNESS_GAMES.length);

    for (const game of HARNESS_GAMES) {
      expect(MINIGAME_ARCHETYPES).toContain(game.archetype);
      expect(game.skins.length).toBeGreaterThan(0);
      for (const skin of game.skins) {
        for (const duration of TARGET_DURATIONS) {
          const input = buildHarnessInput(game, skin.id, {
            intensity: 'standard',
            difficulty: 0.5,
            targetDurationSec: duration,
          });
          expect(input.skin.id).toBe(skin.id);
          expect(input.skin.jobId).toBe(skin.jobId);
          expect(input.targetDurationSec).toBe(duration);
          expect(input.year).toBe(skin.year);
        }
      }
    }
  });
});

describe('registered minigame contract', () => {
  let modules: MinigameModule<HTMLElement>[];

  beforeAll(async () => {
    modules = await loadRegisteredModules();
  });

  it('loads one module per catalog game with matching id and archetype', () => {
    const registered = registeredModules();
    expect(registered.map((entry) => entry.moduleId).sort()).toEqual(
      HARNESS_GAMES.map((game) => game.moduleId).sort(),
    );
    expect(modules).toHaveLength(HARNESS_GAMES.length);
    for (const game of HARNESS_GAMES) {
      const module = modules.find((candidate) => candidate.archetype === game.archetype);
      expect(module, `missing module for ${game.archetype}`).toBeDefined();
      expect(module!.id).toBe(game.moduleId);
      expect(typeof module!.mount).toBe('function');
      expect(typeof module!.autoResolve).toBe('function');
    }
  });

  it('returns a valid, deterministic, capped auto-resolve for every skin and pacing', () => {
    for (const game of HARNESS_GAMES) {
      const module = modules.find((candidate) => candidate.archetype === game.archetype)!;
      expect(module, `missing module for ${game.archetype}`).toBeDefined();

      for (const skin of game.skins) {
        for (const intensity of INTENSITIES) {
          for (const duration of TARGET_DURATIONS) {
            const input = buildHarnessInput(game, skin.id, {
              intensity,
              difficulty: 0.55,
              targetDurationSec: duration,
            });
            const seed = `contract-${game.archetype}-${skin.id}-${intensity}-${duration}`;
            const first = module.autoResolve(input, createRng(seed, 'minigame'));
            const second = module.autoResolve(input, createRng(seed, 'minigame'));

            expect(first).toEqual(second);
            expect(() => MinigameResultSchema.parse(first)).not.toThrow();
            expect(first.autoResolved).toBe(true);
            expect(first.completed).toBe(true);
            expect(first.score).toBeGreaterThanOrEqual(0);
            expect(first.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
            expect(first.durationMs).toBe(0);
            expect(first.attributeGains).toEqual({});
            expect(first.sessionId).toBe(input.sessionId);
          }
        }
      }
    }
  }, 30_000);

  it('keeps every runtime module free of window/document event listeners', () => {
    const runtimeFiles = ['game.ts', 'logic.ts', 'index.ts', 'autoResolve.ts'] as const;
    for (const game of HARNESS_GAMES) {
      for (const file of runtimeFiles) {
        const source = readFileSync(new URL(`../${game.moduleId}/${file}`, import.meta.url), 'utf8');
        expect(source, `${game.moduleId}/${file} registers a DOM listener`).not.toMatch(
          /\b(?:window|document|globalThis)\s*\.\s*addEventListener\s*\(/,
        );
        expect(source, `${game.moduleId}/${file} assigns a DOM event handler`).not.toMatch(
          /\b(?:window|document|globalThis)\s*\.\s*on[a-z]+\s*=/,
        );
      }
    }
  });

  it('mounts every canvas skin, resizes, accepts actions and pointers, steps and destroys', async () => {
    for (const game of HARNESS_GAMES) {
      // Factory Conveyor mounts a PixiJS Application (WebGL); it is exercised in the browser harness.
      if (game.moduleId === 'factory_conveyor') continue;
      const module = modules.find((candidate) => candidate.archetype === game.archetype)!;
      for (const skin of game.skins) {
        const input = buildHarnessInput(game, skin.id, {
          intensity: 'standard',
          difficulty: 0.5,
          targetDurationSec: 30,
        });
        const session = new HarnessSession(() => module, input, {
          seed: `mount-${game.archetype}-${skin.id}`,
        });
        await session.mount(new FakeHost() as unknown as HTMLElement);

        expect(session.error, `${game.archetype}/${skin.id} failed to mount`).toBeNull();
        expect(session.snapshot.mounted).toBe(true);
        session.resize(1024, 640);
        session.action('left');
        session.action('confirm');
        session.action('confirm', false);
        session.pointer(512, 320, 'move');
        session.pointer(512, 320, 'down');
        session.pointer(512, 320, 'up');
        session.step(500);

        expect(session.snapshot.elapsedMs).toBe(500);
        expect(session.snapshot.error).toBeNull();
        expect(session.snapshot.finished).toBe(false);

        const debug = session.snapshot.debug;
        expect(debug, `missing live debug snapshot for ${game.archetype}/${skin.id}`).not.toBeNull();
        expect(debug!.score).toBeGreaterThanOrEqual(0);
        expect(debug!.score).toBeLessThanOrEqual(1);
        expect(Object.keys(debug!.metrics).length).toBeGreaterThan(0);

        session.destroy();
        expect(session.snapshot.mounted).toBe(false);
      }
    }
  }, 30_000);
});
