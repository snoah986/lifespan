/** A one-chance football game: pick the gap, then shoot when the marker reaches green. */
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import type { BotWarning } from '../kit/bot';
import {
  GOAL_RUSH_AFTER_MS, GOAL_RUSH_END_MS, GOAL_RUSH_WARNING_MS,
  chooseGoalLane, createGoalRush, goalLaneAction, goalRushResult, shootGoalRush, stepGoalRush,
  type GoalLane, type GoalRushState,
} from './goalRush';
import { computeGoalRushLayout, drawGoalRush, type GoalRushLayout } from './goalRushView';
import { resolveSwipeSkin, type SwipeSkin } from './skins';

const LANES: readonly GoalLane[] = ['left', 'centre', 'right'];
const ACTION_LANE: Partial<Record<MinigameAction, GoalLane>> = { left: 'left', up: 'centre', right: 'right' };
const LANE_ACTION: Record<GoalLane, MinigameAction> = { left: 'left', centre: 'up', right: 'right' };
const OTHER_ACTIONS = (lane: GoalLane): MinigameAction[] => LANES.filter((x) => x !== lane).map((x) => LANE_ACTION[x]);

export class GoalRushGame implements MinigameHandle {
  private readonly state: GoalRushState;
  private readonly skin: SwipeSkin;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: GoalRushLayout;
  private raf = 0;
  private last = 0;
  private paused = false;
  private destroyed = false;
  private reported = false;
  private elapsed = 0;
  private resultAtMs?: number;
  private readonly warning: BotWarning;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.state = createGoalRush(input, callbacks.rng);
    this.skin = resolveSwipeSkin(input);
    this.warning = {
      id: 'open-gap-and-shoot',
      atMs: GOAL_RUSH_WARNING_MS,
      action: goalLaneAction(this.state.targetLane),
      withAction: 'confirm',
      holdMs: 80,
      alternatives: OTHER_ACTIONS(this.state.targetLane),
    };
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'swipe_moment';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${input.skin.label}. Pick a gap, then shoot in green.`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.layout = computeGoalRushLayout(host.clientWidth, host.clientHeight);
    this.fit();
  }

  start(): void {
    this.last = performance.now();
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (): void => {
    if (this.destroyed) return;
    const now = performance.now();
    const dt = Math.min(100, Math.max(0, now - this.last));
    this.last = now;
    if (!this.paused) {
      this.elapsed += dt;
      stepGoalRush(this.state, dt);
      this.callbacks.onProgress?.(Math.min(1, this.state.elapsedMs / GOAL_RUSH_END_MS));
      if (this.state.phase === 'over') {
        // Keep the result on screen for a beat, even if an early-tap message has already expired.
        this.resultAtMs ??= this.state.elapsedMs;
        if (this.state.elapsedMs >= this.resultAtMs + GOAL_RUSH_AFTER_MS) this.report();
      }
    }
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private report(): void {
    if (this.reported) return;
    this.reported = true;
    this.callbacks.onFinish(goalRushResult(this.state, this.input, this.elapsed));
  }

  handleAction(action: MinigameAction, pressed: boolean): void {
    if (this.destroyed || this.reported) return;
    if (action === 'pause') { if (pressed) { if (this.paused) this.resume(); else this.pause(); } return; }
    if (action === 'back') { if (pressed) { this.reported = true; this.callbacks.onAbandon(this.elapsed); } return; }
    if (this.paused || !pressed) return;
    if (this.state.phase === 'over') { if (action === 'confirm') this.report(); return; }
    const lane = ACTION_LANE[action];
    if (lane) { chooseGoalLane(this.state, lane); return; }
    if (action === 'confirm') shootGoalRush(this.state);
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.reported || pointer.kind !== 'down') return;
    if (this.state.phase === 'over') { this.report(); return; }
    const { goal, timing } = this.layout;
    if (pointer.x >= goal.x && pointer.x <= goal.x + goal.w && pointer.y >= goal.y && pointer.y <= goal.y + goal.h) {
      const lane = Math.max(0, Math.min(2, Math.floor((pointer.x - goal.x) / this.layout.lane)));
      chooseGoalLane(this.state, LANES[lane]!);
      return;
    }
    if (pointer.y >= timing.y - this.layout.font.body && pointer.y <= timing.y + timing.h + this.layout.font.body) shootGoalRush(this.state);
  }

  debugSnapshot(): MinigameDebugSnapshot & { readonly warnings: readonly BotWarning[] } {
    const s = this.state;
    return {
      score: s.score,
      metrics: { accuracy: s.accuracy, power: s.power, outcome: s.end === 'goal' || s.end === 'found' ? 1 : 0, ratingDelta: s.ratingDelta },
      status: s.end ?? s.phase,
      warnings: s.phase === 'over' || s.elapsedMs < GOAL_RUSH_WARNING_MS ? [] : [this.warning],
    };
  }

  resize(width: number, height: number): void { this.layout = computeGoalRushLayout(width, height); this.fit(); this.draw(); }
  private fit(): void {
    const dpr = Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));
    this.canvas.width = Math.round(this.layout.width * dpr);
    this.canvas.height = Math.round(this.layout.height * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; this.last = performance.now(); }
  destroy(): void { this.destroyed = true; cancelAnimationFrame(this.raf); this.canvas.parentNode?.removeChild(this.canvas); }

  private draw(): void {
    if (!this.ctx || this.destroyed) return;
    drawGoalRush(this.ctx, this.layout, this.state, this.skin, this.input, this.paused);
  }
}
