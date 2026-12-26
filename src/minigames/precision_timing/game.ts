/** Steady hands: the shell around one job. Canvas, loop, buttons, pause, sound, the ending picture and the result. */
import { FixedLoop, InputState, SoundBoard, drawClockRing, fitCanvas, measureHost, pickPalette, resetContext, type BotWarning, type CanvasSize } from '../kit';
import { MinigameResultSchema, gradeForScore, type MinigameAction, type MinigameDebugSnapshot, type MinigameHandle, type MinigameInput, type MinigamePointer, type MinigameResult, type MinigameSessionCallbacks } from '../types';
import { CarpenterScene } from './carpenter/draw';
import { HairdresserScene } from './hairdresser/draw';
import { DESIGN, clamp, clamp01, type Desired, type Scene, type SceneSetup } from './logic';
import { JOB_ATTRIBUTES, jobOf } from './skins';
import { VetScene } from './vet/draw';

export const ENDING_MS = 1_500;
const SCENES = { carpenter: CarpenterScene, hairdresser: HairdresserScene, vet: VetScene } as const;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export class SteadyHandsGame implements MinigameHandle {
  private readonly scene: Scene;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly keys = new InputState();
  private readonly sound = new SoundBoard();
  private readonly loop: FixedLoop;
  private readonly durationMs: number;
  private readonly palette;
  private size: { width: number; height: number };
  private canvasSize: CanvasSize;
  private elapsedMs = 0;
  private endingMs: number | undefined;
  private reported = false;
  private destroyed = false;
  private pointed: MinigameAction | undefined;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.durationMs = Math.round(clamp(input.targetDurationSec, 15, 900) * 1000);
    this.palette = pickPalette(input.year, input.city);
    const setup: SceneSetup = { rng: callbacks.rng, difficulty: clamp01(input.difficulty), durationMs: this.durationMs, year: input.year, palette: this.palette, sound: this.sound };
    this.scene = new SCENES[jobOf(input)](setup);
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'precision_timing';
    this.canvas.setAttribute('aria-label', input.skin.label);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.size = measureHost(host);
    this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height);
    this.loop = new FixedLoop({ onStep: this.onStep, onDraw: () => this.draw(), onPauseChange: (paused) => (paused ? this.sound.pause() : this.sound.resume()) });
  }

  start(): void { if (!this.destroyed) this.loop.start(); }
  pause(): void { this.loop.setPaused(true); }
  resume(): void { this.loop.setPaused(false); }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.loop.destroy();
    this.sound.dispose();
    this.canvas.parentNode?.removeChild(this.canvas);
  }
  resize(): void {
    if (this.destroyed) return;
    this.size = measureHost(this.host);
    this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height);
    this.draw();
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || this.reported) return;
    if (action === 'pause') { if (pressed) this.loop.togglePaused(); return; }
    if (this.loop.paused) { if (pressed && action === 'confirm') this.loop.setPaused(false); return; }
    if (action === 'back') { if (pressed) { this.reported = true; this.callbacks.onAbandon(this.elapsedMs); } return; }
    if (this.endingMs !== undefined) return;
    if (pressed) this.keys.press(action); else this.keys.release(action);
  }

  /** A click or a held finger stands for the button that part of the picture means. */
  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.reported || this.loop.paused || this.endingMs !== undefined) return;
    const { scale, x, y } = this.fit();
    const wanted = pointer.kind === 'up' || (pointer.kind === 'move' && !this.pointed) ? undefined : this.scene.pointerAction((pointer.x - x) / scale, (pointer.y - y) / scale);
    // Dragging may change which way you steer, but never fires a second one-off press.
    const next = pointer.kind === 'move' && (wanted === 'confirm' || wanted === 'alt') ? this.pointed : wanted;
    if (next === this.pointed) return;
    if (this.pointed) this.keys.release(this.pointed);
    if (next) this.keys.press(next);
    this.pointed = next;
  }

  debugSnapshot(): MinigameDebugSnapshot & { readonly warnings: readonly BotWarning[]; readonly desired: Desired } {
    const over = this.endingMs !== undefined;
    return { score: this.scene.score(), metrics: this.scene.metrics(), status: over ? 'ending' : 'playing', warnings: this.scene.warnings, desired: over ? {} : this.scene.desired() };
  }

  private readonly onStep = (sec: number): void => {
    if (this.reported) return;
    const ms = sec * 1000;
    if (this.endingMs !== undefined) {
      this.endingMs += ms;
      this.scene.settle(ms);
      if (this.endingMs >= ENDING_MS) this.finish();
      return;
    }
    this.keys.update(ms);
    this.elapsedMs = Math.min(this.durationMs, this.elapsedMs + ms);
    this.scene.step(this.keys, ms, this.elapsedMs);
    this.callbacks.onProgress?.(clamp01(this.elapsedMs / this.durationMs));
    if (this.elapsedMs >= this.durationMs - 1e-6) { this.endingMs = 0; this.sound.play('bell', { volume: 0.6 }); }
  };

  private finish(): void {
    this.reported = true;
    const score = round3(this.scene.score());
    const gains = Object.fromEntries(JOB_ATTRIBUTES[jobOf(this.input)].map((id, i) => [id, round3(0.2 - i * 0.05 + 0.3 * score)]));
    this.callbacks.onFinish(MinigameResultSchema.parse({
      sessionId: this.input.sessionId, archetype: this.input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false,
      durationMs: Math.round(this.elapsedMs), attributeGains: gains, masteryGain: round3(0.2 + 0.5 * score), metrics: this.scene.metrics(), incidents: this.scene.incidents(),
    }) as MinigameResult);
  }

  private fit(): { scale: number; x: number; y: number } {
    const scale = Math.min(this.size.width / DESIGN.w, this.size.height / DESIGN.h);
    return { scale, x: (this.size.width - DESIGN.w * scale) / 2, y: (this.size.height - DESIGN.h * scale) / 2 };
  }

  private draw(): void {
    const c = this.ctx;
    if (!c || this.destroyed) return;
    resetContext(c, this.canvasSize, true);
    const { scale, x, y } = this.fit();
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    this.scene.draw(c, { elapsedMs: this.elapsedMs, endingMs: this.endingMs, helpAlpha: this.endingMs !== undefined ? 0 : clamp01((6_500 - this.elapsedMs) / 1_200) });
    if (this.endingMs === undefined) drawClockRing(c, { cx: 1_820, cy: 100, radius: 46, progress: 1 - this.elapsedMs / this.durationMs, color: this.palette.accent });
    if (this.loop.paused) {
      c.fillStyle = 'rgba(8,10,14,0.55)';
      c.fillRect(-2_000, -2_000, 6_000, 6_000);
      c.fillStyle = '#f4eedf';
      c.textAlign = 'center';
      c.font = '700 72px "Newsreader Variable", Georgia, serif';
      c.fillText('Paused', DESIGN.w / 2, DESIGN.h / 2);
    }
    c.restore();
  }
}
