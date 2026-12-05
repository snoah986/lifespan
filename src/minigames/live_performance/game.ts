/**
 * Live Performance — canvas presentation.
 *
 * Stage, crowd, cue window, three moves and a speed chip on long shows. The sports and fame widgets
 * are reused where the skin makes them meaningful; the debate gets a podium and a voter radar.
 * Everything is drawn through the host-supplied canvas.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { splitHudColumns } from '../shared/hud';
import {
  createFlash,
  flashActive,
  flashEnvelope,
  streakGlow,
  tickFlash,
  timingLabel,
  triggerFlash,
} from '../shared/flash';
import { renderFameRadar, renderSportsPitch } from '../widgets';
import { resolveLiveSkin, type LiveSkin } from './skins';
import {
  MAX_LIVE_STEP_MS,
  availableLiveMoves,
  buildLiveResult,
  clamp,
  clamp01,
  createLiveState,
  crowdLabel,
  crowdTier,
  cueTiming,
  executeLiveMove,
  liveMoveLabel,
  liveRiskLabel,
  liveScore,
  liveTagLine,
  rivalName,
  rivalTelegraph,
  summarizeLive,
  tickLive,
  toggleLiveSpeed,
  voterSwing,
  type LiveMove,
  type LiveState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Header columns: venue/format on the left, hype/streak and T- on the right. */
export function liveHeaderColumns(width: number) {
  return splitHudColumns(width);
}

export interface LiveLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  stage: Rect;
  side: Rect;
  cue: Rect;
  footer: Rect;
  actions: Rect[];
  speedButton: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeLiveLayout(width: number, height: number): LiveLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.018, 9, 28);
  const gap = clamp(w * 0.012, 7, 16);
  const headerH = clamp(h * 0.105, 48, 104);
  const footerH = clamp(h * 0.115, 52, 100);
  const cueH = clamp(h * 0.17, 60, 136);
  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const cue: Rect = { x: margin, y: footer.y - cueH - gap, w: w - margin * 2, h: cueH };
  const bodyTop = header.y + header.h + gap;
  const bodyH = Math.max(70, cue.y - bodyTop - gap);
  const stageW = w < 760 ? w * 0.55 : w * 0.62;
  const stage: Rect = { x: margin, y: bodyTop, w: stageW, h: bodyH };
  const side: Rect = { x: stage.x + stage.w + gap, y: bodyTop, w: w - margin - (stage.x + stage.w + gap), h: bodyH };

  const actionGap = gap * 0.7;
  const speedW = clamp(w * 0.075, 44, 84);
  const actionArea = footer.w - speedW - actionGap;
  const actionW = Math.max(30, (actionArea - actionGap * 5) / 4);
  const actions: Rect[] = [];
  for (let index = 0; index < 4; index++) {
    actions.push({
      x: footer.x + actionGap + index * (actionW + actionGap),
      y: footer.y + 6,
      w: actionW,
      h: footer.h - 24,
    });
  }
  const speedButton: Rect = {
    x: footer.x + actionArea + actionGap * 0.35,
    y: footer.y + 6,
    w: speedW,
    h: footer.h - 24,
  };

  return {
    width: w,
    height: h,
    margin,
    header,
    stage,
    side,
    cue,
    footer,
    actions,
    speedButton,
    fonts: {
      tiny: clamp(h * 0.0135, 7, 11),
      small: clamp(h * 0.017, 8, 13),
      body: clamp(h * 0.021, 10, 16),
      heading: clamp(h * 0.027, 13, 23),
      title: clamp(h * 0.038, 17, 34),
    },
  };
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function pct(value: number): string {
  return `${Math.round(clamp(value, 0, 100))}%`;
}

export class LivePerformanceGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: LiveSkin;
  private readonly state: LiveState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly startedAt: number;
  private layout: LiveLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 2200;
  private readonly flash = createFlash();

  constructor(
    host: HTMLElement,
    input: MinigameInput,
    callbacks: MinigameSessionCallbacks,
    private readonly moduleId: 'live_performance' | 'live_arena' = 'live_performance',
  ) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveLiveSkin(input);
    this.state = createLiveState(input, this.skin, callbacks.rng);
    this.startedAt = performance.now();

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = this.moduleId;
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.moduleId === 'live_arena' ? 'live arena' : 'live performance'}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeLiveLayout(measured.width, measured.height);
    this.applyCanvasSize();
    if (!this.ctx) this.showFailure();
  }

  start(): void {
    if (this.destroyed) return;
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.lastFrame = performance.now();
  }

  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const measured =
      width !== undefined && height !== undefined && width > 0 && height > 0
        ? { width: Math.round(width), height: Math.round(height) }
        : this.measure();
    if (measured.width === this.size.width && measured.height === this.size.height) return;
    this.size = measured;
    this.layout = computeLiveLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarizeLive(this.state);
    return { score: summary.score, metrics: summary.metrics, status: this.state.status };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** Enter / ← safe · X / → showstopper · ↑ big swing · B / ↓ recover · Tab speed · P pause. */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (action === 'confirm') this.paused = false;
      return;
    }
    if (this.state.finished) return;
    switch (action) {
      case 'confirm':
      case 'left':
        this.perform('safe');
        break;
      case 'alt':
      case 'right':
        this.perform('showstopper');
        break;
      case 'up':
        this.perform('gamble');
        break;
      case 'back':
      case 'down':
        this.perform('recover');
        break;
      case 'tab_prev':
      case 'tab_next':
        this.performSpeed();
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down' || this.paused || this.state.finished) return;
    if (this.state.config.speedEnabled && inside(this.layout.speedButton, pointer.x, pointer.y)) {
      this.performSpeed();
      return;
    }
    const moves = availableLiveMoves();
    for (let index = 0; index < moves.length; index++) {
      if (inside(this.layout.actions[index]!, pointer.x, pointer.y)) {
        this.perform(moves[index]!);
        return;
      }
    }
  }

  private perform(move: LiveMove): void {
    executeLiveMove(this.state, move, this.callbacks.rng);
    triggerFlash(
      this.flash,
      this.state.lastOutcome === 'bad' ? 'bad' : this.state.lastOutcome === 'good' ? 'good' : 'neutral',
    );
    this.flashLife = 1900;
  }

  private performSpeed(): void {
    if (this.state.config.speedEnabled) toggleLiveSpeed(this.state);
    this.flashLife = 1500;
  }

  private measure(): { width: number; height: number } {
    const width = this.host.clientWidth || this.host.getBoundingClientRect?.().width || 960;
    const height = this.host.clientHeight || this.host.getBoundingClientRect?.().height || 540;
    return { width: Math.max(360, Math.round(width)), height: Math.max(280, Math.round(height)) };
  }

  private applyCanvasSize(): void {
    const dpr = clamp(globalThis.devicePixelRatio || 1, 1, 3);
    this.canvas.width = Math.max(1, Math.round(this.size.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.size.height * dpr));
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private readonly tick = (now: number): void => {
    const dt = clamp(now - this.lastFrame, 0, 250);
    this.lastFrame = now;
    if (!this.paused && !this.state.finished) {
      let remaining = dt;
      while (remaining > 0 && !this.state.finished) {
        const step = Math.min(MAX_LIVE_STEP_MS, remaining);
        tickLive(this.state, step, this.callbacks.rng);
        remaining -= step;
      }
      this.flashLife = Math.max(0, this.flashLife - dt);
      tickFlash(this.flash, dt);
      this.callbacks.onProgress?.(clamp01(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000)));
      if (this.state.finished) this.finish();
    }
    this.draw();
    if (!this.destroyed) this.raf = requestAnimationFrame(this.tick);
  };

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(buildLiveResult(this.state, this.input, performance.now() - this.startedAt, false));
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Live Performance: this display could not give the canvas a 2D context.';
    message.style.color = this.skin.palette.text;
    message.style.background = this.skin.palette.panel;
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }

  /* ---------------------------------------------------------------- drawing */

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { width: w, height: h } = this.size;
    const p = this.skin.palette;
    ctx.save();
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);
    this.drawHeader(ctx);
    this.drawStage(ctx);
    this.drawSide(ctx);
    this.drawCue(ctx);
    this.drawFooter(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(5,4,7,0.72)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, this.state.reason === 'walkout' ? 'WALKOUT' : 'FINALE', w / 2, h * 0.44, {
        font: `900 ${this.layout.fonts.title}px "Courier New", monospace`,
        color: p.accentSoft,
        align: 'center',
      });
      this.text(ctx, this.state.reason === 'walkout' ? this.skin.lossLabel : this.skin.winLabel, w / 2, h * 0.54, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: this.state.reason === 'walkout' ? p.bad : p.good,
        align: 'center',
      });
      this.text(ctx, `HYPE ${pct(this.state.hype)} · SCORE ${pct(liveScore(this.state) * 100)}`, w / 2, h * 0.61, {
        font: `700 ${this.layout.fonts.small}px "Courier New", monospace`,
        color: p.dim,
        align: 'center',
      });
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(5,4,7,0.62)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2, {
        font: `900 ${this.layout.fonts.title}px "Courier New", monospace`,
        color: p.text,
        align: 'center',
      });
    }
    ctx.restore();
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, fonts } = this.layout;
    const remaining = Math.max(0, this.state.config.sessionSeconds - this.state.elapsedMs / 1000);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 8);
    ctx.fill();
    const cols = liveHeaderColumns(header.w);
    this.text(ctx, this.skin.venue, header.x + 11, header.y + fonts.small + 4, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, `${this.skin.formatLabel} · ${this.skin.role.toUpperCase()}`, header.x + 11, header.y + fonts.heading + 7, {
      font: `800 ${fonts.heading}px Georgia, serif`,
      color: p.text,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, cols.compact
      ? `${pct(this.state.hype)} · ×${this.state.risk.streak}`
      : `HYPE ${pct(this.state.hype)} · ${liveRiskLabel(this.state)}`, header.x + header.w - 11, header.y + fonts.small + 4, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
      maxWidth: cols.rightLimit,
    });
    this.text(ctx, `T-${Math.ceil(remaining)}s`, header.x + header.w - 11, header.y + fonts.heading + 7, {
      font: `800 ${fonts.heading}px "Courier New", monospace`,
      color: remaining < 10 ? p.warn : p.accentSoft,
      align: 'right',
      maxWidth: cols.rightLimit,
    });
  }

  private drawStage(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { stage, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, stage.x, stage.y, stage.w, stage.h, 8);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.rect(stage.x + 1, stage.y + 1, stage.w - 2, stage.h - 2);
    ctx.clip();

    if (this.skin.id === 'championship_match') {
      ctx.save();
      ctx.translate(stage.x, stage.y);
      renderSportsPitch(ctx, {
        width: stage.w,
        height: stage.h,
        homeLabel: 'YOUR SIDE',
        awayLabel: 'OPPOSITION',
        homeScore: this.state.stats.showstopperHits + this.state.stats.safe,
        awayScore: this.state.stats.showstopperMisses + this.state.stats.missed,
        minute: (this.state.elapsedMs / Math.max(1, this.state.config.sessionSeconds * 1000)) * 90,
        momentum: this.state.momentum,
        sport: 'football',
      });
      ctx.restore();
      ctx.restore();
      return;
    }

    ctx.fillStyle = p.stage;
    ctx.fillRect(stage.x, stage.y, stage.w, stage.h);
    this.drawBeams(ctx, stage);
    this.drawCrowd(ctx, stage);
    if (this.skin.id === 'film_set') this.drawFilmSet(ctx, stage);
    else if (this.skin.id === 'live_broadcast') this.drawDesk(ctx, stage);
    else if (this.skin.id === 'election_debate') this.drawPodium(ctx, stage);
    else this.drawConcertStage(ctx, stage);

    this.text(ctx, this.skin.stageLabel, stage.x + 12, stage.y + fonts.small + 6, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accentSoft,
      maxWidth: stage.w * 0.6,
    });
    this.text(ctx, `CROWD · ${crowdLabel(this.state.hype)}`, stage.x + stage.w - 12, stage.y + stage.h - 10, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: crowdTier(this.state.hype) === 'hostile' ? p.bad : crowdTier(this.state.hype) === 'cold' ? p.dim : p.accentSoft,
      align: 'right',
      maxWidth: stage.w * 0.45,
    });
    if (this.skin.id === 'live_broadcast') {
      this.text(ctx, '● ON AIR', stage.x + stage.w - 12, stage.y + fonts.small + 6, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: p.bad,
        align: 'right',
      });
    }
    ctx.restore();
  }

  private drawBeams(ctx: CanvasRenderingContext2D, stage: Rect): void {
    const p = this.skin.palette;
    const power = 0.1 + (this.state.hype / 100) * 0.22;
    for (let index = 0; index < 5; index++) {
      const originX = stage.x + stage.w * (0.15 + index * 0.175);
      const sway = Math.sin((this.state.elapsedMs / 900 + index) * 1.1) * stage.w * 0.04;
      ctx.beginPath();
      ctx.moveTo(originX, stage.y + 2);
      ctx.lineTo(originX - stage.w * 0.13 + sway, stage.y + stage.h);
      ctx.lineTo(originX + stage.w * 0.13 + sway, stage.y + stage.h);
      ctx.closePath();
      ctx.fillStyle = this.alpha(p.stageLight, power * (index % 2 === 0 ? 0.8 : 0.5));
      ctx.fill();
    }
  }

  private drawCrowd(ctx: CanvasRenderingContext2D, stage: Rect): void {
    const p = this.skin.palette;
    // The crowd is the meter: heads bounce, swell and change colour with the room's mood.
    const tier = crowdTier(this.state.hype);
    const energy = tier === 'ecstatic' ? 1 : tier === 'hot' ? 0.8 : tier === 'warm' ? 0.55 : tier === 'cold' ? 0.3 : 0.15;
    const warmth = tier === 'hostile' ? p.bad : tier === 'cold' ? p.dim : p.accentSoft;
    const crowdY = stage.y + stage.h * 0.83;
    const count = Math.max(9, Math.floor(stage.w / 34));
    for (let index = 0; index < count; index++) {
      const x = stage.x + (index + 0.5) * (stage.w / count);
      const bounce = Math.sin(this.state.elapsedMs / 260 + index * 1.7) * (1 + energy * 6);
      const headY = crowdY + bounce;
      ctx.beginPath();
      ctx.arc(x, headY, Math.max(3, stage.w * 0.012) * (0.85 + energy * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = this.alpha(warmth, 0.28 + energy * 0.42);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 7, headY + 11);
      ctx.lineTo(x, headY + 4);
      ctx.lineTo(x + 7, headY + 11);
      ctx.strokeStyle = this.alpha(tier === 'hostile' ? p.bad : p.accent, 0.18 + energy * 0.4);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  }

  private drawPodium(ctx: CanvasRenderingContext2D, stage: Rect): void {
    const p = this.skin.palette;
    const floorY = stage.y + stage.h * 0.8;
    ctx.fillStyle = p.bgDeep;
    ctx.fillRect(stage.x, floorY, stage.w, stage.h - (floorY - stage.y));

    const podium = (x: number, width: number, height: number, fill: string) => {
      ctx.fillStyle = fill;
      this.roundRect(ctx, x - width / 2, floorY - height, width, height, 3);
      ctx.fill();
    };
    podium(stage.x + stage.w * 0.36, stage.w * 0.16, stage.h * 0.2, p.stageLight);
    podium(stage.x + stage.w * 0.64, stage.w * 0.16, stage.h * 0.2, p.panelAlt);

    const head = (x: number, y: number, colour: string) => {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(7, stage.w * 0.024), 0, Math.PI * 2);
      ctx.fillStyle = colour;
      ctx.fill();
    };
    const youX = stage.x + stage.w * 0.36;
    const rivalX = stage.x + stage.w * 0.64;
    head(youX, floorY - stage.h * 0.25, p.accentSoft);
    head(rivalX, floorY - stage.h * 0.25, p.dim);
    ctx.fillStyle = this.alpha(p.accentSoft, 0.4);
    ctx.fillRect(youX - 2, floorY - stage.h * 0.21, 4, stage.h * 0.14);
    ctx.fillStyle = this.alpha(p.dim, 0.3);
    ctx.fillRect(rivalX - 2, floorY - stage.h * 0.21, 4, stage.h * 0.14);

    const micX = stage.x + stage.w * 0.5;
    ctx.fillStyle = p.panelAlt;
    this.roundRect(ctx, micX - stage.w * 0.02, floorY - stage.h * 0.16, stage.w * 0.04, stage.h * 0.1, 3);
    ctx.fill();
    ctx.fillStyle = p.bgDeep;
    ctx.beginPath();
    ctx.arc(micX, floorY - stage.h * 0.2, Math.max(2, stage.w * 0.005), 0, Math.PI * 2);
    ctx.fill();

    this.text(ctx, 'YOUR PODIUM', youX, floorY - stage.h * 0.02, {
      font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: p.accentSoft,
      align: 'center',
    });
    this.text(ctx, 'OPPOSITION', rivalX, floorY - stage.h * 0.02, {
      font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'center',
    });
  }

  private drawConcertStage(ctx: CanvasRenderingContext2D, stage: Rect): void {
    const p = this.skin.palette;
    const floorY = stage.y + stage.h * 0.8;
    ctx.fillStyle = p.bgDeep;
    ctx.fillRect(stage.x, floorY, stage.w, stage.h - (floorY - stage.y));
    const singerX = stage.x + stage.w * 0.5;
    const singerY = floorY - stage.h * 0.17;
    ctx.beginPath();
    ctx.arc(singerX, singerY, Math.max(9, stage.w * 0.032), 0, Math.PI * 2);
    ctx.fillStyle = p.accentSoft;
    ctx.fill();
    ctx.fillRect(singerX - 2, singerY + 8, 4, stage.h * 0.12);
    ctx.beginPath();
    ctx.moveTo(singerX - stage.w * 0.16, floorY + 2);
    ctx.lineTo(singerX, singerY + 8);
    ctx.lineTo(singerX + stage.w * 0.16, floorY + 2);
    ctx.closePath();
    ctx.fillStyle = this.alpha(p.accent, 0.35);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.fillRect(singerX + stage.w * 0.035, singerY - 2, 3, stage.h * 0.1);
    this.text(ctx, 'SET LIST 01 — 06', stage.x + 12, stage.y + stage.h - 12, {
      font: `700 ${this.layout.fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
    });
  }

  private drawFilmSet(ctx: CanvasRenderingContext2D, stage: Rect): void {
    const p = this.skin.palette;
    const floorY = stage.y + stage.h * 0.8;
    ctx.fillStyle = p.bgDeep;
    ctx.fillRect(stage.x, floorY, stage.w, stage.h - (floorY - stage.y));
    const cx = stage.x + stage.w * 0.42;
    const cy = floorY - stage.h * 0.17;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(8, stage.w * 0.027), 0, Math.PI * 2);
    ctx.fillStyle = p.accentSoft;
    ctx.fill();
    ctx.fillRect(cx - 2, cy + 6, 4, stage.h * 0.12);
    const camX = stage.x + stage.w * 0.74;
    ctx.fillStyle = p.stageLight;
    this.roundRect(ctx, camX - stage.w * 0.08, cy - 6, stage.w * 0.14, stage.h * 0.11, 4);
    ctx.fill();
    ctx.fillStyle = p.bgDeep;
    ctx.beginPath();
    ctx.arc(camX - stage.w * 0.03, cy + 2, Math.max(3, stage.w * 0.009), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(camX - 2, cy + stage.h * 0.05, 4, stage.h * 0.09);
    ctx.fillStyle = p.panelAlt;
    ctx.fillRect(stage.x + stage.w * 0.1, stage.y + stage.h * 0.32, stage.w * 0.16, stage.h * 0.24);
    this.text(ctx, 'TAKE 14', stage.x + stage.w * 0.11, stage.y + stage.h * 0.39, {
      font: `800 ${this.layout.fonts.small}px "Courier New", monospace`,
      color: p.accent,
    });
    this.text(ctx, 'CAM A', camX + stage.w * 0.07, cy + stage.h * 0.09, {
      font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });
  }

  private drawDesk(ctx: CanvasRenderingContext2D, stage: Rect): void {
    const p = this.skin.palette;
    const deskY = stage.y + stage.h * 0.68;
    ctx.fillStyle = p.bgDeep;
    ctx.fillRect(stage.x, deskY, stage.w, stage.h - (deskY - stage.y));
    ctx.fillStyle = p.stageLight;
    this.roundRect(ctx, stage.x + stage.w * 0.18, deskY - stage.h * 0.1, stage.w * 0.64, stage.h * 0.14, 5);
    ctx.fill();
    const hostX = stage.x + stage.w * 0.38;
    const hostY = deskY - stage.h * 0.24;
    ctx.beginPath();
    ctx.arc(hostX, hostY, Math.max(9, stage.w * 0.03), 0, Math.PI * 2);
    ctx.fillStyle = p.accentSoft;
    ctx.fill();
    ctx.fillRect(hostX - 2, hostY + 7, 4, stage.h * 0.16);
    ctx.fillStyle = p.panelAlt;
    this.roundRect(ctx, hostX + stage.w * 0.08, hostY - 4, stage.w * 0.02, stage.h * 0.12, 3);
    ctx.fill();
    this.text(ctx, 'CHANNEL 7', stage.x + stage.w * 0.2, deskY - stage.h * 0.02, {
      font: `800 ${this.layout.fonts.tiny}px "Courier New", monospace`,
      color: p.bgDeep,
    });
    this.text(ctx, 'LIVE', stage.x + stage.w * 0.72, deskY - stage.h * 0.02, {
      font: `800 ${this.layout.fonts.tiny}px "Courier New", monospace`,
      color: p.bgDeep,
      align: 'right',
    });
  }

  private drawSide(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { side, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, side.x, side.y, side.w, side.h, 8);
    ctx.fill();
    this.text(ctx, this.state.skin.id === 'election_debate' ? 'THE ROOM' : 'ROOM METERS', side.x + 11, side.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });
    this.text(ctx, liveTagLine(this.state), side.x + 11, side.y + fonts.heading + fonts.tiny + 8, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accent,
      maxWidth: side.w - 22,
    });
    const barW = side.w - 22;
    let y = side.y + fonts.heading + fonts.body + fonts.tiny + 16;
    this.bar(ctx, 'HYPE', this.state.hype, 100, side.x + 11, y, barW, p.accent, p);
    y += fonts.body + 20;
    this.bar(ctx, 'COMPOSURE', this.state.composure, 100, side.x + 11, y, barW, p.good, p);
    y += fonts.body + 20;
    this.bar(ctx, 'STAMINA', this.state.stamina, 100, side.x + 11, y, barW, p.warn, p);

    const statY = side.y + side.h - fonts.small * 2.7;
    this.text(ctx, `SAFE ${this.state.stats.safe} · RISK ${this.state.stats.showstopperHits}/${this.state.stats.showstoppers} · MISS ${this.state.stats.missed}`, side.x + 11, statY, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      maxWidth: barW,
    });
    if (this.state.skin.id === 'election_debate') {
      this.text(ctx, `VOTERS ${voterSwing(this.state)}% · BUDGET RISK ${Math.round(this.state.budgetRisk)}%`, side.x + 11, statY - fonts.small - 3, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: this.state.budgetRisk > 55 ? p.bad : p.accentSoft,
        maxWidth: barW,
      });
    }
    this.text(ctx, `CROWD ${crowdLabel(this.state.hype)} · ${liveRiskLabel(this.state)} · SCORE ${pct(liveScore(this.state) * 100)}`, side.x + 11, statY + fonts.small + 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      maxWidth: barW,
    });

    if (this.skin.id === 'live_broadcast' || this.skin.id === 'election_debate') {
      const election = this.skin.id === 'election_debate';
      const radarH = Math.max(80, side.h * (election ? 0.34 : 0.42));
      const radarY = side.y + side.h - radarH - fonts.small * 3.2;
      if (radarY > y + fonts.body * 2) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(side.x + 6, radarY, side.w - 12, radarH);
        ctx.clip();
        ctx.translate(side.x + 6, radarY);
        renderFameRadar(ctx, {
          width: side.w - 12,
          height: radarH,
          reach: this.state.hype,
          pressHeat: election ? this.state.context.pressHeat : 100 - this.state.composure,
          brandSafety: this.state.stamina,
          title: election ? 'VOTER REACH' : 'CLOUT',
        });
        ctx.restore();
      }
    }
  }

  private bar(
    ctx: CanvasRenderingContext2D,
    label: string,
    value: number,
    max: number,
    x: number,
    y: number,
    width: number,
    color: string,
    palette: LiveSkin['palette'],
  ): void {
    this.text(ctx, `${label} ${pct(value)}`, x, y, {
      font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: palette.dim,
    });
    ctx.fillStyle = palette.bgDeep;
    this.roundRect(ctx, x, y + 4, width, 7, 4);
    ctx.fill();
    ctx.fillStyle = color;
    this.roundRect(ctx, x, y + 4, width * clamp01(value / max), 7, 4);
    ctx.fill();
  }

  private drawCue(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { cue, fonts } = this.layout;
    ctx.fillStyle = p.panelAlt;
    this.roundRect(ctx, cue.x, cue.y, cue.w, cue.h, 8);
    ctx.fill();
    const active = this.state.activeCue;
    this.text(ctx, active ? 'LIVE CUE' : 'BETWEEN BEATS', cue.x + 12, cue.y + fonts.small + 5, {
      font: `800 ${fonts.tiny}px Arial, sans-serif`,
      color: active ? p.accent : p.dim,
    });
    // Rival pressure lives on the cue deck: this is the tension the next cue has to answer.
    const rival = rivalTelegraph(this.state);
    const gaugeW = Math.min(cue.w * 0.3, 210);
    const gaugeX = cue.x + cue.w - 12 - gaugeW;
    this.text(ctx, `${rivalName(this.state)} ${Math.round(rival.pressure)}%`, gaugeX + gaugeW, cue.y + fonts.small + 5, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: rival.imminent ? p.bad : p.dim,
      align: 'right',
      maxWidth: gaugeW + 4,
    });
    ctx.fillStyle = p.bgDeep;
    this.roundRect(ctx, gaugeX, cue.y + fonts.small + 9, gaugeW, 4, 2);
    ctx.fill();
    ctx.fillStyle = rival.imminent ? p.bad : p.warn;
    this.roundRect(ctx, gaugeX, cue.y + fonts.small + 9, gaugeW * (rival.pressure / 100), 4, 2);
    ctx.fill();
    if (!active) {
      this.text(ctx, 'Take a breath. The next cue is coming.', cue.x + 12, cue.y + fonts.small + fonts.body + 8, {
        font: `700 ${fonts.body}px Georgia, serif`,
        color: p.text,
      });
      this.text(ctx, `NEXT IN ${(this.state.cueTimerMs / 1000).toFixed(1)}s`, cue.x + cue.w - 12, cue.y + fonts.small + fonts.body + 8, {
        font: `800 ${fonts.body}px "Courier New", monospace`,
        color: p.dim,
        align: 'right',
      });
      return;
    }
    this.text(ctx, active.label, cue.x + 12, cue.y + fonts.small + fonts.body + 4, {
      font: `800 ${fonts.heading}px Georgia, serif`,
      color: p.text,
      maxWidth: cue.w * 0.48,
    });
    const colW = (cue.w - 36) / 2;
    this.text(ctx, `SAFE · ${active.safeLabel}`, cue.x + 12, cue.y + fonts.small + fonts.body * 2 + 10, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.good,
      maxWidth: colW,
    });
    this.text(ctx, `RISK · ${active.showstopperLabel}`, cue.x + 24 + colW, cue.y + fonts.small + fonts.body * 2 + 10, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.warn,
      maxWidth: colW,
    });
    const frac = clamp01(active.windowMs / Math.max(1, active.windowTotalMs));
    const barY = cue.y + cue.h - 17;
    const trackX = cue.x + 12;
    const trackW = cue.w - 24;
    // The perfect band sits at the right end of the window: hit the cue early for the bonus.
    ctx.fillStyle = this.alpha(p.warn, 0.16);
    this.roundRect(ctx, trackX + trackW * 0.72, barY, trackW * 0.28, 7, 4);
    ctx.fill();
    ctx.fillStyle = p.bgDeep;
    this.roundRect(ctx, trackX, barY, trackW, 7, 4);
    ctx.fill();
    ctx.fillStyle = frac >= 0.72 ? p.warn : frac > 0.35 ? p.accent : p.bad;
    this.roundRect(ctx, trackX, barY, trackW * frac, 7, 4);
    ctx.fill();
    this.text(ctx, `WINDOW ${(active.windowMs / 1000).toFixed(1)}s`, trackX, barY - 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: frac > 0.35 ? p.accentSoft : p.bad,
      maxWidth: trackW * 0.62,
    });
    if (flashActive(this.flash)) {
      this.text(ctx, timingLabel(this.state.lastTiming), trackX + trackW, barY - 4, {
        font: `800 ${fonts.tiny}px "Courier New", monospace`,
        color: this.state.lastTiming === 'perfect' ? p.warn : this.state.lastTiming === 'clean' ? p.accentSoft : p.dim,
        align: 'right',
        maxWidth: trackW * 0.3,
      });
    }
  }

  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { footer, actions, fonts } = this.layout;
    ctx.fillStyle = p.bgDeep;
    this.roundRect(ctx, footer.x, footer.y, footer.w, footer.h, 7);
    ctx.fill();
    if (flashActive(this.flash)) {
      ctx.fillStyle = this.alpha(
        this.flash.kind === 'bad' ? p.bad : this.flash.kind === 'good' ? p.good : p.warn,
        flashEnvelope(this.flash) * 0.12,
      );
      this.roundRect(ctx, footer.x, footer.y, footer.w, footer.h, 7);
      ctx.fill();
    }
    const moves = availableLiveMoves();
    const hints: Record<LiveMove, string> = { safe: 'ENTER', showstopper: 'X', gamble: '↑', recover: 'B' };
    moves.forEach((move, index) => {
      const rect = actions[index];
      if (!rect) return;
      const spent = move === 'gamble' && this.state.stamina < 25;
      const disabled = (move !== 'recover' && !this.state.activeCue) || spent;
      ctx.fillStyle = disabled ? p.panel : move === 'showstopper' ? p.panelAlt : p.panel;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 5);
      ctx.fill();
      if (move === 'showstopper' && !disabled) {
        ctx.strokeStyle = this.alpha(p.warn, 0.7);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (move === 'gamble' && !disabled) {
        const glow = 0.4 + streakGlow(this.state.risk.streak, this.state.elapsedMs) * 0.6;
        ctx.strokeStyle = this.alpha(this.state.risk.streak >= 4 ? p.accentSoft : p.warn, glow);
        ctx.lineWidth = this.state.risk.streak >= 4 ? 2 : 1;
        ctx.stroke();
      }
      this.text(ctx, liveMoveLabel(move), rect.x + 8, rect.y + fonts.body + 6, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: disabled
          ? p.dim
          : move === 'showstopper'
            ? p.warn
            : move === 'gamble'
              ? p.accentSoft
              : move === 'recover'
                ? p.accentSoft
                : p.text,
        maxWidth: rect.w - 16,
      });
      if (rect.h >= 40) {
        this.text(ctx, hints[move], rect.x + rect.w - 8, rect.y + rect.h - 4, {
          font: `700 ${fonts.tiny}px "Courier New", monospace`,
          color: p.dim,
          align: 'right',
        });
      }
    });
        const speed = this.layout.speedButton;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, speed.x, speed.y, speed.w, speed.h, 5);
    ctx.fill();
    this.text(ctx, this.state.config.speedEnabled ? `SPEED ${this.state.speed}×` : 'SPEED —', speed.x + speed.w / 2, speed.y + fonts.body + 6, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: this.state.config.speedEnabled ? (this.state.speed > 1 ? p.accentSoft : p.dim) : p.line,
      align: 'center',
      maxWidth: speed.w - 8,
    });
    if (speed.h >= 40) {
      this.text(ctx, 'TAB', speed.x + speed.w - 5, speed.y + speed.h - 4, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        align: 'right',
      });
    }

    this.text(ctx, this.state.status, footer.x + 9, footer.y + footer.h - 5, {
      font: `600 ${fonts.tiny}px Arial, sans-serif`,
      color: this.flashLife > 0 ? p.accentSoft : p.dim,
      maxWidth: footer.w - 18,
    });
  }

  private text(
    ctx: CanvasRenderingContext2D,
    value: string,
    x: number,
    y: number,
    options: { font: string; color: string; align?: CanvasTextAlign; maxWidth?: number },
  ): void {
    ctx.save();
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = options.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    const text = options.maxWidth ? this.truncate(ctx, value, options.maxWidth) : value;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  private truncate(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string {
    if (ctx.measureText(value).width <= maxWidth) return value;
    let text = value;
    while (text.length > 1 && ctx.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1);
    return `${text}…`;
  }

  private alpha(hex: string, value: number): string {
    const raw = hex.replace('#', '');
    const expanded = raw.length === 3 ? raw.split('').map((part) => part + part).join('') : raw;
    const number = Number.parseInt(expanded, 16);
    if (!Number.isFinite(number)) return `rgba(255,255,255,${clamp01(value)})`;
    return `rgba(${(number >> 16) & 255},${(number >> 8) & 255},${number & 255},${clamp01(value)})`;
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
    const r = Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
}

export type { LiveSkin, LiveMove, LiveState };
