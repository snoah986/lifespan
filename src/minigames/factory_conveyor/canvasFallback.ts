/**
 * Factory Conveyor — Canvas 2D fallback renderer.
 *
 * The module normally runs on PixiJS/WebGL. When that fails to initialise (headless driver,
 * blocklisted GPU, exhausted context budget) this renderer draws the same scene with the plain
 * 2D context so the shift stays fully playable: identical layout rectangles, the same
 * simulation state, and the same pointer targets the game already hit-tests.
 */
import type { ConveyorLayout, Rect } from './layout';
import type { ConveyorAction, ConveyorState, ItemKind, Judgement } from './logic';
import { computeScore, summarize, timeToGateMs, VISUAL_CUE_LEAD_MS, windowProgress } from './logic';
import type { EraTheme } from './skins';
import { codeKey, formatScore } from './format';

export type RendererBackend = 'pixi' | 'canvas' | 'none';

/** Choose the render backend; the caller reports whether WebGL and 2D initialised. */
export function pickRendererBackend(pixiReady: boolean, canvas2dReady: boolean): RendererBackend {
  if (pixiReady) return 'pixi';
  return canvas2dReady ? 'canvas' : 'none';
}

const JUDGEMENT_COPY: Record<Judgement['kind'], string> = {
  perfect: 'PERFECT',
  good: 'GOOD',
  wrong: 'WRONG BIN',
  deferred: 'PASSED',
  missed: 'MISSED',
  escaped: 'SCRAP ESCAPED',
  misfire: 'NOTHING IN THE GATE',
};

interface Popup {
  text: string;
  color: string;
  x: number;
  y: number;
  life: number;
}

interface Spark {
  x: number;
  y: number;
  readonly dx: number;
  readonly dy: number;
  life: number;
}

export interface FallbackFrameOptions {
  readonly paused: boolean;
  readonly finished: boolean;
  readonly finalScore: number;
  readonly dtMs: number;
}

function css(color: number): string {
  return `#${(color >>> 0).toString(16).padStart(6, '0')}`;
}

function truncate(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(value).width <= maxWidth) return value;
  let text = value;
  while (text.length > 1 && ctx.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1);
  return `${text}…`;
}

export class CanvasConveyorRenderer {
  private beltOffset = 0;
  private pressed: Record<ConveyorAction, number> = { accept: 0, reject: 0, pass: 0 };
  private popups: Popup[] = [];
  private sparks: Spark[] = [];

  constructor(private readonly theme: EraTheme) {}

  /** Called by the game for every resolved sort, so the fallback shows the same feedback. */
  judge(judgement: Judgement, layout: ConveyorLayout): void {
    const good = judgement.kind === 'perfect' || judgement.kind === 'good';
    const color = good
      ? this.theme.good
      : judgement.kind === 'deferred'
        ? this.theme.textDim
        : this.theme.bad;
    const copy = JUDGEMENT_COPY[judgement.kind];
    // Keep the floating copy inside the surface even when the crate is at the infeed.
    const half = (copy.length * layout.fonts.small * 0.6) / 2 + 4;
    const rawX = layout.belt.x + layout.belt.w * Math.max(0.04, judgement.progress);
    this.popups.push({
      text: copy,
      color: css(color),
      x: Math.min(layout.width - half, Math.max(half, rawX)),
      y: layout.belt.y - layout.belt.h * 0.3,
      life: 1,
    });
    if (this.popups.length > 6) this.popups.shift();
    const burstX = layout.belt.x + layout.belt.w * Math.max(0.04, judgement.progress);
    const burstY = layout.belt.y + layout.belt.h * 0.44;
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      this.sparks.push({
        x: burstX,
        y: burstY,
        dx: Math.cos(angle) * 0.13,
        dy: Math.sin(angle) * 0.13,
        life: 1,
      });
    }
    if (this.sparks.length > 80) this.sparks.splice(0, this.sparks.length - 80);
    const action: ConveyorAction =
      judgement.kind === 'deferred' || judgement.kind === 'escaped' ? 'pass' : 'accept';
    this.pressed[action] = 1;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    layout: ConveyorLayout,
    state: ConveyorState,
    options: FallbackFrameOptions,
  ): void {
    const dt = Math.max(0, options.dtMs);
    this.advance(dt, layout, state);
    this.drawRoom(ctx, layout, state);
    this.drawBelt(ctx, layout, state);
    this.drawItems(ctx, layout, state);
    this.drawButtons(ctx, layout);
    this.drawHud(ctx, layout, state);
    this.drawFx(ctx, layout);
    if (options.finished) this.drawOverlay(ctx, layout, state, true, options.finalScore);
    else if (options.paused) this.drawOverlay(ctx, layout, state, false, options.finalScore);
  }

  /* ------------------------------------------------------------- animation */

  private advance(dt: number, layout: ConveyorLayout, state: ConveyorState): void {
    const beltSpeed = layout.belt.w / (state.config.traverseMs / 1000);
    const gap = Math.max(18, layout.belt.h * 0.42);
    this.beltOffset = (this.beltOffset + (beltSpeed * dt) / 1000) % gap;
    for (const key of ['accept', 'reject', 'pass'] as const) {
      this.pressed[key] = Math.max(0, this.pressed[key] - dt / 180);
    }
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const popup = this.popups[i]!;
      popup.life -= dt / 700;
      popup.y -= dt * 0.035;
      if (popup.life <= 0) this.popups.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const spark = this.sparks[i]!;
      spark.x += spark.dx * dt;
      spark.y += spark.dy * dt;
      spark.life -= dt / 420;
      if (spark.life <= 0) this.sparks.splice(i, 1);
    }
  }

  /* ---------------------------------------------------------------- scene */

  private drawRoom(
    ctx: CanvasRenderingContext2D,
    layout: ConveyorLayout,
    state: ConveyorState,
  ): void {
    const th = this.theme;
    const { width: w, height: h, scale, belt } = layout;
    ctx.fillStyle = css(th.wall);
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = css(th.panel);
    ctx.fillRect(0, h * 0.19, w, h * 0.53);
    ctx.globalAlpha = 1;
    ctx.fillStyle = css(th.floor);
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.fillStyle = css(th.ink);
    ctx.fillRect(0, h * 0.72, w, 5 * scale);

    if (th.props.stripLights) {
      for (let i = 0; i < 4; i += 1) {
        const x = w * 0.08 + i * (w * 0.23);
        ctx.fillStyle = css(th.glow);
        ctx.fillRect(x, h * 0.1, w * 0.16, 6 * scale);
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x - 4 * scale, h * 0.1 + 6 * scale, w * 0.16 + 8 * scale, 26 * scale);
        ctx.globalAlpha = 1;
      }
    }

    // Machine housing behind the belt.
    const houseX = belt.x - 16 * scale;
    const houseY = belt.y - belt.h * 0.5;
    const houseW = belt.w + 32 * scale;
    const houseH = belt.h * 1.74;
    ctx.fillStyle = css(th.machine);
    ctx.fillRect(houseX, houseY, houseW, houseH);
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(1, 4 * scale);
    ctx.strokeRect(houseX, houseY, houseW, houseH);
    ctx.fillStyle = css(th.machineDark);
    ctx.fillRect(houseX, houseY, houseW, belt.h * 0.32);
    ctx.fillStyle = css(th.machineLight);
    ctx.globalAlpha = 0.7;
    ctx.fillRect(houseX, houseY + belt.h * 0.1, houseW, Math.max(2, 4 * scale));
    ctx.globalAlpha = 1;

    for (const x of [belt.x + belt.w * 0.08, belt.x + belt.w * 0.84]) {
      ctx.fillStyle = css(th.machineDark);
      ctx.fillRect(x, houseY + houseH - 6 * scale, 26 * scale, h * 0.76 - (houseY + houseH) + 6 * scale);
    }

    // Sign above the line, with the crate-code key on its own dark plate underneath.
    const sign = layout.sign;
    ctx.fillStyle = css(th.signBg);
    ctx.fillRect(sign.x, sign.y, sign.w, sign.h);
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeRect(sign.x, sign.y, sign.w, sign.h);
    ctx.fillStyle = css(th.signText);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${layout.fonts.small}px ${th.headingFont}`;
    ctx.fillText(truncate(ctx, th.lineName, sign.w - 20), sign.x + 10, sign.y + sign.h * 0.46);
    ctx.font = `700 ${layout.fonts.tiny}px ${th.bodyFont}`;
    ctx.fillText(truncate(ctx, th.hint, sign.w - 20), sign.x + 10, sign.y + sign.h * 0.82);
    const key = codeKey(th);
    const keyH = Math.max(26, layout.fonts.tiny * 2.2);
    const keyY = sign.y + sign.h + keyH * 0.65;
    const keyW = Math.min(layout.width * 0.92, Math.max(key.length * layout.fonts.tiny * 0.6, sign.w) + 20);
    ctx.fillStyle = css(th.signBg);
    ctx.fillRect(sign.x, keyY, keyW, keyH);
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeRect(sign.x, keyY, keyW, keyH);
    ctx.fillStyle = css(th.signText);
    ctx.textAlign = 'center';
    ctx.font = `800 ${layout.fonts.tiny}px ${th.monoFont}`;
    ctx.fillText(truncate(ctx, key, keyW - 16), sign.x + keyW / 2, keyY + keyH * 0.68);
    ctx.textAlign = 'left';

    // Warning beacons while the line is under pressure.
    const pressure = 1 - Math.min(state.energy, state.composure);
    if (pressure > 0.35) {
      ctx.fillStyle = css(th.warn);
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(state.elapsedMs / 140);
      const size = Math.max(6, 9 * scale);
      ctx.fillRect(houseX + houseW - size * 2, houseY - size * 1.6, size, size);
      ctx.globalAlpha = 1;
    }
  }

  private drawBelt(ctx: CanvasRenderingContext2D, layout: ConveyorLayout, state: ConveyorState): void {
    const th = this.theme;
    const { belt, gate, scale } = layout;
    ctx.fillStyle = css(th.beltEdge);
    ctx.fillRect(belt.x, belt.y, belt.w, belt.h);
    ctx.fillStyle = css(th.belt);
    ctx.fillRect(belt.x, belt.y + 4 * scale, belt.w, belt.h - 8 * scale);

    // Moving slats.
    const gap = Math.max(18, belt.h * 0.42);
    ctx.strokeStyle = css(th.beltSlat);
    ctx.lineWidth = Math.max(1, 2 * scale);
    for (let x = belt.x - this.beltOffset; x < belt.x + belt.w; x += gap) {
      ctx.beginPath();
      ctx.moveTo(x, belt.y + 6 * scale);
      ctx.lineTo(x + gap * 0.35, belt.y + belt.h - 6 * scale);
      ctx.stroke();
    }

    // Inspection gate.
    const window = windowProgress(state);
    ctx.fillStyle = css(th.machineDark);
    ctx.fillRect(gate.x, gate.y, gate.w, gate.h);
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(1, 3 * scale);
    ctx.strokeRect(gate.x, gate.y, gate.w, gate.h);
    const zoneX = belt.x + belt.w * (window.gate - window.half);
    const zoneW = belt.w * window.half * 2;
    ctx.fillStyle = css(th.accentSoft);
    ctx.globalAlpha = 0.18 + 0.08 * Math.sin(state.elapsedMs / 240);
    ctx.fillRect(zoneX, gate.y + gate.h * 0.18, zoneW, gate.h * 0.64);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = css(th.accentSoft);
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeRect(zoneX, gate.y + gate.h * 0.18, zoneW, gate.h * 0.64);
    const perfectX = belt.x + belt.w * (window.gate - window.perfect);
    ctx.strokeStyle = css(th.good);
    ctx.strokeRect(perfectX, gate.y + gate.h * 0.22, belt.w * window.perfect * 2, gate.h * 0.56);
    ctx.fillStyle = css(th.accentSoft);
    ctx.font = `800 ${layout.fonts.tiny}px ${th.headingFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(truncate(ctx, 'INSPECT', gate.w - 6), gate.x + gate.w / 2, gate.y + layout.fonts.tiny + 4);
  }

  private drawItems(ctx: CanvasRenderingContext2D, layout: ConveyorLayout, state: ConveyorState): void {
    const th = this.theme;
    const { belt, scale } = layout;
    const size = layout.itemSize;
    for (const item of state.items) {
      const x = belt.x + belt.w * item.progress;
      const y = belt.y + belt.h * 0.5;
      const tilt = Math.sin((state.elapsedMs + item.id * 137) / 260) * 0.012;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      this.drawCrate(ctx, item.kind, size, item.id);
      ctx.restore();
      const untilGate = timeToGateMs(state, item);
      if (!item.judged && untilGate >= 0 && untilGate <= VISUAL_CUE_LEAD_MS) {
        const pulse = 0.72 + 0.28 * Math.sin(state.elapsedMs / 85);
        ctx.beginPath();
        ctx.arc(x, y, size * (0.68 + pulse * 0.08), 0, Math.PI * 2);
        ctx.strokeStyle = css(th.warn);
        ctx.globalAlpha = 0.68 + pulse * 0.28;
        ctx.lineWidth = Math.max(2, 3 * scale);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (item.judged) {
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = css(th.ink);
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
        ctx.globalAlpha = 1;
      }
    }
    // Belt lip.
    ctx.fillStyle = css(th.ink);
    ctx.fillRect(belt.x, belt.y + belt.h - 2 * scale, belt.w, 2 * scale);
  }

  private drawCrate(ctx: CanvasRenderingContext2D, kind: ItemKind | null, size: number, id: number): void {
    const th = this.theme;
    const palette = th.crateColors;
    const fill = kind === 'faulty' ? css(th.bad) : css(palette[id % Math.max(1, palette.length)] ?? th.panelDeep);
    ctx.fillStyle = fill;
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(1, size * 0.06);
    ctx.strokeRect(-size / 2, -size / 2, size, size);
    const product = th.productNames[id % Math.max(1, th.productNames.length)] ?? 'UNIT';
    ctx.textAlign = 'center';
    if (kind === 'faulty') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.beginPath();
      ctx.moveTo(-size * 0.26, size * 0.02);
      ctx.lineTo(-size * 0.08, size * 0.2);
      ctx.lineTo(size * 0.04, size * 0.08);
      ctx.lineTo(size * 0.22, size * 0.22);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.max(9, Math.round(size * 0.17))}px ${th.headingFont}`;
      ctx.fillText(truncate(ctx, 'FAULTY', size * 0.86), 0, size * 0.36);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.max(9, Math.round(size * 0.16))}px ${th.monoFont}`;
      ctx.fillText(truncate(ctx, product.slice(0, 3), size * 0.5), 0, -size * 0.16);
    } else {
      ctx.fillStyle = css(th.accentSoft);
      ctx.fillRect(-size * 0.32, -size * 0.08, size * 0.64, size * 0.12);
      ctx.fillStyle = css(th.ink);
      ctx.font = `800 ${Math.max(8, Math.round(size * 0.2))}px ${th.headingFont}`;
      ctx.fillText(truncate(ctx, product.slice(0, 3), size * 0.86), 0, size * 0.34);
    }
  }

  private drawButtons(ctx: CanvasRenderingContext2D, layout: ConveyorLayout): void {
    const th = this.theme;
    const { rejectButton, acceptButton, passChute, scale } = layout;
    const drawButton = (rect: Rect, label: string, hint: string, action: ConveyorAction, color: number) => {
      const press = this.pressed[action];
      const offset = press * 3 * scale;
      ctx.fillStyle = css(color);
      ctx.fillRect(rect.x, rect.y + offset, rect.w, rect.h - offset);
      ctx.strokeStyle = css(th.ink);
      ctx.lineWidth = Math.max(1, 3 * scale);
      ctx.strokeRect(rect.x, rect.y + offset, rect.w, rect.h - offset);
      ctx.fillStyle = css(th.text);
      ctx.textAlign = 'center';
      const labelSize = Math.max(layout.fonts.small, Math.min(layout.fonts.heading, (rect.w - 20) / (label.length * 0.68)));
      ctx.font = `900 ${labelSize}px ${th.headingFont}`;
      ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h * 0.52);
      ctx.font = `700 ${layout.fonts.tiny}px ${th.monoFont}`;
      ctx.globalAlpha = 0.8;
      ctx.fillText(truncate(ctx, hint, rect.w - 16), rect.x + rect.w / 2, rect.y + rect.h * 0.82);
      ctx.globalAlpha = 1;
    };

    drawButton(rejectButton, 'REJECT', 'A', 'reject', th.bad);
    drawButton(acceptButton, 'ACCEPT', 'D', 'accept', th.good);

    // Pass chute sits between the two buttons.
    const passPress = this.pressed.pass;
    ctx.fillStyle = css(th.steel);
    ctx.fillRect(passChute.x, passChute.y + passPress * 2, passChute.w, passChute.h);
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeRect(passChute.x, passChute.y + passPress * 2, passChute.w, passChute.h);
    ctx.fillStyle = css(th.ink);
    ctx.textAlign = 'center';
    ctx.font = `800 ${layout.fonts.small}px ${th.headingFont}`;
    ctx.fillText(truncate(ctx, 'PASS', passChute.w - 10), passChute.x + passChute.w / 2, passChute.y + passChute.h * 0.55);
    ctx.font = `700 ${layout.fonts.tiny}px ${th.monoFont}`;
    ctx.globalAlpha = 0.75;
    ctx.fillText(truncate(ctx, 'X', passChute.w - 10), passChute.x + passChute.w / 2, passChute.y + passChute.h * 0.86);
    ctx.globalAlpha = 1;
  }

  private drawHud(ctx: CanvasRenderingContext2D, layout: ConveyorLayout, state: ConveyorState): void {
    const th = this.theme;
    const { hud, fonts } = layout;
    const p = 12;
    ctx.fillStyle = css(th.panel);
    ctx.globalAlpha = 0.92;
    ctx.fillRect(hud.x, hud.y, hud.w, hud.h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(1, 2 * layout.scale);
    ctx.strokeRect(hud.x, hud.y, hud.w, hud.h);

    ctx.textAlign = 'left';
    ctx.fillStyle = css(th.text);
    ctx.font = `800 ${fonts.small}px ${th.headingFont}`;
    ctx.fillText('SCORE %', hud.x + p, hud.y + fonts.small + 8);

    // Centre score block.
    const centreX = hud.x + hud.w * 0.5;
    ctx.textAlign = 'center';
    ctx.fillStyle = css(th.text);
    ctx.font = `900 ${fonts.heading}px ${th.monoFont}`;
    ctx.fillText(formatScore(computeScore(summarize(state))), centreX, hud.y + fonts.heading + 4);
    ctx.fillStyle = css(th.text);
    ctx.font = `800 ${fonts.small}px ${th.monoFont}`;
    ctx.fillText(`COMBO ×${state.combo} · BEST ×${state.bestCombo}`, centreX, hud.y + fonts.heading + fonts.tiny + 14);

    // Timer.
    const remaining = Math.max(0, 1 - state.elapsedMs / (state.config.sessionSeconds * 1000));
    const clock = Math.max(0, Math.ceil((state.config.sessionSeconds * 1000 - state.elapsedMs) / 1000));
    ctx.textAlign = 'right';
    ctx.fillStyle = remaining < 0.2 ? css(th.bad) : css(th.text);
    ctx.font = `900 ${fonts.heading}px ${th.monoFont}`;
    ctx.fillText(`${clock}s`, hud.x + hud.w - p, hud.y + fonts.heading + 4);

    // Gauges, right-aligned under the clock.
    const barW = Math.min(hud.w * 0.2, 180);
    const barH = Math.max(5, hud.h * 0.09);
    const barX = hud.x + hud.w - p - barW;
    const energyY = hud.y + hud.h - barH * 2 - 12;
    const focusY = hud.y + hud.h - barH - 8;
    this.drawGauge(ctx, { x: barX, y: energyY, w: barW, h: barH }, state.energy, th.accentSoft, 'ENERGY');
    this.drawGauge(ctx, { x: barX, y: focusY, w: barW, h: barH }, state.composure, th.glass, 'FOCUS');

    // Timer bar beneath the score.
    const bar = layout.timerBar;
    ctx.fillStyle = css(th.bgDeep);
    ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
    if (remaining > 0) {
      ctx.fillStyle = css(remaining < 0.2 ? th.bad : th.accent);
      ctx.fillRect(bar.x + 1.5, bar.y + 1.5, Math.max(2, (bar.w - 3) * remaining), bar.h - 3);
    }
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = 1;
    ctx.strokeRect(bar.x, bar.y, bar.w, bar.h);
  }

  private drawGauge(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    value: number,
    color: number,
    label: string,
  ): void {
    ctx.fillStyle = css(this.theme.bgDeep);
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const filled = Math.max(0, Math.min(1, value));
    if (filled > 0.01) {
      ctx.fillStyle = css(color);
      ctx.fillRect(rect.x + 1, rect.y + 1, (rect.w - 2) * filled, rect.h - 2);
    }
    ctx.fillStyle = css(this.theme.text);
    ctx.textAlign = 'left';
    ctx.font = `800 ${Math.max(8, rect.h * 1.5)}px ${this.theme.monoFont}`;
    ctx.fillText(truncate(ctx, `${label} ${Math.round(filled * 100)}%`, rect.w), rect.x, rect.y - 3);
  }

  private drawFx(ctx: CanvasRenderingContext2D, layout: ConveyorLayout): void {
    for (const popup of this.popups) {
      ctx.globalAlpha = Math.max(0, popup.life);
      ctx.fillStyle = popup.color;
      ctx.textAlign = 'center';
      ctx.font = `800 ${layout.fonts.small}px ${this.theme.headingFont}`;
      ctx.fillText(truncate(ctx, popup.text, layout.belt.w * 0.4), popup.x, popup.y);
    }
    ctx.strokeStyle = css(this.theme.accentSoft);
    ctx.lineWidth = Math.max(2, 3 * layout.scale);
    for (const spark of this.sparks) {
      ctx.globalAlpha = Math.max(0, spark.life);
      ctx.beginPath();
      ctx.moveTo(spark.x, spark.y);
      ctx.lineTo(spark.x - spark.dx * 90, spark.y - spark.dy * 90);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawOverlay(
    ctx: CanvasRenderingContext2D,
    layout: ConveyorLayout,
    state: ConveyorState,
    finished: boolean,
    finalScore: number,
  ): void {
    const th = this.theme;
    const { width: w, height: h, scale, fonts } = layout;
    ctx.globalAlpha = 0.66;
    ctx.fillStyle = css(th.bgDeep);
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;

    const panelW = Math.min(w * 0.62, 980 * Math.max(1, scale));
    const panelH = Math.min(h * 0.56, 440 * Math.max(1, scale));
    const px = w / 2 - panelW / 2;
    const py = h / 2 - panelH / 2;
    ctx.fillStyle = css(th.panel);
    ctx.fillRect(px, py, panelW, panelH);
    ctx.strokeStyle = css(th.ink);
    ctx.lineWidth = Math.max(2, 8 * scale);
    ctx.strokeRect(px, py, panelW, panelH);
    ctx.fillStyle = css(th.accent);
    ctx.globalAlpha = 0.7;
    ctx.fillRect(px, py + panelH - 14 * scale, panelW, 14 * scale);
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.fillStyle = css(th.text);
    ctx.font = `900 ${fonts.heading}px ${th.headingFont}`;
    ctx.fillText(finished ? 'SHIFT OVER' : 'PAUSED', w / 2, py + panelH * 0.18);

    if (finished) {
      ctx.fillStyle = css(th.accentSoft);
      ctx.font = `900 ${fonts.huge}px ${th.monoFont}`;
      ctx.fillText(formatScore(finalScore), w / 2, py + panelH * 0.45);
      const stats = state.stats;
      const rows = [
        `Units sorted: ${stats.perfect + stats.good + stats.wrong + stats.deferred}     Mistakes: ${stats.wrong + stats.escaped}`,
        `Misfires: ${stats.misfires}     Best run: ×${state.bestCombo}`,
      ];
      ctx.fillStyle = css(th.text);
      ctx.font = `800 ${fonts.small}px ${th.monoFont}`;
      rows.forEach((row, i) => ctx.fillText(truncate(ctx, row, panelW - 40), w / 2, py + panelH * (0.6 + i * 0.12)));
      ctx.font = `600 ${fonts.small}px ${th.bodyFont}`;
      ctx.fillStyle = css(th.text);
      ctx.fillText('Handing back to the floor…', w / 2, py + panelH * 0.86);
    } else {
      ctx.fillStyle = css(th.text);
      ctx.font = `600 ${fonts.body}px ${th.monoFont}`;
      ctx.fillText(
        truncate(ctx, 'BACK / ESC / START resumes the line', panelW - 40),
        w / 2,
        py + panelH * 0.55,
      );
    }
  }
}
