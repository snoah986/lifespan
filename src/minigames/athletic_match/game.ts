/**
 * Match play — the shell that hosts one sport scene on a canvas.
 *
 * It owns the canvas and DPR scaling, the fixed-step kit loop, input state, pause, sound, the
 * camera (time source for slow-motion and freeze frames), progress, the live debug snapshot, the
 * 1.5 s end-picture hold and the final result. Scenes receive input only through `SceneFrame.input`;
 * there are no DOM listeners here (the harness contract test scans this file).
 */
import type {
  MinigameAction,
  MinigameDebugSnapshot,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import {
  Camera,
  FixedLoop,
  InputState,
  SoundBoard,
  clamp01,
  fitCanvas,
  measureHost,
  prefersReducedMotion,
  resetContext,
  type BotWarning,
  type CanvasSize,
} from '../kit';
import {
  EARLIEST_FINISH_FRACTION,
  ENDING_HOLD_MS,
  MAX_FRAME_SEC,
  buildResult,
  chooseScene,
  computeShellLayout,
  createSceneContext,
  helpAlphaAt,
  sanitizeMetrics,
  targetDurationMs,
} from './logic';
import { sceneModuleFor } from './scenes';
import type { SceneContext, SceneFrame, SceneKey, SceneModule, SceneResult, SceneView } from './scenes/contract';
import { resolveAthleticSkin, type AthleticSkin } from './skins';

interface Size {
  width: number;
  height: number;
}

export class AthleticMatchGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: AthleticSkin;
  private readonly key: SceneKey;
  private readonly scene: SceneModule<unknown>;
  private readonly context: SceneContext;
  private readonly state: unknown;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly kitInput: InputState;
  private readonly camera: Camera;
  private readonly sound: SoundBoard;
  private readonly loop: FixedLoop;

  private size: Size;
  private canvasSize: CanvasSize;
  private readonly durationMs: number;
  private elapsedMs = 0;
  private ending = false;
  private endingElapsedMs = 0;
  private reported = false;
  private destroyed = false;
  private paused = false;
  private lastResult: SceneResult | null = null;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveAthleticSkin(input);
    this.key = chooseScene(input.params.sportId);
    this.scene = sceneModuleFor(this.key);
    this.sound = new SoundBoard();
    this.camera = new Camera({
      width: 1280,
      height: 720,
      reducedMotion: prefersReducedMotion(),
      lookAheadSec: 0.18,
    });
    this.context = createSceneContext(input, this.skin, this.key, this.sound, this.camera, callbacks.rng);
    this.durationMs = targetDurationMs(input);
    this.state = this.scene.create(this.context);
    this.kitInput = new InputState();

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'athletic_match';
    this.canvas.setAttribute('aria-label', `Match play: ${this.context.sportId.replace(/_/g, ' ')}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this.size = measureHost(host);
    this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height);
    this.camera.resize(this.size.width, this.size.height);
    this.camera.snap(this.size.width / 2, this.size.height / 2);

    this.loop = new FixedLoop({
      maxFrameSec: MAX_FRAME_SEC,
      time: this.pacedCamera(),
      onStep: this.onStep,
      onDraw: this.onDraw,
      onPauseChange: (isPaused) => {
        this.paused = isPaused;
        if (isPaused) this.sound.pause();
        else this.sound.resume();
      },
    });

    if (!this.ctx) this.showFailure();
  }

  /* --------------------------------------------------------------- lifecycle */

  start(): void {
    if (this.destroyed) return;
    this.loop.start();
  }

  pause(): void {
    this.loop.setPaused(true);
    this.paused = true;
  }

  resume(): void {
    this.loop.setPaused(false);
    this.paused = false;
  }

  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const next: Size =
      width !== undefined && height !== undefined && width > 0 && height > 0
        ? { width: Math.max(320, Math.round(width)), height: Math.max(240, Math.round(height)) }
        : measureHost(this.host);
    if (next.width === this.size.width && next.height === this.size.height) return;
    this.size = next;
    this.camera.resize(next.width, next.height);
    this.canvasSize = fitCanvas(this.canvas, next.width, next.height);
    this.draw();
  }

  /** Live read-only view for the shared debug harness. */
  /**
   * Freezes and slow motion are borrowed from the clock on the wall. They may borrow a twentieth of the session; after
   * that the match runs at full speed, so a hard fight does not last a quarter longer than it said it would.
   */
  private pacedCamera(): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera;
    const budget = this.durationMs * 0.05;
    let borrowed = 0;
    return {
      get timeScale() { return borrowed < budget ? camera.timeScale : 1; },
      consumeFreeze(realMs) {
        const left = camera.consumeFreeze(realMs);
        if (borrowed >= budget) return realMs;
        borrowed += realMs - left * camera.timeScale;
        return left;
      },
    };
  }

  debugSnapshot(): MinigameDebugSnapshot & { readonly warnings?: readonly BotWarning[] } {
    const res = this.scene.debug
      ? this.scene.debug(this.state, this.context)
      : this.scene.result(this.state, this.context);
    const metrics = sanitizeMetrics(res.metrics);
    if (Object.keys(metrics).length === 0) metrics.form = this.context.form;
    const status = 'status' in res && typeof res.status === 'string' ? res.status : this.context.sportId;
    // The standard's test players read the warnings; see docs/MINIGAME_STANDARD.md.
    return { score: clamp01(res.score), metrics, status, ...(this.scene.warnings ? { warnings: this.scene.warnings(this.state) } : {}) };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.loop.destroy();
    this.sound.dispose();
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /** Feed a normalised action. P pauses/resumes; while paused, confirm or back resumes. */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') {
      if (pressed) this.loop.togglePaused();
      return;
    }
    if (this.paused || this.loop.paused) {
      if (pressed && (action === 'confirm' || action === 'back')) {
        this.loop.setPaused(false);
        this.paused = false;
      }
      return;
    }
    if (this.reported || this.ending) return;
    if (pressed) this.kitInput.press(action);
    else this.kitInput.release(action);
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.loop.paused || this.reported || this.ending) return;
    this.kitInput.setPointer(pointer, this.camera);
  }

  /* -------------------------------------------------------------- simulation */

  private readonly onStep = (dtSec: number): void => {
    const dtMs = dtSec * 1000;
    if (this.reported) return;

    if (this.ending) {
      this.endingElapsedMs += dtMs;
      if (this.endingElapsedMs >= ENDING_HOLD_MS) this.finish();
      return;
    }

    this.kitInput.update(dtMs);
    this.camera.update(dtSec);
    this.elapsedMs = Math.min(this.durationMs, this.elapsedMs + dtMs);

    const frame: SceneFrame = {
      input: this.kitInput,
      elapsedMs: this.elapsedMs,
      durationMs: this.durationMs,
      stepMs: dtMs,
    };
    const askedToFinish = this.scene.step(this.state, frame) === true;

    const reachedEnd = this.elapsedMs >= this.durationMs - 1e-6;
    const earlyAllowed = askedToFinish && this.elapsedMs >= this.durationMs * EARLIEST_FINISH_FRACTION;
    if (reachedEnd || earlyAllowed) this.beginEnding();

    this.callbacks.onProgress?.(clamp01((this.elapsedMs / Math.max(1, this.durationMs)) * 0.96));
  };

  private beginEnding(): void {
    if (this.ending) return;
    this.ending = true;
    this.endingElapsedMs = 0;
    this.sound.play('bell', { volume: 0.8 });
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    const sceneResult = this.scene.result(this.state, this.context);
    this.lastResult = sceneResult;
    const result = buildResult(this.input, this.context, sceneResult, {
      autoResolved: false,
      completed: true,
      durationMs: Math.min(this.elapsedMs, this.durationMs),
    });
    this.callbacks.onProgress?.(1);
    this.callbacks.onFinish(result);
  }

  private view(): SceneView {
    const width = this.size.width;
    const height = this.size.height;
    return {
      width,
      height,
      ui: Math.min(4, Math.max(0.35, height / 1080)),
      palette: this.context.palette,
      skin: this.skin,
      sportId: this.context.sportId,
      event: this.context.event,
      elapsedMs: Math.min(this.elapsedMs, this.durationMs),
      durationMs: this.durationMs,
      ending: this.ending || this.reported,
      helpAlpha: this.ending || this.reported ? 0 : helpAlphaAt(this.elapsedMs),
    };
  }

  private readonly onDraw = (_alpha: number, _frameDtSec: number): void => {
    this.draw();
  };

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx || this.destroyed) return;
    resetContext(ctx, this.canvasSize, true);
    const view = this.view();

    ctx.save();
    this.camera.applyTransform(ctx);
    this.scene.draw(ctx, this.state, view);
    ctx.restore();

    const layout = computeShellLayout(view.width, view.height);
    const p = view.palette;

    if (this.paused && !this.reported) {
      ctx.fillStyle = 'rgba(6, 8, 12, 0.58)';
      ctx.fillRect(0, 0, view.width, view.height);
      const card = layout.pauseCard;
      ctx.fillStyle = p.panel;
      ctx.fillRect(card.x, card.y, card.w, card.h);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = Math.max(2, 3 * layout.ui);
      ctx.strokeRect(card.x + 1, card.y + 1, card.w - 2, card.h - 2);
      ctx.fillStyle = p.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(34 * layout.ui + 6)}px "Arial Black", Arial, sans-serif`;
      ctx.fillText('PAUSED', view.width / 2, card.y + card.h * 0.42);
      ctx.fillStyle = p.textDim;
      ctx.font = `600 ${Math.round(15 * layout.ui + 4)}px Arial, sans-serif`;
      ctx.fillText('P or Enter resumes · sound is stopped', view.width / 2, card.y + card.h * 0.7);
    } else if (this.reported && this.lastResult) {
      // small result strip beside the scene's own end picture
      const card = layout.endCard;
      ctx.fillStyle = p.panel;
      ctx.globalAlpha = 0.88;
      ctx.fillRect(card.x, card.y, card.w, card.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = Math.max(2, 3 * layout.ui);
      ctx.strokeRect(card.x + 1, card.y + 1, card.w - 2, card.h - 2);
      const score = clamp01(this.lastResult.score);
      ctx.fillStyle = p.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(26 * layout.ui + 6)}px "Arial Black", Arial, sans-serif`;
      ctx.fillText(`${Math.round(score * 100)}% · ${score >= 0.6 ? 'WIN' : 'LOSS'}`, view.width / 2, card.y + card.h * 0.36);
      ctx.fillStyle = p.textDim;
      ctx.font = `600 ${Math.round(13 * layout.ui + 3)}px Arial, sans-serif`;
      const result = this.lastResult;
      const details = this.context.sportId === 'athletics'
        ? `mark ${result.metrics.mark ?? '—'} · place ${result.metrics.place ?? '—'}`
        : this.context.sportId === 'boxing'
          ? `rounds ${result.metrics.rounds ?? '—'}`
          : `scored ${result.metrics.scored ?? '—'}/${result.metrics.chances ?? '—'}`;
      ctx.fillText(details, view.width / 2, card.y + card.h * 0.66);
    }
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Match play: this display could not give the canvas a 2D context.';
    message.style.color = this.context.palette.text;
    message.style.background = this.context.palette.panel;
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }
}
