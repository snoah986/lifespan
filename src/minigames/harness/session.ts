/**
 * One interactive minigame session under the harness's manual clock.
 *
 * Mounting installs the manual clock *before* the module is imported (some renderers capture
 * `requestAnimationFrame` at import), then hands the game a normal host, callbacks and seeded rng.
 * Time only moves when `step()`/`advance()` is called, so a session can be driven identically in a
 * visible tab, a hidden tab, or a test.
 */
import { createRng } from '../../engine/rng';
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigameDebugSnapshot,
  MinigameModule,
  MinigamePointer,
  MinigameResult,
} from '../types';
import { ManualClock, installManualClock, type InstalledClock } from './clock';

export type ModuleFactory = () => MinigameModule<HTMLElement> | Promise<MinigameModule<HTMLElement>>;

export interface HarnessSessionOptions {
  readonly seed?: string;
  readonly frameMs?: number;
  readonly onUpdate?: () => void;
}

export interface HarnessSnapshot {
  readonly mounted: boolean;
  readonly finished: boolean;
  readonly paused: boolean;
  readonly elapsedMs: number;
  readonly progress: number;
  readonly result: MinigameResult | null;
  readonly autoResult: MinigameResult | null;
  readonly debug: MinigameDebugSnapshot | null;
  readonly error: string | null;
  readonly pendingFrames: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export class HarnessSession {
  readonly clock = new ManualClock();
  readonly input: MinigameInput;
  private readonly factory: ModuleFactory;
  private readonly seed: string;
  private readonly frameMs: number;
  private readonly onUpdate: (() => void) | undefined;

  private module: MinigameModule<HTMLElement> | null = null;
  private handle: MinigameHandle | null = null;
  private installed: InstalledClock | null = null;

  mounted = false;
  finished = false;
  paused = false;
  progress = 0;
  result: MinigameResult | null = null;
  autoResult: MinigameResult | null = null;
  error: string | null = null;
  abandonedMs: number | null = null;

  constructor(factory: ModuleFactory, input: MinigameInput, options: HarnessSessionOptions = {}) {
    this.factory = factory;
    this.input = input;
    this.seed = options.seed ?? input.sessionId;
    this.frameMs = options.frameMs ?? 100;
    this.onUpdate = options.onUpdate;
  }

  get snapshot(): HarnessSnapshot {
    return {
      mounted: this.mounted,
      finished: this.finished,
      paused: this.paused,
      elapsedMs: this.clock.nowMs,
      progress: this.progress,
      result: this.result,
      autoResult: this.autoResult,
      debug: this.readDebug(),
      error: this.error,
      pendingFrames: this.clock.pendingFrames,
    };
  }

  private readDebug(): MinigameDebugSnapshot | null {
    try {
      return this.handle?.debugSnapshot?.() ?? null;
    } catch {
      return null;
    }
  }

  /** Install the clock, then import and mount the module. */
  async mount(host: HTMLElement): Promise<this> {
    if (this.handle) throw new Error('Harness session is already mounted');
    this.installed = installManualClock(this.clock);
    try {
      const module = await this.factory();
      this.module = module;
      this.handle = module.mount(host, this.input, {
        rng: createRng(`harness-${this.seed}`, 'minigame'),
        onFinish: (result) => {
          this.result = result;
          this.finished = true;
          this.progress = 1;
          this.notify();
        },
        onAbandon: (elapsedMs) => {
          this.abandonedMs = elapsedMs;
          this.finished = true;
          this.notify();
        },
        onProgress: (progress) => {
          this.progress = clamp01(progress);
          this.notify();
        },
      });
      this.mounted = true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      this.installed.restore();
      this.installed = null;
      this.notify();
      throw error;
    }
    this.notify();
    return this;
  }

  /** Run one deterministic frame at +ms. */
  step(ms = this.frameMs): void {
    if (!this.handle) return;
    this.clock.step(ms);
    this.notify();
  }

  /** Run a span in fixed frames. */
  advance(totalMs: number, frameMs = this.frameMs): void {
    if (!this.handle) return;
    this.clock.advance(totalMs, frameMs);
    this.notify();
  }

  action(action: MinigameAction, pressed = true): void {
    this.handle?.handleAction(action, pressed);
    this.notify();
  }

  pointer(x: number, y: number, kind: MinigamePointer['kind'] = 'down'): void {
    this.handle?.handlePointer({ x, y, kind });
    this.notify();
  }

  resize(width: number, height: number): void {
    this.handle?.resize(width, height);
    this.notify();
  }

  pause(): void {
    this.handle?.pause();
    this.paused = true;
    this.notify();
  }

  resume(): void {
    this.handle?.resume();
    this.paused = false;
    this.notify();
  }

  /** Compare against the stat-only result for the same input. */
  async autoResolve(): Promise<MinigameResult | null> {
    const module = this.module ?? (await this.factory());
    this.module = module;
    this.autoResult = module.autoResolve(this.input, createRng(`harness-auto-${this.seed}`, 'minigame'));
    this.notify();
    return this.autoResult;
  }

  destroy(): void {
    this.handle?.destroy();
    this.handle = null;
    this.mounted = false;
    this.paused = false;
    this.installed?.restore();
    this.installed = null;
    this.notify();
  }

  private notify(): void {
    this.onUpdate?.();
  }
}
