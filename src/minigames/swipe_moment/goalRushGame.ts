/** A one-chance football game: pick the gap, then shoot when the marker reaches green. */
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import type { BotWarning } from '../kit/bot';
import {
  GOAL_RUSH_AFTER_MS, GOAL_RUSH_END_MS, GOAL_RUSH_TARGET_MS, GOAL_RUSH_WARNING_MS,
  chooseGoalLane, createGoalRush, goalLaneAction, goalRushEndWord, goalRushResult, shootGoalRush, stepGoalRush,
  type GoalLane, type GoalRushState,
} from './goalRush';
import { resolveSwipeSkin, type SwipeSkin } from './skins';

export interface GoalRushLayout {
  readonly width: number;
  readonly height: number;
  readonly pitch: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly goal: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly timing: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly lane: number;
  readonly font: { readonly small: number; readonly body: number; readonly title: number };
}

export function computeGoalRushLayout(width: number, height: number): GoalRushLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const body = Math.min(34, Math.max(14, h * 0.024));
  const pitchW = Math.min(w * 0.72, h * 0.72);
  const pitchH = Math.min(h * 0.46, pitchW * 0.66);
  const pitch = { x: (w - pitchW) / 2, y: h * 0.24, w: pitchW, h: pitchH };
  const goal = { x: pitch.x + pitchW * 0.15, y: pitch.y + pitchH * 0.08, w: pitchW * 0.7, h: pitchH * 0.25 };
  const timing = { x: w * 0.18, y: h * 0.78, w: w * 0.64, h: Math.max(24, body * 1.5) };
  return { width: w, height: h, pitch, goal, timing, lane: goal.w / 3, font: { small: body * 0.9, body, title: body * 1.7 } };
}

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
    const c = this.ctx;
    if (!c || this.destroyed) return;
    const l = this.layout;
    const s = this.state;
    const t = s.elapsedMs / 1000;
    const { pitch, goal, timing } = l;
    c.fillStyle = this.skin.paper;
    c.fillRect(0, 0, l.width, l.height);
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillStyle = this.skin.ink;
    c.font = `700 ${l.font.title}px "Newsreader Variable", Georgia, serif`;
    c.fillText(this.input.skin.label, pitch.x, l.height * 0.105);
    c.textAlign = 'right';
    const params = this.input.params as { club?: string; opponent?: string; home?: number; away?: number };
    const scoreline = params.club ? `${params.club} ${params.home ?? 0}–${params.away ?? 0} ${params.opponent ?? ''}` : 'One chance';
    c.font = `${l.font.body}px system-ui, sans-serif`;
    c.fillText(scoreline, pitch.x + pitch.w, l.height * 0.105);
    c.textAlign = 'center';
    c.fillStyle = this.skin.ink;
    c.font = `${l.font.body}px system-ui, sans-serif`;
    c.fillText('Pick a gap. Shoot when the marker hits green.', l.width / 2, l.height * 0.17);

    // Pitch and an animated little crowd: the scene has life before the first button press.
    c.fillStyle = this.skin.grass;
    c.fillRect(pitch.x, pitch.y, pitch.w, pitch.h);
    c.strokeStyle = this.skin.line;
    c.lineWidth = Math.max(2, l.font.small * 0.16);
    c.strokeRect(pitch.x + 10, pitch.y + 9, pitch.w - 20, pitch.h - 18);
    c.beginPath(); c.ellipse(l.width / 2, pitch.y + pitch.h * 0.62, pitch.w * 0.18, pitch.h * 0.23, 0, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 20; i++) {
      const x = pitch.x + 14 + (i / 19) * (pitch.w - 28);
      const bob = Math.sin(t * 4 + i * 0.8) * 4;
      c.fillStyle = i % 2 ? this.skin.them : this.skin.us;
      c.beginPath(); c.arc(x, pitch.y + pitch.h * 0.88 + bob, Math.max(3, l.font.small * 0.19), 0, Math.PI * 2); c.fill();
    }

    // Three clear gaps. The keeper covers one; the lit lane is the best route for this chance.
    c.fillStyle = this.skin.ink;
    c.fillRect(goal.x - 7, goal.y - 7, goal.w + 14, goal.h + 12);
    for (let i = 0; i < 3; i++) {
      const lane = LANES[i]!;
      const x = goal.x + i * l.lane;
      const open = lane === s.targetLane;
      c.fillStyle = open ? '#63c59b' : lane === s.keeperLane ? '#a84a4a' : '#d7d0b9';
      c.fillRect(x + 2, goal.y + 2, l.lane - 4, goal.h - 3);
      c.strokeStyle = lane === s.selectedLane ? this.skin.accent : this.skin.ink;
      c.lineWidth = lane === s.selectedLane ? Math.max(4, l.font.small * 0.34) : 2;
      c.strokeRect(x + 2, goal.y + 2, l.lane - 4, goal.h - 3);
      c.fillStyle = this.skin.ink;
      c.font = `700 ${l.font.small}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.fillText(lane === s.keeperLane ? 'KEEPER' : open ? 'OPEN' : 'GAP', x + l.lane / 2, goal.y + goal.h * 0.58);
      if (lane === s.keeperLane) {
        const bounce = Math.sin(t * 6) * 5;
        c.fillStyle = this.skin.keeper;
        c.beginPath(); c.arc(x + l.lane / 2, goal.y + goal.h * 0.82 + bounce, Math.max(8, l.font.body * 0.48), 0, Math.PI * 2); c.fill();
      }
    }

    // A little ball travels toward the goal as the clock approaches the shot window.
    const travel = Math.min(1, s.elapsedMs / GOAL_RUSH_TARGET_MS);
    const bx = l.width / 2 + Math.sin(t * 2) * (s.phase === 'over' ? 14 : 3);
    const by = pitch.y + pitch.h * (0.82 - travel * 0.48);
    c.fillStyle = '#fffdf6'; c.strokeStyle = this.skin.ink; c.lineWidth = 2;
    c.beginPath(); c.arc(bx, by, Math.max(7, l.font.body * (0.32 - travel * 0.08)), 0, Math.PI * 2); c.fill(); c.stroke();
    if (s.selectedLane) {
      const targetX = goal.x + (LANES.indexOf(s.selectedLane) + 0.5) * l.lane;
      c.fillStyle = this.skin.accent;
      for (let i = 1; i <= 6; i++) {
        const progress = i / 7;
        const x = bx + (targetX - bx) * progress;
        const y = by + (goal.y + goal.h * 0.5 - by) * progress;
        c.beginPath(); c.arc(x, y, Math.max(2, l.font.small * 0.13), 0, Math.PI * 2); c.fill();
      }
    }

    // One moving marker and one generous green window. Choose with the pad or click a lane first.
    const marker = Math.min(1, s.elapsedMs / (GOAL_RUSH_TARGET_MS + 500));
    c.fillStyle = this.skin.ink;
    c.font = `700 ${l.font.small}px system-ui, sans-serif`;
    c.textAlign = 'left';
    c.fillText('TIMING', timing.x, timing.y - 8);
    c.fillStyle = '#4f7664'; c.fillRect(timing.x, timing.y, timing.w, timing.h);
    const greenStart = (GOAL_RUSH_TARGET_MS - s.windowHalfMs) / (GOAL_RUSH_TARGET_MS + 500);
    const greenWidth = (s.windowHalfMs * 2) / (GOAL_RUSH_TARGET_MS + 500);
    c.fillStyle = '#7ddd9d'; c.fillRect(timing.x + timing.w * greenStart, timing.y, timing.w * greenWidth, timing.h);
    c.fillStyle = '#fff9e8'; c.fillRect(timing.x + timing.w * marker - 3, timing.y - 7, 6, timing.h + 14);
    c.strokeStyle = this.skin.ink; c.lineWidth = 2; c.strokeRect(timing.x, timing.y, timing.w, timing.h);

    c.textAlign = 'center';
    c.fillStyle = this.skin.ink;
    c.font = `${l.font.small}px system-ui, sans-serif`;
    c.fillText('← / ↑ / → choose · A / Enter shoot · click a gap, then timing bar', l.width / 2, timing.y + timing.h + l.font.body * 1.8);
    if (this.paused) c.fillText('Paused', l.width / 2, timing.y + timing.h + l.font.body * 3.2);
    if (s.end || s.message) {
      c.font = `700 ${l.font.title}px "Newsreader Variable", Georgia, serif`;
      c.fillStyle = s.end === 'goal' || s.end === 'found' ? this.skin.accent : this.skin.ink;
      c.fillText(s.end ? goalRushEndWord(s.end) : s.message ?? '', l.width / 2, pitch.y + pitch.h + l.font.title * 1.2);
    }
  }
}
