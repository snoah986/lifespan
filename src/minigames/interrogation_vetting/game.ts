/** Interrogation & Vetting — conversation canvas. */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { splitHudColumns } from '../shared/hud';
import { drawBust } from '../kit/people';
import { resolveInterrogationSkin, type InterrogationSkin } from './skins';
import {
  INTERROGATION_VETTING_ID,
  MAX_INTERROGATION_STEP_MS,
  MIN_INTERROGATION_SECONDS,
  MAX_INTERROGATION_SECONDS,
  INTERROGATION_ASSIST_SECONDS,
  createInterrogationConfig,
  createInterrogationState,
  callBluff,
  startReply,
  tickInterrogation,
  toggleInterrogationSpeed,
  interrogationScore,
  summarizeInterrogation,
  buildInterrogationResult,
  interrogationTagLine,
  subjectComposure,
  subjectTell,
  boardLean,
  leverageTag,
  calculatedBluffChance,
  bluffRead,
  type InterrogationState,
  type QuestionState,
  type ReplyId,
} from './logic';

interface Rect { x: number; y: number; w: number; h: number; }

export function interrogationHeaderColumns(width: number) {
  return splitHudColumns(width);
}

export interface InterrogationLayout {
  width: number; height: number; margin: number;
  header: Rect; room: Rect; side: Rect; footer: Rect;
  replies: Rect[]; speedButton: Rect; callButton: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeInterrogationLayout(width: number, height: number): InterrogationLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = Math.max(9, Math.min(28, w * 0.018));
  const gap = Math.max(7, Math.min(16, w * 0.012));
  const headerH = Math.max(48, Math.min(104, h * 0.105));
  const footerH = Math.max(54, Math.min(104, h * 0.13));
  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const bodyTop = header.y + header.h + gap;
  const bodyH = Math.max(90, footer.y - bodyTop - gap);
  const roomW = w < 760 ? w * 0.56 : w * 0.62;
  const room: Rect = { x: margin, y: bodyTop, w: roomW, h: bodyH };
  const side: Rect = { x: room.x + room.w + gap, y: bodyTop, w: w - margin - (room.x + room.w + gap), h: bodyH };
  const replyCount = 5;
  const actionGap = gap * 0.5;
  const buttonW = Math.max(44, Math.min(92, w * 0.08));
  const replyArea = footer.w - buttonW * 2 - actionGap * 3;
  const replyW = Math.max(24, (replyArea - actionGap * (replyCount - 1)) / replyCount);
  const replies: Rect[] = [];
  for (let i = 0; i < replyCount; i++) replies.push({ x: footer.x + actionGap + i * (replyW + actionGap), y: footer.y + 8, w: replyW, h: footer.h - 16 });
  const callButton: Rect = { x: footer.x + replyArea + actionGap * 2, y: footer.y + 8, w: buttonW, h: footer.h - 16 };
  const speedButton: Rect = { x: callButton.x + buttonW + actionGap, y: footer.y + 8, w: buttonW, h: footer.h - 16 };
  return {
    width: w, height: h, margin, header, room, side, footer, replies, speedButton, callButton,
    fonts: {
      tiny: Math.max(7, Math.min(11, h * 0.0135)),
      small: Math.max(8, Math.min(13, h * 0.017)),
      body: Math.max(10, Math.min(16, h * 0.021)),
      heading: Math.max(13, Math.min(23, h * 0.027)),
      title: Math.max(17, Math.min(34, h * 0.038)),
    },
  };
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function pct(value: number): string {
  return `${Math.round(Math.max(0, Math.min(100, value)))}%`;
}

export class InterrogationVettingGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: InterrogationSkin;
  private readonly state: InterrogationState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: InterrogationLayout;
  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveInterrogationSkin(input);
    this.state = createInterrogationState(input, this.skin, callbacks.rng);
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'interrogation_vetting';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: interrogation and vetting`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    const measured = this.measure();
    this.size = measured;
    this.layout = computeInterrogationLayout(measured.width, measured.height);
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
    this.layout = computeInterrogationLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }
  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarizeInterrogation(this.state);
    return { score: summary.score, metrics: summary.metrics, status: this.state.status };
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') {
      if (pressed) { this.paused = !this.paused; this.lastFrame = performance.now(); }
      return;
    }
    if (!pressed) {
      if (action === 'confirm') this.state.heldConfirm = false;
      return;
    }
    if (this.paused) {
      if (action === 'confirm') this.paused = false;
      return;
    }
    if (this.state.finished) return;
    switch (action) {
      case 'confirm':
        this.state.heldConfirm = true;
        break;
      case 'up':
        if (this.state.activeQuestion && !this.state.speaking) startReply(this.state, 'truth');
        break;
      case 'right':
        if (this.state.activeQuestion && !this.state.speaking) startReply(this.state, 'deflect');
        break;
      case 'down':
        if (this.state.activeQuestion && !this.state.speaking) startReply(this.state, 'bluff');
        break;
      case 'left':
        if (this.state.activeQuestion && !this.state.speaking) startReply(this.state, 'trade');
        break;
      case 'back':
        if (this.state.activeQuestion && !this.state.speaking) startReply(this.state, 'silence');
        break;
      case 'alt':
        callBluff(this.state);
        break;
      case 'tab_prev':
      case 'tab_next':
        toggleInterrogationSpeed(this.state);
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    if (pointer.kind === 'down') this.state.heldConfirm = true;
    if (this.destroyed) return;
    if (pointer.kind === 'down') this.state.heldConfirm = true;
    if (pointer.kind === 'up') this.state.heldConfirm = false;
    if (pointer.kind !== 'down') return;
    const rect = this.layout;
    const x = pointer.x; const y = pointer.y;
    rect.replies.forEach((r, index) => {
      if (!inside(r, x, y)) return;
      const reply = (['truth', 'deflect', 'bluff', 'trade', 'silence'] as ReplyId[])[index];
      if (reply) startReply(this.state, reply);
    });
    if (inside(rect.callButton, x, y)) callBluff(this.state);
    if (inside(rect.speedButton, x, y)) toggleInterrogationSpeed(this.state);
  }
  private tick = (): void => {
    if (this.destroyed) return;
    const now = performance.now();
    const dt = Math.min(MAX_INTERROGATION_STEP_MS, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    if (!this.paused) {
      tickInterrogation(this.state, dt, this.callbacks.rng);
      if (this.state.finished && !this.reported) {
        this.reported = true;
        const result = buildInterrogationResult(this.state, this.input, Math.round(this.state.elapsedMs), false);
        this.callbacks.onFinish(result);
      }
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    return { width: Math.max(360, Math.round(rect.width || this.host.clientWidth || 1280)), height: Math.max(280, Math.round(rect.height || this.host.clientHeight || 720)) };
  }
  private applyCanvasSize(): void {
    const dpr = Math.max(1, (globalThis as { devicePixelRatio?: number }).devicePixelRatio || 1);
    this.canvas.width = Math.round(this.size.width * dpr);
    this.canvas.height = Math.round(this.size.height * dpr);
    this.canvas.style.width = `${this.size.width}px`;
    this.canvas.style.height = `${this.size.height}px`;
    const ctx = this.ctx;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  private showFailure(): void {
    this.host.textContent = 'Canvas unavailable';
  }
  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const p = this.skin.palette;
    const { width: w, height: h } = this.size;
    const L = this.layout;
    ctx.fillStyle = p.bgDeep;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = p.bg;
    ctx.fillRect(L.room.x, L.room.y, L.room.w, L.room.h);
    ctx.fillStyle = p.table;
    ctx.fillRect(L.room.x + 12, L.room.y + L.room.h * 0.52, L.room.w - 24, L.room.h * 0.12);
    const ix = L.room.x + L.room.w * 0.25;
    const iy = L.room.y + L.room.h * 0.42;
    const sx = L.room.x + L.room.w * 0.72;
    const sy = L.room.y + L.room.h * 0.46;
    drawBust(ctx, { x: ix, y: iy, radius: Math.max(34, L.room.w * 0.09), skin: p.wallLight, suit: p.panelAlt, accent: p.accent, mouthOpen: this.state.activeQuestion ? 0.3 : 0.05, lookAt: { x: 0.35, y: 0 } } as any);
    const tell = subjectTell(this.state);
    drawBust(ctx, { x: sx, y: sy, radius: Math.max(38, L.room.w * 0.1), skin: p.wallLight, suit: p.panel, accent: p.accent, mouthOpen: this.state.speaking ? 0.45 : 0.08, lookAt: { x: -0.25, y: 0 }, sweat: tell.tone === 'sweating' } as any);
    const cardX = L.room.x + 12;
    const cardY = L.room.y + L.room.h * 0.62;
    const cardW = L.room.w - 24;
    const cardH = L.room.y + L.room.h - cardY - 10;
    ctx.fillStyle = p.panelAlt;
    this.roundRect(ctx, cardX, cardY, cardW, cardH, 6);
    ctx.fill();
    ctx.fillStyle = p.text;
    ctx.font = `700 ${L.fonts.body}px Georgia, serif`;
    const q = this.state.activeQuestion ? this.state.activeQuestion.text : 'The investigator writes. The next question is coming.';
    ctx.fillText(this.truncate(ctx, q, cardW - 16), cardX + 8, cardY + L.fonts.body + 6);
    if (this.state.activeQuestion) {
      ctx.font = `700 ${L.fonts.tiny}px "Courier New", monospace`;
      ctx.fillStyle = this.state.activeQuestion.hasProof ? p.warn : p.good;
      ctx.fillText(`${this.state.activeQuestion.tell.toUpperCase()} · ${this.state.activeQuestion.proofHint.toUpperCase()}`, cardX + 8, cardY + L.fonts.body + L.fonts.tiny + 12);
      const frac = this.state.activeQuestion.patienceMs / Math.max(1, this.state.activeQuestion.patienceTotalMs);
      ctx.fillStyle = p.bgDeep;
      this.roundRect(ctx, cardX + 8, cardY + cardH - 10, cardW - 16, 5, 3);
      ctx.fill();
      ctx.fillStyle = frac > 0.35 ? p.accent : p.bad;
      this.roundRect(ctx, cardX + 8, cardY + cardH - 10, (cardW - 16) * frac, 5, 3);
      ctx.fill();
    }
    const pulseY = L.room.y + L.room.h * 0.56;
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(L.room.x + 10, pulseY);
    ctx.lineTo(L.room.x + L.room.w - 10, pulseY);
    ctx.stroke();
    ctx.strokeStyle = p.accent;
    ctx.beginPath();
    ctx.moveTo(L.room.x + 10, pulseY - (this.state.pulse - 0.5) * 40);
    ctx.lineTo(L.room.x + L.room.w - 10, pulseY - (this.state.pulseTarget - 0.5) * 40);
    ctx.stroke();
    ctx.fillStyle = p.dim;
    ctx.font = `700 ${L.fonts.tiny}px "Courier New", monospace`;
    ctx.fillText(`PULSE ${Math.round(this.state.pulse * 100)}  TARGET ${Math.round(this.state.pulseTarget * 100)}`, L.room.x + 10, pulseY - 18);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, L.side.x, L.side.y, L.side.w, L.side.h, 8);
    ctx.fill();
    ctx.fillStyle = p.text;
    ctx.font = `800 ${L.fonts.heading}px Arial, sans-serif`;
    ctx.fillText('THE RECORD', L.side.x + 10, L.side.y + L.fonts.heading + 4);
    ctx.font = `700 ${L.fonts.tiny}px "Courier New", monospace`;
    ctx.fillStyle = p.accent;
    ctx.fillText(this.truncate(ctx, interrogationTagLine(this.state), L.side.w - 20), L.side.x + 10, L.side.y + L.fonts.heading + L.fonts.tiny + 8);
    const barW = L.side.w - 20;
    let y = L.side.y + L.fonts.heading + L.fonts.body + L.fonts.tiny + 16;
    this.bar(ctx, 'CONSISTENCY', this.state.consistency, 100, L.side.x + 10, y, barW, this.state.consistency <= 30 ? p.bad : p.good, p);
    y += L.fonts.body + 8;
    this.bar(ctx, 'COMPOSURE', subjectComposure(this.state), 100, L.side.x + 10, y, barW, p.accent, p);
    y += L.fonts.body + 8;
    this.bar(ctx, 'SUSPICION', this.state.suspicion, 100, L.side.x + 10, y, barW, this.state.suspicion >= 70 ? p.bad : p.warn, p);
    y += L.fonts.body + 8;
    if (this.state.skin.id === 'press_sting') {
      this.bar(ctx, 'PRESS HEAT', this.state.pressHeat, 100, L.side.x + 10, y, barW, this.state.pressHeat >= 70 ? p.bad : p.warn, p);
    } else {
      this.bar(ctx, 'QUID-PRO-QUO', this.state.quidProQuo, 100, L.side.x + 10, y, barW, this.state.quidProQuo >= 60 ? p.bad : p.warn, p);
    }
    ctx.fillStyle = p.dim;
    ctx.font = `700 ${L.fonts.tiny}px "Courier New", monospace`;
    ctx.fillText(`BLUFFS ${this.state.stats.bluffsLanded}/${this.state.stats.bluffs} · MISSED ${this.state.stats.missed}`, L.side.x + 10, L.side.y + L.side.h - L.fonts.tiny - 8);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, L.footer.x, L.footer.y, L.footer.w, L.footer.h, 8);
    ctx.fill();
    const replyLabels = this.state.activeQuestion ? this.state.activeQuestion.replies.map((r) => r.text) : [];
    L.replies.forEach((rect, index) => {
      const label = replyLabels[index] ?? '';
      ctx.fillStyle = p.panelAlt;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 5);
      ctx.fill();
      ctx.fillStyle = p.text;
      ctx.font = `700 ${L.fonts.tiny}px Arial, sans-serif`;
      ctx.fillText(this.truncate(ctx, label, rect.w - 6), rect.x + 3, rect.y + rect.h / 2 + 3);
    });
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, L.callButton.x, L.callButton.y, L.callButton.w, L.callButton.h, 5);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.font = `800 ${L.fonts.tiny}px "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('CALL BLUFF', L.callButton.x + L.callButton.w / 2, L.callButton.y + L.callButton.h / 2 + 3);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, L.speedButton.x, L.speedButton.y, L.speedButton.w, L.speedButton.h, 5);
    ctx.fill();
    ctx.fillStyle = p.dim;
    ctx.fillText(`SPEED ${this.state.config.speedEnabled ? this.state.speed : '—'}×`, L.speedButton.x + L.speedButton.w / 2, L.speedButton.y + L.speedButton.h / 2 + 3);
    ctx.textAlign = 'left';
    ctx.fillStyle = p.dim;
    ctx.font = `600 ${L.fonts.tiny}px Arial, sans-serif`;
    ctx.fillText(this.truncate(ctx, this.state.status, L.footer.w * 0.55), L.footer.x + 8, L.footer.y + L.footer.h - 5);
    const cols = interrogationHeaderColumns(L.header.w);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, L.header.x, L.header.y, L.header.w, L.header.h, 8);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.font = `800 ${L.fonts.small}px Arial, sans-serif`;
    ctx.fillText(this.truncate(ctx, this.skin.venue, cols.leftLimit), L.header.x + 10, L.header.y + L.fonts.small + 4);
    ctx.fillStyle = p.text;
    ctx.font = `800 ${L.fonts.heading}px Georgia, serif`;
    ctx.fillText(this.truncate(ctx, this.skin.role.toUpperCase(), cols.leftLimit), L.header.x + 10, L.header.y + L.fonts.heading + 8);
    ctx.fillStyle = p.dim;
    ctx.font = `700 ${L.fonts.small}px "Courier New", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`SUSP ${Math.round(this.state.suspicion)}`, L.header.x + L.header.w - 10, L.header.y + L.fonts.small + 4);
    ctx.fillText(`T-${Math.ceil((this.state.config.sessionSeconds * 1000 - this.state.elapsedMs) / 1000)}s`, L.header.x + L.header.w - 10, L.header.y + L.fonts.heading + 8);
    ctx.textAlign = 'left';
  }
  private bar(ctx: CanvasRenderingContext2D, label: string, value: number, max: number, x: number, y: number, width: number, color: string, palette: InterrogationSkin['palette']): void {
    ctx.fillStyle = palette.bgDeep;
    this.roundRect(ctx, x, y, width, 6, 3);
    ctx.fill();
    ctx.fillStyle = color;
    this.roundRect(ctx, x, y, width * Math.max(0, Math.min(1, value / max)), 6, 3);
    ctx.fill();
    ctx.fillStyle = palette.dim;
    ctx.font = `700 ${this.layout.fonts.tiny}px Arial, sans-serif`;
    ctx.fillText(`${label} ${pct(value)}`, x, y - 3);
  }
  private text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, options: { font: string; color: string; align?: CanvasTextAlign; maxWidth?: number }): void {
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
  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
  private alpha(hex: string, value: number): string {
    return hex;
  }
}

export type { InterrogationSkin, InterrogationState };
