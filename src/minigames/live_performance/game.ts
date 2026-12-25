/**
 * The Show — the shell: canvas, clock, buttons, pointer, the band and the last picture. What happens is in core.ts and
 * scripts.ts; how it looks is in the scenes. The host sends every key, stick and click; there are no listeners here.
 */
import { createRng } from '../../engine/rng';
import { Camera, FixedLoop, Fx, InputState, clamp01, fitCanvas, measureHost, prefersReducedMotion, resetContext, type BotObservation, type CanvasSize } from '../kit';
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import { Band } from './band';
import type { Show, ShowEvent } from './core';
import { LIVE_PERFORMANCE_ID, buildResult, createConfig, createShow, finaleLanded, metricsOf, scoreOf, walkedOut, type LiveConfig } from './logic';
import { sceneFor } from './scenes';
import { drawHint, FONT, type Scene, type View } from './stage';

export const ENDING_HOLD_MS = 1500;
const PRESSABLE: readonly MinigameAction[] = ['up', 'down', 'left', 'right', 'confirm', 'alt'];

export class LivePerformanceGame implements MinigameHandle {
  readonly show: Show; readonly config: LiveConfig; private readonly scene: Scene; private readonly band: Band; private readonly canvas: HTMLCanvasElement; private readonly ctx: CanvasRenderingContext2D | null;
  private readonly keys = new InputState(); private readonly camera: Camera; private readonly fx: Fx; private readonly loop: FixedLoop; private readonly calm = prefersReducedMotion();
  private size: { width: number; height: number }; private canvasSize: CanvasSize;
  /** Seconds of play, the last picture included; stands still when paused. */
  private clock = 0; private endingMs = -1; private borrowed = 0; private mouse: MinigameAction | null = null; private paused = false; private reported = false; private destroyed = false; private roar = 0.1; private talk = 0;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.config = createConfig(input); this.show = createShow(this.config, callbacks.rng); const seed = callbacks.rng.int(0, 99_999);
    this.scene = sceneFor({ show: this.show, config: this.config, input }, createRng(`show-cast-${seed}`, 'minigame')); this.band = new Band(seed, input.year);
    this.camera = new Camera({ width: 1280, height: 720, reducedMotion: this.calm }); this.fx = new Fx({ seed, max: 320, reducedMotion: this.calm, bounds: { x: -200, y: -100, w: 2000, h: 1100 } });
    this.canvas = document.createElement('canvas'); this.canvas.dataset.minigame = LIVE_PERFORMANCE_ID; this.canvas.setAttribute('aria-label', 'A performance in front of a live room'); host.appendChild(this.canvas); this.ctx = this.canvas.getContext('2d');
    this.size = measureHost(host); this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height); this.frameUp();
    this.loop = new FixedLoop({ maxFrameSec: 0.1, time: this.pacedCamera(), onStep: this.onStep, onDraw: () => this.draw(), onPauseChange: (on) => { this.paused = on; if (on) this.band.pause(); else this.band.resume(); } });
  }
  start(): void { if (!this.destroyed) { this.band.board.setCrowd(0.12); this.loop.start(); } }
  pause(): void { this.loop.setPaused(true); }
  resume(): void { this.loop.setPaused(false); }
  resize(width?: number, height?: number): void {
    if (this.destroyed) return; const next = width && height && width > 0 && height > 0 ? { width: Math.max(320, Math.round(width)), height: Math.max(240, Math.round(height)) } : measureHost(this.host);
    if (next.width === this.size.width && next.height === this.size.height) return; this.size = next; this.canvasSize = fitCanvas(this.canvas, next.width, next.height); this.frameUp(); this.draw();
  }
  destroy(): void { if (this.destroyed) return; this.destroyed = true; this.loop.destroy(); this.band.dispose(); this.canvas.remove?.(); }
  /** The whole 1600 by 900 stage always fits; another shape of screen just sees more of the room. */
  private frameUp(): void { this.camera.resize(this.size.width, this.size.height); this.camera.snap(800, 450, Math.min(this.size.width / 1600, this.size.height / 900)); }
  /** Freezes may borrow a twenty-fifth of the session and no more. */
  private pacedCamera(): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera; const budget = this.config.seconds * 40; const over = (): boolean => this.borrowed >= budget; const borrow = (ms: number): void => { this.borrowed += ms; };
    return { get timeScale() { return over() ? 1 : camera.timeScale; }, consumeFreeze(realMs) { if (over()) return realMs; const left = camera.consumeFreeze(realMs); borrow(realMs - left * camera.timeScale); return left; } };
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return; if (action === 'pause') { if (pressed) this.loop.togglePaused(); return; }
    if (this.paused) { if (pressed && (action === 'confirm' || action === 'back')) this.loop.setPaused(false); return; }
    if (this.show.over) return; if (pressed) this.keys.press(action); else this.keys.release(action);
  }
  handlePointer(pointer: MinigamePointer): void { if (!this.destroyed && !this.paused && !this.show.over) this.keys.setPointer(pointer, this.camera); }
  debugSnapshot(): MinigameDebugSnapshot & Pick<BotObservation, 'warnings' | 'desired'> {
    const s = this.show; return { score: scoreOf(s), metrics: metricsOf(s, this.config), status: `${this.config.place.id}: act ${s.act}`, warnings: s.over ? [] : s.warnings().map((w) => ({ ...w, atMs: w.atMs + this.borrowed })), desired: s.over ? {} : s.desired() };
  }

  private readonly onStep = (dt: number): void => {
    const ms = dt * 1000; if (this.reported) return; this.clock += dt; this.camera.update(dt); this.fx.update(dt); this.scene.step(ms);
    if (this.endingMs >= 0) { this.endingMs += ms; if (this.endingMs >= ENDING_HOLD_MS) this.finish(); return; }
    const k = this.keys; k.update(ms); const at = k.pointer; const pressed = PRESSABLE.filter((a) => k.wasPressed(a));
    // A click means whatever is under it; keep hold of it and you keep walking.
    if (at.justDown) { this.mouse = this.scene.hit(at.x, at.y); if (!pressed.includes(this.mouse)) pressed.push(this.mouse); } else if (!at.down) this.mouse = null;
    this.show.step(ms, pressed, (a) => k.held(a) || this.mouse === a); for (const e of this.show.events.splice(0)) { this.scene.on?.(e); this.react(e); } this.noise(ms);
    this.callbacks.onProgress?.(clamp01((this.show.ms / this.show.end) * 0.96)); if (this.show.over) this.endingMs = 0;
  };

  /** The room you can hear: a murmur, a roar, or the hum of a fridge behind the bar. */
  private noise(ms: number): void {
    const s = this.show; const hush = s.rule === 'hush'; const want = hush ? 0.015 : clamp01(0.06 + s.lively * s.fullness * 0.55 + Math.max(0, s.jolt[1]!) * 0.35); const was = this.roar; this.roar += (want - this.roar) * Math.min(1, ms / (hush ? 90 : 320)); if (Math.abs(was - this.roar) > 0.0012) this.band.board.setCrowd(this.roar);
    const mode = this.config.place.mode; this.talk -= ms; if (this.talk > 0) return; this.talk = 118; const v = s.spell('host') ? 0.8 : s.spell('rival') || s.spell('bait') ? 0.66 : s.spell('you') ? 1.25 : 0; if (v && mode !== 'gig') this.band.murmur(v * (0.85 + ((s.ms * 7) % 31) / 90)); if (s.spell('laugh') && s.fullness > 0.15) this.band.laugh(0.5 + s.lively);
  }
  private react(e: ShowEvent): void {
    const s = this.show; const b = this.band; const mode = this.config.place.mode; const fx = this.fx; const music = mode === 'gig' || mode === 'stream';
    if (e.type === 'beat') { if (s.rule === 'hush') { b.board.play('thud', { volume: 0.3, pitch: 0.7 }); return; } const dark = this.config.place.dark && s.twisted && !s.joined; if (music) { if (dark) { b.clap(0.6); if (e.slot === 0) b.drum(true); } else b.beat(e.n, true); } else if (mode === 'match') b.drum(e.slot === 0); else if (mode === 'floor') { if (e.slot % 2 === 0) b.board.play('tick', { volume: 0.12, pitch: 0.8 }); } if (s.joined && mode !== 'film' && mode !== 'gig' && s.lively > 0.5) b.clap(0.3); return; }
    const [x, y] = this.scene.spot(e);
    switch (e.type) {
      case 'good': {
        const clean = e.grade === 'clean'; const n = clean ? 9 : 4;
        if (e.kind === 'chord' || e.kind === 'pose') b.chord(1); else if (music && e.kind !== 'point' && e.kind !== 'troll' && e.kind !== 'shout') { if (e.kind === 'echo' || e.kind === 'stomp') { b.clap(1); b.kick(); } else b.note(e.pitch, clean); if (s.joined) b.choir(e.pitch, s.lively * s.fullness); }
        else if (e.kind === 'clap' || e.kind === 'thump' || e.kind === 'mark') { b.kick(); b.clap(0.8); } else if (e.kind === 'pass' || e.kind === 'shot') b.board.play('hit', { volume: e.kind === 'shot' ? 1.4 : 0.8, pitch: 1.1 }); else if (e.kind === 'tackle' || e.kind === 'troll') b.board.play('swish', { volume: 1 }); else b.note(4 + (e.n % 5), clean);
        fx.sparks(x, y, { count: n, color: clean ? '#ffe28a' : '#e8dcc0', speed: clean ? 260 : 150 }); if (e.final && e.grade && ['chord', 'punch', 'off', 'pose', 'tear', 'close', 'shot'].includes(e.kind)) { this.camera.freeze(70); this.camera.shake(9, 360); if (mode !== 'film') { fx.confetti(480, 300, { count: 46, speed: 420 }); fx.confetti(1120, 300, { count: 46, speed: 420 }); } b.board.play('sting', { volume: 0.7 }); } break;
      }
      case 'bad': if (e.grade === 'miss') b.board.play('thud', { volume: 0.4, pitch: 0.6 }); else b.clang(Math.max(0, e.slot)); this.camera.shake(e.final ? 7 : 4, 140); if (e.grade !== 'miss') fx.dust(x, y, { count: 5 }); break;
      case 'stray': b.clang(Math.max(0, e.slot)); this.camera.shake(3, 90); break;
      case 'gasp': b.clang(2); b.board.play('boo', { volume: 0.9 }); this.camera.shake(12, 320); this.camera.freeze(90); break;
      case 'twist': b.board.play('sting', { volume: 0.8, pitch: 0.6 }); b.clang(3); this.camera.shake(11, 340); this.camera.freeze(110); break;
      case 'join': for (const d of [0, 2, 4]) b.choir(d, 0.8); fx.confetti(800, 200, { count: 24, speed: 300 }); break;
      case 'cut': b.board.play('hit', { volume: 1.2, pitch: 1.6 }); b.board.play('bell', { volume: 0.5, pitch: 0.6 }); this.camera.shake(8, 200); break;
      case 'over': if (finaleLanded(s)) { b.board.play('bell', { volume: 0.4, pitch: 1.2 }); b.board.setCrowd(1); } else b.board.setCrowd(walkedOut(s) ? 0 : 0.1); break;
      default: break;
    }
  }

  private finish(): void { if (this.reported) return; this.reported = true; this.band.board.setCrowd(0); this.callbacks.onProgress?.(1); this.callbacks.onFinish(buildResult(this.input, this.config, this.show, this.show.end + ENDING_HOLD_MS)); }
  private draw(): void {
    const c = this.ctx; if (!c || this.destroyed) return; resetContext(c, this.canvasSize, true); const z = this.camera.zoom; const hw = this.size.width / 2 / z + 14; const hh = this.size.height / 2 / z + 14;
    const v: View = { t: this.clock, x0: 800 - hw, x1: 800 + hw, y0: 450 - hh, y1: 450 + hh, ending: this.endingMs, calm: this.calm };
    c.save(); this.camera.applyTransform(c); this.scene.draw(c, v); this.fx.draw(c); if (v.ending < 0) drawHint(c, v, this.show.ms, this.config.place.hint, this.config.place.keys);
    if (this.paused) { c.fillStyle = 'rgba(12,9,7,0.62)'; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); c.fillStyle = '#fff3d6'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 84px ${FONT}`; c.fillText('Interval', 800, 420); c.font = '600 30px Arial, sans-serif'; c.fillText('Paused', 800, 496); }
    c.restore();
  }
}
