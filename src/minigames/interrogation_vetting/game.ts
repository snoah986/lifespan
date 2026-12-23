/**
 * Interrogation & Vetting — interview-room canvas.
 *
 * The recorder, the table, the investigator and six stances (including the bold bluff), plus a
 * speed chip on long sessions and a live streak readout.
 * Inputs arrive only through the module handle; the room never registers a listener.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { splitHudColumns } from '../shared/hud';
import { riskLabel, riskTier } from '../shared/risk';
import {
  createFlash,
  flashActive,
  flashEnvelope,
  flashRise,
  tickFlash,
  triggerFlash,
} from '../shared/flash';
import { drawBust } from '../kit/people';
import { resolveInterrogationSkin, stanceLabel, type InterrogationSkin, type InterrogationStance } from './skins';
import {
  CONSISTENCY_DANGER,
  LEDGER_DANGER,
  MAX_INTERROGATION_STEP_MS,
  SUSPICION_DANGER,
  availableStances,
  bluffRead,
  boldBluffChance,
  buildInterrogationResult,
  calculatedBluffChance,
  clamp,
  clamp01,
  createInterrogationState,
  executeStance,
  interrogationScore,
  interrogationTagLine,
  leverageTag,
  boardLean,
  subjectComposure,
  subjectTell,
  summarizeInterrogation,
  tickInterrogation,
  toggleInterrogationSpeed,
  type InterrogationState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Header columns: venue/role on the left, suspicion/T- on the right, never meeting. */
export function interrogationHeaderColumns(width: number) {
  return splitHudColumns(width);
}

/** One footer slot per stance; kept here so layout and pointer hit-testing cannot drift apart. */
export const INTERROGATION_STANCE_SLOTS = 6;

export interface InterrogationLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  room: Rect;
  side: Rect;
  footer: Rect;
  actions: Rect[];
  speedButton: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeInterrogationLayout(width: number, height: number): InterrogationLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.018, 9, 28);
  const gap = clamp(w * 0.012, 7, 16);
  const headerH = clamp(h * 0.105, 48, 104);
  const footerH = clamp(h * 0.12, 54, 104);
  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const bodyTop = header.y + header.h + gap;
  const bodyH = Math.max(90, footer.y - bodyTop - gap);
  const roomW = w < 760 ? w * 0.56 : w * 0.62;
  const room: Rect = { x: margin, y: bodyTop, w: roomW, h: bodyH };
  const side: Rect = { x: room.x + room.w + gap, y: bodyTop, w: w - margin - (room.x + room.w + gap), h: bodyH };

  const actionGap = gap * 0.6;
  const speedW = clamp(w * 0.075, 44, 84);
  const actionArea = footer.w - speedW - actionGap;
  const actionW = Math.max(20, (actionArea - actionGap * (INTERROGATION_STANCE_SLOTS + 1)) / INTERROGATION_STANCE_SLOTS);
  const actions: Rect[] = [];
  for (let index = 0; index < INTERROGATION_STANCE_SLOTS; index++) {
    actions.push({ x: footer.x + actionGap + index * (actionW + actionGap), y: footer.y + 8, w: actionW, h: footer.h - 16 });
  }
  const speedButton: Rect = {
    x: footer.x + actionArea + actionGap * 0.35,
    y: footer.y + 8,
    w: speedW,
    h: footer.h - 16,
  };

  return {
    width: w,
    height: h,
    margin,
    header,
    room,
    side,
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

export class InterrogationVettingGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: InterrogationSkin;
  private readonly state: InterrogationState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly startedAt: number;
  private layout: InterrogationLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 2200;
  private readonly flash = createFlash();
  private flashSlot: number | null = null;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveInterrogationSkin(input);
    this.state = createInterrogationState(input, this.skin, callbacks.rng);
    this.startedAt = performance.now();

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

  /** Enter / ↑ measured truth · → calculated bluff · ALT bold bluff · ↓ trade favor · B no comment · ← deflect · Tab speed · P pause. */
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
      case 'up':
        this.perform('measured_truth');
        break;
      case 'right':
        this.perform('calculated_bluff');
        break;
      case 'alt':
        this.perform('bluff');
        break;
      case 'down':
        this.perform('trade_favor');
        break;
      case 'back':
        this.perform('no_comment');
        break;
      case 'left':
        this.perform('deflect');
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
    const stances = availableStances();
    for (let index = 0; index < stances.length; index++) {
      if (inside(this.layout.actions[index]!, pointer.x, pointer.y)) {
        this.perform(stances[index]!);
        return;
      }
    }
  }

  private perform(stance: InterrogationStance): void {
    this.flashSlot = availableStances().indexOf(stance);
    executeStance(this.state, stance, this.callbacks.rng);
    triggerFlash(
      this.flash,
      this.state.lastOutcome === 'bad' ? 'bad' : this.state.lastOutcome === 'good' ? 'good' : 'neutral',
    );
    this.flashLife = 1900;
  }

  private performSpeed(): void {
    if (this.state.config.speedEnabled) toggleInterrogationSpeed(this.state);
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
        const step = Math.min(MAX_INTERROGATION_STEP_MS, remaining);
        tickInterrogation(this.state, step, this.callbacks.rng);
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
    this.callbacks.onFinish(buildInterrogationResult(this.state, this.input, performance.now() - this.startedAt, false));
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Interrogation & Vetting: this display could not give the canvas a 2D context.';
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
    this.drawRoom(ctx);
    this.drawSide(ctx);
    this.drawFooter(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(5,6,8,0.74)';
      ctx.fillRect(0, 0, w, h);
      const won = this.state.reason === 'cleared';
      this.text(ctx, won ? 'CLEARED' : this.state.reason === 'collapse' ? 'ACCOUNT COLLAPSED' : 'EXPOSED', w / 2, h * 0.44, {
        font: `900 ${this.layout.fonts.title}px "Courier New", monospace`,
        color: won ? p.good : p.bad,
        align: 'center',
      });
      this.text(ctx, won ? this.skin.winLabel : this.skin.lossLabel, w / 2, h * 0.54, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: won ? p.accentSoft : p.bad,
        align: 'center',
      });
      this.text(ctx, `SUSPICION ${pct(this.state.suspicion)} · SCORE ${pct(interrogationScore(this.state) * 100)}`, w / 2, h * 0.61, {
        font: `700 ${this.layout.fonts.small}px "Courier New", monospace`,
        color: p.dim,
        align: 'center',
      });
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(5,6,8,0.64)';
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
    const cols = interrogationHeaderColumns(header.w);
    this.text(ctx, this.skin.venue, header.x + 11, header.y + fonts.small + 4, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, `${this.skin.role.toUpperCase()} · ${this.skin.subjectLabel.toUpperCase()}`, header.x + 11, header.y + fonts.heading + 7, {
      font: `800 ${fonts.heading}px Georgia, serif`,
      color: p.text,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, cols.compact
      ? `SUS ${pct(this.state.suspicion)}`
      : `SUSPICION ${pct(this.state.suspicion)} · ${this.state.activePrompt ? 'QUESTION LIVE' : 'WRITING NOTES'}`, header.x + header.w - 11, header.y + fonts.small + 4, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: this.state.suspicion > 65 ? p.bad : p.dim,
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

  private drawRoom(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { room, fonts } = this.layout;
    ctx.fillStyle = p.wall;
    this.roundRect(ctx, room.x, room.y, room.w, room.h, 8);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.x + 1, room.y + 1, room.w - 2, room.h - 2);
    ctx.clip();

    const tableY = room.y + room.h * 0.58;
    const mirrorY = room.y + fonts.heading + 12;
    ctx.fillStyle = this.alpha(p.bgDeep, 0.5);
    ctx.fillRect(room.x + room.w * 0.36, mirrorY, room.w * 0.28, room.h * 0.25);
    ctx.strokeStyle = this.alpha(p.wallLight, 0.7);
    ctx.strokeRect(room.x + room.w * 0.36, mirrorY, room.w * 0.28, room.h * 0.25);
    for (let index = 0; index < 4; index++) {
      ctx.beginPath();
      ctx.moveTo(room.x + room.w * 0.37, mirrorY + 4 + index * room.h * 0.06);
      ctx.lineTo(room.x + room.w * 0.62, mirrorY + room.h * 0.2 - index * room.h * 0.02);
      ctx.strokeStyle = this.alpha(p.wallLight, 0.15);
      ctx.stroke();
    }
    this.text(ctx, 'OBSERVATION', room.x + room.w * 0.375, mirrorY + 12, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
    });

    ctx.fillStyle = p.table;
    ctx.fillRect(room.x + room.w * 0.12, tableY, room.w * 0.76, room.h * 0.06);
    const bustR = Math.max(18, Math.min(room.w * 0.09, room.h * 0.15));
    const subjectLook = { tone: 'porcelain', skin: '#e8c19b', skinShade: '#c99d77', hairStyle: 'short' as const, hairColor: '#2b1c12', eyeColor: '#3a2a1a', build: 0.45, height: 1, age: 0.25, outfit: 'suit' as const, top: this.skin.palette.panel, bottom: '#2f3440', shoes: '#1d1a16', accent: this.skin.palette.accent, facialHair: false, glasses: false };
    const interviewerLook = { tone: 'olive', skin: '#d4a373', skinShade: '#b28254', hairStyle: 'bun' as const, hairColor: '#17120f', eyeColor: '#2a2016', build: 0.5, height: 1.05, age: 0.45, outfit: 'suit' as const, top: this.skin.palette.wallLight, bottom: '#2f3440', shoes: '#1d1a16', accent: this.skin.palette.accent, facialHair: false, glasses: true };
    drawBust(ctx, { x: room.x + room.w * 0.26, y: tableY - room.h * 0.02, radius: bustR, look: subjectLook, expression: subjectTell(this.state).tone === 'sweating' ? 'afraid' : subjectTell(this.state).tone === 'guarded' ? 'stern' : 'neutral', sweat: subjectTell(this.state).tone === 'sweating' ? 0.7 : 0.15, mouthOpen: this.state.activePrompt ? 0.15 : 0.05, facing: 1 });
    drawBust(ctx, { x: room.x + room.w * 0.74, y: tableY - room.h * 0.02, radius: bustR, look: interviewerLook, expression: this.state.suspicion > 65 ? 'stern' : 'neutral', mouthOpen: this.state.activePrompt ? 0.35 : 0.05, facing: -1, lookAt: { x: -0.2, y: 0 } });
    this.drawRecorder(ctx, room.x + room.w * 0.49, tableY - 4);

    const cardX = room.x + 12;
    const cardY = tableY + room.h * 0.12;
    const cardW = room.w - 24;
    const cardH = room.y + room.h - cardY - 12;
    ctx.fillStyle = p.panelAlt;
    this.roundRect(ctx, cardX, cardY, cardW, cardH, 6);
    ctx.fill();
    const active = this.state.activePrompt;
    this.text(ctx, active ? 'QUESTION ON THE TABLE' : 'RECESS', cardX + 10, cardY + fonts.small + 4, {
      font: `800 ${fonts.tiny}px Arial, sans-serif`,
      color: active ? p.accent : p.dim,
      maxWidth: cardW * 0.5,
    });
    // The subject's tell, at the table where the player is looking.
    const tell = subjectTell(this.state);
    this.text(ctx, `${tell.label} · ${tell.composure} CMP`, cardX + cardW - 10, cardY + fonts.small + 4, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: tell.tone === 'sweating' ? p.bad : tell.tone === 'guarded' ? p.warn : p.good,
      align: 'right',
      maxWidth: cardW * 0.48,
    });
    if (!active) {
      this.text(ctx, 'The investigator writes. The next question is coming.', cardX + 10, cardY + fonts.small + fonts.body + 8, {
        font: `700 ${fonts.body}px Georgia, serif`,
        color: p.text,
        maxWidth: cardW - 20,
      });
      this.text(ctx, `NEXT IN ${(this.state.promptTimerMs / 1000).toFixed(1)}s`, cardX + 10, cardY + cardH - 12, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: p.dim,
      });
    } else {
      this.text(ctx, active.text, cardX + 10, cardY + fonts.small + fonts.body + 7, {
        font: `800 ${fonts.heading}px Georgia, serif`,
        color: p.text,
        maxWidth: cardW - 20,
      });
      const read = bluffRead(calculatedBluffChance(this.state, active), active.hasProof);
      // A wide board card can carry the lean chip beside the leverage line; narrow cards cannot.
      const showBoard = this.state.skin.id === 'parole_board' && cardW >= 320;
      this.text(ctx, `${leverageTag(this.state, active)} · BLUFF ${read.toUpperCase()}`, cardX + 10, cardY + fonts.small + fonts.body * 2 + 12, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: active.hasProof ? p.warn : read === 'strong' ? p.good : read === 'thin' ? p.dim : p.accentSoft,
        maxWidth: showBoard ? cardW * 0.55 : cardW - 20,
      });
      // The parole board's lean, live, next to the answer window.
      if (showBoard) {
        const lean = boardLean(this.state);
        this.text(ctx, `${lean.label} ${lean.deny}%`, cardX + cardW - 10, cardY + fonts.small + fonts.body * 2 + 12, {
          font: `800 ${fonts.tiny}px "Courier New", monospace`,
          color: lean.deny >= 66 ? p.bad : lean.deny >= 38 ? p.warn : p.good,
          align: 'right',
          maxWidth: cardW * 0.43,
        });
      }
      const frac = clamp01(active.patienceMs / Math.max(1, active.patienceTotalMs));
      const barY = cardY + cardH - 15;
      ctx.fillStyle = p.bgDeep;
      this.roundRect(ctx, cardX + 10, barY, cardW - 20, 6, 3);
      ctx.fill();
      ctx.fillStyle = frac > 0.35 ? p.accent : p.bad;
      this.roundRect(ctx, cardX + 10, barY, (cardW - 20) * frac, 6, 3);
      ctx.fill();
      this.text(ctx, `ANSWER WINDOW ${(active.patienceMs / 1000).toFixed(1)}s`, cardX + 10, barY - 4, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: frac > 0.35 ? p.accentSoft : p.bad,
      });
    }
    ctx.restore();
  }

  private drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, facing: boolean): void {
    const p = this.skin.palette;
    const size = Math.max(12, this.layout.room.w * 0.045);
    ctx.beginPath();
    ctx.arc(x, y - size * 0.9, size * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = p.wallLight;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - size * 0.8, y + size * 0.5);
    ctx.quadraticCurveTo(x, y - size * 0.5, x + size * 0.8, y + size * 0.5);
    ctx.closePath();
    ctx.fillStyle = facing ? this.alpha(p.accent, 0.55) : this.alpha(p.panel, 0.9);
    ctx.fill();
  }

  private drawRecorder(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const p = this.skin.palette;
    ctx.fillStyle = p.bgDeep;
    this.roundRect(ctx, x - 15, y - 8, 30, 12, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y - 2, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = p.bad;
    ctx.fill();
    this.text(ctx, 'REC', x + 19, y, {
      font: `700 ${this.layout.fonts.tiny}px "Courier New", monospace`,
      color: p.bad,
    });
  }

  private drawSide(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { side, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, side.x, side.y, side.w, side.h, 8);
    ctx.fill();
    this.text(ctx, 'THE RECORD', side.x + 11, side.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });
    this.text(ctx, interrogationTagLine(this.state), side.x + 11, side.y + fonts.heading + fonts.tiny + 8, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accent,
      maxWidth: side.w - 22,
    });
    const barW = side.w - 22;
    // Short rooms (360×280) compress the meter row so it can never run into the stats block.
    const compactSide = side.h < 230;
    const barStep = fonts.body + (compactSide ? 8 : 18);
    let y = side.y + fonts.heading + fonts.body + fonts.tiny + 16;
    this.bar(ctx, 'STORY CONSISTENCY', this.state.consistency, 100, side.x + 11, y, barW, this.state.consistency <= CONSISTENCY_DANGER ? p.bad : p.good, p, {
      tickAt: CONSISTENCY_DANGER,
      capLabel: 'COLLAPSE 0',
    });
    y += barStep;
    // On a parole board the composure bar doubles as the board's read of the applicant.
    const parole = this.state.skin.id === 'parole_board';
    this.bar(ctx, 'COMPOSURE', subjectComposure(this.state), 100, side.x + 11, y, barW, p.accent, p, {
      capLabel: parole ? `BOARD ${boardLean(this.state).deny}%` : `STRESS ${pct(this.state.stress)}`,
    });
    y += barStep;
    this.bar(ctx, 'INVESTIGATOR SUSPICION', this.state.suspicion, 100, side.x + 11, y, barW, this.state.suspicion >= SUSPICION_DANGER ? p.bad : p.warn, p, {
      tickAt: SUSPICION_DANGER,
      capLabel: 'EXPOSED 100',
    });
    y += barStep;
    const pressRoom = this.state.skin.id === 'press_sting';
    if (pressRoom) {
      this.bar(ctx, 'PRESS HEAT', this.state.pressHeat, 100, side.x + 11, y, barW, this.state.pressHeat >= 70 ? p.bad : p.warn, p, {
        tickAt: 70,
        capLabel: 'FIRE 100',
      });
    } else {
      this.bar(ctx, 'QUID-PRO-QUO TRAIL', this.state.quidProQuo, 100, side.x + 11, y, barW, this.state.quidProQuo > LEDGER_DANGER ? p.bad : p.warn, p, {
        tickAt: LEDGER_DANGER,
        capLabel: 'EXPOSED 100',
      });
    }

    // Bottom block: stats, the streak line and the last answer, laid out on one line grid.
    const lineH = compactSide ? fonts.tiny + 2 : fonts.small;
    const statY = side.y + side.h - lineH * 4.2;
    this.text(ctx, pressRoom
      ? `REPUTATION ${Math.round(this.state.reputation)} · CONTRADICTIONS ${this.state.stats.contradictions}`
      : `CONTRADICTIONS ${this.state.stats.contradictions} · TIMEOUTS ${this.state.stats.timedOut}`, side.x + 11, statY, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: this.state.stats.contradictions > 0 ? p.bad : p.dim,
      maxWidth: barW,
    });
    this.text(ctx, `BLUFFS ${this.state.stats.bluffsLanded}/${this.state.stats.bluffs} LANDED`, side.x + 11, statY + lineH, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      maxWidth: barW,
    });
    const tier = riskTier(this.state.risk);
    const pulse = tier === 'blazing' || tier === 'hot' ? 0.72 + 0.28 * Math.sin(this.state.elapsedMs / 240) : 1;
    this.text(ctx, `${riskLabel(this.state.risk)} · FAVORS ${this.state.stats.favorsTraded}`, side.x + 11, statY + lineH * 2, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: tier === 'cold' ? p.dim : tier === 'blazing' ? this.alpha(p.warn, pulse) : p.accentSoft,
      maxWidth: barW,
    });
    const history = this.state.history.slice(compactSide ? -1 : -2);
    history.forEach((entry, index) => {
      this.text(ctx, `${stanceLabel(entry.stance)}${entry.contradiction ? ' · CONTRADICTION' : ''}`, side.x + 11, statY + lineH * (index + 3), {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: entry.contradiction ? p.bad : p.dim,
        maxWidth: barW,
      });
    });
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
    palette: InterrogationSkin['palette'],
    options: { tickAt?: number; capLabel?: string } = {},
  ): void {
    // Narrow rails keep the meter label readable and drop the threshold caption.
    const cap = width >= 150 ? options.capLabel : undefined;
    this.text(ctx, `${label} ${pct(value)}`, x, y, {
      font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: palette.dim,
      maxWidth: cap ? Math.max(24, width - 62) : width,
    });
    if (cap) {
      this.text(ctx, cap, x + width, y, {
        font: `700 ${this.layout.fonts.tiny}px "Courier New", monospace`,
        color: this.alpha(palette.dim, 0.75),
        align: 'right',
      });
    }
    ctx.fillStyle = palette.bgDeep;
    this.roundRect(ctx, x, y + 4, width, 7, 4);
    ctx.fill();
    // Danger tick: the point where the meter becomes an ending.
    if (options.tickAt !== undefined) {
      ctx.fillStyle = this.alpha(palette.text, 0.6);
      ctx.fillRect(x + width * clamp01(options.tickAt / Math.max(1, max)) - 1, y + 2, 1.5, 11);
    }
    ctx.fillStyle = color;
    this.roundRect(ctx, x, y + 4, width * clamp01(value / max), 7, 4);
    ctx.fill();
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
    const stances = availableStances();
    const hints: Record<InterrogationStance, string> = {
      no_comment: 'B',
      measured_truth: 'ENTER',
      deflect: '←',
      calculated_bluff: 'X',
      bluff: 'ALT',
      trade_favor: '↓',
    };
    const hot = riskTier(this.state.risk) === 'blazing';
    const prompt = this.state.activePrompt;
    stances.forEach((stance, index) => {
      const rect = actions[index];
      if (!rect) return;
      const disabled = !prompt;
      const gamble = stance === 'calculated_bluff' || stance === 'bluff';
      ctx.fillStyle = disabled ? p.panel : gamble ? p.panelAlt : p.panel;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 5);
      ctx.fill();
      if (gamble && !disabled) {
        ctx.strokeStyle = this.alpha(stance === 'bluff' ? p.bad : p.warn, stance === 'bluff' && hot ? 0.95 : 0.7);
        ctx.lineWidth = stance === 'bluff' && hot ? 2 : 1;
        ctx.stroke();
      }
      // The real odds, drawn on the button: a bluff is never a hidden die roll.
      const odds = gamble && prompt
        ? stance === 'calculated_bluff'
          ? calculatedBluffChance(this.state, prompt)
          : boldBluffChance(this.state, prompt)
        : null;
      if (odds !== null && prompt) {
        const read = bluffRead(odds, prompt.hasProof);
        if (read === 'strong') {
          ctx.strokeStyle = p.good;
          ctx.lineWidth = 1.6;
          this.roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 4);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
        if (rect.w >= 72) {
          this.text(ctx, `${Math.round(odds * 100)}%`, rect.x + 7, rect.y + rect.h - 5, {
            font: `800 ${fonts.tiny}px "Courier New", monospace`,
            color: read === 'suicidal' ? p.bad : read === 'strong' ? p.good : p.dim,
            maxWidth: rect.w * 0.45,
          });
        }
      }
      this.text(ctx, stanceLabel(stance), rect.x + 7, rect.y + fonts.body + 6, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: disabled ? p.dim : stance === 'bluff' ? p.bad : stance === 'calculated_bluff' ? p.warn : stance === 'measured_truth' ? p.good : p.text,
        maxWidth: rect.w - 14,
      });
      // Narrow six-slot rails keep the label readable and drop the key hint.
      if (rect.w >= 58) {
        this.text(ctx, hints[stance], rect.x + rect.w - 7, rect.y + rect.h - 5, {
          font: `700 ${fonts.tiny}px "Courier New", monospace`,
          color: p.dim,
          align: 'right',
        });
      }
      if (this.flashSlot === index && flashActive(this.flash)) {
        const rise = flashRise(this.flash);
        ctx.strokeStyle = this.alpha(
          this.flash.kind === 'bad' ? p.bad : this.flash.kind === 'good' ? p.good : p.warn,
          0.3 + flashEnvelope(this.flash) * 0.6,
        );
        ctx.lineWidth = 1 + rise * 2;
        this.roundRect(ctx, rect.x - 1, rect.y - 1, rect.w + 2, rect.h + 2, 5);
        ctx.stroke();
        ctx.lineWidth = 1;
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
    this.text(ctx, 'TAB', speed.x + speed.w - 5, speed.y + speed.h - 5, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });

    this.text(ctx, this.state.status, footer.x + 9, footer.y + footer.h - 5, {
      font: `600 ${fonts.tiny}px Arial, sans-serif`,
      color: this.flashLife > 0 ? p.accentSoft : p.dim,
      maxWidth: footer.w * 0.6,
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

export type { InterrogationSkin, InterrogationStance, InterrogationState };
