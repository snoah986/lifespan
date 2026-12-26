/**
 * The Rush — the shell: canvas, clock, buttons, pointer, sound and the last picture. The shift is in sim.ts and the
 * drawing in scene.ts. The host sends every key, stick and click; there are no listeners here.
 */
import { byCity } from '../../world/countries';
import type { MinigameAction, MinigameDebugSnapshot, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import {
  BeatClock, Camera, FixedLoop, Fx, InputState, SoundBoard, cityKey, clamp01, drawKeyCap, fitCanvas, measureHost, prefersReducedMotion, resetContext,
  type BotObservation, type CanvasSize, type CityKey, type KitSound,
} from '../kit';
import { buildResult, computeScore, createRushConfig, metricsFrom, type RushConfig } from './logic';
import { lineFor } from './lines';
import { Pilot } from './pilot';
import { eraOf, type Env } from './roomkit';
import { SAY_MS, Wardrobe, drawScene, endingOf, type Said } from './scene';
import { clickAt, createSim, fillMs, step, type RushEvent, type Sim } from './sim';
import type { TwistId } from './venues';

export const ENDING_HOLD_MS = 1500;
const HINT_MS = 6400;
const TIP_MS = 3200;

/** Said once, the first time the trouble turns up. */
const TIPS: Readonly<Record<TwistId, string>> = {
  thief: 'Block the door!', party: 'Coach party!', matron: 'Walk past Matron', copper: 'Wait till he looks away', blackout: 'Feed the meter!',
  dog: 'Keep it off the dog!', fans: 'Dash to shake them off', star: 'The star wants pampering', hoover: 'Shoo Mum out of shot',
};
const NOISE: Partial<Record<RushEvent['type'], readonly [KitSound, number, number]>> = {
  grab: ['pop', 0.5, 1.2], start: ['click', 0.6, 1], ding: ['bell', 0.7, 1.5], spoil: ['boo', 0.5, 0.8], bin: ['thud', 0.4, 1.2], wrap: ['swish', 0.8, 1.2], refuse: ['thud', 0.4, 0.8], served: ['coin', 0.5, 1], money: ['coin', 1, 1.1],
  lost: ['boo', 0.35, 1], enter: ['bell', 0.35, 2], dash: ['swish', 0.7, 1], spill: ['hit', 0.6, 1.5], gush: ['hit', 0.7, 1.3], slip: ['thud', 1.1, 0.8], smash: ['hit', 1, 1.8], stolen: ['sting', 0.7, 0.8], stopped: ['sting', 0.8, 1.3], bark: ['hit', 0.6, 0.7], snatch: ['swish', 0.8, 1.5],
  fetched: ['pop', 0.9, 0.9], squeal: ['whistle', 0.5, 1.5], shaken: ['swish', 0.9, 0.8], dark: ['thud', 0.9, 0.5], light: ['bell', 0.8, 1], flicker: ['tick', 0.9, 0.5], scold: ['whistle', 0.7, 1], busted: ['whistle', 0.9, 0.9], clapper: ['hit', 0.9, 1.6], cut: ['bell', 0.5, 0.8], beep: ['tick', 0.8, 2],
  photo: ['click', 1.2, 1.5], ruined: ['boo', 0.6, 1.2], slide: ['swish', 0.9, 0.7], knock: ['thud', 0.7, 1.4], shoo: ['swish', 0.6, 1.3], party: ['crowd', 0.9, 1], crush: ['sting', 0.9, 1], clear: ['pop', 0.5, 0.8], poured: ['pop', 0.8, 1.4], forgive: ['pop', 0.4, 0.7],
};
const TUNE = [1, 1.5, 1.25, 1.5, 1.122, 1.682, 1.335, 1.5] as const;

export class OrderJugglingGame implements MinigameHandle {
  private readonly config: RushConfig;
  private readonly sim: Sim;
  private readonly city: CityKey;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly keys = new InputState();
  private readonly camera: Camera;
  private readonly sound = new SoundBoard();
  private readonly fx: Fx;
  private readonly beat = new BeatClock(112);
  private readonly loop: FixedLoop;
  private readonly wardrobe: Wardrobe;
  private readonly pilot = new Pilot();

  private size: { width: number; height: number };
  private canvasSize: CanvasSize;
  /** Seconds of play, endings included; stands still when paused. */
  private clock = 0;
  private endingMs = -1;
  private score = 0;
  private said: Said | null = null;
  private tip: { text: string; t: number } | null = null;
  private pokeMs = 0;
  private flickerMs = 0;
  private footfall = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.config = createRushConfig(input);
    this.sim = createSim(this.config, callbacks.rng);
    this.city = cityKey(input.city);
    this.wardrobe = new Wardrobe(input.year, this.city, this.sim);
    const calm = prefersReducedMotion();
    this.camera = new Camera({ width: 1280, height: 720, reducedMotion: calm });
    this.fx = new Fx({ seed: this.sim.regularSeed, max: 320, reducedMotion: calm, bounds: { x: 0, y: 0, w: 1600, h: 900 } });

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'order_juggling';
    this.canvas.setAttribute('aria-label', 'Running the floor');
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

  start(): void { if (!this.destroyed) { this.sound.setCrowd(0.12); this.loop.start(); } }
  pause(): void { this.loop.setPaused(true); }
  resume(): void { this.loop.setPaused(false); }
  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const next = width && height && width > 0 && height > 0 ? { width: Math.max(320, Math.round(width)), height: Math.max(240, Math.round(height)) } : measureHost(this.host);
    if (next.width === this.size.width && next.height === this.size.height) return;
    this.size = next;
    this.canvasSize = fitCanvas(this.canvas, next.width, next.height);
    this.frameUp();
    this.draw();
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.loop.destroy();
    this.sound.dispose();
    this.canvas.remove?.();
  }
  /** The whole 1600 by 900 room always fits; a taller or wider screen just sees more wall. */
  private frameUp(): void {
    this.camera.resize(this.size.width, this.size.height);
    this.camera.snap(800, 450, Math.min(this.size.width / 1600, this.size.height / 900));
  }
  /** Freezes may borrow a twentieth of the session and no more. */
  private pacedCamera(): { readonly timeScale: number; consumeFreeze(realMs: number): number } {
    const camera = this.camera; const budget = this.config.seconds * 50; let borrowed = 0;
    return {
      get timeScale() { return borrowed < budget ? camera.timeScale : 1; },
      consumeFreeze(realMs) {
        if (borrowed >= budget) return realMs;
        const left = camera.consumeFreeze(realMs);
        borrowed += realMs - left * camera.timeScale;
        return left;
      },
    };
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') { if (pressed) this.loop.togglePaused(); return; }
    if (this.paused) { if (pressed && (action === 'confirm' || action === 'back')) this.loop.setPaused(false); return; }
    if (this.sim.over) return;
    if (pressed) { this.keys.press(action); this.pokeMs = 160; } else this.keys.release(action);
  }
  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.sim.over) return;
    this.keys.setPointer(pointer, this.camera);
  }

  debugSnapshot(): MinigameDebugSnapshot & Pick<BotObservation, 'warnings' | 'desired'> {
    const seen = this.pilot.observe(this.sim);
    return { score: computeScore(this.sim.tally, this.config), metrics: metricsFrom(this.sim.tally, this.config), status: `${this.sim.venue.id}: act ${this.sim.act}`, warnings: seen.warnings, desired: seen.desired };
  }

  private readonly onStep = (dt: number): void => {
    const ms = dt * 1000;
    if (this.reported) return;
    this.clock += dt;
    this.camera.update(dt);
    this.fx.update(dt);
    this.pokeMs = Math.max(0, this.pokeMs - ms); this.flickerMs = Math.max(0, this.flickerMs - ms);
    if (this.said) { const t = this.said.t + ms; this.said = t >= SAY_MS ? null : { ...this.said, t }; }
    if (this.tip) { this.tip.t += ms; if (this.tip.t >= TIP_MS) this.tip = null; }
    if (this.endingMs >= 0) {
      this.endingMs += ms;
      if (this.endingMs >= ENDING_HOLD_MS) this.finish();
      return;
    }

    const k = this.keys;
    k.update(ms);
    const at = k.pointer;
    if (at.justDown) { this.pokeMs = 160; clickAt(this.sim, at.x, at.y); }
    const mouseFill = this.sim.player.fill?.byMouse === true;
    const v = k.moveVector();
    const before = this.sim.act;
    step(this.sim, {
      mx: v.x, my: v.y,
      press: k.wasPressed('confirm') || (mouseFill && at.justDown),
      release: k.wasReleased('confirm') || (mouseFill && at.justUp && this.sim.player.fill!.level > 0.4),
      dash: k.wasPressed('alt'), drop: k.wasPressed('back'),
    }, ms);
    for (const e of this.sim.events) this.react(e);
    this.sim.events = [];
    if (before !== this.sim.act) this.sound.setCrowd(this.sim.act === 3 ? 0.42 : 0.24);
    this.twistTip();
    this.music(dt);
    this.callbacks.onProgress?.(clamp01((this.sim.ms / this.sim.durationMs) * 0.96));
    if (this.sim.over) {
      this.score = computeScore(this.sim.tally, this.config);
      this.endingMs = 0;
      this.sound.play('thud', { volume: 1, pitch: 0.6 });
      this.sound.play(endingOf(this.score) === 'triumph' ? 'sting' : 'bell', { volume: 0.9, pitch: endingOf(this.score) === 'shambles' ? 0.6 : 1 });
    }
  };

  private tipped = false;
  private twistTip(): void {
    const tr = this.sim.trouble;
    if (this.tipped || tr.count === 0 || (tr.id === 'blackout' && !this.sim.dark)) return;
    this.tipped = true;
    this.tip = { text: tr.id === 'copper' && byCity(this.city, { london: false, new_york: true, berlin: false }) ? 'Wait till the cop looks away' : TIPS[tr.id], t: 0 };
  }

  private music(dt: number): void {
    this.beat.bpm = this.sim.act === 3 ? 176 : 112;
    const b = this.beat.update(dt);
    if (b.onBeat) { const i = b.count % 8; this.sound.play('pop', { volume: this.sim.act === 3 ? 0.2 : 0.11, pitch: 0.55 * TUNE[i]! }); if (this.sim.act === 3) this.sound.play('tick', { volume: 0.22, pitch: i % 2 ? 1.4 : 1 }); }
    const foot = Math.floor(this.sim.player.stride / Math.PI);
    if (foot !== this.footfall) { this.footfall = foot; this.sound.play('step', { volume: 0.22, pitch: foot % 2 ? 1 : 1.12 }); }
  }

  /** Everything that happens is seen and heard. */
  private react(e: RushEvent): void {
    const { x, y } = e; const fx = this.fx;
    if (e.type === 'say') { this.said = { text: lineFor(e.line, this.sim.venue.id, this.city, Math.round(this.sim.ms) + e.who * 17), who: e.who, x, y, t: 0 }; return; }
    if (e.type === 'give') {
      this.sound.play('coin', { volume: 0.8, pitch: Math.min(2, 0.9 + e.streak * 0.07) });
      fx.ring(x, y - 90, { color: '#ffe07a', size: 15 }); fx.sparks(x, y - 110, { count: 7 + Math.min(10, e.streak) });
      this.camera.freeze(24);
      return;
    }
    const n = NOISE[e.type]; if (n) this.sound.play(n[0], { volume: n[1], pitch: n[2] });
    switch (e.type) {
      case 'served': fx.confetti(x, y - 120, { count: 10 }); break;
      case 'money': fx.sparks(x, y - 120, { count: 6 + 6 * (e.n ?? 1), color: '#ffd45e' }); break;
      case 'poured': fx.ring(x, y - 40, { color: e.quality < 0.8 ? '#d9b48a' : '#9be27a', size: 13 }); break;
      case 'dash': fx.dust(x, y, { count: 9, size: 9 }); break;
      case 'spill': case 'gush': fx.sweat(x, y - 60, { count: 18, size: 7, speed: 260, color: e.good === 'balloon' ? '#ec4b8c' : e.good === 'bear' || e.good === 'guitar' || e.good === 'ball' ? '#e2c08c' : '#c98a4a' }); this.camera.shake(7, 200); break;
      case 'slip': fx.sweat(x, y - 40, { count: 22, size: 7, speed: 300 }); fx.dust(x, y, { count: 10 }); this.camera.shake(13, 280); this.camera.freeze(70); break;
      case 'smash': fx.sparks(x, y, { count: 18, color: '#dfeef4' }); this.camera.shake(9, 220); this.camera.freeze(50); break;
      case 'spoil': fx.smoke(x, y - 60, { count: 12, color: '#3a3532' }); this.camera.shake(5, 180); break;
      case 'stopped': case 'fetched': case 'photo': case 'light': fx.confetti(x, y - 100, { count: 18 }); this.camera.freeze(45); break;
      case 'busted': case 'scold': case 'stolen': case 'ruined': this.camera.shake(6, 200); break;
      case 'clapper': fx.ring(x, y - 60, { color: '#ffffff', size: 24 }); break;
      case 'flicker': this.flickerMs = 700; break;
      case 'dark': case 'crush': case 'party': this.camera.shake(8, 260); break;
      case 'shaken': fx.dust(x, y, { count: 16, size: 9 }); break;
      case 'grab': case 'start': case 'bin': case 'clear': fx.dust(x, y - 30, { count: 4 }); break;
      default: break;
    }
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.sound.setCrowd(0);
    this.callbacks.onProgress?.(1);
    this.callbacks.onFinish(buildResult(this.input, this.config, this.sim.tally));
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx || this.destroyed) return;
    resetContext(ctx, this.canvasSize, true);
    const z = this.camera.zoom; const hw = this.size.width / 2 / z + 14; const hh = this.size.height / 2 / z + 14;
    const env: Env = { sim: this.sim, t: this.clock, year: this.input.year, city: this.city, era: eraOf(this.input.year), x0: 800 - hw, x1: 800 + hw, y0: 450 - hh, y1: 450 + hh, ending: this.endingMs >= 0 };
    ctx.save();
    this.camera.applyTransform(ctx);
    drawScene(ctx, env, this.wardrobe, { said: this.said, poke: this.pokeMs / 160, flicker: this.flickerMs / 700, ending: env.ending ? { t: this.endingMs, score: this.score } : null }, () => this.fx.draw(ctx));
    if (!env.ending) { this.hint(ctx, env); this.tipCard(ctx, env); }
    if (this.paused) this.pauseCard(ctx, env);
    ctx.restore();
  }

  /** What the job is and which buttons do it, for the first few seconds. */
  private hint(ctx: CanvasRenderingContext2D, e: Env): void {
    const a = Math.min(1, this.sim.ms / 250, (HINT_MS - this.sim.ms) / 500);
    if (a <= 0) return;
    const caps: readonly (readonly [string, string])[] = [['Arrows', 'move'], ['Enter', 'use'], ['X', 'dash']];
    const text = this.config.venue.hint; const y = e.y1 - 14 - 104; const w = 760; const x = 800 - w / 2;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(28,20,14,0.9)'; ctx.fillRect(x, y, w, 88); ctx.fillStyle = '#ffd45e'; ctx.fillRect(x, y, w, 5);
    ctx.fillStyle = '#fff3d6'; ctx.font = '700 27px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 800, y + 28, w - 30);
    let cx = 545;
    for (const [key, what] of caps) { const kw = drawKeyCap(ctx, key, cx, y + 49, 29); ctx.font = '600 21px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#e8d9b8'; ctx.fillText(what, cx + kw + 9, y + 65); cx += kw + 100; }
    ctx.restore();
  }
  private tipCard(ctx: CanvasRenderingContext2D, e: Env): void {
    if (!this.tip) return;
    const t = this.tip.t; const drop = Math.min(1, t / 160) * Math.min(1, (TIP_MS - t) / 200);
    ctx.save(); ctx.font = '700 38px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = Math.max(300, this.tip.text.length * 20 + 70); const y = e.y1 - 14 - 92 * drop;
    ctx.fillStyle = '#c5352c'; ctx.fillRect(800 - w / 2, y, w, 70); ctx.fillStyle = '#ffffff'; ctx.fillRect(800 - w / 2, y, w, 5); ctx.fillText(this.tip.text, 800, y + 38, w - 24);
    ctx.restore();
  }
  private pauseCard(ctx: CanvasRenderingContext2D, e: Env): void {
    ctx.save(); ctx.fillStyle = 'rgba(12,9,7,0.6)'; ctx.fillRect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0);
    ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 84px Georgia, "Times New Roman", serif'; ctx.fillText('Tea break', 800, 420); ctx.font = '600 30px Arial, sans-serif'; ctx.fillText('Paused', 800, 496); ctx.restore();
  }
  /** How long a full pour takes just now, for tests that hold the button. */
  get pourMs(): number { return fillMs(this.sim); }
}
