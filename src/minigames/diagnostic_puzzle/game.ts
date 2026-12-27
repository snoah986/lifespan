/**
 * Diagnostic Puzzle — canvas presentation.
 *
 * A bed or a workbench, a tool in your hand, and signs that only make sense once you have
 * looked properly. Input arrives only through handleAction / handlePointer.
 */
import type { MinigameAction, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import {
  advanceDiagnostic,
  ask,
  buildResult,
  computeScore,
  createDiagnosticConfig,
  createDiagnosticState,
  diagnosticMode,
  examineSign,
  currentSymptoms,
  metricsFrom,
  summarize,
  toolNames,
  warnings,
  desiredMovement,
  type DiagnosticState,
} from './logic';
import { resolveDiagnosticSkin, type DiagnosticSkin } from './skins';
import { SoundBoard, drawPerson } from '../kit';

interface Rect { x: number; y: number; w: number; h: number; }

interface Layout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  stage: Rect;
  side: Rect;
  footer: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}
function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

/** The next useful spot only pulses for a player who has been on one case this long. */
const HINT_AFTER_MS = 12_000;

export class DiagnosticPuzzleGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: DiagnosticSkin;
  private readonly mode: 'doctor' | 'mechanic';
  private readonly state: DiagnosticState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly sound = new SoundBoard({ headless: false });
  private layout: Layout;
  private size: { width: number; height: number };

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private flash: { text: string; color: string; life: number } | null = null;
  private shake = 0;
  private heldConfirm = false;
  private pointerHeld = false;
  private sceneMs = 0;
  private actionPulseMs = 0;
  private leftHeld = false;
  private rightHeld = false;
  private upHeld = false;
  private downHeld = false;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveDiagnosticSkin(input);
    this.mode = diagnosticMode(this.skin);
    this.state = createDiagnosticState(createDiagnosticConfig(input), this.skin, callbacks.rng);
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'diagnostic_puzzle';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: examine and fix the fault`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = this.computeLayout(measured.width, measured.height);
    this.applyCanvasSize();
    if (!this.ctx) this.showFailure();
  }

  start(): void {
    if (this.destroyed) return;
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; this.lastFrame = performance.now(); }

  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const measured = width !== undefined && height !== undefined && width > 0 && height > 0
      ? { width: Math.round(width), height: Math.round(height) }
      : this.measure();
    if (measured.width === this.size.width && measured.height === this.size.height) return;
    this.size = measured;
    this.layout = this.computeLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause' && pressed) {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (pressed && (action === 'confirm' || action === 'back')) this.paused = false;
      return;
    }
    if (this.state.finished || !pressed) {
      if (action === 'confirm' && !pressed) this.heldConfirm = false;
      if (action === 'left' && !pressed) this.leftHeld = false;
      if (action === 'right' && !pressed) this.rightHeld = false;
      if (action === 'up' && !pressed) this.upHeld = false;
      if (action === 'down' && !pressed) this.downHeld = false;
      this.updateVelocity();
      return;
    }

    this.actionPulseMs = 520;

    switch (action) {
      case 'left':
        this.leftHeld = pressed;
        break;
      case 'right':
        this.rightHeld = pressed;
        break;
      case 'up':
        this.upHeld = pressed;
        break;
      case 'down':
        this.downHeld = pressed;
        break;
      case 'tab_prev':
        this.state.tool = (this.state.tool + toolNames(this.skin).length - 1) % toolNames(this.skin).length;
        break;
      case 'tab_next':
        this.state.tool = (this.state.tool + 1) % toolNames(this.skin).length;
        break;
      case 'confirm':
        this.heldConfirm = true;
        this.tryExamine();
        break;
      case 'alt':
        this.tryAsk();
        break;
      default:
        break;
    }
    this.updateVelocity();
    this.draw();
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.state.finished) return;
    const stage = this.layout.stage;
    const nx = clamp((pointer.x - stage.x) / Math.max(1, stage.w), 0.02, 0.98);
    const ny = clamp((pointer.y - stage.y) / Math.max(1, stage.h), 0.02, 0.98);
    this.state.toolX = nx;
    this.state.toolY = ny;
    this.state.toolVX = 0;
    this.state.toolVY = 0;
    if (pointer.kind === 'down') {
      this.pointerHeld = true;
      this.actionPulseMs = 520;
      this.tryExamine();
    } else if (pointer.kind === 'up') {
      this.pointerHeld = false;
    }
  }

  debugSnapshot(): { score: number; metrics: Record<string, number> } {
    const summary = summarize(this.state);
    return {
      score: computeScore(summary),
      metrics: metricsFrom(summary),
      warnings: warnings(this.state),
      desired: desiredMovement(this.state),
    } as ReturnType<NonNullable<MinigameHandle['debugSnapshot']>>;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  private updateVelocity(): void {
    this.state.toolVX = (this.rightHeld ? 1 : 0) - (this.leftHeld ? 1 : 0);
    this.state.toolVY = (this.downHeld ? 1 : 0) - (this.upHeld ? 1 : 0);
  }

  private tryExamine(): void {
    const cs = this.state.currentCase;
    const nearest = cs.signs
      .map((sign) => ({ sign, d: Math.hypot(this.state.toolX - sign.x, this.state.toolY - sign.y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (!nearest || nearest.d > 0.13) return;
    const outcome = examineSign(this.state, nearest.sign.id, false);
    if (outcome.kind === 'tested') {
      this.sound.play('tick', { volume: 0.35, pitch: nearest.sign.result ? 1.1 : 0.85 });
      this.flash = { text: outcome.message, color: this.skin.palette.accentSoft, life: 1100 };
    } else if (outcome.kind === 'idle' && outcome.message.includes('Wrong tool')) {
      this.flash = { text: outcome.message, color: this.skin.palette.warn, life: 900 };
    }
    if (this.state.finished) this.finish();
  }

  private tryAsk(): void {
    const outcome = ask(this.state);
    this.flash = { text: outcome.message, color: this.skin.palette.accentSoft, life: 1500 };
    if (outcome.kind === 'asked') this.sound.play('pop', { volume: 0.3, pitch: 1.2 });
    if (this.state.finished) this.finish();
  }

  private readonly tick = (now: number): void => {
    if (this.destroyed) return;
    const dt = clamp(now - this.lastFrame, 0, 250);
    this.lastFrame = now;
    if (!this.paused) {
      this.sceneMs += dt;
      this.actionPulseMs = Math.max(0, this.actionPulseMs - dt);
    }
    if (!this.paused && !this.state.finished) {
      advanceDiagnostic(this.state, dt, this.heldConfirm || this.pointerHeld);
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1));
      if (this.state.finished) this.finish();
    }
    if (this.flash) {
      this.flash.life -= dt;
      if (this.flash.life <= 0) this.flash = null;
    }
    this.shake = Math.max(0, this.shake - dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    if (!this.state.currentCase.fixed) {
      this.state.missed += 1;
      this.state.stats.casesWrong += 1;
      this.state.stats.missed = this.state.missed;
    }
    const summary = summarize(this.state);
    const result = buildResult(this.input, summary, this.skin, {
      autoResolved: false,
      durationMs: this.state.elapsedMs,
      score: computeScore(summary),
    });
    this.callbacks.onFinish(result);
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Diagnostic Puzzle: this display could not give the canvas a 2D context.';
    message.style.color = this.skin.palette.text;
    message.style.background = this.skin.palette.panel;
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || 1280;
    const height = Math.round(rect.height) || this.host.clientHeight || 720;
    return { width: Math.max(360, width), height: Math.max(320, height) };
  }

  private applyCanvasSize(): void {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(this.size.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.size.height * dpr));
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private computeLayout(width: number, height: number): Layout {
    const w = Math.max(360, Number.isFinite(width) ? width : 1280);
    const h = Math.max(320, Number.isFinite(height) ? height : 720);
    const margin = clamp(w * 0.02, 8, 24);
    const headerH = clamp(h * 0.1, 42, 86);
    const footerH = clamp(h * 0.09, 34, 72);
    const sideW = clamp(w * 0.28, 180, 360);
    const header: Rect = { x: margin, y: margin * 0.6, w: w - margin * 2, h: headerH };
    const footer: Rect = { x: margin, y: h - footerH - margin * 0.4, w: w - margin * 2, h: footerH };
    const stage: Rect = { x: margin, y: header.y + header.h + margin * 0.5, w: w - sideW - margin * 2.2, h: Math.max(120, footer.y - header.y - header.h - margin) };
    const side: Rect = { x: stage.x + stage.w + margin * 1.2, y: stage.y, w: sideW, h: stage.h };
    const fonts = {
      tiny: clamp(h * 0.019, 10, 18),
      small: clamp(h * 0.024, 12, 24),
      body: clamp(h * 0.022, 12, 18),
      heading: clamp(h * 0.03, 16, 24),
      title: clamp(h * 0.038, 20, 30),
    };
    return { width: w, height: h, margin, header, stage, side, footer, fonts };
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { width: w, height: h } = this.layout;
    const p = this.skin.palette;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, p.bg);
    bg.addColorStop(1, p.bgDeep);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    this.drawHeader(ctx);
    this.drawStage(ctx);
    this.drawSide(ctx);
    this.drawFooter(ctx);

    if (this.flash) {
      ctx.fillStyle = this.flash.color;
      ctx.globalAlpha = Math.min(1, this.flash.life / 400);
      ctx.font = `700 ${this.layout.fonts.body}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.flash.text, w / 2, this.layout.header.y + this.layout.header.h + 18, w - 40);
      ctx.globalAlpha = 1;
    }

    if (this.paused && !this.state.finished) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = p.panel;
      const bw = clamp(w * 0.34, 260, 520);
      const bh = clamp(h * 0.16, 90, 150);
      const bx = w / 2 - bw / 2;
      const by = h / 2 - bh / 2;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
      ctx.fillStyle = p.text;
      ctx.font = `800 ${this.layout.fonts.heading}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PAUSED', w / 2, by + bh * 0.42);
      ctx.font = `${this.layout.fonts.body}px Arial, sans-serif`;
      ctx.fillStyle = p.dim;
      ctx.fillText('Enter or Escape resumes', w / 2, by + bh * 0.72);
    }

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.fillRect(0, 0, w, h);
      const summary = summarize(this.state);
      const score = computeScore(summary);
      const bw = clamp(w * 0.46, 300, 760);
      const bh = clamp(h * 0.24, 130, 230);
      const bx = w / 2 - bw / 2;
      const by = h / 2 - bh / 2;
      ctx.fillStyle = p.panel;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
      ctx.fillStyle = p.text;
      ctx.font = `800 ${this.layout.fonts.heading}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SESSION COMPLETE', w / 2, by + bh * 0.3);
      ctx.font = `700 ${this.layout.fonts.body}px Arial, sans-serif`;
      ctx.fillStyle = p.accentSoft;
      ctx.fillText(`${Math.round(score * 100)}%  solved ${summary.stats.solved}  missed ${summary.stats.missed}`, w / 2, by + bh * 0.56);
      ctx.font = `${this.layout.fonts.small}px Arial, sans-serif`;
      ctx.fillStyle = p.dim;
      ctx.fillText(`hands ${Math.round((summary.stats.handsOn / Math.max(1, this.state.config.expectedCases * 5)) * 100)}%  bedside ${Math.round((summary.stats.bedside / Math.max(1, summary.stats.solved + summary.stats.missed)) * 100)}%`, w / 2, by + bh * 0.78);
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 8);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.font = `800 ${fonts.small}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(this.skin.venue, header.x + 12, header.y + 8);
    ctx.fillStyle = p.dim;
    ctx.font = `${fonts.small}px Arial, sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(`T-${Math.ceil(Math.max(0, this.state.config.sessionSeconds - this.state.elapsedMs / 1000))}s`, header.x + header.w - 12, header.y + 8);
    ctx.fillText(`Case ${this.state.caseIndex}`, header.x + header.w - 12, header.y + fonts.small + 12);
  }

  private drawStage(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { stage } = this.layout;
    ctx.fillStyle = p.cardAlt;
    ctx.fillRect(stage.x, stage.y, stage.w, stage.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(stage.x + 0.5, stage.y + 0.5, stage.w - 1, stage.h - 1);

    if (this.mode === 'doctor') {
      const bedX = stage.x + stage.w * 0.18;
      const bedY = stage.y + stage.h * 0.62;
      const bedW = stage.w * 0.62;
      const bedH = stage.h * 0.18;
      ctx.fillStyle = p.card;
      ctx.fillRect(bedX, bedY, bedW, bedH);
      ctx.fillStyle = p.line;
      ctx.fillRect(bedX + 8, bedY + bedH, 10, stage.h * 0.18);
      ctx.fillRect(bedX + bedW - 18, bedY + bedH, 10, stage.h * 0.18);
      const personX = stage.x + stage.w * 0.48;
      const personY = bedY + 4;
      drawPerson(ctx, { x: personX, y: personY, scale: Math.max(70, stage.h * 0.42), pose: 'sit', lookSeed: this.input.year + this.state.currentCase.causeIndex, year: this.input.year, age: 0.45 });
      this.drawPulse(ctx, personX, personY + stage.h * 0.23, stage.w * 0.1);
      ctx.fillStyle = p.dim;
      ctx.font = `${this.layout.fonts.small}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(this.state.currentCase.waiting ? 'Another patient waiting' : '', stage.x + stage.w * 0.5, stage.y + 10);
    } else {
      const bx = stage.x + stage.w * 0.18;
      const by = stage.y + stage.h * 0.24;
      const bw = stage.w * 0.62;
      const bh = stage.h * 0.5;
      ctx.fillStyle = p.card;
      this.roundRect(ctx, bx, by, bw, bh, 10);
      ctx.fill();
      ctx.fillStyle = p.bgDeep;
      ctx.fillRect(bx + bw * 0.08, by + bh * 0.12, bw * 0.84, bh * 0.72);
      ctx.fillStyle = p.line;
      for (let i = 0; i < 5; i++) {
        ctx.fillRect(bx + bw * (0.14 + i * 0.16), by + bh * 0.86, bw * 0.08, bh * 0.08);
      }
      this.drawPulse(ctx, bx + bw * 0.5, by + bh * 0.74, stage.w * 0.16);
      ctx.fillStyle = p.dim;
      ctx.font = `${this.layout.fonts.small}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(this.state.currentCase.waiting ? 'Two jobs waiting' : '', stage.x + stage.w * 0.5, stage.y + 10);
    }

    const cs = this.state.currentCase;
    for (const sign of cs.signs) {
      const sx = stage.x + sign.x * stage.w;
      const sy = stage.y + sign.y * stage.h;
      const sr = Math.max(8, sign.r * Math.min(stage.w, stage.h));
      const visible = sign.kind !== 'hidden' || sign.discovered || sign.examined || Math.hypot(this.state.toolX - sign.x, this.state.toolY - sign.y) <= 0.12;
      if (!visible) continue;
      const next = warnings(this.state)[0];
      if (this.state.elapsedMs - cs.startedMs > HINT_AFTER_MS && typeof next?.id === 'string' && next.id.startsWith(`case-${this.state.caseIndex}-${this.state.currentCase.candidates.length <= 1 ? 'fix' : 'test'}-sign-${sign.id}-try-`)) {
        const pulse = 4 + (Math.sin(this.sceneMs / 150) + 1) * 3;
        ctx.beginPath();
        ctx.arc(sx, sy, sr + pulse, 0, Math.PI * 2);
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fillStyle = sign.examined ? (sign.result ? p.warn : p.good) : p.accentSoft;
      ctx.globalAlpha = sign.examined ? 0.95 : 0.72;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = sign.id === cs.fixSignId && cs.candidates.length <= 1 ? p.accent : p.line;
      ctx.lineWidth = sign.id === cs.fixSignId && cs.candidates.length <= 1 ? 3 : 1.5;
      ctx.stroke();
      if (sign.kind === 'hidden' && !sign.examined) {
        ctx.strokeStyle = p.dim;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, sr + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = p.ink;
      ctx.font = `700 ${Math.max(9, this.layout.fonts.tiny)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sign.label, sx, sy);
      if (sign.examined) {
        ctx.fillStyle = p.text;
        ctx.font = `700 ${this.layout.fonts.tiny}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const reading = sign.result ? this.skin.tests[sign.testIndex]?.positive : this.skin.tests[sign.testIndex]?.negative;
        ctx.fillText(reading ?? '', sx, sy + sr + 3, sr * 2.6);
      }
    }

    const toolX = stage.x + this.state.toolX * stage.w;
    const toolY = stage.y + this.state.toolY * stage.h;
    if (this.actionPulseMs > 0) {
      const spread = 16 + (520 - this.actionPulseMs) * 0.055;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(toolX + Math.cos(angle) * spread, toolY + Math.sin(angle) * spread, 3 + (i % 2), 0, Math.PI * 2);
        ctx.fillStyle = p.accentSoft;
        ctx.fill();
      }
    }
    ctx.beginPath();
    ctx.arc(toolX, toolY, 13, 0, Math.PI * 2);
    ctx.fillStyle = p.accent;
    ctx.fill();
    ctx.strokeStyle = p.text;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = p.ink;
    ctx.font = `800 ${this.layout.fonts.small}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tools = toolNames(this.skin);
    ctx.fillText((tools[this.state.tool]?.[0] ?? 'T').toUpperCase(), toolX, toolY);

    if (cs.candidates.length <= 1 && !cs.fixed) {
      const fixSign = cs.signs[cs.fixSignId];
      if (fixSign) {
        const fx = stage.x + fixSign.x * stage.w;
        const fy = stage.y + fixSign.y * stage.h;
        const fr = Math.max(10, fixSign.r * Math.min(stage.w, stage.h));
        ctx.strokeStyle = p.good;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx, fy, fr + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cs.fixProgress);
        ctx.stroke();
      }
    }
  }

  private drawSide(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { side, fonts } = this.layout;
    const cs = this.state.currentCase;
    const x = side.x + 16;
    const w = side.w - 32;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, side.x, side.y, side.w, side.h, 8);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    // What they told you. Asking gets the second half.
    ctx.fillStyle = p.text;
    ctx.font = `600 ${fonts.body}px Arial, sans-serif`;
    let y = side.y + 16;
    const [first, second] = currentSymptoms(this.state);
    for (const line of [first, ...(cs.asked ? [second] : [])]) y = this.wrapped(ctx, line, x, y, w, fonts.body * 1.3) + fonts.body * 0.5;

    // One lamp for each fault it could be; tests put them out, and the last few get their names.
    y += fonts.body * 0.4;
    const total = this.skin.causes.length;
    const perRow = Math.min(7, total);
    const step = w / perRow;
    const r = Math.min(step * 0.3, 11);
    for (let i = 0; i < total; i++) {
      ctx.beginPath();
      ctx.arc(x + step * ((i % perRow) + 0.5), y + r + Math.floor(i / perRow) * r * 3, r, 0, Math.PI * 2);
      ctx.fillStyle = cs.candidates.includes(i) ? p.accent : p.cardAlt;
      ctx.fill();
    }
    y += Math.ceil(total / perRow) * r * 3 + fonts.body * 0.6;
    if (cs.candidates.length <= 3) {
      ctx.fillStyle = cs.candidates.length === 1 ? p.good : p.text;
      ctx.font = `800 ${fonts.body}px Arial, sans-serif`;
      for (const i of cs.candidates) y = this.wrapped(ctx, this.skin.causes[i]?.name ?? '', x, y, w, fonts.body * 1.3) + 4;
    }
  }

  /** Writes text over as many lines as it needs; returns the y below it. */
  private wrapped(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, lineHeight: number): number {
    let line = '';
    for (const word of value.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else line = next;
    }
    ctx.fillText(line, x, y);
    return y + lineHeight;
  }

  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { footer, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(footer.x, footer.y, footer.w, footer.h);
    ctx.fillStyle = p.text;
    ctx.font = `700 ${fonts.small}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('ARROWS MOVE · ENTER TEST · X ASK · HOLD ENTER TO FIX', footer.x + 12, footer.y + footer.h / 2, footer.w - 24);
  }

  private drawPulse(ctx: CanvasRenderingContext2D, x: number, y: number, width: number): void {
    const p = this.skin.palette;
    const phase = this.sceneMs / 115;
    ctx.save();
    ctx.strokeStyle = p.accentSoft;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - width / 2, y);
    for (let i = 1; i <= 18; i++) {
      const progress = i / 18;
      const spike = i === 7 ? -12 : i === 8 ? 14 : i === 9 ? -5 : 0;
      ctx.lineTo(x - width / 2 + width * progress, y + Math.sin(phase + progress * Math.PI * 8) * 2 + spike);
    }
    ctx.stroke();
    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  private text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, options: { font: string; color: string; align?: CanvasTextAlign; maxWidth?: number }): void {
    ctx.save();
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = options.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    if (options.maxWidth !== undefined) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
    ctx.restore();
  }
}
