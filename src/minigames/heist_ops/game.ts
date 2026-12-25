/**
 * The Break-In — the shell: canvas, clock, buttons, pointer, sound and the last picture. What happens is in the sims and
 * the drawing in the shows. The host sends every key, stick and click; there are no listeners here.
 */
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import { BeatClock, Camera, FixedLoop, Fx, InputState, SoundBoard, cityKey, clamp01, drawKeyCap, fitCanvas, measureHost, prefersReducedMotion, resetContext, type BotObservation, type CanvasSize, type CityKey, type KitSound } from '../kit';
import { drawEnding, type EndPicture } from './ending';
import { lineFor } from './lines';
import { buildResult, createJob, metricsFrom, scoreOf, type JobConfig } from './logic';
import { open, type Show } from './open';
import { SAY_MS, type Said, type View } from './scene';
import type { Playing } from './sims';
import type { SneakEvent } from './sneak';

export const ENDING_HOLD_MS = 1500;
const HINT_MS = 6200; const TIP_MS = 3000;
const NOISE: Partial<Record<SneakEvent['type'], readonly [KitSound, number, number]>> = {
  creak: ['boo', 0.5, 2], take: ['pop', 0.6, 1.2], bank: ['coin', 1, 1], huh: ['strings', 0.6, 1.2], sure: ['sting', 1, 1], lost: ['pop', 0.4, 0.6], grabbed: ['hit', 1, 0.8], wake: ['sting', 0.6, 0.7], pin: ['click', 1, 1.5], rattle: ['hit', 0.7, 1.9], open: ['bell', 0.8, 1.5], whistle: ['whistle', 0.7, 1.1], door: ['thud', 0.25, 1.6],
  hide: ['swish', 0.6, 0.7], unhide: ['swish', 0.5, 1], twist: ['sting', 0.8, 0.7], awake: ['bell', 1, 0.7], bark: ['hit', 0.8, 0.6], treat: ['pop', 0.9, 0.9], scream: ['whistle', 1, 2], bell: ['bell', 1, 1.1], cut: ['click', 1, 0.7], favour: ['pop', 0.6, 0.7], swap: ['swish', 0.6, 1.4], lever: ['thud', 0.8, 0.8], away: ['engine', 0.9, 1], last: ['whistle', 0.7, 1.4], santa: ['bell', 0.8, 2],
};

export class HeistGame implements MinigameHandle {
  private readonly job: JobConfig; private readonly play: Playing; private readonly show: Show; private readonly city: CityKey;
  private readonly canvas: HTMLCanvasElement; private readonly ctx: CanvasRenderingContext2D | null;
  private readonly keys = new InputState(); private readonly camera: Camera; private readonly sound = new SoundBoard(); private readonly fx: Fx; private readonly beat = new BeatClock(76); private readonly loop: FixedLoop; private readonly calm: boolean;
  private size: { width: number; height: number }; private canvasSize: CanvasSize;
  /** Seconds of play, endings included; stands still when paused. */
  private clock = 0; private endingMs = -1; private picture: EndPicture | null = null; private said: Said | null = null; private tip: { text: string; t: number; good?: boolean } | null = null; private pokeMs = 0; private hand = { x: 0, y: 0 }; private handMs = 0; private lastDown = -1;
  /** Time that has passed outside while a freeze held the picture, ms. */
  private borrowed = 0;
  private paused = false; private reported = false; private destroyed = false;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.job = createJob(input); this.city = cityKey(input.city); this.calm = prefersReducedMotion();
    this.canvas = document.createElement('canvas'); this.canvas.dataset.minigame = 'heist_ops'; this.canvas.setAttribute('aria-label', 'A job'); host.appendChild(this.canvas); this.ctx = this.canvas.getContext('2d');
    const opened = open(this.job, callbacks.rng, this.city); this.play = opened.play; this.show = opened.show;
    this.camera = new Camera({ width: 1280, height: 720, reducedMotion: this.calm });
    this.fx = new Fx({ seed: input.sessionId.length * 31 + input.year, max: 260, reducedMotion: this.calm, bounds: { x: 0, y: 0, w: this.show.width, h: 900 } });
    this.size = measureHost(host); this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height); this.frameUp();
    this.loop = new FixedLoop({ maxFrameSec: 0.1, time: this.pacedCamera(), onStep: this.onStep, onDraw: () => this.draw(), onPauseChange: (on) => { this.paused = on; if (on) this.sound.pause(); else this.sound.resume(); } });
  }
  start(): void { if (!this.destroyed) { this.sound.setCrowd(this.show.hubbub); this.loop.start(); } }
  pause(): void { this.loop.setPaused(true); }
  resume(): void { this.loop.setPaused(false); }
  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const next = width && height && width > 0 && height > 0 ? { width: Math.max(320, Math.round(width)), height: Math.max(240, Math.round(height)) } : measureHost(this.host);
    if (next.width === this.size.width && next.height === this.size.height) return;
    this.size = next; this.canvasSize = fitCanvas(this.canvas, next.width, next.height); this.frameUp(); this.draw();
  }
  destroy(): void { if (this.destroyed) return; this.destroyed = true; this.loop.destroy(); this.sound.dispose(); this.canvas.remove?.(); }
  private get middle(): number { return this.endingMs >= 0 ? 800 : this.show.centre(); }
  private frameUp(): void { this.camera.resize(this.size.width, this.size.height); this.camera.snap(this.middle, 450, Math.min(this.size.width / 1600, this.size.height / 900)); }
  /** Freezes may borrow a twentieth of the session and no more. */
  private pacedCamera(): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera; const budget = this.job.seconds * 45; const spent = (): number => this.borrowed; const spend = (ms: number): void => { this.borrowed += ms; };
    return { get timeScale() { return spent() < budget ? camera.timeScale : 1; }, consumeFreeze(realMs) { if (spent() >= budget) return realMs; const left = camera.consumeFreeze(realMs); spend(realMs - left * camera.timeScale); return left; } };
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') { if (pressed) this.loop.togglePaused(); return; }
    if (this.paused) { if (pressed && (action === 'confirm' || action === 'back')) this.loop.setPaused(false); return; }
    if (this.play.over) return;
    if (pressed) { this.keys.press(action); this.pokeMs = 170; } else this.keys.release(action);
  }
  handlePointer(pointer: MinigamePointer): void { if (!this.destroyed && !this.paused && !this.play.over) this.keys.setPointer(pointer, this.camera); }
  debugSnapshot(): MinigameDebugSnapshot & Pick<BotObservation, 'warnings' | 'desired'> {
    const seen = this.play.observe(this.play.ms + this.borrowed); const r = this.play.report();
    return { score: scoreOf(r), metrics: metricsFrom(r, this.job), status: `${this.job.venue.id}: act ${this.play.act}`, warnings: seen.warnings, desired: seen.desired };
  }

  private readonly onStep = (dt: number): void => {
    const ms = dt * 1000; if (this.reported) return;
    this.clock += dt; this.camera.update(dt); this.fx.update(dt); this.pokeMs = Math.max(0, this.pokeMs - ms);
    if (this.said) { const t = this.said.t + ms; this.said = t >= SAY_MS ? null : { ...this.said, t }; }
    if (this.tip) { this.tip.t += ms; if (this.tip.t >= TIP_MS) this.tip = null; }
    if (this.endingMs >= 0) { this.endingMs += ms; if (this.endingMs >= ENDING_HOLD_MS) this.finish(); return; }
    const k = this.keys; k.update(ms); const v = k.moveVector(); const at = k.pointer; let mouse: 'none' | 'walk' | 'brisk' = 'none';
    if (Math.hypot(at.x - this.hand.x, at.y - this.hand.y) > 1) { this.hand = { x: at.x, y: at.y }; this.handMs = 2500; } else this.handMs = at.down ? 2500 : Math.max(0, this.handMs - ms);
    if (at.justDown) { this.pokeMs = 170; mouse = this.clock - this.lastDown < 0.32 ? 'brisk' : 'walk'; this.lastDown = this.clock; }
    this.play.step({ mx: v.x, my: v.y, use: k.wasPressed('confirm'), alt: k.wasPressed('alt'), whistle: k.wasPressed('tab_next'), swap: k.wasPressed('tab_prev'), done: k.wasReleased('confirm'), ...(mouse === 'none' ? {} : { click: { x: at.x, y: at.y, brisk: mouse === 'brisk' } }), ...(this.handMs > 0 ? { hover: { x: at.x, y: at.y } } : {}) }, ms);
    for (const e of this.play.take()) this.react(e);
    this.sound.setStrings(this.show.strain() > 0.55); this.pulse(dt);
    this.callbacks.onProgress?.(clamp01((this.play.ms / this.play.durationMs) * 0.96));
    if (this.show.centre() !== this.camera.x) this.camera.snap(this.show.centre(), 450, this.camera.zoom);
    if (this.play.over) { this.endingMs = 0; this.picture = this.show.picture(this.input.year, this.play.report()); this.said = null; this.tip = null; this.sound.setStrings(false); this.sound.play(this.picture.kind === 'caught' ? 'thud' : this.picture.kind === 'away' ? 'sting' : 'bell', { volume: 1, pitch: this.picture.kind === 'thin' ? 0.6 : 1 }); this.camera.snap(800, 450, this.camera.zoom); }
  };
  /** A heartbeat, quicker the closer they are. */
  private pulse(dt: number): void { const strain = this.show.strain(); this.beat.bpm = 58 + strain * 86; const b = this.beat.update(dt); if (b.onBeat) { this.sound.play('thud', { volume: 0.1 + strain * 0.3, pitch: b.count % 2 ? 0.5 : 0.42 }); if (this.play.act === 3) this.sound.play('tick', { volume: 0.2, pitch: 1.2 }); } }

  /** Everything that happens is seen and heard. */
  private react(e: SneakEvent): void {
    const { x, y } = e; const fx = this.fx; const c = this.camera;
    if (e.type === 'say') { this.said = { text: lineFor(e.text!, this.show.kindOf(e.who), this.city, Math.round(this.play.ms) + (e.who ?? 0) * 17), who: e.who ?? -1, x, y, t: 0 }; return; }
    if (e.type === 'step') { this.sound.play('step', { volume: e.n ? 0.32 : 0.09, pitch: 0.9 + ((x + y) % 7) / 30 }); if (e.n) fx.dust(x, y, { count: 2, size: 5 }); return; }
    const n = NOISE[e.type]; if (n) this.sound.play(n[0], { volume: n[1], pitch: n[2] });
    switch (e.type) {
      case 'creak': c.shake(5, 160); break;
      case 'take': fx.sparks(x, y - 40, { count: 5 + Math.min(12, (e.n ?? 0) * 2), color: '#ffe07a' }); c.freeze(26); break;
      case 'bank': fx.confetti(x, y - 70, { count: 10 + Math.min(20, e.n ?? 0) }); fx.ring(x, y - 40, { color: '#ffe07a', size: 26 }); c.freeze(40); break;
      case 'sure': c.shake(9, 240); c.freeze(70); break;
      case 'grabbed': c.shake(14, 320); c.freeze(90); fx.dust(x, y, { count: 16, size: 10 }); break;
      case 'santa': c.freeze(110); fx.ring(x, y - 60, { color: '#fff3d6', size: 20 }); break;
      case 'pin': case 'open': case 'cut': fx.sparks(x, y - 70, { count: 8, color: '#bfffa8' }); break;
      case 'rattle': c.shake(6, 160); break;
      case 'bell': c.shake(8, 400); if (this.play.act < 3) this.tip = { text: 'Alarm!', t: 0 }; break;
      case 'awake': c.shake(6, 300); this.tip = { text: this.show.waking, t: 0 }; break;
      case 'twist': this.tip = { text: this.job.venue.twist, t: 0 }; c.shake(4, 240); break;
      case 'last': this.tip = { text: 'Time to go!', t: 0, good: true }; break;
      case 'hide': case 'unhide': fx.dust(x, y, { count: 5 }); break;
      default: break;
    }
  }
  private finish(): void { if (this.reported) return; this.reported = true; this.sound.setCrowd(0); this.callbacks.onProgress?.(1); this.callbacks.onFinish(buildResult(this.input, this.job, this.play.report())); }

  private draw(): void {
    const ctx = this.ctx; if (!ctx || this.destroyed) return; resetContext(ctx, this.canvasSize, true);
    const z = this.camera.zoom; const hw = this.size.width / 2 / z + 14; const hh = this.size.height / 2 / z + 14; const m = this.middle; const view: View = { x0: m - hw, x1: m + hw, y0: 450 - hh, y1: 450 + hh };
    ctx.save(); this.camera.applyTransform(ctx);
    if (this.picture) drawEnding(ctx, this.picture, this.clock, this.endingMs / 1000, view);
    else { this.show.draw(ctx, this.clock, { view, said: this.said, calm: this.calm, poke: this.pokeMs / 170, year: this.input.year }, () => this.fx.draw(ctx)); this.dial(ctx, view); this.hint(ctx, view); this.tipCard(ctx, view); }
    if (this.paused) this.pauseCard(ctx, view); ctx.restore();
  }
  /** How much of the night is left. */
  private dial(ctx: CanvasRenderingContext2D, v: View): void {
    const x = v.x0 + 62; const y = v.y0 + 62; const u = clamp01(this.play.ms / this.play.durationMs); const late = u > 0.87; ctx.save(); ctx.fillStyle = 'rgba(12,12,22,0.78)'; ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = late ? '#ff7a4a' : '#ffe2a0'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, 27, -Math.PI / 2 + u * Math.PI * 2, Math.PI * 1.5); ctx.stroke(); ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(-Math.PI / 2 + u * Math.PI * 2) * 17, y + Math.sin(-Math.PI / 2 + u * Math.PI * 2) * 17); ctx.stroke(); ctx.restore();
  }
  /** What the job is and which buttons do it, for the first few seconds. */
  private hint(ctx: CanvasRenderingContext2D, v: View): void {
    const a = Math.min(1, this.play.ms / 250, (HINT_MS - this.play.ms) / 500); if (a <= 0) return;
    const caps = this.show.caps; const mid = (v.x0 + v.x1) / 2; const w = 800; const x = mid - w / 2; const y = v.y1 - 118;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(14,14,26,0.9)'; ctx.fillRect(x, y, w, 88); ctx.fillStyle = '#ffd45e'; ctx.fillRect(x, y, w, 5); ctx.fillStyle = '#fff3d6'; ctx.font = '700 27px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(this.job.venue.hint, mid, y + 28, w - 30);
    ctx.font = '600 21px Arial, sans-serif'; let cx = mid + 17; for (const [key, what] of caps) cx -= (ctx.measureText(what).width + 43 + Math.max(29, key.length * 13 + 14)) / 2;
    for (const [key, what] of caps) { const kw = drawKeyCap(ctx, key, cx, y + 49, 29); ctx.font = '600 21px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#e8d9b8'; ctx.fillText(what, cx + kw + 9, y + 65); cx += kw + ctx.measureText(what).width + 34; } ctx.restore();
  }
  private tipCard(ctx: CanvasRenderingContext2D, v: View): void {
    if (!this.tip) return; const t = this.tip.t; const drop = Math.min(1, t / 160) * Math.min(1, (TIP_MS - t) / 200); const mid = (v.x0 + v.x1) / 2;
    ctx.save(); ctx.font = '700 36px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = Math.max(260, this.tip.text.length * 19 + 70); const y = v.y0 - 60 + 84 * drop; ctx.fillStyle = this.tip.good ? '#2f7a4a' : '#b5302a'; ctx.fillRect(mid - w / 2, y, w, 64); ctx.fillStyle = '#ffffff'; ctx.fillRect(mid - w / 2, y, w, 5); ctx.fillText(this.tip.text, mid, y + 35, w - 24); ctx.restore();
  }
  private pauseCard(ctx: CanvasRenderingContext2D, v: View): void { const mid = (v.x0 + v.x1) / 2; ctx.save(); ctx.fillStyle = 'rgba(8,8,16,0.64)'; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 84px Georgia, "Times New Roman", serif'; ctx.fillText('Hold your breath', mid, 420); ctx.font = '600 30px Arial, sans-serif'; ctx.fillText('Paused', mid, 496); ctx.restore(); }
}
