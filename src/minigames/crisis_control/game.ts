/**
 * Crisis Control — canvas presentation.
 *
 * Draws the incident board, the exposure meter and the crew dock. Input arrives only through
 * `handleAction` / `handlePointer`; the host owns the lifecycle.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveCrisisSkin, type CrisisSkin } from './skins';
import {
  MAX_STEP_MS,
  activeIncidents,
  availableCrews,
  buildCrisisResult,
  clamp,
  clamp01,
  createCrisisState,
  dispatchCrew,
  recallCrew,
  selectIncident,
  summarizeCrisis,
  tickCrisis,
  type CrisisIncident,
  type CrisisState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CrisisLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  exposureBar: Rect;
  crewRow: Rect;
  cards: Rect[];
  buttons: Rect[];
  hint: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeCrisisLayout(width: number, height: number): CrisisLayout {
  const w = Math.max(380, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.025, 12, 32);
  const heading = clamp(h * 0.032, 15, 25);
  const body = clamp(h * 0.021, 11, 16);
  const small = clamp(h * 0.018, 9, 13);
  const tiny = clamp(h * 0.015, 8, 11);
  const title = clamp(h * 0.042, 20, 34);

  const headerH = clamp(h * 0.27, 120, 200);
  const hintH = clamp(h * 0.07, 34, 58);
  const header: Rect = { x: margin, y: margin * 0.7, w: w - margin * 2, h: headerH };
  const exposureBar: Rect = { x: header.x + 14, y: header.y + header.h - 42, w: header.w - 28, h: 16 };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 6, w: header.w, h: 6 };
  const crewRow: Rect = { x: header.x + 14, y: header.y + header.h - 76, w: header.w - 28, h: 22 };

  const top = header.y + header.h + margin * 0.7;
  const bottom = h - hintH - margin * 0.4;
  const gap = clamp(w * 0.015, 8, 20);
  const cardW = (w - margin * 2 - gap) / 2;
  const cardH = (bottom - top - gap) / 2;
  const cards: Rect[] = [];
  const buttons: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const card = {
      x: margin + col * (cardW + gap),
      y: top + row * (cardH + gap),
      w: cardW,
      h: cardH,
    };
    cards.push(card);
    buttons.push({
      x: card.x + card.w - clamp(card.w * 0.3, 96, 150) - 12,
      y: card.y + card.h - 38,
      w: clamp(card.w * 0.3, 96, 150),
      h: 26,
    });
  }

  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    exposureBar,
    crewRow,
    cards,
    buttons,
    hint: { x: margin, y: h - hintH - margin * 0.2, w: w - margin * 2, h: hintH },
    fonts: { tiny, small, body, heading, title },
  };
}

export class CrisisGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: CrisisSkin;
  private readonly state: CrisisState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: CrisisLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 2600;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveCrisisSkin(input);
    this.state = createCrisisState(input, this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'crisis_control';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: crisis control board`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeCrisisLayout(measured.width, measured.height);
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
    this.layout = computeCrisisLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number> } {
    const summary = summarizeCrisis(this.state);
    return { score: summary.score, metrics: summary.metrics };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** Arrows move the board cursor · Enter dispatch · X recall · P pause. */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (action === 'confirm' || action === 'back') this.paused = false;
      return;
    }
    if (this.state.finished) return;

    switch (action) {
      case 'up':
      case 'left':
        selectIncident(this.state, -1);
        break;
      case 'down':
      case 'right':
        selectIncident(this.state, 1);
        break;
      case 'confirm':
        this.dispatchSelected();
        break;
      case 'back':
      case 'alt':
        recallCrew(this.state);
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.state.finished) return;
    if (pointer.kind !== 'down') return;

    const active = activeIncidents(this.state);
    for (let slot = 0; slot < this.layout.cards.length; slot++) {
      const card = this.layout.cards[slot]!;
      const button = this.layout.buttons[slot]!;
      if (!inside(card, pointer.x, pointer.y)) continue;
      const incident = active[slot];
      if (!incident) return;
      this.state.selectedIncidentId = incident.id;
      if (inside(button, pointer.x, pointer.y)) {
        if (incident.assignedCrew !== null) recallCrew(this.state, incident.id);
        else dispatchCrew(this.state, incident.id);
        this.flashLife = 2600;
      }
      return;
    }
  }

  /* -------------------------------------------------------------- simulation */

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || 1280;
    const height = Math.round(rect.height) || this.host.clientHeight || 720;
    return { width: Math.max(380, width), height: Math.max(280, height) };
  }

  private applyCanvasSize(): void {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(this.size.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.size.height * dpr));
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private readonly tick = (now: number): void => {
    const dt = clamp(now - this.lastFrame, 0, MAX_STEP_MS);
    this.lastFrame = now;

    if (!this.paused && !this.state.finished) {
      tickCrisis(this.state, dt, this.callbacks.rng);
      this.flashLife = Math.max(0, this.flashLife - dt);
      this.callbacks.onProgress?.(
        clamp01(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000)),
      );
      if (this.state.finished) this.finish();
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private dispatchSelected(): void {
    dispatchCrew(this.state);
    this.flashLife = 2600;
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(buildCrisisResult(this.state, this.input, this.state.elapsedMs, false));
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Crisis Control: this display could not give the canvas a 2D context.';
    message.style.color = this.skin.palette.text;
    message.style.background = this.skin.palette.panel;
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }

  private crewFor(incident: CrisisIncident): string | null {
    if (incident.assignedCrew === null) return null;
    return this.state.crews.find((crew) => crew.id === incident.assignedCrew)?.name ?? null;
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

    this.drawHeader(ctx);
    this.drawCards(ctx);
    this.drawHint(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(8,10,9,0.55)';
      ctx.fillRect(0, 0, w, h);
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(8,10,9,0.6)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, exposureBar, crewRow, fonts } = this.layout;
    const state = this.state;
    const remaining = Math.max(
      0,
      state.config.sessionSeconds - state.elapsedMs / 1000,
    );
    const clockColor = remaining < 10 ? p.bad : remaining < 25 ? p.warn : p.text;

    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 10);
    ctx.fill();

    this.text(ctx, this.skin.venue, header.x + 14, header.y + fonts.small + 8, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.accentSoft,
      maxWidth: header.w * 0.62,
    });
    this.text(ctx, `${remaining.toFixed(0)}s`, header.x + header.w - 14, header.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: clockColor,
      align: 'right',
    });

    this.text(
      ctx,
      `EXPOSURE ${Math.round(state.exposure)}%`,
      header.x + 14,
      header.y + fonts.small + fonts.heading + 8,
      {
        font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
        color: state.exposure > 70 ? p.bad : state.exposure > 40 ? p.warn : p.text,
      },
    );
    this.text(
      ctx,
      `${state.stats.contained} contained · ${state.stats.breaches} breached · ${state.stats.dispatches} dispatched`,
      header.x + header.w - 14,
      header.y + fonts.small + fonts.heading + 8,
      {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.dim,
        align: 'right',
        maxWidth: header.w * 0.55,
      },
    );

    const barColor = state.exposure > 70 ? p.bad : state.exposure > 40 ? p.warn : p.good;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    this.roundRect(ctx, exposureBar.x, exposureBar.y, exposureBar.w, exposureBar.h, 5);
    ctx.fill();
    ctx.fillStyle = barColor;
    this.roundRect(
      ctx,
      exposureBar.x,
      exposureBar.y,
      exposureBar.w * clamp01(state.exposure / 100),
      exposureBar.h,
      5,
    );
    ctx.fill();
    this.text(ctx, '0', exposureBar.x + 4, exposureBar.y + exposureBar.h - 3, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
    });
    this.text(ctx, '100', exposureBar.x + exposureBar.w, exposureBar.y + exposureBar.h - 3, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });

    this.drawCrewDock(ctx, crewRow);

    const timeProgress = clamp01(state.elapsedMs / (state.config.sessionSeconds * 1000));
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w, timerBar.h, 3);
    ctx.fill();
    ctx.fillStyle = clockColor;
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w * timeProgress, timerBar.h, 3);
    ctx.fill();
  }

  private drawCrewDock(ctx: CanvasRenderingContext2D, rect: Rect): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const state = this.state;
    const label = `${this.skin.crewNoun.toUpperCase()} ${availableCrews(state).length}/${state.crews.length}`;
    this.text(ctx, label, rect.x, rect.y + fonts.tiny, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
    });

    let x = rect.x;
    const y = rect.y + 6;
    const chipH = rect.h - 6;
    for (const crew of state.crews) {
      const assigned = crew.assignedTo !== null;
      const cooling = !assigned && crew.cooldownUntilMs > state.elapsedMs;
      const name = assigned
        ? `${crew.name} · on ${state.incidents.find((i) => i.id === crew.assignedTo)?.label ?? 'scene'}`
        : cooling
          ? `${crew.name} · ${((crew.cooldownUntilMs - state.elapsedMs) / 1000).toFixed(1)}s`
          : `${crew.name} · free`;
      ctx.font = `700 ${fonts.tiny}px Arial, sans-serif`;
      const width = Math.min(rect.x + rect.w - x, ctx.measureText(name).width + 16);
      if (width < 40) break;
      ctx.fillStyle = assigned ? p.accent : cooling ? p.panelAlt : p.panel;
      this.roundRect(ctx, x, y, width, chipH, chipH / 2);
      ctx.fill();
      this.text(ctx, name, x + 8, y + chipH / 2 + fonts.tiny * 0.35, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: assigned ? p.ink : cooling ? p.dim : p.text,
        maxWidth: width - 12,
      });
      x += width + 6;
    }
  }

  private drawCards(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { cards, buttons, fonts } = this.layout;
    const state = this.state;
    const active = activeIncidents(state);

    cards.forEach((card, slot) => {
      const incident = active[slot];
      if (!incident) {
        ctx.strokeStyle = p.line;
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 1;
        this.roundRect(ctx, card.x + 1, card.y + 1, card.w - 2, card.h - 2, 8);
        ctx.stroke();
        ctx.setLineDash([]);
        this.text(ctx, 'BOARD CLEAR', card.x + card.w / 2, card.y + card.h / 2, {
          font: `800 ${fonts.small}px Arial, sans-serif`,
          color: p.dim,
          align: 'center',
        });
        return;
      }

      const selected = incident.id === state.selectedIncidentId;
      const pad = clamp(card.w * 0.03, 10, 18);
      const colour = incident.severity > 70 ? p.bad : incident.severity > 40 ? p.warn : p.good;

      ctx.fillStyle = selected ? p.panelAlt : p.panel;
      this.roundRect(ctx, card.x, card.y, card.w, card.h, 8);
      ctx.fill();
      ctx.strokeStyle = selected ? p.accent : p.line;
      ctx.lineWidth = selected ? 2.5 : 1;
      this.roundRect(ctx, card.x + 1, card.y + 1, card.w - 2, card.h - 2, 7);
      ctx.stroke();

      this.text(ctx, incident.label, card.x + pad, card.y + pad + fonts.body, {
        font: `800 ${fonts.body}px Arial, sans-serif`,
        color: p.text,
        maxWidth: card.w * 0.62,
      });
      this.text(ctx, `${Math.round(incident.severity)}%`, card.x + card.w - pad, card.y + pad + fonts.body, {
        font: `800 ${fonts.heading}px Arial, sans-serif`,
        color: colour,
        align: 'right',
      });

      const barY = card.y + pad + fonts.body + 14;
      const barW = card.w - pad * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      this.roundRect(ctx, card.x + pad, barY, barW, 12, 6);
      ctx.fill();
      ctx.fillStyle = colour;
      this.roundRect(ctx, card.x + pad, barY, barW * clamp01(incident.severity / 100), 12, 6);
      ctx.fill();

      const crew = this.crewFor(incident);
      this.text(
        ctx,
        crew ? `${crew} containing` : `UNMANNED · +${state.config.escalationRate.toFixed(1)}%/s`,
        card.x + pad,
        barY + 30,
        {
          font: `700 ${fonts.small}px Arial, sans-serif`,
          color: crew ? p.good : p.warn,
          maxWidth: card.w * 0.6,
        },
      );

      const button = buttons[slot]!;
      ctx.fillStyle = crew ? p.panelAlt : p.accent;
      this.roundRect(ctx, button.x, button.y, button.w, button.h, 6);
      ctx.fill();
      this.text(
        ctx,
        crew ? this.skin.recallLabel.toUpperCase() : this.skin.dispatchLabel.toUpperCase(),
        button.x + button.w / 2,
        button.y + button.h / 2 + fonts.tiny * 0.35,
        {
          font: `800 ${fonts.tiny}px Arial, sans-serif`,
          color: crew ? p.text : p.ink,
          align: 'center',
          maxWidth: button.w - 12,
        },
      );
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    const showStatus = this.flashLife > 0 || this.state.lastOutcome === 'bad';
    const text = showStatus
      ? this.state.status
      : '↑↓ select · Enter dispatch · X recall · P pause';
    this.text(ctx, text, hint.x, hint.y + fonts.body, {
      font: `600 ${fonts.small}px Arial, sans-serif`,
      color:
        this.state.lastOutcome === 'good'
          ? p.good
          : this.state.lastOutcome === 'bad'
            ? p.bad
            : p.accentSoft,
      maxWidth: hint.w,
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
    if (options.maxWidth !== undefined) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
  ): void {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
