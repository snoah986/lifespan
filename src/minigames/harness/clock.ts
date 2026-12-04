/**
 * Deterministic frame clock for the minigame harness.
 *
 * Modules schedule frames with `requestAnimationFrame` and read `performance.now()`. A hidden tab
 * throttles both, which makes a debug session impossible to step. The harness installs this clock
 * over the real ones for the lifetime of a session: frames only run when `step()` is called, and
 * every frame sees the clock's own timestamp. Restoring puts the browser's functions back.
 */
export type FrameCallback = (timeMs: number) => void;

export class ManualClock {
  nowMs = 0;
  private nextFrameId = 1;
  private readonly queue = new Map<number, FrameCallback>();

  get pendingFrames(): number {
    return this.queue.size;
  }

  now = (): number => this.nowMs;

  requestFrame = (callback: FrameCallback): number => {
    const id = this.nextFrameId++;
    this.queue.set(id, callback);
    return id;
  };

  cancelFrame = (id: number): void => {
    this.queue.delete(id);
  };

  /** Advance the clock by `ms` and run one frame for every callback queued before it. */
  step(ms: number): number {
    const delta = Number.isFinite(ms) ? Math.max(0, ms) : 0;
    this.nowMs += delta;
    this.flush();
    return this.nowMs;
  }

  /** Run the callbacks queued for this frame. New frames scheduled during it wait for the next step. */
  flush(): number {
    const due = [...this.queue.values()];
    this.queue.clear();
    for (const callback of due) callback(this.nowMs);
    return due.length;
  }

  /** Step a whole span in fixed frames, so scrolling never depends on the browser's frame rate. */
  advance(totalMs: number, frameMs = 100): number {
    const frame = Math.max(1, Math.round(frameMs));
    const total = Math.max(0, Math.round(totalMs));
    let remaining = total;
    while (remaining > 0) {
      const dt = Math.min(frame, remaining);
      this.step(dt);
      remaining -= dt;
    }
    return this.nowMs;
  }
}

export interface InstalledClock {
  clock: ManualClock;
  restore(): void;
}

interface SavedGlobal {
  had: boolean;
  value: unknown;
}

function saveGlobal(key: 'requestAnimationFrame' | 'cancelAnimationFrame'): SavedGlobal {
  return { had: key in globalThis, value: globalThis[key] };
}

function restoreGlobal(key: 'requestAnimationFrame' | 'cancelAnimationFrame', saved: SavedGlobal): void {
  if (saved.had) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: saved.value });
  } else {
    delete (globalThis as Record<string, unknown>)[key];
  }
}

/**
 * Install the manual clock over `performance.now` and the animation-frame globals.
 *
 * Must be called before the module is imported when its renderer captures rAF at import time (Pixi
 * does this), and before `mount` in every case.
 */
export function installManualClock(clock: ManualClock): InstalledClock {
  const perf = globalThis.performance;
  const hadNow = perf && Object.getOwnPropertyDescriptor(perf, 'now');
  const originalNow = perf?.now;
  if (perf) {
    Object.defineProperty(perf, 'now', { configurable: true, writable: true, value: clock.now });
  }

  const savedRaf = saveGlobal('requestAnimationFrame');
  const savedCancel = saveGlobal('cancelAnimationFrame');
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    writable: true,
    value: clock.requestFrame,
  });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    configurable: true,
    writable: true,
    value: clock.cancelFrame,
  });

  let restored = false;
  return {
    clock,
    restore(): void {
      if (restored) return;
      restored = true;
      if (perf) {
        if (hadNow) Object.defineProperty(perf, 'now', hadNow);
        else if (originalNow) Object.defineProperty(perf, 'now', { configurable: true, writable: true, value: originalNow });
      }
      restoreGlobal('requestAnimationFrame', savedRaf);
      restoreGlobal('cancelAnimationFrame', savedCancel);
    },
  };
}
