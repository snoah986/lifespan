/**
 * The Trial — the shell: canvas, clock, buttons, pointer, sound and the last picture. The hearing is in sim.ts and the
 * drawing in scene.ts. The host sends every key, stick and click; there are no listeners here.
 */
import { byCity } from '../../world/countries';
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import { Camera, FixedLoop, Fx, InputState, SoundBoard, clamp01, drawKeyCap, fitCanvas, measureHost, prefersReducedMotion, resetContext, type BotObservation, type CanvasSize, type KitSound } from '../kit';
import { companyOf, type Company } from './company';
import { drawEnding, drawVerdict } from './ending';
import { HELD, JUROR, RAISED, counselAt, hit, judgeAt, onPage, thoughtAt, witnessAt } from './layout';
import { COURTROOM_TRIAL_ID, buildResult, computeScore, createConfig, metricsFrom, wonBy, type CourtConfig } from './logic';
import { Pen } from './pen';
import { Pilot } from './pilot';
import type { Looks } from './props';
import type { Room } from './rooms';
import { drawClosing, drawCrown, drawHearing, drawTribunal, type Env } from './scene';
import { actOf, clickOn, createSim, step, type Buttons, type CourtEvent, type Sim } from './sim';

export const ENDING_HOLD_MS = 1500;
const HINT_MS = 8000; const TIP_MS = 5000;

const NOISE: Partial<Record<CourtEvent, readonly [KitSound, number, number]>> = {
  enter: ['step', 0.7, 0.8], line: ['tick', 0.12, 0.6], choose: ['swish', 0.35, 1.5], raise: ['swish', 0.9, 0.9], hit: ['sting', 1, 1], silence: ['sting', 1, 0.7], flop: ['thud', 0.9, 0.6], swear: ['bell', 0.4, 0.7], bore: ['boo', 0.15, 0.7], rise: ['step', 0.5, 1], sustained: ['thud', 1, 1.3], overruled: ['boo', 0.35, 0.8], early: ['boo', 0.2, 1],
  let_go: ['boo', 0.2, 1.3], pin: ['click', 1.1, 0.9], flutter: ['swish', 0.7, 0.6], ask: ['step', 0.4, 0.7], look: ['tick', 0.3, 0.9], breath: ['swish', 0.35, 0.45], truth: ['strings', 0.6, 1], glib: ['thud', 0.6, 0.6], snap: ['hit', 0.8, 0.8], steady: ['strings', 0.4, 1.3], doze: ['pop', 0.2, 0.4], rap: ['hit', 0.7, 1.6], offer: ['swish', 0.6, 0.8], deal: ['coin', 0.8, 0.8],
  barred: ['thud', 1.2, 0.5], closing: ['strings', 0.7, 0.8], juror: ['step', 0.3, 1.2], won_over: ['strings', 0.8, 1.25], unmoved: ['boo', 0.2, 0.9], missed_eyes: ['tick', 0.6, 0.5], verdict: ['strings', 0.8, 0.6],
};
const TIPS: Partial<Record<CourtEvent, string>> = { offer: 'A deal, if you want it', doze: 'Someone’s nodded off. Rap the table!', closing: 'Speak when they look up', mark: 'That line’s a lie. What disproves it?' };

export class CourtroomTrialGame implements MinigameHandle {
  readonly sim: Sim;
  private readonly config: CourtConfig;
  private readonly cast: Company;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly keys = new InputState();
  private readonly camera: Camera;
  private readonly sound = new SoundBoard();
  private readonly fx: Fx;
  private readonly loop: FixedLoop;
  private readonly pilot = new Pilot();

  private size: { width: number; height: number };
  private canvasSize: CanvasSize;
  /** Seconds of play, endings included; stands still when paused. */
  private clock = 0;
  private endingMs = -1;
  private tip: { text: string; t: number; trap: boolean } | null = null;
  private readonly tipped = new Set<string>();
  private clicked: Buttons | null = null;
  private push = 0;
  private aim = { x: 800, y: 450 };
  private paused = false;
  private reported = false;
  private destroyed = false;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.config = createConfig(input);
    this.sim = createSim(this.config, callbacks.rng);
    this.cast = companyOf(this.sim);
    const calm = prefersReducedMotion();
    this.camera = new Camera({ width: 1280, height: 720, reducedMotion: calm });
    this.fx = new Fx({ seed: this.sim.seed, max: 260, reducedMotion: calm, bounds: { x: 0, y: 0, w: 1600, h: 900 } });
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = COURTROOM_TRIAL_ID;
    this.canvas.setAttribute('aria-label', 'A courtroom, seen from your table');
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.size = measureHost(host);
    this.canvasSize = fitCanvas(this.canvas, this.size.width, this.size.height);
    this.frameUp();
    this.loop = new FixedLoop({
      maxFrameSec: 0.1, time: this.pacedCamera(), onStep: this.onStep, onDraw: () => this.draw(),
      onPauseChange: (on) => { this.paused = on; if (on) this.sound.pause(); else this.sound.resume(); },
    });
  }

  start(): void { if (!this.destroyed) { this.sound.setCrowd(0.05); this.loop.start(); } }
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
  /** The whole 1600 by 900 room always fits; a taller or wider screen just sees more of it. */
  private frameUp(): void { this.camera.resize(this.size.width, this.size.height); this.camera.snap(800, 450, Math.min(this.size.width / 1600, this.size.height / 900)); }
  /** Freezes may borrow a twentieth of the session and no more. */
  private pacedCamera(): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera; const budget = this.config.seconds * 50; let borrowed = 0;
    return { get timeScale() { return borrowed < budget ? camera.timeScale : 1; }, consumeFreeze(realMs) { if (borrowed >= budget) return realMs; const left = camera.consumeFreeze(realMs); borrowed += realMs - left * camera.timeScale; return left; } };
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') { if (pressed) this.loop.togglePaused(); return; }
    if (this.paused) { if (pressed && (action === 'confirm' || action === 'back')) this.loop.setPaused(false); return; }
    if (this.sim.over) return;
    if (pressed) this.keys.press(action); else this.keys.release(action);
  }
  handlePointer(pointer: MinigamePointer): void { if (!this.destroyed && !this.paused && !this.sim.over) this.keys.setPointer(pointer, this.camera); }

  debugSnapshot(): MinigameDebugSnapshot & Pick<BotObservation, 'warnings' | 'desired'> {
    const seen = this.pilot.observe(this.sim);
    return { score: computeScore(this.sim.tally), metrics: metricsFrom(this.sim.tally, this.config), status: `${this.sim.theCase.id}: act ${actOf(this.sim)}`, warnings: seen.warnings, desired: seen.desired };
  }

  private wasX = -1; private wasY = -1;
  private readonly onStep = (dt: number): void => {
    const ms = dt * 1000;
    if (this.reported) return;
    this.clock += dt; this.camera.update(dt); this.fx.update(dt);
    if (this.tip) { this.tip.t += ms; if (this.tip.t >= TIP_MS) this.tip = null; }
    this.lean(ms);
    if (this.endingMs >= 0) { this.endingMs += ms; if (this.endingMs >= ENDING_HOLD_MS) this.finish(); return; }

    const k = this.keys; k.update(ms); const at = k.pointer; const sim = this.sim;
    if (sim.play.kind === 'cross' && sim.play.paper && (at.x !== this.wasX || at.y !== this.wasY)) { const on = onPage(at.x, at.y); if (Math.abs(on.x) < 0.7 && Math.abs(on.y) < 0.5 && sim.play.mode !== 'exchange' && sim.play.mode !== 'raise' && sim.play.mode !== 'crack') { sim.loupe.x = on.x; sim.loupe.y = on.y; } }
    this.wasX = at.x; this.wasY = at.y;
    this.clicked = null; if (at.justDown) { const t = hit(sim, at.x, at.y); if (t) this.clicked = clickOn(sim, t); }
    const v = k.moveVector(); const c = this.clicked; const page = sim.play.kind === 'cross' && sim.play.paper !== null;
    step(sim, {
      mx: v.x, my: v.y, left: k.wasPressed('left'), right: k.wasPressed('right'), up: (!page && k.wasPressed('up')) || k.wasPressed('tab_prev'), down: (!page && k.wasPressed('down')) || k.wasPressed('tab_next'),
      confirm: k.wasPressed('confirm') || c?.confirm === true, alt: k.wasPressed('alt') || c?.alt === true, back: k.wasPressed('back') || c?.back === true,
    }, ms);
    const x = sim.exchange; const trap = x?.trap === true && x.state === 'open';
    // A tip outlives its moment by nothing.
    if (this.tip && ((this.tip.trap && !trap) || (this.tip.text === TIPS.doze && !sim.doze) || (this.tip.text === TIPS.offer && sim.offer.state !== 'open'))) this.tip = null;
    if (trap && sim.ms >= HINT_MS) this.tell(this.config.mode === 'hearing' ? 'Being baited? Breathe.' : 'Leading the witness? Object!');
    const events = sim.events; sim.events = []; for (const e of events) this.react(e);
    this.callbacks.onProgress?.(clamp01((sim.ms / sim.durationMs) * 0.96));
    if (sim.over) { this.endingMs = 0; this.sound.play(wonBy(sim.tally) ? 'bell' : 'thud', { volume: 0.9, pitch: wonBy(sim.tally) ? 1 : 0.5 }); this.sound.setCrowd(wonBy(sim.tally) ? 0.3 : 0.06); }
  };

  /** Lean in when it matters. */
  private lean(ms: number): void {
    const p = this.sim.play; let want = 0; let to = { x: 800, y: 450 };
    if (this.endingMs < 0) {
      if (p.kind === 'cross' && p.mode === 'crack' && p.t < 1200) { want = 1; to = witnessAt(this.sim); } else if (p.kind === 'cross' && p.mode === 'flop' && p.t < 900) { want = 0.45; to = judgeAt(this.sim); }
      else if (p.kind === 'cross' && p.mode === 'raise') { want = 0.35; to = RAISED; } else if (p.kind === 'ask' && p.mode === 'speak') { want = 0.4; to = { x: 800, y: 300 }; } else if (p.kind === 'closing' && p.mode === 'moved') { want = 0.7; to = JUROR; }
    }
    const k = 1 - Math.exp(-ms / 130); this.push += (want - this.push) * k; if (want) { this.aim.x += (to.x - this.aim.x) * k; this.aim.y += (to.y - this.aim.y) * k; }
  }

  /** Each thing is explained once, the first time it is in front of you. */
  private tell(text: string): void { if (!this.tipped.has(text)) { this.tipped.add(text); this.tip = { text, t: 0, trap: this.sim.exchange?.trap === true }; } }

  /** Everything that happens is seen and heard. */
  private react(e: CourtEvent): void {
    const n = NOISE[e]; if (n) this.sound.play(n[0], { volume: n[1], pitch: n[2] });
    const s = this.sim; const fx = this.fx; const hearing = this.config.mode === 'hearing'; const w = witnessAt(s);
    if (TIPS[e]) this.tell(TIPS[e]);
    switch (e) {
      case 'hit': fx.sweat(w.x, w.y - 40, { count: 12, size: 7, speed: 240 }); this.camera.freeze(85); this.camera.shake(9, 260); this.sound.setCrowd(0.28); break;
      case 'silence': fx.sweat(w.x, w.y - 40, { count: 16, size: 7, speed: 260 }); this.camera.freeze(150); this.camera.shake(12, 320); this.sound.setCrowd(0); break;
      case 'flop': this.sound.setCrowd(0); fx.dust(HELD.x, HELD.y + 60, { count: 6 }); break;
      case 'line': case 'enter': this.sound.setCrowd(0.05); break;
      case 'sustained': case 'steady': { const c = hearing ? thoughtAt(1) : counselAt(s); fx.sparks(c.x, c.y, { count: 12, color: '#ffe07a' }); this.camera.shake(4, 140); if (!hearing) this.gavel(); break; }
      case 'overruled': case 'barred': this.gavel(); this.camera.shake(6, 200); break;
      case 'snap': case 'glib': this.camera.shake(8, 240); break;
      case 'pin': fx.dust(800, 470, { count: 5 }); break;
      case 'rap': fx.dust(900, 780, { count: 10 }); this.camera.shake(8, 180); break;
      case 'truth': this.sound.setCrowd(0); break;
      case 'won_over': fx.sparks(JUROR.x, JUROR.y - 60, { count: 14, color: '#ffe07a' }); break;
      default: break;
    }
  }
  /** English and German judges have never owned one. */
  private gavel(): void { if (byCity(this.config.city, { london: false, new_york: true, berlin: false }) && this.config.skin.room !== 'prison') { this.sound.play('hit', { volume: 1, pitch: 1.2 }); this.fx.dust(judgeAt(this.sim).x + 70, judgeAt(this.sim).y + 100, { count: 6 }); } }

  private finish(): void {
    if (this.reported) return;
    this.reported = true; this.sound.setCrowd(0); this.callbacks.onProgress?.(1);
    this.callbacks.onFinish(buildResult(this.input, this.config, this.sim.tally, this.sim.durationMs + ENDING_HOLD_MS));
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx || this.destroyed) return;
    resetContext(ctx, this.canvasSize, true);
    const z = this.camera.zoom; const hw = this.size.width / 2 / z + 16; const hh = this.size.height / 2 / z + 16; const sim = this.sim;
    const room: Room = { year: this.config.year, city: this.config.city, t: this.clock, x0: 800 - hw, x1: 800 + hw, y0: 450 - hh, y1: 450 + hh, day: Math.min(1, sim.ms / sim.durationMs) };
    const looks: Looks = { who: this.cast.parts, t: this.clock, year: this.config.year, city: this.config.city };
    const env: Env = { sim, room, cast: this.cast, looks, t: this.clock }; const pen = new Pen(ctx); const p = sim.play;
    ctx.save(); this.camera.applyTransform(ctx);
    ctx.save();
    if (this.push > 0.004) { const s = 1 + this.push * 0.16; const ax = 800 + (this.aim.x - 800) * 0.8; const ay = 450 + (this.aim.y - 450) * 0.8; ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay); }
    if (this.endingMs >= 0) drawEnding(pen, env, this.endingMs); else if (p.kind === 'verdict') drawVerdict(pen, env, p); else if (p.kind === 'closing') drawClosing(pen, env, p); else if (this.config.mode === 'tribunal') drawTribunal(pen, env); else if (this.config.mode === 'hearing') drawHearing(pen, env); else drawCrown(pen, env);
    this.fx.draw(ctx); ctx.restore();
    if (this.endingMs < 0) { this.hint(ctx, room); this.tipCard(ctx, room); }
    if (this.paused) this.pauseCard(ctx, room);
    ctx.restore();
  }

  /** What the job is and which buttons do it, for the first few seconds. */
  private hint(ctx: CanvasRenderingContext2D, r: Room): void {
    const a = Math.min(1, this.sim.ms / 250, (HINT_MS - this.sim.ms) / 500); if (a <= 0) return;
    const m = this.config.mode; const caps: readonly (readonly [string, string])[] = m === 'defence' ? [['↑↓', 'pick'], ['←→', 'line'], ['Enter', 'show'], ['X', 'press']] : m === 'prosecution' ? [['←→', 'pick'], ['Enter', 'pin']] : m === 'tribunal' ? [['Arrows', 'look'], ['Enter', 'point'], ['X', 'press']] : [['←→', 'face'], ['↑↓', 'thought'], ['X', 'breathe'], ['Enter', 'speak']];
    const w = 760; const x = 800 - w / 2; const y = r.y0 + 16;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(28,20,14,0.92)'; ctx.fillRect(x, y, w, 84); ctx.fillStyle = '#ffd45e'; ctx.fillRect(x, y, w, 5);
    ctx.fillStyle = '#fff3d6'; ctx.font = '700 27px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(this.config.skin.hint, 800, y + 26, w - 30);
    let cx = 800 - caps.length * 82; for (const [key, what] of caps) { const kw = drawKeyCap(ctx, key, cx, y + 46, 29); ctx.font = '600 21px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#e8d9b8'; ctx.fillText(what, cx + kw + 9, y + 62); cx += 164; }
    ctx.restore();
  }
  private tipCard(ctx: CanvasRenderingContext2D, r: Room): void {
    if (!this.tip || this.sim.ms < HINT_MS) return; const t = this.tip.t; const drop = Math.min(1, t / 160) * Math.min(1, (TIP_MS - t) / 200);
    ctx.save(); ctx.font = '700 32px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const key = this.tip.text.includes('Breathe') || this.tip.text.includes('Rap') ? 'X' : this.tip.text === TIPS.offer ? 'Esc' : 'Enter';
    const w = Math.max(300, this.tip.text.length * 17 + 170); const y = r.y0 + 16 - 76 * (1 - drop); ctx.fillStyle = '#c5352c'; ctx.fillRect(800 - w / 2, y, w, 60); ctx.fillStyle = '#ffffff'; ctx.fillRect(800 - w / 2, y, w, 5); ctx.fillText(this.tip.text, 760, y + 34, w - 24); drawKeyCap(ctx, key, 800 + w / 2 - 96, y + 17, 29);
    ctx.restore();
  }
  private pauseCard(ctx: CanvasRenderingContext2D, r: Room): void {
    ctx.save(); ctx.fillStyle = 'rgba(12,9,7,0.6)'; ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 84px Georgia, "Times New Roman", serif'; ctx.fillText('The court will rise', 800, 420); ctx.font = '600 30px Arial, sans-serif'; ctx.fillText('Paused', 800, 496); ctx.restore();
  }
}
