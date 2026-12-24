/**
 * The Run — the shell: canvas, clock, input, sound and the order things are drawn in. The drive itself is logic.ts.
 *
 * Arrows or stick drive; confirm is the horn; alt (or either shoulder) is the handbrake. With a mouse, hold the button
 * and the vehicle makes for the pointer; clicking the vehicle sounds the horn. No page listeners live here.
 */
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import { type BotWarning, Camera, type CanvasSize, clamp01, fitCanvas, FixedLoop, Fx, InputState, measureHost, prefersReducedMotion, resetContext, SoundBoard } from '../kit';
import { hash01 } from './city';
import { drawBuildings, drawDecals, drawGround, drawProps, drawRailway, drawTops, visibleBlocks } from './drawCity';
import { drawBeams, drawClosures, drawGuide, drawHazards, drawPeds, drawStop, drawTraffic } from './drawPeople';
import { drawEnding } from './ending';
import { drawHud } from './hud';
import { drawInside, insideFrame } from './inside';
import { createRun, durationMsOf, finished, metricsOf, pointerControls, resultOf, scoreOf, stepRun } from './logic';
import { type Ctx, enterWorld, type Eye, eyeOf, inView, type Look, lookOf, round, toWorld } from './look';
import { resolveRouteSkin } from './skins';
import type { Cue, RunState } from './state';
import type { Controls } from './vehicle';

const HORNS: readonly MinigameAction[] = ['confirm']; const SLIDES: readonly MinigameAction[] = ['alt', 'tab_prev', 'tab_next'];

export class RouteOptimiserGame implements MinigameHandle {
  private readonly canvas: HTMLCanvasElement; private readonly ctx: Ctx | null;
  private readonly keys = new InputState(); private readonly camera: Camera; private readonly sound = new SoundBoard(); private readonly loop: FixedLoop;
  private readonly run: RunState; private readonly look: Look; private readonly fx: Fx;
  private size: { width: number; height: number }; private fit: CanvasSize;
  private paused = false; private reported = false; private destroyed = false; private punch = 0; private roll = 0; private said = ''; private mouse = false;

  constructor(private readonly host: HTMLElement, input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    const skin = resolveRouteSkin(input);
    this.run = createRun(input, skin, callbacks.rng); this.look = lookOf(this.run.city.key, input.year, skin.night);
    const reducedMotion = prefersReducedMotion(); this.camera = new Camera({ width: 1280, height: 720, reducedMotion }); this.fx = new Fx({ max: 420, reducedMotion, seed: 77 });
    this.canvas = document.createElement('canvas'); this.canvas.dataset.minigame = 'route_optimiser'; this.canvas.setAttribute('aria-label', 'Driving'); host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d'); this.size = measureHost(host); this.fit = fitCanvas(this.canvas, this.size.width, this.size.height); this.camera.resize(this.size.width, this.size.height);
    this.loop = new FixedLoop({ maxFrameSec: 0.25, time: this.paced(durationMsOf(input) * 0.05), onStep: this.step, onDraw: () => this.draw(), onPauseChange: (p) => { this.paused = p; if (p) this.sound.pause(); else this.sound.resume(); } });
    if (!this.ctx) { const note = document.createElement('div'); note.textContent = 'This display cannot draw the drive.'; host.appendChild(note); }
  }
  start(): void { if (!this.destroyed) this.loop.start(); }
  pause(): void { this.loop.setPaused(true); this.paused = true; }
  resume(): void { this.loop.setPaused(false); this.paused = false; }
  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    this.size = width && height && width > 0 && height > 0 ? { width: Math.max(320, Math.round(width)), height: Math.max(240, Math.round(height)) } : measureHost(this.host);
    this.fit = fitCanvas(this.canvas, this.size.width, this.size.height); this.camera.resize(this.size.width, this.size.height); this.draw();
  }
  destroy(): void { if (this.destroyed) return; this.destroyed = true; this.loop.destroy(); this.sound.dispose(); this.canvas.parentNode?.removeChild(this.canvas); }

  /** Freezes and slow motion are borrowed from the clock on the wall: a twentieth of the session at most. */
  private paced(budget: number): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera; const run = this.run;
    return {
      get timeScale() { return run.borrowedMs < budget ? camera.timeScale : 1; },
      consumeFreeze(realMs) { if (run.borrowedMs >= budget) return realMs; const left = camera.consumeFreeze(realMs); run.borrowedMs += realMs - left * camera.timeScale; return left; },
    };
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') { if (pressed && !this.reported) this.loop.togglePaused(); return; }
    if (this.paused || this.loop.paused) { if (pressed && (action === 'confirm' || action === 'back')) this.resume(); if (!pressed) this.keys.release(action); return; }
    this.mouse = false; if (pressed) this.keys.press(action); else this.keys.release(action);
  }
  handlePointer(pointer: MinigamePointer): void { 
    if (this.destroyed) return;
    // Letting go always counts, or the drive would carry on by itself after a pause.
    if (this.paused || this.loop.paused) { if (pointer.kind === 'up') this.keys.setPointer(pointer); else if (pointer.kind === 'down') this.resume(); return; }
    this.mouse = true; this.keys.setPointer(pointer);
  }

  debugSnapshot(): MinigameDebugSnapshot & { readonly warnings: readonly BotWarning[]; readonly desired: { readonly up: boolean; readonly down: boolean; readonly left: boolean; readonly right: boolean } } {
    const s = this.run; const w = s.wish;
    return { score: clamp01(scoreOf(s)), metrics: metricsOf(s), status: s.outcome ?? (s.stop ? s.stop.kind : 'driving'), warnings: s.warnings, desired: { up: w.up, down: w.down, left: w.left, right: w.right } };
  }

  // -------------------------------------------------------------------------------------------------------------------

  private readonly step = (dt: number): void => {
    if (this.reported) return;
    const s = this.run; const k = this.keys; k.update(dt * 1000); this.camera.update(dt);
    let c: Controls = { throttle: k.held('up') ? 1 : 0, brake: k.held('down') ? 1 : 0, steer: (k.held('right') ? 1 : 0) - (k.held('left') ? 1 : 0), hand: SLIDES.some((a) => k.held(a)) };
    let horn = HORNS.some((a) => k.wasPressed(a));
    const p = k.pointer; const keys = c.throttle || c.brake || c.steer || c.hand;
    if (p.down && !keys) { const at = toWorld(this.eye(false), p.screenX, p.screenY); const m = pointerControls(s, at.x, at.y); c = m; if (m.self && p.justDown) horn = true; }
    stepRun(s, c, horn, dt);
    this.react(dt);
    this.callbacks.onProgress?.(clamp01((s.ms / s.durationMs) * 0.97));
    if (finished(s)) this.finish();
  };
  private finish(): void { if (this.reported) return; this.reported = true; this.sound.stopEngine(); this.sound.stopCrowd(); this.sound.stopStrings(); this.callbacks.onProgress?.(1); this.callbacks.onFinish(resultOf(this.run)); }

  /** What happened becomes noise, dust and a shaken camera. */
  private react(dt: number): void {
    const s = this.run; const snd = this.sound;
    for (const q of s.cues) this.show(q);
    s.cues.length = 0; this.fx.update(dt); this.punch = Math.max(0, this.punch - dt * 3.4); this.roll += (-s.sway.x * 0.004 - this.roll) * Math.min(1, dt * 6);
    if (s.steps % 6 !== 0) return;
    const v = Math.abs(s.me.v) / s.me.spec.max; const over = s.arrivedMs >= 0; snd.setEngine(over ? 0.08 : 0.16 + v * 0.7 + s.me.revving * 0.12, !over || s.pictureMs < 0);
    const parade = s.closures.some((c) => c.kind === 'parade' && Math.hypot(c.x - s.me.x, c.y - s.me.y) < 900); snd.setCrowd(s.outcome === 'won' && s.pictureMs >= 0 ? 0.8 : parade ? 0.4 : s.skin.id === 'tour' ? 0.12 : 0.05);
    snd.setStrings(!over && s.ms > s.durationMs * 0.7, Math.floor(s.ms / 2600) % 4);
    const line = s.cabin ? `${s.cabin.text}${s.cabin.atMs}` : ''; if (line !== this.said) { this.said = line; snd.play('pop', { volume: 0.3, pitch: 1.1 }); }
  }
  private show(q: Cue): void {
    const { sound: snd, camera: cam, fx } = this; const s = this.run; const late = s.ms > s.durationMs * 0.7;
    switch (q.kind) {
      case 'horn': snd.play('whistle', { volume: 0.5, pitch: s.me.spec.len > 90 ? 0.34 : 0.5 }); snd.play('sting', { volume: 0.4, pitch: s.me.spec.len > 90 ? 0.5 : 0.75 }); fx.ring(q.x + Math.cos(s.me.h) * 40, q.y + Math.sin(s.me.h) * 40, { size: 26, color: '#fff3c4', lifeMs: 300 }); break;
      case 'crash': snd.play('hit', { volume: 1.1 }); snd.play('thud', { volume: 1 }); cam.shake(8 + q.n * 9, 320); cam.freeze(70); if (q.n > 0.95) cam.slowMo(0.35, 0.3); this.punch = 1; fx.sparks(q.x, q.y, { count: 14, speed: 240 }); fx.smoke(q.x, q.y, { count: 6, size: 10 }); fx.dust(q.x, q.y, { count: 8, speed: 130 }); break;
      case 'bump': snd.play('thud', { volume: 0.5 * q.n + 0.15, pitch: 1.3 }); cam.shake(3 + 3 * q.n, 140); fx.sparks(q.x, q.y, { count: 4, speed: 120 }); break;
      case 'knock': snd.play(q.n === 4 ? 'swish' : 'thud', { volume: 0.7, pitch: 0.8 + q.n * 0.15 }); cam.shake(5, 180); fx.dust(q.x, q.y, { count: 9, speed: 120 }); break;
      case 'slide': fx.smoke(s.me.x - Math.cos(q.a) * s.me.spec.len * 0.4, s.me.y - Math.sin(q.a) * s.me.spec.len * 0.4, { count: 2, size: 8, speed: 30, color: s.rain > 0.5 ? '#bcd2de' : '#d8d4cc' }); if (s.steps % 27 === 0) snd.play('swish', { volume: 0.35, pitch: 1.5 }); break;
      case 'boost': snd.play('swish', { volume: 0.8, pitch: 0.8 }); cam.shake(3, 120); for (let i = 0; i < 6; i++) fx.trail(q.x - Math.cos(q.a) * (30 + i * 5), q.y - Math.sin(q.a) * (30 + i * 5), { size: 9 - i, color: '#ffd35c', lifeMs: 380 }); break;
      case 'near': snd.play('swish', { volume: 0.7, pitch: 1.3 }); fx.ring(q.x, q.y, { size: 20, color: '#ffffff', lifeMs: 260 }); break;
      case 'leap': snd.play('boo', { volume: 0.12 + q.n * 0.08, pitch: 1.9 }); fx.dust(q.x, q.y, { count: 5, speed: 70 }); break;
      case 'glass': snd.play('sting', { volume: 0.9, pitch: 2.2 }); snd.play('coin', { volume: 0.8, pitch: 1.6 }); snd.play('coin', { volume: 0.5, pitch: 2.1 }); cam.slowMo(0.3, 0.35); cam.shake(6, 240); fx.sparks(q.x, q.y, { count: 20, speed: 200, colors: ['#e6fbff', '#a9d3dc', '#ffffff'] }); break;
      case 'jolt': snd.play('thud', { volume: 0.7, pitch: 0.7 }); cam.shake(5, 220); this.punch = Math.max(this.punch, 0.6); break;
      case 'spill': snd.play('thud', { volume: 0.8, pitch: 0.6 }); fx.dust(q.x, q.y, { count: 7, angle: q.a, speed: 150 }); break;
      case 'splash': fx.emit('sweat', { x: q.x, y: q.y, count: 4 * q.n, speed: 150, angle: q.a + Math.PI / 2, spread: 0.5 }); fx.emit('sweat', { x: q.x, y: q.y, count: 4 * q.n, speed: 150, angle: q.a - Math.PI / 2, spread: 0.5 }); if (q.n > 1) snd.play('swish', { volume: 0.5, pitch: 0.6 }); break;
      case 'served': snd.play('coin', { volume: 0.7 }); snd.play('bell', { volume: 0.45, pitch: 1.3 }); fx.confetti(q.x, q.y, { count: Math.round(5 + q.n * 14), speed: 170 }); fx.ring(q.x, q.y, { size: 34, color: '#7ce09a', lifeMs: 420 }); break;
      case 'cheer': snd.play('crowd', { volume: 0.5 * q.n + 0.2 }); break;
      case 'door': snd.play('click', { volume: 0.8 }); break;
      case 'late': snd.play('boo', { volume: 0.4 }); break;
      case 'last': snd.play('bell', { volume: 0.9, pitch: 0.7 }); snd.play('sting', { volume: 0.5 }); break;
      case 'beat': snd.play('tick', { volume: 0.3 + 0.35 * clamp01((q.n - 0.7) / 0.3), pitch: late ? 0.6 : 1 }); break;
      case 'siren': snd.play('sting', { volume: 0.7, pitch: 0.9 }); break;
      case 'lost': snd.play('bell', { volume: 0.6, pitch: 1.5 }); break;
      case 'seen': snd.play('sting', { volume: 0.7, pitch: 1.2 }); break;
      case 'whistle': snd.play('whistle', { volume: 0.7 }); break;
      case 'pole': snd.play('hit', { volume: 0.9, pitch: 1.4 }); cam.slowMo(0.35, 0.35); cam.shake(8, 260); fx.sparks(q.x, q.y, { count: 14, speed: 210, colors: ['#f4efe2', '#d8332c'] }); break;
      case 'geyser': snd.play('swish', { volume: 0.7, pitch: 0.5 }); break;
      case 'board': case 'kerb': snd.play('step', { volume: 0.4 }); break;
    }
  }

  private eye(shake: boolean): Eye { const o = shake ? this.camera.shakeOffset() : { x: 0, y: 0 }; return eyeOf(this.run, this.size.width, this.size.height, o.x, o.y); }

  private draw(): void {
    const ctx = this.ctx; if (!ctx || this.destroyed) return;
    resetContext(ctx, this.fit, true); const s = this.run; const L = this.look; const { width: w, height: h } = this.size;
    if (s.pictureMs >= 0) { drawEnding(ctx, s, L, w, h); }
    else {
      const e = this.eye(true); const blocks = visibleBlocks(s, e);
      ctx.fillStyle = L.road; ctx.fillRect(0, 0, w, h);
      ctx.save(); if (this.punch > 0) { ctx.translate(w / 2, h / 2); ctx.scale(1 + this.punch * 0.025, 1 + this.punch * 0.025); ctx.translate(-w / 2, -h / 2); }
      if (this.roll) { ctx.translate(w / 2, h * 0.66); ctx.rotate(this.roll); ctx.translate(-w / 2, -h * 0.66); }
      ctx.save(); enterWorld(ctx, e);
      drawGround(ctx, s, e, L, blocks); drawDecals(ctx, s, e, L); drawGuide(ctx, s, e, L);
      if (L.night) this.dusk(ctx, e);
      drawProps(ctx, s, e, L, blocks); drawPeds(ctx, s, e, L); for (const st of s.stops) if (st === s.stop || s.ms - st.sinceMs < 9000) drawStop(ctx, s, e, L, st);
      drawHazards(ctx, s, e, L); drawTraffic(ctx, s, e, L); drawClosures(ctx, s, e, L);
      if (L.night) { this.glow(ctx, e, blocks); drawBeams(ctx, s, e); }
      this.fx.draw(ctx, { x: e.cx - e.r, y: e.cy - e.r, w: e.r * 2, h: e.r * 2 });
      drawBuildings(ctx, s, e, L, blocks); drawTops(ctx, s, e, L, blocks); drawRailway(ctx, s, e, L);
      if (s.rain > 0.02) this.drips(ctx, e);
      ctx.restore(); this.weather(ctx, e); ctx.restore();
      const f = insideFrame(w, h, e.u); const at = drawInside(ctx, s, L, f, e.u); drawHud(ctx, s, e, L, at, this.mouse);
    }
    if (this.paused && !this.reported) this.pauseCard(ctx, w, h);
  }
  /** Night falls on the ground first; the lamps push it back. */
  private dusk(ctx: Ctx, e: Eye): void { ctx.fillStyle = 'rgba(12,18,52,0.56)'; ctx.fillRect(e.cx - e.r - 60, e.cy - e.r - 60, e.r * 2 + 120, e.r * 2 + 120); }
  private glow(ctx: Ctx, e: Eye, blocks: ReturnType<typeof visibleBlocks>): void {
    const s = this.run; ctx.globalCompositeOperation = 'lighter'; const pool = ctx.createRadialGradient(0, 0, 4, 0, 0, 105); pool.addColorStop(0, 'rgba(255,208,125,0.5)'); pool.addColorStop(0.4, 'rgba(255,196,110,0.2)'); pool.addColorStop(1, 'rgba(255,190,100,0)');
    for (const b of blocks) for (const p of b.props) if (p.kind === 'lamp' && !p.gone && p.hitMs < 0 && inView(e, p.x, p.y, 90)) { ctx.save(); ctx.translate(p.x, p.y); ctx.fillStyle = pool; ctx.fillRect(-105, -105, 210, 210); ctx.restore(); }
    const beam = (x: number, y: number, a: number, len: number, r: number, k: number): void => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); const g = ctx.createLinearGradient(len / 2, 0, len / 2 + r, 0); g.addColorStop(0, `rgba(255,236,170,${k})`); g.addColorStop(1, 'rgba(255,236,170,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(len / 2 - 2, -9); ctx.lineTo(len / 2 + r, -r * 0.34); ctx.lineTo(len / 2 + r, r * 0.34); ctx.lineTo(len / 2 - 2, 9); ctx.closePath(); ctx.fill(); ctx.restore(); };
    for (const c of s.cars) if (inView(e, c.x, c.y, 60)) beam(c.x, c.y, c.h + c.oa, c.len, 130, 0.26); for (const c of s.cops) if (inView(e, c.car.x, c.car.y, 60)) beam(c.car.x, c.car.y, c.car.h, 70, 190, 0.34); beam(s.me.x, s.me.y, s.me.h, s.me.spec.len, 330, 0.46);
    const flip = Math.floor(s.ms / 150) % 2 === 0; for (const c of s.cops) if (c.mode === 'chase' && inView(e, c.car.x, c.car.y, 120)) { ctx.fillStyle = flip ? 'rgba(70,140,255,0.2)' : 'rgba(255,70,60,0.16)'; ctx.beginPath(); ctx.arc(c.car.x, c.car.y, 110, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over';
  }
  private drips(ctx: Ctx, e: Eye): void { const s = this.run; ctx.strokeStyle = `rgba(225,238,248,${0.35 * s.rain})`; ctx.lineWidth = 1.4; ctx.beginPath(); for (let i = 0; i < 46; i++) { const n = Math.floor(s.ms / 420 + i * 0.37); const t = (s.ms / 420 + i * 0.37) % 1; const x = Math.floor(e.cx / 900) * 900 + hash01(n * 31 + i) * 1800 - 450; const y = Math.floor(e.cy / 900) * 900 + hash01(n * 17 + i * 5) * 1800 - 450; ctx.moveTo(x + 2 + t * 13, y); ctx.arc(x, y, 2 + t * 13, 0, Math.PI * 2); } ctx.stroke(); }
  private weather(ctx: Ctx, e: Eye): void {
    const s = this.run; const { w, h, u } = e; const v = clamp01(s.me.v / s.me.spec.max);
    if (s.fog > 0.02) { const g = ctx.createRadialGradient(w / 2, h * 0.62, h * 0.16, w / 2, h * 0.62, h * 0.72); const c = this.look.night ? '70,78,110' : '208,208,196'; g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.55, `rgba(${c},${0.55 * s.fog})`); g.addColorStop(1, `rgba(${c},${0.93 * s.fog})`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
    if (s.rain > 0.02) { ctx.fillStyle = `rgba(40,58,84,${0.2 * s.rain})`; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = `rgba(222,236,248,${0.5 * s.rain})`; ctx.lineWidth = 1.6 * u; ctx.beginPath(); for (let i = 0; i < 120; i++) { const q = (hash01(i) + s.ms / (330 + hash01(i + 9) * 160)) % 1; const x = (hash01(i + 300) * 1.2 - 0.1) * w - q * 40 * u; const y = q * (h + 60 * u) - 40 * u; ctx.moveTo(x, y); ctx.lineTo(x - 5 * u, y + (24 + v * 16) * u); } ctx.stroke(); }
    // Wind in the corners of your eyes when it is going well.
    const fast = clamp01((v - 0.72) / 0.28); if (fast > 0) { ctx.strokeStyle = `rgba(255,255,255,${0.3 * fast})`; ctx.lineWidth = 2.4 * u; ctx.beginPath(); for (let i = 0; i < 20; i++) { const a = hash01(i * 3 + Math.floor(s.ms / 90)) * Math.PI * 2; const r = h * 0.62; ctx.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); ctx.lineTo(w / 2 + Math.cos(a) * (r + 90 * u), h / 2 + Math.sin(a) * (r + 90 * u)); } ctx.stroke(); }
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.5, w / 2, h / 2, Math.hypot(w, h) * 0.56); g.addColorStop(0, 'rgba(10,10,24,0)'); g.addColorStop(1, `rgba(10,10,24,${s.ms > s.durationMs * 0.7 ? 0.42 : 0.26})`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  private pauseCard(ctx: Ctx, w: number, h: number): void { const u = Math.max(0.5, Math.min(w / 1280, h / 720)); ctx.fillStyle = 'rgba(10,11,18,0.6)'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fffaf0'; round(ctx, w / 2 - 190 * u, h / 2 - 78 * u, 380 * u, 156 * u, 18 * u); ctx.fill(); ctx.fillStyle = '#221d18'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(44 * u)}px Georgia, serif`; ctx.fillText('Paused', w / 2, h / 2 - 18 * u); ctx.font = `600 ${Math.round(20 * u)}px Georgia, serif`; ctx.fillText('Enter to drive on', w / 2, h / 2 + 34 * u); }
}
