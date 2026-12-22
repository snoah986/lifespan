/**
 * Music Composition — canvas presentation.
 *
 * The class owns the canvas, the animation loop and the hit-test geometry, so `destroy()` frees
 * all of it. Input only arrives through `handleAction` / `handlePointer`; no DOM listeners live
 * here. The set has no countdown clock: each part waits for the player to place a phrase, and the
 * session ends after the last tune's review card.
 */
import {
  gradeForScore,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
  type MinigamePointer,
  type MinigameSessionCallbacks,
} from '../types';
import { resolveMusicSkin, type MusicPalette, type MusicSkin } from './skins';
import {
  REGISTER_INFO,
  SECTIONS_PER_TUNE,
  SHAPE_INFO,
  buildResult,
  clamp,
  clamp01,
  computeScore,
  continueFromReview,
  createMusicConfig,
  createMusicState,
  currentSection,
  cycleOption,
  metricsFrom,
  placeSelected,
  qualityBand,
  selectOption,
  type MusicState,
  type Phrase,
  type RegisterId,
  type ShapeId,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MusicFonts {
  readonly tiny: number;
  readonly small: number;
  readonly body: number;
  readonly heading: number;
  readonly huge: number;
}

export interface MusicLayout {
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  readonly gap: number;
  readonly header: Rect;
  readonly instruction: Rect;
  readonly brief: Rect;
  readonly timeline: Rect;
  readonly optionRects: Rect[];
  readonly hint: Rect;
  readonly reviewPanel: Rect;
  readonly nextRect: Rect;
  readonly fonts: MusicFonts;
}

const MAX_FRAME_MS = 100;

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeMusicLayout(width: number, height: number): MusicLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.028, 14, 46);
  const top = margin * 0.6;
  const gap = clamp(h * 0.014, 6, 14);
  const headerH = clamp(h * 0.1, 56, 96);
  const instructionH = clamp(h * 0.055, 34, 54);
  const briefH = clamp(h * 0.095, 54, 92);
  const timelineH = clamp(h * 0.13, 72, 128);
  const hintH = clamp(h * 0.05, 26, 42);

  const heading = clamp(h * 0.036, 16, 36);
  const huge = clamp(h * 0.075, 24, 70);
  const body = clamp(h * 0.023, 11, 22);
  const small = clamp(h * 0.019, 10, 18);
  const tiny = clamp(h * 0.016, 9, 14);

  const header: Rect = { x: margin, y: top, w: w - margin * 2, h: headerH };
  const instruction: Rect = { x: margin, y: header.y + header.h + gap * 0.5, w: w - margin * 2, h: instructionH };
  const brief: Rect = { x: margin, y: instruction.y + instruction.h + gap * 0.5, w: w - margin * 2, h: briefH };
  const timeline: Rect = { x: margin, y: brief.y + brief.h + gap * 0.6, w: w - margin * 2, h: timelineH };
  const hint: Rect = { x: margin, y: h - hintH - margin * 0.4, w: w - margin * 2, h: hintH };

  const optionsTop = timeline.y + timeline.h + gap;
  const optionsBottom = hint.y - gap;
  const optionsH = Math.max(80, optionsBottom - optionsTop);
  const cardW = Math.max(80, (w - margin * 2 - gap * 3) / 4);
  const optionRects: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    optionRects.push({ x: margin + i * (cardW + gap), y: optionsTop, w: cardW, h: optionsH });
  }

  const buttonW = clamp(w * 0.26, 190, 420);
  const buttonH = clamp(h * 0.075, 40, 74);
  const nextRect: Rect = { x: w / 2 - buttonW / 2, y: hint.y - buttonH - gap * 1.5, w: buttonW, h: buttonH };
  const panelTop = header.y + header.h + gap * 1.5;
  const reviewPanel: Rect = {
    x: margin * 2,
    y: panelTop,
    w: w - margin * 4,
    h: Math.max(120, nextRect.y - gap * 1.5 - panelTop),
  };

  return {
    width: w,
    height: h,
    margin,
    gap,
    header,
    instruction,
    brief,
    timeline,
    optionRects,
    hint,
    reviewPanel,
    nextRect,
    fonts: { tiny, small, body, heading, huge },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

function qualityColor(quality: number, palette: MusicPalette): string {
  const band = qualityBand(quality);
  if (band === 'perfect') return palette.good;
  if (band === 'close') return palette.accentSoft;
  if (band === 'partial') return palette.warn;
  return palette.bad;
}

export class MusicCompositionGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: MusicSkin;
  private readonly state: MusicState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: MusicLayout;

  private raf = 0;
  private lastFrame = 0;
  private elapsedMs = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private flash: Flash | null = null;
  private pointerX = -1;
  private pointerY = -1;
  private size = { width: 0, height: 0 };

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveMusicSkin(input);
    // The room is dated by the life being lived, not by the year the skin was written for.
    this.skin = { ...this.skin, venue: this.skin.venue.replace(/· (19|20)\d\d$/, `· ${input.year}`) };
    this.state = createMusicState(createMusicConfig(input), this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'music_composition';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: build a tune part by part`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeMusicLayout(measured.width, measured.height);
    this.applyCanvasSize();
    if (!this.ctx) this.showFailure();
  }

  /* --------------------------------------------------------------- lifecycle */

  start(): void {
    if (this.destroyed) return;
    this.lastFrame = performance.now();
    this.reportProgress();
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
    this.layout = computeMusicLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    return {
      score: clamp01(computeScore(this.state)),
      metrics: metricsFrom(this.state),
      status: this.state.phase,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /**
   * Controls: ←/→ (or ↑/↓) choose a phrase, Enter/Space places it, P/Start pauses.
   * On the review card, Enter/Back (or a click on the button) moves on.
   */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') {
      if (this.state.finished) return;
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (action === 'confirm' || action === 'back') {
        this.paused = false;
        this.lastFrame = performance.now();
      }
      return;
    }
    if (this.state.finished) return;

    if (this.state.phase === 'review') {
      if (action === 'confirm' || action === 'back' || action === 'alt') this.advanceReview();
      return;
    }

    switch (action) {
      case 'left':
      case 'up':
        cycleOption(this.state, -1);
        break;
      case 'right':
      case 'down':
        cycleOption(this.state, 1);
        break;
      case 'confirm':
        this.placeCurrent();
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    this.pointerX = pointer.x;
    this.pointerY = pointer.y;
    if (pointer.kind !== 'down' || this.paused || this.state.finished) return;

    if (this.state.phase === 'review') {
      if (inside(this.layout.nextRect, pointer.x, pointer.y)) this.advanceReview();
      return;
    }

    const index = this.layout.optionRects.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    const count = currentSection(this.state)?.options.length ?? 0;
    if (index >= 0 && index < count) {
      selectOption(this.state, index);
      this.placeCurrent();
    }
  }

  /* -------------------------------------------------------------- simulation */

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || 1280;
    const height = Math.round(rect.height) || this.host.clientHeight || 720;
    return { width: Math.max(360, width), height: Math.max(260, height) };
  }

  private applyCanvasSize(): void {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(this.size.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.size.height * dpr));
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private readonly tick = (now: number): void => {
    if (this.destroyed) return;
    const dt = clamp(now - this.lastFrame, 0, MAX_FRAME_MS);
    this.lastFrame = now;
    if (!this.paused && !this.state.finished) this.elapsedMs += dt;
    if (this.flash) {
      this.flash.life -= dt;
      if (this.flash.life <= 0) this.flash = null;
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private reportProgress(): void {
    const total = Math.max(1, this.state.config.tuneCount * SECTIONS_PER_TUNE);
    this.callbacks.onProgress?.(clamp01(this.state.completedSections / total));
  }

  private placeCurrent(): void {
    const outcome = placeSelected(this.state);
    if (outcome.kind === 'idle') return;
    const band = qualityBand(outcome.quality);
    const label =
      band === 'perfect'
        ? 'Fits the brief'
        : band === 'close'
          ? 'Nearly fits'
          : band === 'partial'
            ? 'Partly fits'
            : 'Misses the brief';
    this.setFlash(`${label} · ${Math.round(outcome.quality * 100)}%`, qualityColor(outcome.quality, this.skin.palette));
    this.reportProgress();
  }

  private advanceReview(): void {
    const outcome = continueFromReview(this.state, this.callbacks.rng);
    if (outcome === 'next') {
      this.setFlash(`New brief: ${this.state.brief.title}`, this.skin.palette.accentSoft);
      this.reportProgress();
    } else if (outcome === 'finished') {
      this.reportProgress();
      this.finish();
    }
  }

  private setFlash(text: string, color: string): void {
    this.flash = { text, color, life: 1500 };
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    const result = buildResult(this.input, this.state, this.skin, {
      autoResolved: false,
      completed: true,
      durationMs: this.elapsedMs,
    });
    this.callbacks.onFinish(result);
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Music Composition: this display could not give the canvas a 2D context.';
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
    const { width: w, height: h } = this.layout;
    const p = this.skin.palette;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, p.bg);
    bg.addColorStop(1, p.bgDeep);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (this.state.phase === 'finished') this.drawFinished(ctx);
    else if (this.state.phase === 'review') this.drawReview(ctx);
    else this.drawCompose(ctx);

    if (this.paused && !this.state.finished) {
      ctx.fillStyle = 'rgba(6,8,12,0.82)';
      ctx.fillRect(0, 0, w, h);
      const pw = Math.min(w * 0.6, 760);
      const ph = Math.min(h * 0.3, 220);
      const px = (w - pw) / 2;
      const py = (h - ph) / 2;
      ctx.fillStyle = p.panel;
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 3;
      ctx.strokeRect(px + 1.5, py + 1.5, pw - 3, ph - 3);
      this.text(ctx, 'PAUSED', w / 2, py + ph * 0.46, {
        font: `800 ${this.layout.fonts.huge}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(ctx, 'Press P or Enter to carry on', w / 2, py + ph * 0.7, {
        font: `700 ${this.layout.fonts.body}px Arial, sans-serif`,
        color: p.dim,
        align: 'center',
      });
    }
  }

  private drawCompose(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { instruction, fonts } = this.layout;
    this.drawHeader(ctx, 'compose');

    ctx.fillStyle = p.panel;
    ctx.fillRect(instruction.x, instruction.y, instruction.w, instruction.h);
    const sentence = 'Pick one phrase for each part of the tune to match the shape and range the brief asks for.';
    const baseline = instruction.y + instruction.h / 2 + fonts.small * 0.36;
    this.text(ctx, sentence, instruction.x + 12, baseline, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.text,
      maxWidth: this.flash ? instruction.w * 0.66 : instruction.w - 24,
    });
    if (this.flash) {
      ctx.globalAlpha = clamp(this.flash.life / 400, 0, 1);
      this.text(ctx, this.flash.text, instruction.x + instruction.w - 12, baseline, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: this.flash.color,
        align: 'right',
        maxWidth: instruction.w * 0.32,
      });
      ctx.globalAlpha = 1;
    }

    this.drawBrief(ctx);
    this.drawTimeline(ctx);
    this.drawOptions(ctx);
    this.drawHint(ctx, '← → choose a phrase · Enter places it · click a phrase · P pause');
  }

  private drawHeader(ctx: CanvasRenderingContext2D, mode: 'compose' | 'review' | 'finished'): void {
    const p = this.skin.palette;
    const { header, fonts } = this.layout;

    this.text(ctx, this.skin.venue, header.x, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: header.w * 0.66,
    });
    const score = computeScore(this.state);
    this.text(ctx, `${Math.round(score * 100)}%`, header.x + header.w, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });

    if (mode === 'finished') {
      this.text(ctx, 'SET COMPLETE', header.x, header.y + header.h - 4, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.dim,
      });
      return;
    }

    const tuneNo = Math.min(this.state.tuneIndex + 1, this.state.config.tuneCount);
    this.text(ctx, `TUNE ${tuneNo} OF ${this.state.config.tuneCount} · ${this.state.brief.title}`, header.x, header.y + header.h - 4, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.dim,
      maxWidth: header.w * 0.6,
    });

    const radius = clamp(fonts.small * 0.55, 5, 12);
    const dotGap = radius * 0.7;
    const totalW = SECTIONS_PER_TUNE * radius * 2 + (SECTIONS_PER_TUNE - 1) * dotGap;
    const startX = header.x + header.w - totalW + radius;
    const y = header.y + header.h - radius - 6;
    const partLabel =
      mode === 'compose'
        ? `PART ${this.state.sectionIndex + 1} OF ${SECTIONS_PER_TUNE}`
        : 'TUNE SCORED';
    this.text(ctx, partLabel, header.x + header.w - totalW - 12, y + fonts.tiny * 0.35, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });
    for (let i = 0; i < SECTIONS_PER_TUNE; i++) {
      const result = this.state.currentResults[i];
      const active = i === this.state.sectionIndex && mode === 'compose' && !result;
      ctx.beginPath();
      ctx.arc(startX + i * (radius * 2 + dotGap), y, radius, 0, Math.PI * 2);
      ctx.fillStyle = result ? qualityColor(result.quality, p) : active ? p.accent : p.panel;
      ctx.fill();
      ctx.strokeStyle = result || active ? p.text : p.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  private drawBrief(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { brief, fonts } = this.layout;
    const section = currentSection(this.state);
    if (!section) return;

    ctx.fillStyle = p.panel;
    ctx.fillRect(brief.x, brief.y, brief.w, brief.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(brief.x + 0.5, brief.y + 0.5, brief.w - 1, brief.h - 1);

    const pad = clamp(brief.h * 0.14, 6, 14);
    const chipGap = pad * 0.6;
    const chipH = Math.max(18, (brief.h - pad * 2 - chipGap) / 2);
    const chipFont = `700 ${fonts.small}px Arial, sans-serif`;
    const shapeInfo = SHAPE_INFO[section.shape as ShapeId];
    const rangeInfo = REGISTER_INFO[section.register as RegisterId];
    const line1 = `PART ${section.index + 1} · ${section.name.toUpperCase()} — SHAPE: ${shapeInfo.label} (${shapeInfo.blurb})`;
    const line2 = `RANGE: ${rangeInfo.label} · ${this.skin.instrument}`;
    this.drawChip(ctx, line1, brief.x + pad, brief.y + pad, brief.w - pad * 2, chipH, chipFont, p.accent, p.card, p.text);
    this.drawChip(ctx, line2, brief.x + pad, brief.y + pad + chipH + chipGap, brief.w - pad * 2, chipH, chipFont, p.accent, p.cardAlt, p.text);
  }

  private drawChip(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxW: number,
    h: number,
    font: string,
    stroke: string,
    fill: string,
    color: string,
  ): void {
    ctx.save();
    ctx.font = font;
    const measured = ctx.measureText(text).width;
    const w = Math.min(maxW, Math.max(60, measured + 20));
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 10, y + h / 2, w - 20);
    ctx.restore();
  }

  private drawTimeline(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { timeline, fonts, gap } = this.layout;
    const slotW = (timeline.w - gap * 3) / 4;
    const sections = this.state.brief.sections;

    for (let i = 0; i < SECTIONS_PER_TUNE; i++) {
      const slot: Rect = { x: timeline.x + i * (slotW + gap), y: timeline.y, w: slotW, h: timeline.h };
      const section = sections[i];
      const result = this.state.currentResults[i];
      const isCurrent = this.state.phase === 'compose' && i === this.state.sectionIndex;
      const placed = result !== undefined && section !== undefined;

      ctx.fillStyle = isCurrent ? p.card : p.panel;
      ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
      ctx.strokeStyle = isCurrent ? p.accent : placed ? qualityColor(result.quality, p) : p.line;
      ctx.lineWidth = isCurrent ? 3 : placed ? 2 : 1;
      ctx.strokeRect(slot.x + 1, slot.y + 1, slot.w - 2, slot.h - 2);

      const pad = clamp(slot.h * 0.1, 5, 10);
      const head = section ? section.name : `Part ${i + 1}`;
      this.text(ctx, head, slot.x + pad, slot.y + pad + fonts.tiny, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: isCurrent ? p.accentSoft : p.dim,
        maxWidth: slot.w * 0.6,
      });

      if (result !== undefined && section !== undefined) {
        this.text(ctx, `${Math.round(result.quality * 100)}%`, slot.x + slot.w - pad, slot.y + pad + fonts.tiny, {
          font: `800 ${fonts.small}px "Arial Black", Arial, sans-serif`,
          color: qualityColor(result.quality, p),
          align: 'right',
        });
        const phrase: Phrase | undefined = section.options[result.optionIndex] ?? section.options[0];
        const chartRect: Rect = {
          x: slot.x + pad,
          y: slot.y + pad + fonts.tiny + pad * 0.5,
          w: slot.w - pad * 2,
          h: Math.max(20, slot.h - (fonts.tiny + pad * 2.5)),
        };
        if (phrase) {
          this.drawChart(ctx, phrase, chartRect, section.register, p, p.accentSoft, p.accent, `700 ${fonts.tiny}px "Courier New", monospace`);
        }
      } else if (isCurrent) {
        this.text(ctx, 'NOW', slot.x + slot.w - pad, slot.y + pad + fonts.tiny, {
          font: `700 ${fonts.tiny}px "Courier New", monospace`,
          color: p.accent,
          align: 'right',
        });
        this.text(ctx, 'Choose a phrase below', slot.x + slot.w / 2, slot.y + slot.h * 0.62, {
          font: `${fonts.small}px Arial, sans-serif`,
          color: p.dim,
          align: 'center',
          maxWidth: slot.w - pad * 2,
        });
      } else {
        this.text(ctx, 'up next', slot.x + slot.w - pad, slot.y + pad + fonts.tiny, {
          font: `${fonts.tiny}px Arial, sans-serif`,
          color: p.dim,
          align: 'right',
        });
      }
    }
  }

  private drawOptions(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { optionRects, fonts } = this.layout;
    const section = currentSection(this.state);
    if (!section) return;
    const letters = ['A', 'B', 'C', 'D'];

    optionRects.forEach((rect, index) => {
      const phrase = section.options[index];
      if (!phrase) return;
      const selected = index === this.state.selectedOption;
      const hovered = inside(rect, this.pointerX, this.pointerY);

      ctx.fillStyle = selected ? p.card : p.panel;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = selected ? p.accent : hovered ? p.accentSoft : p.line;
      ctx.lineWidth = selected ? 3 : hovered ? 2 : 1;
      ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
      if (selected) {
        ctx.fillStyle = p.accent;
        ctx.fillRect(rect.x, rect.y, rect.w, clamp(rect.h * 0.035, 5, 10));
      }

      const pad = clamp(rect.w * 0.045, 8, 18);
      const titleY = rect.y + pad + fonts.body + (selected ? clamp(rect.h * 0.02, 2, 6) : 0);
      this.text(ctx, `PHRASE ${letters[index] ?? ''}`, rect.x + pad, titleY, {
        font: `800 ${fonts.body}px "Arial Black", Arial, sans-serif`,
        color: selected ? p.accent : p.text,
        maxWidth: rect.w * 0.5,
      });
      const beats = phrase.beats.reduce((total, value) => total + value, 0);
      this.text(ctx, `${phrase.degrees.length} notes · ${beats} beats`, rect.x + rect.w - pad, titleY, {
        font: `${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        align: 'right',
      });

      const chartTop = titleY + pad * 0.8;
      const chartRect: Rect = {
        x: rect.x + pad,
        y: chartTop,
        w: rect.w - pad * 2,
        h: Math.max(40, rect.y + rect.h - pad - chartTop),
      };
      this.drawChart(
        ctx,
        phrase,
        chartRect,
        section.register,
        p,
        selected ? p.accent : p.accentSoft,
        selected ? p.accentSoft : p.accent,
        `700 ${fonts.tiny}px "Courier New", monospace`,
      );
      if (selected) {
        this.text(ctx, 'PRESS ENTER', rect.x + pad, rect.y + rect.h - pad * 0.35, {
          font: `700 ${fonts.tiny}px "Courier New", monospace`,
          color: p.accent,
        });
      }
    });
  }

  private drawReview(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { reviewPanel: panel, nextRect, fonts } = this.layout;
    this.drawHeader(ctx, 'review');
    const tune = this.state.tunes[this.state.tunes.length - 1];
    if (!tune) return;

    ctx.fillStyle = p.panel;
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(panel.x + 1, panel.y + 1, panel.w - 2, panel.h - 2);

    const pad = clamp(panel.w * 0.025, 12, 32);
    const titleSize = clamp(fonts.heading * 1.15, 18, 40);
    this.text(ctx, `TUNE COMPLETE · ${tune.title}`, panel.x + pad, panel.y + pad + titleSize, {
      font: `800 ${titleSize}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: panel.w - pad * 2,
    });

    const sections = this.state.brief.sections;
    const rowsTop = panel.y + pad * 2 + titleSize;
    const totalH = clamp(panel.h * 0.24, 60, 150);
    const rowsH = Math.max(80, panel.y + panel.h - pad - totalH - rowsTop);
    const rowH = rowsH / SECTIONS_PER_TUNE;
    const colNameX = panel.x + pad;
    const colShapeX = panel.x + panel.w * 0.45;
    const colFitX = panel.x + panel.w * 0.63;
    const colBarX = panel.x + panel.w * 0.79;
    const colBarW = panel.x + panel.w - pad - colBarX;

    for (let i = 0; i < SECTIONS_PER_TUNE; i++) {
      const section = sections[i];
      const result = tune.sections[i];
      const y = rowsTop + i * rowH;
      ctx.fillStyle = i % 2 === 0 ? p.cardAlt : p.card;
      ctx.fillRect(panel.x + pad * 0.6, y + 2, panel.w - pad * 1.2, rowH - 4);
      const mid = y + rowH / 2;
      const name = section
        ? `${i + 1}. ${section.name} — ${SHAPE_INFO[section.shape].label} · ${REGISTER_INFO[section.register].label}`
        : `Part ${i + 1}`;
      this.text(ctx, name, colNameX, mid + fonts.small * 0.35, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.text,
        maxWidth: panel.w * 0.4,
      });
      if (!result) continue;
      this.text(ctx, `Shape ${Math.round(result.shapeScore * 100)}%`, colShapeX, mid + fonts.small * 0.35, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.accentSoft,
        maxWidth: panel.w * 0.16,
      });
      this.text(ctx, `Range ${Math.round(result.fitScore * 100)}%`, colFitX, mid + fonts.small * 0.35, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.accentSoft,
        maxWidth: panel.w * 0.14,
      });
      const barH = clamp(rowH * 0.28, 8, 22);
      ctx.fillStyle = p.line;
      ctx.fillRect(colBarX, mid - barH / 2, colBarW, barH);
      ctx.fillStyle = qualityColor(result.quality, p);
      ctx.fillRect(colBarX, mid - barH / 2, colBarW * clamp01(result.quality), barH);
    }

    const totalTop = panel.y + panel.h - pad - totalH;
    ctx.fillStyle = p.card;
    ctx.fillRect(panel.x + pad, totalTop, panel.w - pad * 2, totalH);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(panel.x + pad + 1, totalTop + 1, panel.w - pad * 2 - 2, totalH - 2);
    const big = clamp(totalH * 0.46, 22, 64);
    this.text(ctx, 'TUNE SCORE', panel.x + pad * 2, totalTop + totalH * 0.34, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.dim,
    });
    this.text(ctx, `${Math.round(tune.score * 100)}%`, panel.x + pad * 2, totalTop + totalH * 0.84, {
      font: `800 ${big}px "Arial Black", Arial, sans-serif`,
      color: qualityColor(tune.score, p),
    });
    const setAvg =
      this.state.tunes.length > 0
        ? this.state.tunes.reduce((total, entry) => total + entry.score, 0) / this.state.tunes.length
        : 0;
    this.text(ctx, `Shape ${Math.round(tune.shapeAvg * 100)}% · Range ${Math.round(tune.fitAvg * 100)}%`, panel.x + panel.w - pad * 2, totalTop + totalH * 0.42, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: p.text,
      align: 'right',
      maxWidth: panel.w * 0.55,
    });
    this.text(ctx, `SET SO FAR ${Math.round(setAvg * 100)}% · TUNE ${this.state.tunes.length} OF ${this.state.config.tuneCount}`, panel.x + panel.w - pad * 2, totalTop + totalH * 0.78, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
      maxWidth: panel.w * 0.55,
    });

    const final = this.state.tunes.length >= this.state.config.tuneCount;
    const hovered = inside(nextRect, this.pointerX, this.pointerY);
    ctx.fillStyle = hovered ? p.accentSoft : p.accent;
    ctx.fillRect(nextRect.x, nextRect.y, nextRect.w, nextRect.h);
    ctx.strokeStyle = p.text;
    ctx.lineWidth = 2;
    ctx.strokeRect(nextRect.x + 1, nextRect.y + 1, nextRect.w - 2, nextRect.h - 2);
    this.text(ctx, final ? 'FINISH SET (Enter)' : 'NEXT TUNE (Enter)', nextRect.x + nextRect.w / 2, nextRect.y + nextRect.h / 2 + fonts.body * 0.36, {
      font: `800 ${fonts.body}px "Arial Black", Arial, sans-serif`,
      color: p.ink,
      align: 'center',
      maxWidth: nextRect.w - 20,
    });
    this.drawHint(ctx, 'Enter continues · P pause');
  }

  private drawFinished(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { reviewPanel: panel, fonts, gap } = this.layout;
    this.drawHeader(ctx, 'finished');
    const score = computeScore(this.state);
    const grade = gradeForScore(score);

    ctx.fillStyle = p.panel;
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(panel.x + 1, panel.y + 1, panel.w - 2, panel.h - 2);

    const pad = clamp(panel.w * 0.025, 12, 32);
    const centerX = panel.x + panel.w / 2;
    this.text(ctx, 'SET COMPLETE', centerX, panel.y + pad + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.dim,
      align: 'center',
    });
    const huge = fonts.huge * 1.5;
    const scoreY = panel.y + pad + fonts.heading + huge + 10;
    this.text(ctx, `${Math.round(score * 100)}%`, centerX, scoreY, {
      font: `800 ${huge}px "Arial Black", Arial, sans-serif`,
      color: qualityColor(score, p),
      align: 'center',
    });
    const gradeY = scoreY + fonts.body + 14;
    this.text(ctx, grade.toUpperCase(), centerX, gradeY, {
      font: `800 ${fonts.body}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      align: 'center',
    });

    const metrics = metricsFrom(this.state);
    const statLine = `Shape ${Math.round((metrics.shapeScore ?? 0) * 100)}% · Range ${Math.round((metrics.fitScore ?? 0) * 100)}% · ${this.state.tunes.length} tune${this.state.tunes.length === 1 ? '' : 's'}`;
    const statY = gradeY + fonts.body * 1.8;
    this.text(ctx, statLine, centerX, statY, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: p.text,
      align: 'center',
    });

    const tunes = this.state.tunes;
    const columns = tunes.length > 4 ? 2 : 1;
    const rows = Math.max(1, Math.ceil(tunes.length / columns));
    const listTop = statY + gap * 2;
    const listBottom = panel.y + panel.h - pad;
    const rowH = Math.min(clamp(panel.h * 0.09, 24, 56), (listBottom - listTop) / rows);
    const colW = (panel.w - pad * 4) / columns;
    tunes.forEach((tune, index) => {
      const col = Math.floor(index / rows);
      const row = index % rows;
      const x = panel.x + pad * 2 + col * (colW + pad);
      const y = listTop + row * rowH;
      this.text(ctx, `${String(index + 1).padStart(2, '0')} · ${tune.title}`, x, y + rowH * 0.68, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.text,
        maxWidth: colW * 0.76,
      });
      this.text(ctx, `${Math.round(tune.score * 100)}%`, x + colW, y + rowH * 0.68, {
        font: `800 ${fonts.small}px "Arial Black", Arial, sans-serif`,
        color: qualityColor(tune.score, p),
        align: 'right',
      });
    });

    this.drawHint(ctx, 'Session finished · shape and range decide the score');
  }

  private drawHint(ctx: CanvasRenderingContext2D, label: string): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(hint.x + 0.5, hint.y + 0.5, hint.w - 1, hint.h - 1);
    this.text(ctx, label, hint.x + 12, hint.y + hint.h / 2 + fonts.small * 0.35, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.text,
      maxWidth: hint.w - 24,
    });
  }

  private drawChart(
    ctx: CanvasRenderingContext2D,
    phrase: Phrase,
    rect: Rect,
    register: RegisterId,
    palette: MusicPalette,
    lineColor: string,
    noteColor: string,
    rowFont: string,
  ): void {
    const range = REGISTER_INFO[register];
    const labelW = rect.w > 180 ? rect.w * 0.09 : 0;
    const chartX = rect.x + labelW;
    const chartW = Math.max(20, rect.w - labelW);
    const rowH = rect.h / 5;
    const rowCenter = (degree: number) => rect.y + rect.h * (1 - (degree + 0.5) / 5);

    // Shade the rows the brief allows.
    const bandTop = rect.y + rect.h * (1 - (range.high + 1) / 5);
    const bandBottom = rect.y + rect.h * (1 - range.low / 5);
    ctx.fillStyle = palette.band;
    ctx.fillRect(rect.x, bandTop, rect.w, bandBottom - bandTop);

    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const y = Math.round(rect.y + rowH * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(rect.x, y);
      ctx.lineTo(rect.x + rect.w, y);
      ctx.stroke();
    }
    if (labelW > 0) {
      for (let degree = 0; degree < 5; degree++) {
        this.text(ctx, String(degree + 1), rect.x + labelW * 0.45, rowCenter(degree) + rowH * 0.12, {
          font: rowFont,
          color: palette.dim,
          align: 'center',
        });
      }
    }

    if (phrase.degrees.length === 0) return;
    const totalBeats = phrase.beats.reduce((total, value) => total + value, 0) || phrase.degrees.length;
    const points: Array<{ x: number; y: number }> = [];
    let cumulative = 0;
    for (let i = 0; i < phrase.degrees.length; i++) {
      const beat = phrase.beats[i] ?? 1;
      const rawX = chartX + chartW * ((cumulative + beat * 0.5) / totalBeats);
      const degree = phrase.degrees[i] ?? 0;
      points.push({
        x: clamp(rawX, chartX + 4, chartX + chartW - 4),
        y: rowCenter(clamp(degree, 0, 4)),
      });
      cumulative += beat;
    }

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = Math.max(2, rect.h * 0.018);
    ctx.beginPath();
    points.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
    ctx.stroke();

    const radius = clamp(Math.min(chartW, rect.h) * 0.09, 4, 12);
    for (const point of points) {
      ctx.fillStyle = noteColor;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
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
    if (options.maxWidth !== undefined) {
      ctx.fillText(value, x, y, options.maxWidth);
    } else {
      ctx.fillText(value, x, y);
    }
    ctx.restore();
  }
}
