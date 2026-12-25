/**
 * The Room — the shell: canvas, clock, buttons, pointer, sound and the last picture. Each of the four occasions is a
 * simulation and a scene of its own. The host sends every key, stick and click; there are no listeners here.
 */
import { createRng } from '../../engine/rng';
import { Camera, FixedLoop, Fx, InputState, SoundBoard, clamp01, fitCanvas, measureHost, prefersReducedMotion, resetContext, type BotObservation, type CanvasSize, type KitSound } from '../kit';
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import type { Cue, Ending, Mode } from './core';
import { HallScene } from './hallScene';
import { HallSim } from './hallSim';
import { buildResult, createConfig, endingOf, metricsOf, scoreOf, type InterrogationConfig } from './logic';
import { PressScene } from './pressScene';
import { PressSim } from './pressSim';
import { RoomScene } from './roomScene';
import { RoomSim } from './roomSim';
import type { VenueId } from './skins';
import { drawHint, type Scene, type View } from './stage';
import { StepScene } from './stepScene';
import { StepSim } from './stepSim';

export const ENDING_HOLD_MS = 1500;
const HINTS: Readonly<Record<VenueId, string>> = {
  police: 'Remember what you tell them', vetting: 'Remember what you tell them', intel: 'Remember what you tell them', board: 'Remember what you told them', parole: 'Remember what you tell them',
  sting: 'Bite back the wrong words', feud: 'Bite back the wrong words', junket: 'Bite back the wrong words', doorstep: 'Reach the car. Keep your face', corridor: 'One favour each. Remember who',
};
const HINT_KEYS: Readonly<Record<Mode['id'], readonly (readonly [string, string])[]>> = {
  room: [['Arrows', 'answer'], ['Enter', 'hold nerve'], ['X', 'doubt it']], press: [['Arrows', 'pick'], ['Enter', 'swallow'], ['X', 'doubt it']],
  doorstep: [['Up', 'walk'], ['Arrows', 'face them'], ['X', 'wave']], corridor: [['Arrows', 'promise'], ['Enter', 'hush'], ['X', 'doubt it']],
};
const NOISE: Partial<Record<Cue['type'], readonly [KitSound, number, number]>> = {
  ask: ['pop', 0.35, 0.7], think: ['swish', 0.35, 1.5], say: ['click', 0.6, 0.9], lie: ['tick', 0.5, 0.6], silence: ['thud', 0.4, 0.7], surge: ['thud', 0.7, 0.5], held: ['pop', 0.7, 1.4], leak: ['boo', 0.3, 1.3], write: ['swish', 0.3, 2], penstop: ['click', 1, 0.5],
  caught: ['sting', 0.9, 0.7], mended: ['bell', 0.5, 1.3], called: ['sting', 0.6, 1.4], folder: ['swish', 0.7, 0.7], enter: ['step', 0.8, 0.8], coat: ['swish', 0.8, 0.9], door: ['thud', 0.7, 0.8], fidget: ['click', 0.3, 1.6], act: ['bell', 0.4, 0.7], point: ['click', 0.4, 1.3], pick: ['pop', 0.7, 1],
  swallow: ['pop', 0.8, 0.6], word: ['tick', 0.3, 1.2], headline: ['hit', 0.7, 1.2], stumble: ['boo', 0.25, 1.5], clean: ['bell', 0.5, 1.5], flash: ['click', 1.1, 1.6], bump: ['thud', 1, 0.8], wave: ['pop', 0.6, 1.6], step: ['step', 0.4, 1], promise: ['coin', 0.6, 1], double: ['sting', 0.6, 0.9], bell: ['bell', 1, 1.1],
};

export class InterrogationVettingGame implements MinigameHandle {
  readonly mode: Mode;
  private readonly config: InterrogationConfig;
  private readonly scene: Scene;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly keys = new InputState();
  private readonly camera: Camera;
  private readonly sound = new SoundBoard();
  private readonly fx: Fx;
  private readonly loop: FixedLoop;
  private size: { width: number; height: number };
  private canvasSize: CanvasSize;
  /** Seconds of play, endings included; stands still when paused. */
  private clock = 0;
  private endingMs = -1;
  private end: Ending = 'doubt';
  private borrowed = 0;
  private beatIn = 0;
  private pokeMs = 0;
  /** A click held down stands for one button until it is let go. */
  private mouse: MinigameAction | null = null;
  private paused = false;
  private reported = false;
  private destroyed = false;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.config = createConfig(input); const rng = callbacks.rng;
    const nameSeed = rng.int(0, 99_999); const cast = createRng(`room-cast-${nameSeed}`, 'minigame'); const setup = { config: this.config, rng, nameSeed };
    [this.mode, this.scene] = this.occasion(setup, cast);
    const calm = prefersReducedMotion();
    this.camera = new Camera({ width: 1280, height: 720, reducedMotion: calm });
    this.fx = new Fx({ seed: nameSeed, max: 260, reducedMotion: calm, bounds: { x: 0, y: 0, w: 1600, h: 900 } });
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'interrogation_vetting';
    this.canvas.setAttribute('aria-label', 'Being asked questions');
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.size = measureHost(host);
    this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height);
    this.frameUp();
    this.loop = new FixedLoop({ maxFrameSec: 0.1, time: this.pacedCamera(), onStep: this.onStep, onDraw: () => this.draw(), onPauseChange: (on) => { this.paused = on; if (on) this.sound.pause(); else this.sound.resume(); } });
  }
  private occasion(setup: ConstructorParameters<typeof RoomSim>[0], cast: ReturnType<typeof createRng>): [Mode, Scene] {
    const c = this.config;
    switch (c.skin.mode) {
      case 'press': { const s = new PressSim(setup); return [s, new PressScene(s, c, cast)]; }
      case 'doorstep': { const s = new StepSim(setup); return [s, new StepScene(s, c, cast)]; }
      case 'corridor': { const s = new HallSim(setup); return [s, new HallScene(s, c, cast)]; }
      default: { const s = new RoomSim(setup); return [s, new RoomScene(s, c, cast)]; }
    }
  }

  start(): void { if (!this.destroyed) { this.sound.setCrowd(this.mode.id === 'press' || this.mode.id === 'doorstep' ? 0.22 : 0.02); this.loop.start(); } }
  pause(): void { this.loop.setPaused(true); }
  resume(): void { this.loop.setPaused(false); }
  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const next = width && height && width > 0 && height > 0 ? { width: Math.max(320, Math.round(width)), height: Math.max(240, Math.round(height)) } : measureHost(this.host);
    if (next.width === this.size.width && next.height === this.size.height) return;
    this.size = next; this.canvasSize = fitCanvas(this.canvas, next.width, next.height); this.frameUp(); this.draw();
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true; this.loop.destroy(); this.sound.dispose(); this.canvas.remove?.();
  }
  /** The whole 1600 by 900 stage always fits; a taller or wider screen just sees more of it. */
  private frameUp(): void { this.camera.resize(this.size.width, this.size.height); this.camera.snap(800, 450, Math.min(this.size.width / 1600, this.size.height / 900)); }
  /** Freezes may borrow a twentieth of the session and no more. */
  private pacedCamera(): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera; const budget = this.config.seconds * 50; const over = (): boolean => this.borrowed >= budget; const borrow = (ms: number): void => { this.borrowed += ms; };
    return { get timeScale() { return over() ? 1 : camera.timeScale; }, consumeFreeze(realMs) { if (over()) return realMs; const left = camera.consumeFreeze(realMs); borrow(realMs - left * camera.timeScale); return left; } };
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') { if (pressed) this.loop.togglePaused(); return; }
    if (this.paused) { if (pressed && (action === 'confirm' || action === 'back')) this.loop.setPaused(false); return; }
    if (this.mode.over) return;
    if (pressed) { this.keys.press(action); this.pokeMs = 160; } else this.keys.release(action);
  }
  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.mode.over) return;
    this.keys.setPointer(pointer, this.camera);
  }
  debugSnapshot(): MinigameDebugSnapshot & Pick<BotObservation, 'warnings' | 'desired'> {
    // Warnings are timed by the scene's clock; freezes have put the wall clock ahead of it.
    const warnings = this.mode.over ? [] : this.mode.warnings().map((w) => ({ ...w, atMs: w.atMs + this.borrowed }));
    return { score: scoreOf(this.mode.tally), metrics: metricsOf(this.mode.tally, this.config), status: `${this.config.skin.venue}: act ${this.mode.act}`, warnings, desired: this.mode.over ? {} : this.mode.desired() };
  }

  private readonly onStep = (dt: number): void => {
    const ms = dt * 1000;
    if (this.reported) return;
    this.clock += dt; this.camera.update(dt); this.fx.update(dt); this.pokeMs = Math.max(0, this.pokeMs - ms); this.scene.step(ms);
    if (this.endingMs >= 0) { this.endingMs += ms; if (this.endingMs >= ENDING_HOLD_MS) this.finish(); return; }
    const k = this.keys; k.update(ms); const at = k.pointer; let clicked: MinigameAction | null = null;
    if (at.justDown) { clicked = this.mouse = this.mode.hit(at.x, at.y); this.pokeMs = 160; } else if (!at.down) this.mouse = null;
    this.mode.step({ pressed: (a) => k.wasPressed(a) || clicked === a, held: (a) => k.held(a) || this.mouse === a }, ms);
    for (const c of this.mode.cues.splice(0)) this.react(c);
    this.heart(ms);
    this.callbacks.onProgress?.(clamp01((this.mode.ms / (this.config.seconds * 1000)) * 0.96));
    if (this.mode.over) { this.end = endingOf(this.mode.tally); this.endingMs = 0; this.sound.play('thud', { volume: 0.9, pitch: 0.6 }); this.sound.play(this.end === 'caught' ? 'sting' : 'bell', { volume: 0.8, pitch: this.end === 'clear' ? 1.3 : 0.7 }); }
  };

  /** Your heart, always there and quicker at the end; and a clock on the wall. */
  private heart(ms: number): void {
    this.beatIn -= ms; if (this.beatIn > 0) return;
    this.beatIn = this.mode.act === 3 ? 520 : this.mode.act === 2 ? 760 : 1000; this.sound.play('tick', { volume: 0.12, pitch: 1.2 }); this.sound.play('thud', { volume: this.mode.act === 3 ? 0.3 : 0.1, pitch: 0.45 });
  }

  /** Everything that happens is seen and heard. */
  private react(c: Cue): void {
    this.scene.cue(c); const { x, y } = c; const fx = this.fx; const n = NOISE[c.type]; if (n) this.sound.play(n[0], { volume: n[1], pitch: n[2] });
    switch (c.type) {
      case 'caught': this.camera.shake(12, 300); this.camera.freeze(80); break;
      case 'penstop': this.camera.shake(5, 160); break;
      case 'called': fx.sparks(x, y, { count: 12, color: '#ffe07a' }); this.camera.freeze(60); break;
      case 'mended': case 'clean': fx.sparks(x, y, { count: 8, color: '#cfe8a8' }); break;
      case 'held': fx.ring(x, y, { color: '#a8e0b4', size: 15 }); break;
      case 'leak': fx.sweat(x, y, { count: 9, size: 6, speed: 190 }); this.camera.shake(4, 160); break;
      case 'folder': fx.dust(x, y + 30, { count: 7, size: 7 }); this.camera.shake(4, 120); break;
      case 'say': fx.ring(x, y, { color: '#fff3d6', size: 12 }); break;
      case 'headline': this.camera.shake(8, 220); this.camera.freeze(40); break;
      case 'swallow': fx.ring(x, y, { color: '#a8e0b4', size: 14 }); break;
      case 'stumble': fx.sweat(x, y - 40, { count: 6, size: 5 }); break;
      case 'bump': if (c.n) { this.camera.shake(12, 280); this.camera.freeze(60); fx.dust(x, y, { count: 14, size: 9 }); } break;
      case 'double': this.camera.shake(8, 220); break;
      case 'promise': fx.sparks(x, y, { count: 7 }); break;
      case 'bell': this.camera.shake(3, 400); break;
      case 'wave': fx.confetti(x, y, { count: 8 }); break;
      case 'fidget': fx.dust(x, y + 380, { count: 3 }); break;
      case 'act': this.sound.setCrowd(this.mode.id === 'press' || this.mode.id === 'doorstep' ? 0.2 + this.mode.act * 0.08 : 0.02); break;
      default: break;
    }
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true; this.sound.setCrowd(0); this.callbacks.onProgress?.(1);
    this.callbacks.onFinish(buildResult(this.input, this.config, this.mode.tally, this.config.seconds * 1000 + ENDING_HOLD_MS));
  }

  private draw(): void {
    const ctx = this.ctx; if (!ctx || this.destroyed) return;
    resetContext(ctx, this.canvasSize, true); const z = this.camera.zoom; const hw = this.size.width / 2 / z + 14; const hh = this.size.height / 2 / z + 14;
    const v: View = { t: this.clock, year: this.config.year, city: this.config.city, x0: 800 - hw, x1: 800 + hw, y0: 450 - hh, y1: 450 + hh, ending: this.endingMs, end: this.end, poke: this.pokeMs / 160 };
    ctx.save(); this.camera.applyTransform(ctx); this.scene.draw(ctx, v);
    if (v.ending < 0) { this.fx.draw(ctx); drawHint(ctx, v, this.mode.ms, HINTS[this.config.skin.venue], HINT_KEYS[this.mode.id]); }
    if (this.paused) {
      ctx.fillStyle = 'rgba(12,9,7,0.62)'; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 84px Georgia, "Times New Roman", serif'; ctx.fillText('A glass of water', 800, 420); ctx.font = '600 30px Arial, sans-serif'; ctx.fillText('Paused', 800, 496);
    }
    ctx.restore();
  }
}
