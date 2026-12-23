/**
 * Courtroom Trial — canvas presentation.
 *
 * Judge, jury, witness stand and exhibit deck. Inputs arrive only through the module handle.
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
  streakGlow,
  tickFlash,
  triggerFlash,
} from '../shared/flash';
import { FRESH_GROUND_RELEVANCE } from './logic';
import { resolveCourtSkin, type CourtSkin } from './skins';
import {
  MAX_COURT_STEP_MS,
  availableCourtActions,
  askMore,
  advanceWitnessLine,
  buildCourtResult,
  clamp,
  clamp01,
  courtActionLabel,
  courtScore,
  courtTagLine,
  createCourtState,
  objectionBand,
  objectionSway,
  currentSelection,
  executeCourtAction,
  selectedExhibit,
  selectedWitness,
  selectCourtItem,
  selectPanel,
  summarizeCourt,
  tickCourt,
  toggleCourtSpeed,
  witnessTell,
  type CourtAction,
  type CourtPanel,
  type CourtState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Header columns: case label on the left, jury/composure readout on the right, no overlap. */
export function courtHeaderColumns(width: number) {
  return splitHudColumns(width);
}

export interface CourtLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  court: Rect;
  witness: Rect;
  deck: Rect;
  footer: Rect;
  cards: Rect[];
  actions: Rect[];
  speedButton: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeCourtLayout(width: number, height: number): CourtLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.018, 9, 28);
  const gap = clamp(w * 0.012, 7, 16);
  const headerH = clamp(h * 0.105, 48, 104);
  const footerH = clamp(h * 0.115, 52, 100);
  const deckH = clamp(h * 0.2, 72, 158);
  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const deck: Rect = { x: margin, y: footer.y - deckH - gap, w: w - margin * 2, h: deckH };
  const bodyTop = header.y + header.h + gap;
  const bodyH = Math.max(70, deck.y - bodyTop - gap);
  const courtW = w < 760 ? w * 0.52 : w * 0.58;
  const court: Rect = { x: margin, y: bodyTop, w: courtW, h: bodyH };
  const witness: Rect = { x: court.x + court.w + gap, y: bodyTop, w: w - margin - (court.x + court.w + gap), h: bodyH };

  const cardGap = gap * 0.7;
  const cardW = (deck.w - cardGap * 7) / 6;
  const cards: Rect[] = [];
  for (let index = 0; index < 6; index++) {
    cards.push({ x: deck.x + cardGap + index * (cardW + cardGap), y: deck.y + 24, w: cardW, h: deck.h - 31 });
  }
  const actionGap = gap * 0.7;
  const actionW = (footer.w - actionGap * 5) / 5;
  const actions: Rect[] = [];
  for (let index = 0; index < 5; index++) {
    actions.push({ x: footer.x + actionGap + index * (actionW + actionGap), y: footer.y + 8, w: actionW, h: footer.h - 16 });
  }
  const speedButton: Rect = {
    x: deck.x + deck.w - clamp(w * 0.075, 60, 88),
    y: deck.y + 5,
    w: clamp(w * 0.07, 56, 82),
    h: clamp(h * 0.03, 16, 24),
  };

  const title = clamp(h * 0.038, 17, 34);
  return {
    width: w,
    height: h,
    margin,
    header,
    court,
    witness,
    deck,
    footer,
    cards,
    actions,
    speedButton,
    fonts: {
      tiny: clamp(h * 0.0135, 7, 11),
      small: clamp(h * 0.017, 8, 13),
      body: clamp(h * 0.021, 10, 16),
      heading: clamp(h * 0.027, 13, 23),
      title,
    },
  };
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function pct(value: number): string {
  return `${Math.round(clamp(value, 0, 100))}%`;
}

export class CourtroomTrialGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: CourtSkin;
  private readonly state: CourtState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly startedAt: number;
  private layout: CourtLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 2000;
  private readonly flash = createFlash();

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveCourtSkin(input);
    this.state = createCourtState(input, this.skin, callbacks.rng);
    this.startedAt = performance.now();

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'courtroom_trial';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: courtroom trial`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeCourtLayout(measured.width, measured.height);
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
    this.layout = computeCourtLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarizeCourt(this.state);
    return { score: summary.score, metrics: summary.metrics, status: this.state.status };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** ↑↓ item · ←→ panel · [ speed · ] swing the jury · Enter present or cross · X object · B plea · P pause. */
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
      case 'up':
        selectCourtItem(this.state, -1);
        break;
      case 'down':
        selectCourtItem(this.state, 1);
        break;
      case 'left':
        if (this.state.selectedPanel === 'witnesses') advanceWitnessLine(this.state, -1);
        else selectPanel(this.state, 'witnesses');
        break;
      case 'right':
        if (this.state.selectedPanel === 'witnesses') advanceWitnessLine(this.state, 1);
        else selectPanel(this.state, 'exhibits');
        break;
      case 'tab_prev':
        this.performSpeed();
        break;
      case 'tab_next':
        break;
      case 'confirm':
        this.perform(this.state.selectedPanel === 'exhibits' ? 'present' : 'cross');
        break;
      case 'alt':
        if (this.state.activeClaim) this.perform('object');
        else {
          askMore(this.state);
          triggerFlash(this.flash, 'neutral');
          this.flashLife = 1200;
        }
        break;
      case 'back':
        this.perform('plea');
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down' || this.paused || this.state.finished) return;
    if (
      this.state.config.speedEnabled &&
      inside(this.layout.speedButton, pointer.x, pointer.y)
    ) {
      this.performSpeed();
      return;
    }
    const actions = availableCourtActions(this.state);
    for (let index = 0; index < actions.length; index++) {
      if (inside(this.layout.actions[index]!, pointer.x, pointer.y)) {
        this.perform(actions[index]!);
        return;
      }
    }
    const list = this.state.selectedPanel === 'exhibits' ? this.state.exhibits : this.state.witnesses;
    for (let index = 0; index < this.layout.cards.length; index++) {
      if (!inside(this.layout.cards[index]!, pointer.x, pointer.y)) continue;
      if (index < list.length) this.state.selectedIndex = index;
      return;
    }
  }

  private perform(action: CourtAction): void {
    executeCourtAction(this.state, action, this.callbacks.rng);
    triggerFlash(
      this.flash,
      this.state.lastOutcome === 'bad' ? 'bad' : this.state.lastOutcome === 'good' ? 'good' : 'neutral',
    );
    this.flashLife = 1800;
  }

  private performSpeed(): void {
    if (this.state.config.speedEnabled) toggleCourtSpeed(this.state);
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
        const step = Math.min(MAX_COURT_STEP_MS, remaining);
        tickCourt(this.state, step, this.callbacks.rng);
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
    this.callbacks.onFinish(buildCourtResult(this.state, this.input, performance.now() - this.startedAt, false));
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Courtroom Trial: this display could not give the canvas a 2D context.';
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
    this.drawCourt(ctx);
    this.drawWitness(ctx);
    this.drawDeck(ctx);
    this.drawFooter(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(7,6,5,0.7)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, this.state.reason === 'mistrial' ? 'MISTRIAL' : 'VERDICT', w / 2, h * 0.46, {
        font: `900 ${this.layout.fonts.title}px "Courier New", monospace`,
        color: p.accentSoft,
        align: 'center',
      });
      const verdict = this.state.verdict ?? this.skin.verdictLoss;
      this.text(ctx, verdict.toUpperCase(), w / 2, h * 0.55, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: this.state.reason === 'mistrial' ? p.bad : p.good,
        align: 'center',
      });
      this.text(
        ctx,
        `SENTENCE ×${this.state.sentenceMultiplier.toFixed(2)} · PAYOUT ×${this.state.payoutMultiplier.toFixed(2)} · REP ${this.state.reputationDelta >= 0 ? '+' : ''}${this.state.reputationDelta.toFixed(2)}`,
        w / 2,
        h * 0.62,
        {
          font: `700 ${this.layout.fonts.small}px "Courier New", monospace`,
          color: p.dim,
          align: 'center',
        },
      );
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(7,6,5,0.62)';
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
    const glow = streakGlow(this.state.risk.streak, this.state.elapsedMs);
    if (glow > 0) {
      ctx.strokeStyle = this.alpha(p.warn, glow * 0.7);
      ctx.lineWidth = 1.4;
      this.roundRect(ctx, header.x + 0.5, header.y + 0.5, header.w - 1, header.h - 1, 8);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    const cols = courtHeaderColumns(header.w);
    this.text(ctx, this.skin.venue, header.x + 11, header.y + fonts.small + 4, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, courtTagLine(this.state), header.x + 11, header.y + fonts.heading + 7, {
      font: `800 ${fonts.heading}px Georgia, serif`,
      color: p.text,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, cols.compact
      ? `JURY ${pct(this.state.jurySway)} · CMP ${pct(this.state.composure)}`
      : `JURY SWAY ${pct(this.state.jurySway)} · COMPOSURE ${pct(this.state.composure)}`, header.x + header.w - 11, header.y + fonts.small + 4, {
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
    const tier = riskTier(this.state.risk);
    this.text(ctx, riskLabel(this.state.risk), header.x + header.w - 11, header.y + header.h - 5, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: tier === 'blazing' ? p.warn : tier === 'hot' ? p.accentSoft : p.dim,
      align: 'right',
      maxWidth: cols.rightLimit,
    });
  }

  private drawCourt(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { court, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, court.x, court.y, court.w, court.h, 8);
    ctx.fill();
    ctx.fillStyle = p.wood;
    this.roundRect(ctx, court.x + 8, court.y + fonts.heading + 8, court.w - 16, clamp(court.h * 0.18, 24, 48), 5);
    ctx.fill();
    this.text(ctx, 'THE COURT', court.x + 17, court.y + fonts.heading + 4, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accentSoft,
    });
    this.text(ctx, this.skin.role.toUpperCase(), court.x + court.w - 17, court.y + fonts.heading + 4, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });
    this.text(ctx, 'JURY', court.x + 12, court.y + fonts.heading + clamp(court.h * 0.18, 24, 48) + fonts.small + 8, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
    });
    const juryY = court.y + fonts.heading + clamp(court.h * 0.18, 24, 48) + fonts.small + 14;
    for (let index = 0; index < 12; index++) {
      const x = court.x + 12 + index * clamp((court.w - 32) / 12, 9, 24);
      ctx.beginPath();
      ctx.arc(x, juryY, Math.max(2, fonts.tiny * 0.28), 0, Math.PI * 2);
      ctx.fillStyle = index / 12 < this.state.jurySway / 100 ? p.good : p.line;
      ctx.fill();
    }

    const meterY = juryY + fonts.small + 10;
    const meterW = court.w - 24;
    ctx.fillStyle = p.bgDeep;
    this.roundRect(ctx, court.x + 12, meterY, meterW, 8, 4);
    ctx.fill();
    ctx.fillStyle = this.state.jurySway >= 55 ? p.good : p.bad;
    this.roundRect(ctx, court.x + 12, meterY, meterW * (this.state.jurySway / 100), 8, 4);
    ctx.fill();
    this.text(ctx, `DEFENCE ${pct(this.state.jurySway)}`, court.x + 12, meterY + fonts.small + 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
    });
    this.text(ctx, `CROWN ${pct(100 - this.state.jurySway)}`, court.x + court.w - 12, meterY + fonts.small + 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });

    const claimY = meterY + fonts.small + 12;
    const claim = this.state.activeClaim;
    ctx.fillStyle = p.panelAlt;
    this.roundRect(ctx, court.x + 12, claimY, court.w - 24, court.h - (claimY - court.y) - 10, 6);
    ctx.fill();
    if (claim) {
      const band = objectionBand(claim);
      // Only a wide court has room for the momentum aside next to the claim label.
      const showDelta = flashActive(this.flash) && Math.abs(this.state.lastSwayDelta) >= 0.1 && court.w >= 420;
      this.text(ctx, `OPPOSING · ${claim.kind.toUpperCase()}`, court.x + 20, claimY + fonts.small + 3, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: claim.objectionable ? p.warn : p.dim,
        maxWidth: showDelta ? court.w - 130 : court.w - 40,
      });
      // Jury momentum: the signed sway change of the last play, while its pulse is alive.
      if (showDelta) {
        const delta = this.state.lastSwayDelta;
        this.text(ctx, `${delta > 0 ? '▲ +' : '▼ '}${delta.toFixed(1)} JURY`, court.x + court.w - 20, claimY + fonts.small + 3, {
          font: `800 ${fonts.tiny}px "Courier New", monospace`,
          color: delta > 0 ? p.good : p.bad,
          align: 'right',
          maxWidth: court.w * 0.4,
        });
      }
      this.text(ctx, claim.text, court.x + 20, claimY + fonts.small + fonts.body + 7, {
        font: `700 ${fonts.body}px Georgia, serif`,
        color: p.text,
        maxWidth: court.w - 40,
      });
      const barY = claimY + court.h - (claimY - court.y) - 19;
      const frac = clamp01(claim.windowMs / Math.max(1, claim.windowTotalMs));
      const trackX = court.x + 20;
      const trackW = court.w - 40;
      // The gold band is the opening third of the window: object there for the biggest swing.
      ctx.fillStyle = this.alpha(p.warn, 0.18);
      this.roundRect(ctx, trackX + trackW * 0.62, barY, trackW * 0.38, 7, 4);
      ctx.fill();
      ctx.fillStyle = p.bgDeep;
      this.roundRect(ctx, trackX, barY, trackW, 7, 4);
      ctx.fill();
      ctx.fillStyle = frac >= 0.62 ? p.warn : frac > 0.35 ? p.accent : p.bad;
      this.roundRect(ctx, trackX, barY, trackW * frac, 7, 4);
      ctx.fill();
      this.text(ctx, frac > 0 ? `OBJECTION WINDOW ${(claim.windowMs / 1000).toFixed(1)}s` : 'THE POINT STANDS', trackX, barY - 5, {
        font: `800 ${fonts.tiny}px "Courier New", monospace`,
        color: frac > 0 ? p.accentSoft : p.bad,
        maxWidth: trackW * 0.66,
      });
      if (frac > 0 && court.w >= 380) {
        this.text(ctx, `${band.toUpperCase()} +${objectionSway(band)}`, trackX + trackW, barY - 5, {
          font: `800 ${fonts.tiny}px "Courier New", monospace`,
          color: band === 'gold' ? p.warn : band === 'clean' ? p.accentSoft : p.dim,
          align: 'right',
          maxWidth: trackW * 0.32,
        });
      }
    } else {
      this.text(ctx, 'No live objection. Build the record.', court.x + 20, claimY + fonts.heading + 8, {
        font: `700 ${fonts.body}px Georgia, serif`,
        color: p.dim,
      });
    }
  }

  private drawWitness(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { witness: rect, fonts } = this.layout;
    const witness = selectedWitness(this.state);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fill();
    const tell = witnessTell(witness);
    this.text(ctx, rect.w < 240 ? 'STAND' : 'WITNESS STAND', rect.x + 11, rect.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });
    this.text(ctx, tell.label, rect.x + rect.w - 11, rect.y + fonts.heading + 4, {
      font: `800 ${fonts.tiny}px Arial, sans-serif`,
      color: tell.state === 'slipping' ? p.warn : tell.state === 'cracked' ? p.good : p.dim,
      align: 'right',
      maxWidth: rect.w * 0.52,
    });
    this.text(ctx, witness.name, rect.x + 11, rect.y + fonts.heading + fonts.body + 12, {
      font: `800 ${fonts.body}px Georgia, serif`,
      color: p.accentSoft,
      maxWidth: rect.w - 22,
    });
    this.text(ctx, witness.role.toUpperCase(), rect.x + 11, rect.y + fonts.heading + fonts.body * 2 + 14, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      maxWidth: rect.w - 22,
    });

    const barX = rect.x + 11;
    const barW = rect.w - 22;
    const credibilityY = rect.y + fonts.heading + fonts.body * 2 + 26;
    this.bar(ctx, 'CREDIBILITY', witness.credibilityNow, 100, barX, credibilityY, barW, p.good, p);
    const pressureY = credibilityY + fonts.small + 14;
    // The tick marks where the witness starts to slip; pressure past it is a contradiction window.
    this.bar(
      ctx,
      'PRESSURE',
      witness.pressure,
      100,
      barX,
      pressureY,
      barW,
      tell.state === 'slipping' ? p.bad : p.warn,
      p,
      witness.resistance * 0.6,
    );
    const resistanceY = rect.y + rect.h - fonts.small * 2.5;
    this.text(ctx, `RESISTANCE ${Math.round(witness.resistance)} · EXAMS ${witness.examined}`, barX, resistanceY, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: tell.state === 'slipping' ? p.warn : p.dim,
      maxWidth: barW,
    });
    if (witness.broken) {
      this.text(ctx, 'CONCEDED', rect.x + rect.w - 11, resistanceY, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: p.good,
        align: 'right',
      });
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
    palette: CourtSkin['palette'],
    markerAt?: number,
  ): void {
    this.text(ctx, `${label} ${pct(value)}`, x, y, {
      font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: palette.dim,
      maxWidth: width,
    });
    ctx.fillStyle = palette.bgDeep;
    this.roundRect(ctx, x, y + 4, width, 7, 4);
    ctx.fill();
    if (markerAt !== undefined) {
      ctx.fillStyle = this.alpha(palette.text, 0.6);
      ctx.fillRect(x + width * clamp01(markerAt / Math.max(1, max)) - 1, y + 2, 1.5, 11);
    }
    ctx.fillStyle = color;
    this.roundRect(ctx, x, y + 4, width * clamp01(value / max), 7, 4);
    ctx.fill();
  }

  private drawDeck(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { deck, cards, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, deck.x, deck.y, deck.w, deck.h, 8);
    ctx.fill();
    const appeal = this.skin.id === 'prison_appeal';
    this.text(ctx, this.state.selectedPanel === 'exhibits'
      ? appeal ? `EXHIBIT DECK · FRESH ${this.state.stats.freshGrounds}` : 'EXHIBIT DECK'
      : 'WITNESSES', deck.x + 9, deck.y + fonts.small + 5, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.text,
      maxWidth: deck.w * 0.48,
    });
    this.text(ctx, '←→ SWITCH · ↑↓ SELECT · P PAUSE', deck.x + deck.w - 9 - this.layout.speedButton.w - 8, deck.y + fonts.small + 5, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });
    if (this.state.config.speedEnabled) {
      const button = this.layout.speedButton;
      ctx.fillStyle = p.panelAlt;
      this.roundRect(ctx, button.x, button.y, button.w, button.h, 4);
      ctx.fill();
      this.text(ctx, `SPEED ${this.state.speed}×`, button.x + button.w / 2, button.y + button.h * 0.68, {
        font: `800 ${fonts.tiny}px "Courier New", monospace`,
        color: this.state.speed > 1 ? p.accentSoft : p.dim,
        align: 'center',
      });
    }
    const list = this.state.selectedPanel === 'exhibits' ? this.state.exhibits : this.state.witnesses;
    cards.forEach((card, index) => {
      const entry = list[index];
      const selected = index === this.state.selectedIndex;
      ctx.fillStyle = selected ? p.panelAlt : p.bgDeep;
      this.roundRect(ctx, card.x, card.y, card.w, card.h, 5);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (!entry) return;
      if ('used' in entry) {
        this.text(ctx, entry.used ? 'USED' : entry.kind.toUpperCase(), card.x + 7, card.y + fonts.tiny + 3, {
          font: `700 ${fonts.tiny}px Arial, sans-serif`,
          color: entry.used ? p.dim : p.accent,
          maxWidth: card.w - 46,
        });
        // An appeal flags the documents that qualify as fresh grounds before they are read out.
        if (this.skin.id === 'prison_appeal' && entry.relevance >= FRESH_GROUND_RELEVANCE) {
          this.text(ctx, entry.used ? 'IN' : 'FRESH', card.x + card.w - 7, card.y + fonts.tiny + 3, {
            font: `800 ${fonts.tiny}px "Courier New", monospace`,
            color: entry.used ? p.dim : p.warn,
            align: 'right',
            maxWidth: card.w * 0.4,
          });
        }
        this.text(ctx, entry.label, card.x + 7, card.y + fonts.tiny + fonts.small + 5, {
          font: `800 ${fonts.small}px Georgia, serif`,
          color: entry.used ? p.dim : p.text,
          maxWidth: card.w - 14,
        });
        this.text(ctx, entry.detail, card.x + 7, card.y + fonts.tiny + fonts.small + fonts.body + 7, {
          font: `600 ${fonts.tiny}px Arial, sans-serif`,
          color: p.dim,
          maxWidth: card.w - 14,
        });
        this.text(ctx, `STR ${pct(entry.strength * 100)} · REL ${pct(entry.relevance * 100)}`, card.x + 7, card.y + card.h - fonts.tiny - 4, {
          font: `700 ${fonts.tiny}px "Courier New", monospace`,
          color: p.accentSoft,
        });
      } else {
        this.text(ctx, 'WITNESS', card.x + 7, card.y + fonts.tiny + 3, {
          font: `700 ${fonts.tiny}px Arial, sans-serif`,
          color: p.accent,
        });
        this.text(ctx, entry.name, card.x + 7, card.y + fonts.tiny + fonts.small + 5, {
          font: `800 ${fonts.small}px Georgia, serif`,
          color: p.text,
          maxWidth: card.w - 14,
        });
        this.text(ctx, entry.role, card.x + 7, card.y + fonts.tiny + fonts.small + fonts.body + 7, {
          font: `600 ${fonts.tiny}px Arial, sans-serif`,
          color: p.dim,
          maxWidth: card.w - 14,
        });
        this.text(ctx, `CRED ${pct(entry.credibilityNow)}`, card.x + 7, card.y + card.h - fonts.tiny - 4, {
          font: `700 ${fonts.tiny}px "Courier New", monospace`,
          color: entry.broken ? p.good : p.accentSoft,
        });
      }
    });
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
    const options = availableCourtActions(this.state);
    options.forEach((action, index) => {
      const rect = actions[index];
      if (!rect) return;
      const disabled =
        (action === 'present' && selectedExhibit(this.state).used) ||
        (action === 'cross' && selectedWitness(this.state).broken) ||
        ((action === 'object' || action === 'swing') && !this.state.activeClaim);
      ctx.fillStyle = disabled ? p.panel : p.panelAlt;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 5);
      ctx.fill();
      if (action === 'object' && !disabled && objectionBand(this.state.activeClaim) === 'gold') {
        // The gold window: the objection is worth the most right now.
        ctx.strokeStyle = p.warn;
        ctx.lineWidth = 1.6;
        this.roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 4);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      this.text(ctx, courtActionLabel(action), rect.x + 7, rect.y + fonts.body + 6, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: disabled ? p.dim : p.text,
        maxWidth: rect.w - 14,
      });
      const hint =
        action === 'present' || action === 'cross'
          ? 'ENTER'
          : action === 'object'
            ? 'X'
            : action === 'swing'
              ? ']'
              : 'B';
      this.text(ctx, hint, rect.x + rect.w - 7, rect.y + rect.h - 5, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: disabled ? p.dim : p.accent,
        align: 'right',
      });
    });
    this.text(ctx, this.state.status, footer.x + 9, footer.y + footer.h - 5, {
      font: `600 ${fonts.tiny}px Arial, sans-serif`,
      color: this.flashLife > 0 ? p.accentSoft : p.dim,
      maxWidth: footer.w * 0.7,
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

export type { CourtSkin, CourtAction, CourtPanel, CourtState };
