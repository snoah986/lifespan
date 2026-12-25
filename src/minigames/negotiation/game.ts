/**
 * The Table — the shell: canvas, clock, buttons, pointer, sound and the last picture. Each of the five games is a
 * bargain (sims.ts) and a scene of its own. The host sends every key, stick and click; there are no listeners here.
 */
import { createRng, type RandomStream } from '../../engine/rng';
import { Camera, FixedLoop, Fx, InputState, SoundBoard, clamp01, fitCanvas, measureHost, prefersReducedMotion, resetContext, type BotObservation, type CanvasSize, type KitSound } from '../kit';
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import { AuditionScene } from './auditionScene';
import { BackRoomScene } from './backRoomScene';
import { ClassScene } from './classScene';
import { CHARACTERS, CHARACTER_IDS, type Bargain, type Cue } from './core';
import { DealScene } from './dealScene';
import { HouseScene } from './houseScene';
import { buildResult, createConfig, metricsOf, scoreOf, type NegotiationConfig } from './logic';
import { AuditionSim, BackRoomSim, ClassSim, DealSim, HouseSim, simFor } from './sims';
import type { ModeId } from './skins';
import { drawHint, type Scene, type View } from './stage';

export const ENDING_HOLD_MS = 1500;
const HINTS: Readonly<Record<ModeId, readonly [string, readonly (readonly [string, string])[]]>> = {
  deal: ['Push the line. When they go quiet, so do you.', [['Right', 'push'], ['Enter', 'they’re tempted'], ['X', 'they doubt you']]],
  house: ['Run to whoever is losing heart.', [['Left', 'seller'], ['Right', 'buyer'], ['Enter', 'answer'], ['X', 'hide it']]],
  classroom: ['Look at trouble. If they all start, wait.', [['Left / Right', 'look'], ['Enter', 'catch it'], ['X', 'joke']]],
  audition: ['Play to whoever drifts. Stop when pens stop.', [['Left / Up / Right', 'play to'], ['Enter', 'big finish'], ['X', 'trick']]],
  back_room: ['Watch the notes. When it goes quiet, don’t move.', [['Down', 'hold on'], ['Enter', 'bad note'], ['X', 'show']]],
};
const NOISE: Partial<Record<Cue['type'], readonly [KitSound, number, number]>> = {
  good: ['coin', 0.8, 1], missed: ['thud', 0.5, 0.7], wrong: ['boo', 0.35, 1.2], early: ['click', 0.8, 0.6], twist: ['bell', 0.9, 1.3], act: ['strings', 0.3, 0.8], eager: ['boo', 0.25, 1.5], fuss: ['click', 0.6, 0.7], offended: ['sting', 0.8, 0.7], press: ['click', 0.18, 1.4], card: ['swish', 0.9, 1.1], bluff: ['step', 1, 0.7], shake: ['pop', 0.9, 0.7], gone: ['thud', 1, 0.5], step: ['step', 0.35, 1], note: ['tick', 0.3, 1.5],
};

export class NegotiationGame implements MinigameHandle {
  readonly sim: Bargain; private readonly config: NegotiationConfig; private readonly scene: Scene; private readonly canvas: HTMLCanvasElement; private readonly ctx: CanvasRenderingContext2D | null;
  private readonly keys = new InputState(); private readonly camera: Camera; private readonly sound = new SoundBoard(); private readonly fx: Fx; private readonly loop: FixedLoop;
  private size: { width: number; height: number }; private canvasSize: CanvasSize;
  /** Seconds of play, the last picture included; stands still when paused. */
  private clock = 0; private endingMs = -1; private borrowed = 0; private tickIn = 0; private pokeMs = 0; private mouse: MinigameAction | null = null; private paused = false; private reported = false; private destroyed = false;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.config = createConfig(input); const rng = callbacks.rng; const seed = rng.int(0, 99_999); const cast = createRng(`table-cast-${seed}`, 'minigame'); const them = CHARACTERS[CHARACTER_IDS[rng.int(0, CHARACTER_IDS.length - 1)]!];
    this.sim = simFor({ config: this.config, rng, them }); this.scene = this.sceneFor(this.sim, cast); const calm = prefersReducedMotion();
    this.camera = new Camera({ width: 1280, height: 720, reducedMotion: calm }); this.fx = new Fx({ seed, max: 240, reducedMotion: calm, bounds: { x: -200, y: -100, w: 2000, h: 1100 } });
    this.canvas = document.createElement('canvas'); this.canvas.dataset.minigame = 'negotiation'; this.canvas.setAttribute('aria-label', 'A bargain across a table'); host.appendChild(this.canvas); this.ctx = this.canvas.getContext('2d');
    this.size = measureHost(host); this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height); this.frameUp();
    this.loop = new FixedLoop({ maxFrameSec: 0.1, time: this.pacedCamera(), onStep: this.onStep, onDraw: () => this.draw(), onPauseChange: (on) => { this.paused = on; if (on) this.sound.pause(); else this.sound.resume(); } });
  }
  private sceneFor(sim: Bargain, cast: RandomStream): Scene {
    const c = this.config; if (sim instanceof HouseSim) return new HouseScene(sim, c, cast); if (sim instanceof ClassSim) return new ClassScene(sim, c, cast); if (sim instanceof AuditionSim) return new AuditionScene(sim, c, cast); if (sim instanceof BackRoomSim) return new BackRoomScene(sim, c, cast); return new DealScene(sim as DealSim, c, cast);
  }
  start(): void { if (!this.destroyed) { this.sound.setCrowd(this.sim.id === 'classroom' ? 0.14 : 0.02); this.loop.start(); } }
  pause(): void { this.loop.setPaused(true); }
  resume(): void { this.loop.setPaused(false); }
  resize(width?: number, height?: number): void {
    if (this.destroyed) return; const next = width && height && width > 0 && height > 0 ? { width: Math.max(320, Math.round(width)), height: Math.max(240, Math.round(height)) } : measureHost(this.host);
    if (next.width === this.size.width && next.height === this.size.height) return; this.size = next; this.canvasSize = fitCanvas(this.canvas, next.width, next.height); this.frameUp(); this.draw();
  }
  destroy(): void { if (this.destroyed) return; this.destroyed = true; this.loop.destroy(); this.sound.dispose(); this.canvas.remove?.(); }
  /** The whole 1600 by 900 stage always fits; another shape of screen just sees more of the room. */
  private frameUp(): void { this.camera.resize(this.size.width, this.size.height); this.camera.snap(800, 450, Math.min(this.size.width / 1600, this.size.height / 900)); }
  /** Freezes may borrow a twentieth of the session and no more. */
  private pacedCamera(): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera; const budget = this.config.seconds * 45; const over = (): boolean => this.borrowed >= budget; const borrow = (ms: number): void => { this.borrowed += ms; };
    return { get timeScale() { return over() ? 1 : camera.timeScale; }, consumeFreeze(realMs) { if (over()) return realMs; const left = camera.consumeFreeze(realMs); borrow(realMs - left * camera.timeScale); return left; } };
  }
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return; if (action === 'pause') { if (pressed) this.loop.togglePaused(); return; }
    if (this.paused) { if (pressed && (action === 'confirm' || action === 'back')) this.loop.setPaused(false); return; }
    if (this.sim.over) return; if (pressed) { this.keys.press(action); this.pokeMs = 160; } else this.keys.release(action);
  }
  handlePointer(pointer: MinigamePointer): void { if (!this.destroyed && !this.paused && !this.sim.over) this.keys.setPointer(pointer, this.camera); }
  debugSnapshot(): MinigameDebugSnapshot & Pick<BotObservation, 'warnings' | 'desired'> {
    const s = this.sim; return { score: scoreOf(s.tally), metrics: metricsOf(s.tally, this.config), status: `${this.config.skin.id}: ${s.them.id}, act ${s.act}, ${s.spell.kind}`, warnings: s.over ? [] : s.warnings().map((w) => ({ ...w, atMs: w.atMs + this.borrowed })), desired: s.over ? {} : s.desired() };
  }
  private readonly onStep = (dt: number): void => {
    const ms = dt * 1000; if (this.reported) return; this.clock += dt; this.camera.update(dt); this.fx.update(dt); this.pokeMs = Math.max(0, this.pokeMs - ms); this.scene.step(ms);
    if (this.endingMs >= 0) { this.endingMs += ms; if (this.endingMs >= ENDING_HOLD_MS) this.finish(); return; }
    const k = this.keys; k.update(ms); const at = k.pointer; let clicked: MinigameAction | null = null; if (at.justDown) { clicked = this.mouse = this.sim.hit(at.x, at.y); this.pokeMs = 160; } else if (!at.down) this.mouse = null;
    // Dragging a look or a line follows the hand.
    else if (at.moved && this.mouse && this.mouse !== 'confirm' && this.mouse !== 'alt' && this.mouse !== 'back') this.mouse = ((h) => (h === 'left' || h === 'right' || h === 'up' || h === 'down' ? h : this.mouse))(this.sim.hit(at.x, at.y));
    this.sim.step({ pressed: (a) => k.wasPressed(a) || clicked === a, held: (a) => k.held(a) || this.mouse === a }, ms);
    for (const c of this.sim.cues.splice(0)) this.react(c); this.tick(ms); this.callbacks.onProgress?.(clamp01((this.sim.ms / this.sim.end) * 0.96));
    if (this.sim.over) { this.endingMs = 0; const t = this.sim.tally; this.sound.play(t.deal ? 'bell' : 'thud', { volume: 0.8, pitch: t.deal ? 1.2 : 0.5 }); if (t.deal && t.line > 0.6) this.sound.play('strings', { volume: 0.4 }); }
  };
  /** The clock in the room. In a silence it is the loudest thing there. */
  private tick(ms: number): void { this.tickIn -= ms; if (this.tickIn > 0) return; const s = this.sim; this.tickIn = s.act === 3 ? 620 : 1000; this.sound.play('tick', { volume: s.hush ? 0.7 : 0.14, pitch: s.hush ? 0.8 : 1.1 }); if (s.hush) this.sound.play('thud', { volume: 0.22, pitch: 0.45 }); }
  private react(c: Cue): void {
    this.scene.cue(c); const n = NOISE[c.type]; if (n) this.sound.play(n[0], { volume: n[1], pitch: n[2] }); const [x, y] = this.scene.spot; const fx = this.fx;
    switch (c.type) {
      case 'good': fx.sparks(x, y, { count: 11, color: '#ffe07a' }); this.camera.freeze(60); break; case 'missed': this.camera.shake(5, 150); break; case 'wrong': case 'early': this.camera.shake(7, 180); this.camera.freeze(60); fx.dust(x, y, { count: 6 }); break;
      case 'offended': this.camera.shake(12, 300); this.camera.freeze(80); break; case 'eager': this.camera.shake(3, 100); break; case 'twist': this.camera.shake(8, 260); break; case 'card': fx.dust(x, y, { count: 6 }); break; case 'bluff': this.camera.shake(6, 180); break;
      case 'shake': fx.confetti(x, y - 60, { count: 14 }); this.camera.freeze(80); break; case 'gone': this.camera.shake(6, 260); break; default: break;
    }
  }
  private finish(): void { if (this.reported) return; this.reported = true; this.sound.setCrowd(0); this.callbacks.onProgress?.(1); this.callbacks.onFinish(buildResult(this.input, this.config, this.sim.tally, this.config.seconds * 1000 + ENDING_HOLD_MS)); }
  private draw(): void {
    const ctx = this.ctx; if (!ctx || this.destroyed) return; resetContext(ctx, this.canvasSize, true); const z = this.camera.zoom; const hw = this.size.width / 2 / z + 14; const hh = this.size.height / 2 / z + 14;
    const v: View = { t: this.clock, year: this.config.year, city: this.config.city, x0: 800 - hw, x1: 800 + hw, y0: 450 - hh, y1: 450 + hh, ending: this.endingMs, poke: this.pokeMs / 160 };
    ctx.save(); this.camera.applyTransform(ctx); this.scene.draw(ctx, v); this.fx.draw(ctx); if (v.ending < 0) { const [title, keys] = HINTS[this.sim.id]; drawHint(ctx, v, this.sim.ms, title, keys, this.sim.id === 'back_room' ? [345, 'top'] : this.sim.id === 'house' || this.sim.id === 'audition' ? [800, 'top'] : undefined); }
    if (this.paused) { ctx.fillStyle = 'rgba(12,9,7,0.62)'; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 84px Georgia, "Times New Roman", serif'; ctx.fillText('A breath of air', 800, 420); ctx.font = '600 30px Arial, sans-serif'; ctx.fillText('Paused', 800, 496); }
    ctx.restore();
  }
}
