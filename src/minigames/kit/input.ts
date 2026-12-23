/**
 * Kit input — held and just-pressed state, a 120 ms press buffer, a 100 ms tap/hold split, and
 * pointer state in screen and world coordinates.
 *
 * The host feeds normalised actions and pointer events in through `press`/`release`/`setPointer`.
 * No DOM listeners live here. The shell calls `update(dtMs)` once per fixed step before stepping
 * the game, so "just pressed" lasts exactly one simulation step.
 */
import type { MinigameAction, MinigamePointer } from '../types';

export const KIT_ACTIONS: readonly MinigameAction[] = [
  'up',
  'down',
  'left',
  'right',
  'confirm',
  'back',
  'alt',
  'pause',
  'tab_prev',
  'tab_next',
];

/** A press stays available in the buffer for this long, so an early press still counts. */
export const PRESS_BUFFER_MS = 120;
/** A release sooner than this after the press is a tap; at or after it is a hold release. */
export const TAP_SPLIT_MS = 100;

export interface CameraLike {
  screenToWorld(x: number, y: number): { x: number; y: number };
}

export interface PointerState {
  /** World position (camera applied when available). */
  x: number;
  y: number;
  /** Screen/CSS position inside the host. */
  screenX: number;
  screenY: number;
  down: boolean;
  justDown: boolean;
  justUp: boolean;
  moved: boolean;
  /** How long the pointer has been held down, in milliseconds. */
  downMs: number;
}

interface ActionCounter {
  held: boolean;
  holdStartMs: number;
  lastHoldMs: number;
  lastPressMs: number;
}

interface PendingRelease {
  action: MinigameAction;
  holdMs: number;
}

export class InputState {
  elapsedMs = 0;

  readonly pointer: PointerState = {
    x: 0,
    y: 0,
    screenX: 0,
    screenY: 0,
    down: false,
    justDown: false,
    justUp: false,
    moved: false,
    downMs: 0,
  };

  private readonly counters = new Map<MinigameAction, ActionCounter>();
  private readonly pendingPressed = new Set<MinigameAction>();
  private readonly pendingReleased: PendingRelease[] = [];
  private readonly pressedNow = new Set<MinigameAction>();
  private readonly releasedNow = new Set<MinigameAction>();
  private readonly tappedNow = new Set<MinigameAction>();
  private readonly holdReleasedNow = new Map<MinigameAction, number>();
  private readonly bufferAt = new Map<MinigameAction, number>();
  private pointerDownAtMs = 0;
  private pendingPointerDown = false;
  private pendingPointerUp = false;
  private pendingPointerMove = false;

  constructor() {
    this.reset();
  }

  /* --------------------------------------------------------------- host feed */

  /** Record a button press. Repeats while already held are ignored. */
  press(action: MinigameAction): void {
    const counter = this.counters.get(action);
    if (!counter || counter.held) return;
    counter.held = true;
    counter.holdStartMs = this.elapsedMs;
    counter.lastPressMs = this.elapsedMs;
    this.pendingPressed.add(action);
    this.bufferAt.set(action, this.elapsedMs);
  }

  /** Record a button release. Releases for buttons that were not held are ignored. */
  release(action: MinigameAction): void {
    const counter = this.counters.get(action);
    if (!counter || !counter.held) return;
    const holdMs = Math.max(0, this.elapsedMs - counter.holdStartMs);
    counter.held = false;
    counter.lastHoldMs = holdMs;
    this.pendingReleased.push({ action, holdMs });
  }

  /** Record a pointer event. Screen coordinates are converted with the camera when one is given. */
  setPointer(pointer: MinigamePointer, camera?: CameraLike): void {
    const p = this.pointer;
    p.screenX = Number.isFinite(pointer.x) ? pointer.x : 0;
    p.screenY = Number.isFinite(pointer.y) ? pointer.y : 0;
    if (camera) {
      const world = camera.screenToWorld(p.screenX, p.screenY);
      p.x = world.x;
      p.y = world.y;
    } else {
      p.x = p.screenX;
      p.y = p.screenY;
    }
    if (pointer.kind === 'down') {
      p.down = true;
      this.pointerDownAtMs = this.elapsedMs;
      this.pendingPointerDown = true;
      this.pendingPointerMove = true;
    } else if (pointer.kind === 'up') {
      p.down = false;
      this.pendingPointerUp = true;
      this.pendingPointerMove = true;
    } else {
      this.pendingPointerMove = true;
    }
  }

  /* ---------------------------------------------------------------- per step */

  /** Advance the input clock by dtMs and latch this step's edge events. Call once per fixed step. */
  update(dtMs: number): void {
    this.elapsedMs += Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;

    this.pressedNow.clear();
    for (const action of this.pendingPressed) this.pressedNow.add(action);
    this.pendingPressed.clear();

    this.releasedNow.clear();
    this.tappedNow.clear();
    this.holdReleasedNow.clear();
    for (const release of this.pendingReleased) {
      this.releasedNow.add(release.action);
      if (release.holdMs < TAP_SPLIT_MS) this.tappedNow.add(release.action);
      else this.holdReleasedNow.set(release.action, release.holdMs);
    }
    this.pendingReleased.length = 0;

    const p = this.pointer;
    p.justDown = this.pendingPointerDown;
    p.justUp = this.pendingPointerUp;
    p.moved = this.pendingPointerMove;
    p.downMs = p.down ? Math.max(0, this.elapsedMs - this.pointerDownAtMs) : 0;
    this.pendingPointerDown = false;
    this.pendingPointerUp = false;
    this.pendingPointerMove = false;
  }

  /* ----------------------------------------------------------------- queries */

  held(action: MinigameAction): boolean {
    return this.counters.get(action)?.held === true;
  }

  /** True on the first simulation step after a press arrived. */
  wasPressed(action: MinigameAction): boolean {
    return this.pressedNow.has(action);
  }

  /** True on the first simulation step after a release arrived. */
  wasReleased(action: MinigameAction): boolean {
    return this.releasedNow.has(action);
  }

  /** True when the release ended a short tap (held for less than 100 ms). */
  wasTapped(action: MinigameAction): boolean {
    return this.tappedNow.has(action);
  }

  /** True when the release ended a hold (held for 100 ms or more). */
  wasHoldReleased(action: MinigameAction): boolean {
    return this.holdReleasedNow.has(action);
  }

  /** Duration of the hold that ended this step, if a hold release happened. */
  holdReleasedMs(action: MinigameAction): number {
    return this.holdReleasedNow.get(action) ?? 0;
  }

  /** Current hold duration in milliseconds (0 when not held and no previous hold). */
  holdMs(action: MinigameAction): number {
    const counter = this.counters.get(action);
    if (!counter) return 0;
    return counter.held ? Math.max(0, this.elapsedMs - counter.holdStartMs) : counter.lastHoldMs;
  }

  /** True once a button has been held for at least `ms` (default 100 ms). */
  holding(action: MinigameAction, ms = TAP_SPLIT_MS): boolean {
    return this.held(action) && this.holdMs(action) >= ms;
  }

  /** Time since the last press started, in milliseconds (Infinity if never pressed). */
  sincePress(action: MinigameAction): number {
    const counter = this.counters.get(action);
    if (!counter || (counter.lastPressMs === 0 && !counter.held)) return Number.POSITIVE_INFINITY;
    return Math.max(0, this.elapsedMs - counter.lastPressMs);
  }

  /** True when a press is waiting in the 120 ms buffer. */
  buffered(action: MinigameAction, windowMs = PRESS_BUFFER_MS): boolean {
    const at = this.bufferAt.get(action);
    if (at === undefined) return false;
    return this.elapsedMs - at <= windowMs;
  }

  /** Take a buffered press if one is waiting within the window; clears it. */
  consume(action: MinigameAction, windowMs = PRESS_BUFFER_MS): boolean {
    if (!this.buffered(action, windowMs)) return false;
    this.bufferAt.delete(action);
    return true;
  }

  /** True if any of the given actions was pressed this step. */
  anyPressed(actions: readonly MinigameAction[] = KIT_ACTIONS): boolean {
    return actions.some((action) => this.wasPressed(action));
  }

  /** -1, 0 or 1 from the held left/right actions (right minus left). */
  moveX(): number {
    return (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
  }

  /** -1, 0 or 1 from the held up/down actions (down minus up, matching canvas coordinates). */
  moveY(): number {
    return (this.held('down') ? 1 : 0) - (this.held('up') ? 1 : 0);
  }

  /** Normalised movement vector from held directions; diagonal movement is not faster. */
  moveVector(): { x: number; y: number } {
    const x = this.moveX();
    const y = this.moveY();
    if (x !== 0 && y !== 0) return { x: x * Math.SQRT1_2, y: y * Math.SQRT1_2 };
    return { x, y };
  }

  /** World pointer position, re-derived from the current screen position when a camera is given. */
  pointerWorld(camera?: CameraLike): { x: number; y: number } {
    if (!camera) return { x: this.pointer.x, y: this.pointer.y };
    return camera.screenToWorld(this.pointer.screenX, this.pointer.screenY);
  }

  /** Forget all held keys, buffers and pointer edges (e.g. when the window loses focus). */
  reset(): void {
    this.elapsedMs = 0;
    this.counters.clear();
    for (const action of KIT_ACTIONS) {
      this.counters.set(action, { held: false, holdStartMs: 0, lastHoldMs: 0, lastPressMs: 0 });
    }
    this.pendingPressed.clear();
    this.pendingReleased.length = 0;
    this.pressedNow.clear();
    this.releasedNow.clear();
    this.tappedNow.clear();
    this.holdReleasedNow.clear();
    this.bufferAt.clear();
    this.pendingPointerDown = false;
    this.pendingPointerUp = false;
    this.pendingPointerMove = false;
    const p = this.pointer;
    p.x = 0;
    p.y = 0;
    p.screenX = 0;
    p.screenY = 0;
    p.down = false;
    p.justDown = false;
    p.justUp = false;
    p.moved = false;
    p.downMs = 0;
    this.pointerDownAtMs = 0;
  }
}
