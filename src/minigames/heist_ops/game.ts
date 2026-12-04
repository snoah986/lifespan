/**
 * Heist Ops — tactical floorplan canvas.
 *
 * District nodes, crew slots, noise/heat/trace and the response clock. The host feeds frames and
 * normalised actions; no DOM listeners belong to this module.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { splitHudColumns } from '../shared/hud';
import { riskLabel } from '../shared/risk';
import {
  createFlash,
  flashActive,
  flashEnvelope,
  flashRise,
  streakGlow,
  tickFlash,
  triggerFlash,
} from '../shared/flash';
import { resolveHeistSkin, type HeistSkin } from './skins';
import {
  MAX_HEIST_STEP_MS,
  availableHeistActions,
  buildHeistResult,
  clamp,
  clamp01,
  createHeistState,
  executeHeistAction,
  heistActionLabel,
  heistScore,
  heistSightlines,
  heistTagLine,
  isNodeLocked,
  lockingNode,
  nodeBounty,
  nodeExposure,
  nodeRiskBand,
  noiseTelegraph,
  pushChance,
  requiredObjectives,
  selectHeistCrew,
  selectHeistNode,
  selectedHeistNode,
  summarizeHeist,
  tickHeist,
  totalPotentialLoot,
  type HeistAction,
  type HeistNodeState,
  type HeistState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Header columns leave 138px for the pause/speed buttons and never overlap the title. */
export function heistHeaderColumns(width: number) {
  return splitHudColumns(width, { rightInset: 138 });
}

export interface HeistLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  map: Rect;
  side: Rect;
  footer: Rect;
  actions: Rect[];
  crewSlots: Rect[];
  pauseButton: Rect;
  speedButton: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeHeistLayout(width: number, height: number): HeistLayout {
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
  const mapW = w < 760 ? w * 0.56 : w * 0.63;
  const map: Rect = { x: margin, y: bodyTop, w: mapW, h: bodyH };
  const side: Rect = { x: map.x + map.w + gap, y: bodyTop, w: w - margin - (map.x + map.w + gap), h: bodyH };

  const actionGap = gap * 0.55;
  const actionW = (footer.w - actionGap * 6) / 5;
  const actions: Rect[] = [];
  for (let index = 0; index < 5; index++) {
    actions.push({ x: footer.x + actionGap + index * (actionW + actionGap), y: footer.y + 8, w: actionW, h: footer.h - 16 });
  }

  // Short panels stack the four crew slots in two columns, so the meters never run into them.
  const compactSide = side.h < 220;
  const slotH = compactSide ? clamp(side.h * 0.1, 14, 20) : clamp(side.h * 0.072, 18, 34);
  const slotGap = 4;
  const rows = compactSide ? 2 : 4;
  const columns = compactSide ? 2 : 1;
  const columnW = compactSide ? (side.w - 26) / 2 : side.w - 20;
  const slotsTop = compactSide ? side.y + side.h - rows * (slotH + slotGap) - 4 : side.y + side.h * 0.52;
  const crewSlots: Rect[] = [];
  for (let index = 0; index < 4; index++) {
    const row = compactSide ? Math.floor(index / columns) : index;
    const column = compactSide ? index % columns : 0;
    crewSlots.push({
      x: side.x + 10 + column * (columnW + 6),
      y: slotsTop + row * (slotH + slotGap),
      w: columnW,
      h: slotH,
    });
  }
  const pauseButton: Rect = { x: header.x + header.w - 126, y: header.y + 8, w: 55, h: header.h - 16 };
  const speedButton: Rect = { x: header.x + header.w - 65, y: header.y + 8, w: 55, h: header.h - 16 };

  return {
    width: w,
    height: h,
    margin,
    header,
    map,
    side,
    footer,
    actions,
    crewSlots,
    pauseButton,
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

export function nodeRect(layout: HeistLayout, node: HeistNodeState): Rect {
  const width = clamp(layout.map.w * 0.19, 74, 164);
  const height = clamp(layout.map.h * 0.2, 48, 96);
  return {
    x: layout.map.x + 10 + node.x * (layout.map.w - width - 20),
    y: layout.map.y + 10 + node.y * (layout.map.h - height - 20),
    w: width,
    h: height,
  };
}

function pct(value: number): string {
  return `${Math.round(clamp(value, 0, 100))}%`;
}

export class HeistOpsGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: HeistSkin;
  private readonly state: HeistState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly startedAt: number;
  private layout: HeistLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 2200;
  private readonly flash = createFlash();
  private flashNodeId: string | null = null;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveHeistSkin(input);
    this.state = createHeistState(input, this.skin);
    this.startedAt = performance.now();

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'heist_ops';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.skin.role}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeHeistLayout(measured.width, measured.height);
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
    this.layout = computeHeistLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarizeHeist(this.state);
    return { score: summary.score, metrics: summary.metrics, status: this.state.status };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** ↑↓ node · ←→ crew · Enter assign/take · X special · Shift+Tab push · B abort · Tab speed · P pause. */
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
        selectHeistNode(this.state, -1);
        break;
      case 'down':
        selectHeistNode(this.state, 1);
        break;
      case 'left':
        selectHeistCrew(this.state, -1);
        break;
      case 'right':
        selectHeistCrew(this.state, 1);
        break;
      case 'confirm':
        this.perform('assign');
        break;
      case 'alt':
        this.perform('special');
        break;
      case 'back':
        this.perform('abort');
        break;
      case 'tab_prev':
        this.perform('push');
        break;
      case 'tab_next':
        this.perform('speed');
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down') return;
    if (inside(this.layout.pauseButton, pointer.x, pointer.y)) {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (inside(this.layout.speedButton, pointer.x, pointer.y)) {
      if (!this.state.finished) this.perform('speed');
      return;
    }
    if (this.paused || this.state.finished) return;
    const actions = availableHeistActions();
    for (let index = 0; index < actions.length; index++) {
      if (inside(this.layout.actions[index]!, pointer.x, pointer.y)) {
        this.perform(actions[index]!);
        return;
      }
    }
    for (let index = 0; index < this.layout.crewSlots.length; index++) {
      if (!inside(this.layout.crewSlots[index]!, pointer.x, pointer.y)) continue;
      if (index < this.state.crew.length) this.state.selectedCrew = index;
      return;
    }
    for (let index = 0; index < this.state.nodes.length; index++) {
      if (inside(nodeRect(this.layout, this.state.nodes[index]!), pointer.x, pointer.y)) {
        this.state.selectedNode = index;
        return;
      }
    }
  }

  private perform(action: HeistAction): void {
    const node = selectedHeistNode(this.state);
    executeHeistAction(this.state, action, this.callbacks.rng);
    this.flashNodeId = node.id;
    triggerFlash(
      this.flash,
      this.state.lastOutcome === 'bad' ? 'bad' : this.state.lastOutcome === 'good' ? 'good' : 'neutral',
    );
    this.flashLife = 1800;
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
        const step = Math.min(MAX_HEIST_STEP_MS, remaining);
        tickHeist(this.state, step);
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
    this.callbacks.onFinish(buildHeistResult(this.state, this.input, performance.now() - this.startedAt, false));
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Heist Ops: this display could not give the canvas a 2D context.';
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
    this.drawMap(ctx);
    this.drawSide(ctx);
    this.drawFooter(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(5,6,8,0.74)';
      ctx.fillRect(0, 0, w, h);
      const won = this.state.reason === 'success';
      this.text(ctx, won ? 'CLEAN' : this.state.reason === 'aborted' ? 'ABORTED' : 'BUSTED', w / 2, h * 0.44, {
        font: `900 ${this.layout.fonts.title}px "Courier New", monospace`,
        color: won ? p.good : p.bad,
        align: 'center',
      });
      this.text(ctx, won ? this.skin.winLabel : this.skin.lossLabel, w / 2, h * 0.54, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: won ? p.accentSoft : p.bad,
        align: 'center',
      });
      this.text(ctx, `LOOT £${Math.round(this.state.loot).toLocaleString('en-GB')} · HEAT ${pct(this.state.heat)} · SCORE ${pct(heistScore(this.state) * 100)}`, w / 2, h * 0.61, {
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
    const { header, pauseButton, speedButton, fonts } = this.layout;
    const remaining = Math.max(0, this.state.config.sessionSeconds - this.state.elapsedMs / 1000);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 8);
    ctx.fill();
    const cols = heistHeaderColumns(header.w);
    this.text(ctx, this.skin.venue, header.x + 11, header.y + fonts.small + 4, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, `${heistTagLine(this.state)} · ${this.skin.phaseLabels[this.state.phase]}`, header.x + 11, header.y + fonts.heading + 7, {
      font: `800 ${fonts.heading}px Georgia, serif`,
      color: p.text,
      maxWidth: cols.leftLimit,
    });
    const readoutRight = header.x + header.w - cols.rightInset;
    this.text(ctx, cols.compact
      ? `T-${Math.ceil(remaining)}s`
      : `T-${Math.ceil(remaining)}s · NOISE ${pct(this.state.noise)} · HEAT ${pct(this.state.heat)}`, readoutRight, header.y + fonts.small + 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: this.state.heat > 65 ? p.bad : p.dim,
      align: 'right',
      maxWidth: cols.rightLimit,
    });
    this.text(ctx, cols.compact
      ? `HEAT ${pct(this.state.heat)}`
      : `TRACE ${pct(this.state.trace)} · RESPONSE ${Math.ceil(this.state.responseMs / 1000)}s`, readoutRight, header.y + fonts.heading + 7, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: this.state.trace > 65 ? p.warn : p.dim,
      align: 'right',
      maxWidth: cols.rightLimit,
    });
    this.button(ctx, pauseButton, this.paused ? 'RESUME' : 'PAUSE', p.accentSoft, p.panelAlt);
    this.button(ctx, speedButton, this.state.speed === 2 ? '2×' : '1×', this.state.config.speedEnabled ? p.accent : p.dim, p.bgDeep);
  }

  private drawMap(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { map, fonts } = this.layout;
    ctx.fillStyle = p.map;
    this.roundRect(ctx, map.x, map.y, map.w, map.h, 8);
    ctx.fill();
    const glow = streakGlow(this.state.risk.streak, this.state.elapsedMs);
    if (glow > 0) {
      ctx.strokeStyle = this.alpha(p.accentSoft, glow * 0.75);
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, map.x + 0.5, map.y + 0.5, map.w - 1, map.h - 1, 8);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(map.x + 1, map.y + 1, map.w - 2, map.h - 2);
    ctx.clip();

    ctx.strokeStyle = this.alpha(p.grid, 0.8);
    ctx.lineWidth = 1;
    const grid = Math.max(28, map.w / 8);
    for (let x = map.x + grid; x < map.x + map.w; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x, map.y + 6);
      ctx.lineTo(x, map.y + map.h - 6);
      ctx.stroke();
    }
    for (let y = map.y + grid; y < map.y + map.h; y += grid) {
      ctx.beginPath();
      ctx.moveTo(map.x + 6, y);
      ctx.lineTo(map.x + map.w - 6, y);
      ctx.stroke();
    }

    if (this.skin.mapStyle === 'cellblock') this.drawCellblock(ctx, map);
    this.drawSightlines(ctx, map);

    ctx.strokeStyle = this.alpha(p.road, 0.6);
    ctx.lineWidth = Math.max(3, map.w * 0.008);
    this.state.nodes.forEach((node, index) => {
      const next = this.state.nodes[(index + 1) % this.state.nodes.length]!;
      const a = nodeRect(this.layout, node);
      const b = nodeRect(this.layout, next);
      ctx.beginPath();
      ctx.moveTo(a.x + a.w / 2, a.y + a.h / 2);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
      ctx.stroke();
    });

    this.text(ctx, `${this.skin.role.toUpperCase()} · ${this.state.context.city.toUpperCase()} · ${this.state.context.year}`, map.x + 12, map.y + fonts.small + 5, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accentSoft,
      maxWidth: map.w * 0.55,
    });
    this.text(ctx, `OBJECTIVES ${this.state.stats.collected}/${requiredObjectives(this.state)}`, map.x + map.w - 12, map.y + fonts.small + 5, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });

    this.state.nodes.forEach((node, index) => this.drawNode(ctx, node, index));
    ctx.restore();
  }

  /** Cellblock floors: bars over the cells and a dashed yard wall under the block. */
  private drawCellblock(ctx: CanvasRenderingContext2D, map: Rect): void {
    const p = this.skin.palette;
    const cellH = map.h * 0.2;
    ctx.fillStyle = this.alpha(p.mapAlt, 0.7);
    ctx.fillRect(map.x + 1, map.y + 1, map.w - 2, cellH);
    const bars = Math.max(10, Math.floor(map.w / 14));
    ctx.strokeStyle = this.alpha(p.line, 0.95);
    ctx.lineWidth = 1;
    for (let index = 0; index <= bars; index++) {
      const x = map.x + 1 + (index / bars) * (map.w - 2);
      ctx.beginPath();
      ctx.moveTo(x, map.y + 4);
      ctx.lineTo(x, map.y + cellH - 2);
      ctx.stroke();
    }
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = this.alpha(p.warn, 0.34);
    ctx.beginPath();
    ctx.moveTo(map.x + 6, map.y + cellH + 4);
    ctx.lineTo(map.x + map.w - 6, map.y + cellH + 4);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** Camera and patrol cones, so the floorplan reads as watched space instead of a grid of boxes. */
  private drawSightlines(ctx: CanvasRenderingContext2D, map: Rect): void {
    const p = this.skin.palette;
    const span = Math.min(map.w - 20, map.h - 20);
    for (const line of heistSightlines(this.state)) {
      const ox = map.x + 10 + line.x * (map.w - 20);
      const oy = map.y + 10 + line.y * (map.h - 20);
      const radius = line.range * span;
      const sway = Math.sin((this.state.elapsedMs + line.x * 1200) / 1500) * 0.14;
      const start = line.heading - line.spread + sway;
      const end = line.heading + line.spread + sway;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = this.alpha(p.warn, this.state.alarm ? 0.2 : 0.1);
      ctx.fill();
      ctx.strokeStyle = this.alpha(p.warn, 0.28);
      ctx.lineWidth = 1;
      ctx.stroke();
      const scan = line.heading + Math.sin((this.state.elapsedMs + line.y * 900) / 900) * line.spread;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(scan) * radius, oy + Math.sin(scan) * radius);
      ctx.strokeStyle = this.alpha(p.bad, 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ox, oy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = p.bad;
      ctx.fill();
    }
    ctx.lineWidth = 1;
  }

  private drawNode(ctx: CanvasRenderingContext2D, node: HeistNodeState, index: number): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const rect = nodeRect(this.layout, node);
    const selected = index === this.state.selectedNode;
    const assigned = stateCrewName(this.state, node.assignedCrewId);
    const exposure = nodeExposure(this.state, node);
    const watched = exposure >= 0.3 && !node.secured;
    const gate = lockingNode(this.state, node);
    const locked = Boolean(gate) && !node.secured;
    const band = nodeRiskBand(node);
    const pips = band === 'high' ? 3 : band === 'mid' ? 2 : 1;
    ctx.fillStyle = selected ? p.panelAlt : p.bgDeep;
    this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 5);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    if (watched) {
      ctx.fillStyle = this.alpha(p.bad, 0.55 + exposure * 0.4);
      ctx.fillRect(rect.x + 1, rect.y + 5, 2.5, rect.h - 10);
    }
    if (locked) {
      ctx.fillStyle = this.alpha(p.bad, 0.16);
      ctx.fillRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
      ctx.strokeStyle = this.alpha(p.warn, 0.5);
      ctx.beginPath();
      ctx.moveTo(rect.x + 8, rect.y + rect.h - this.layout.fonts.tiny - 12);
      ctx.lineTo(rect.x + rect.w - 8, rect.y + rect.h - this.layout.fonts.tiny - 12);
      ctx.stroke();
    }
    this.text(ctx, `${node.kind.toUpperCase()} · ${node.role.toUpperCase()}`, rect.x + 7, rect.y + fonts.tiny + 3, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: node.secured ? p.good : node.collected ? p.dim : p.accent,
      maxWidth: rect.w - 34,
    });
    // Risk pips: one to three dots, green through amber to red, read at a glance.
    for (let pip = 0; pip < 3; pip++) {
      ctx.beginPath();
      ctx.arc(rect.x + rect.w - 7 - pip * 6, rect.y + fonts.tiny, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = pip < pips
        ? band === 'high'
          ? p.bad
          : band === 'mid'
            ? p.warn
            : p.good
        : this.alpha(p.line, 0.55);
      ctx.fill();
    }
    const bounty = rect.w >= 96 ? nodeBounty(this.state, node) : '';
    const bountyW = bounty ? rect.w * 0.4 : 0;
    this.text(ctx, node.label, rect.x + 7, rect.y + fonts.tiny + fonts.small + 5, {
      font: `800 ${fonts.small}px Georgia, serif`,
      color: node.collected ? p.dim : p.text,
      maxWidth: rect.w - 14 - bountyW,
    });
    if (bounty) {
      this.text(ctx, bounty, rect.x + rect.w - 7, rect.y + fonts.tiny + fonts.small + 5, {
        font: `800 ${fonts.tiny}px "Courier New", monospace`,
        color: node.collected ? p.dim : node.evidence > node.loot ? p.accentSoft : p.good,
        align: 'right',
        maxWidth: bountyW,
      });
    }
    const barY = rect.y + rect.h - fonts.tiny - 12;
    ctx.fillStyle = p.bgDeep;
    this.roundRect(ctx, rect.x + 7, barY, rect.w - 14, 5, 3);
    ctx.fill();
    ctx.fillStyle = node.secured ? p.good : watched ? p.warn : p.accent;
    this.roundRect(ctx, rect.x + 7, barY, (rect.w - 14) * clamp01(node.progress / Math.max(1, node.required)), 5, 3);
    ctx.fill();
    const detail = locked && gate
      ? watched ? 'LOCKED' : `LOCKED · ${gate.label.toUpperCase()}`
      : node.collected ? 'TAKEN' : node.secured ? 'SECURED' : assigned ? assigned : `${Math.round(node.progress)}/${node.required}`;
    this.text(ctx, detail, rect.x + 7, rect.y + rect.h - 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: locked ? p.warn : node.collected ? p.dim : node.secured ? p.good : assigned ? p.accentSoft : p.dim,
      maxWidth: watched || locked ? rect.w * 0.66 : rect.w - 14,
    });
    if (watched) {
      this.text(ctx, `WATCH ${Math.round(exposure * 100)}`, rect.x + rect.w - 7, rect.y + rect.h - 4, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: this.alpha(p.bad, 0.55 + exposure * 0.45),
        align: 'right',
        maxWidth: rect.w * 0.44,
      });
    }
    if (this.flashNodeId === node.id && flashActive(this.flash)) {
      const rise = flashRise(this.flash);
      const colour = this.flash.kind === 'bad' ? p.bad : this.flash.kind === 'good' ? p.good : p.warn;
      const grow = 2 + rise * 6;
      ctx.strokeStyle = this.alpha(colour, 0.25 + flashEnvelope(this.flash) * 0.55);
      ctx.lineWidth = 1 + rise * 2.2;
      this.roundRect(ctx, rect.x - grow, rect.y - grow, rect.w + grow * 2, rect.h + grow * 2, 7);
      ctx.stroke();
      ctx.lineWidth = 1;
      if (this.flash.kind !== 'neutral') {
        this.text(ctx, this.flash.kind === 'bad' ? 'MISS' : 'HIT', rect.x + rect.w / 2, rect.y - 3 - rise * 7, {
          font: `900 ${fonts.tiny}px "Courier New", monospace`,
          color: this.alpha(colour, 0.95 - rise * 0.5),
          align: 'center',
        });
      }
    }
  }

  private drawSide(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { side, crewSlots, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, side.x, side.y, side.w, side.h, 8);
    ctx.fill();
    this.text(ctx, this.skin.sideLabel, side.x + 10, side.y + fonts.heading + 3, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });
    this.text(ctx, `RESPONSE ${Math.ceil(this.state.responseMs / 1000)}s`, side.x + side.w - 10, side.y + fonts.heading + 3, {
      font: `800 ${fonts.body}px "Courier New", monospace`,
      color: this.state.responseMs < 15000 ? p.bad : p.accentSoft,
      align: 'right',
    });

    const barX = side.x + 10;
    const barW = side.w - 20;
    let y = side.y + fonts.heading + fonts.body + 7;
    const noise = noiseTelegraph(this.state);
    this.bar(ctx, 'NOISE', this.state.noise, barX, y, barW, noise.imminent ? p.bad : p.warn, p, {
      tickAt: 78,
      capLabel: noise.alarm ? 'ALARM' : 'SPIKE 100',
    });
    y += fonts.small + 13;
    this.bar(ctx, 'HEAT', this.state.heat, barX, y, barW, p.bad, p, { tickAt: 82, capLabel: 'BUST 100' });
    y += fonts.small + 13;
    this.bar(ctx, 'TRACE', this.state.trace, barX, y, barW, p.accent, p, {
      tickAt: 80,
      capLabel: this.skin.id === 'turf_launder' ? 'AUDIT 100' : '100',
    });

    const compactSide = side.h < 220;
    const trackerY = compactSide
      ? y + fonts.small + 16
      : Math.max(side.y + side.h * 0.43, y + fonts.small + 12);
    const loot = this.skin.id === 'detective_case' ? this.state.evidence : this.state.loot;
    const target = this.skin.id === 'detective_case' ? this.skin.caseThreshold : totalPotentialLoot(this.state);
    this.text(ctx, this.skin.id === 'detective_case' ? `EVIDENCE ${Math.round(loot)}/${target}` : `LOOT £${Math.round(loot).toLocaleString('en-GB')}`, side.x + 10, trackerY, {
      font: `800 ${fonts.small}px "Courier New", monospace`,
      color: this.skin.id === 'detective_case' && loot >= target ? p.good : p.accentSoft,
      maxWidth: barW,
    });
    this.text(ctx, this.skin.id === 'detective_case' ? `${this.state.context.caseId} · ${this.state.context.suspectId}` : `TAKEN ${this.state.stats.collected} · POTENTIAL £${totalPotentialLoot(this.state).toLocaleString('en-GB')}`, side.x + 10, trackerY + fonts.small + 4, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      maxWidth: barW,
    });
    if (compactSide) {
      // Short panels keep one tracker line: the status bar carries the rest.
    } else if (this.skin.id === 'detective_case') {
      this.text(ctx, `WITNESSES ${this.state.caseFile.witnessIds.length} · CLUES ${this.state.caseFile.forensicClues.length} · WARRANTS ${this.state.caseFile.warrants}`, side.x + 10, trackerY + fonts.small * 2 + 6, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: barW,
      });
    } else {
      const watched = this.state.nodes.filter((node) => nodeExposure(this.state, node) >= 0.3).length;
      this.text(ctx, `SECURED ${this.state.stats.secured} · SPECIALS ${this.state.stats.specials} · WATCH ${watched}${this.skin.id === 'turf_launder' ? ` · BRIBES ${this.state.stats.bribes}` : ''}`, side.x + 10, trackerY + fonts.small * 2 + 6, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        maxWidth: barW,
      });
    }

    this.state.crew.forEach((crew, index) => {
      const slot = crewSlots[index];
      if (!slot) return;
      const selected = index === this.state.selectedCrew;
      ctx.fillStyle = selected ? p.panelAlt : p.bgDeep;
      this.roundRect(ctx, slot.x, slot.y, slot.w, slot.h, 4);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      this.text(ctx, `${crew.label.toUpperCase()} · ${crew.name}`, slot.x + 6, slot.y + this.layout.fonts.tiny + 3, {
        font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
        color: selected ? p.accentSoft : p.text,
        maxWidth: slot.w - 12,
      });
      if (slot.h > 25) {
        const node = this.state.nodes.find((entry) => entry.id === crew.assignedNodeId);
        this.text(ctx, node ? `ON ${node.label}` : 'IDLE · SELECT NODE', slot.x + 6, slot.y + slot.h - 4, {
          font: `700 ${this.layout.fonts.tiny}px "Courier New", monospace`,
          color: p.dim,
          maxWidth: slot.w - 12,
        });
      }
    });
  }

  private bar(
    ctx: CanvasRenderingContext2D,
    label: string,
    value: number,
    x: number,
    y: number,
    width: number,
    color: string,
    palette: HeistSkin['palette'],
    options: { tickAt?: number; capLabel?: string } = {},
  ): void {
    // Narrow rails keep the meter label readable and drop the threshold caption.
    const cap = width >= 150 ? options.capLabel : undefined;
    this.text(ctx, `${label} ${pct(value)}`, x, y, {
      font: `700 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: palette.dim,
      maxWidth: cap ? Math.max(20, width - 44) : width,
    });
    if (cap) {
      this.text(ctx, cap, x + width, y, {
        font: `700 ${this.layout.fonts.tiny}px "Courier New", monospace`,
        color: this.alpha(palette.dim, 0.75),
        align: 'right',
      });
    }
    ctx.fillStyle = palette.bgDeep;
    this.roundRect(ctx, x, y + 4, width, 6, 3);
    ctx.fill();
    // Threshold tick: where the meter turns into a consequence.
    if (options.tickAt !== undefined) {
      const tick = x + width * clamp01(options.tickAt / 100);
      ctx.fillStyle = this.alpha(palette.text, 0.55);
      ctx.fillRect(tick - 1, y + 2, 1.5, 10);
    }
    ctx.fillStyle = color;
    this.roundRect(ctx, x, y + 4, width * clamp01(value / 100), 6, 3);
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
    const options = availableHeistActions();
    const hints: Record<HeistAction, string> = { assign: 'ENTER', special: 'X', push: 'S-TAB', abort: 'B', speed: 'TAB' };
    const node = selectedHeistNode(this.state);
    const risk = this.state.risk;
    const hot = risk.streak >= 2 && !this.state.finished;
    options.forEach((action, index) => {
      const rect = actions[index];
      if (!rect) return;
      const pushBlocked = action === 'push' && (!node.assignedCrewId || node.secured || this.state.alarm);
      const disabled = (action === 'speed' && !this.state.config.speedEnabled) || pushBlocked;
      ctx.fillStyle = disabled ? p.panel : action === 'abort' ? p.panelAlt : action === 'push' ? p.panelAlt : p.panel;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 5);
      ctx.fill();
      if (action === 'push' && hot && !disabled) {
        const glow = streakGlow(risk.streak, this.state.elapsedMs);
        ctx.strokeStyle = this.alpha(p.accentSoft, 0.45 + glow * 0.5);
        ctx.lineWidth = 1 + glow;
        this.roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 4);
        ctx.stroke();
      }
      this.text(ctx, heistActionLabel(action), rect.x + 7, rect.y + fonts.body + 6, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: disabled ? p.dim : action === 'abort' ? p.bad : action === 'push' ? p.accentSoft : p.text,
        maxWidth: rect.w - 14,
      });
      const hint = action === 'push' && !pushBlocked ? `${Math.round(pushChance(this.state, node) * 100)}%` : hints[action];
      this.text(ctx, hint, rect.x + rect.w - 7, rect.y + rect.h - 5, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        align: 'right',
        maxWidth: rect.w * 0.5,
      });
    });
    this.text(ctx, this.state.status, footer.x + 9, footer.y + footer.h - 5, {
      font: `600 ${fonts.tiny}px Arial, sans-serif`,
      color: this.flashLife > 0 ? p.accentSoft : p.dim,
      maxWidth: footer.w * 0.55,
    });
    this.text(ctx, riskLabel(risk), footer.x + footer.w - 9, footer.y + footer.h - 5, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: risk.streak >= 4 ? p.accentSoft : p.dim,
      align: 'right',
      maxWidth: footer.w * 0.22,
    });
  }

  private button(ctx: CanvasRenderingContext2D, rect: Rect, label: string, color: string, background: string): void {
    const p = this.skin.palette;
    ctx.fillStyle = background;
    this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 4);
    ctx.fill();
    this.text(ctx, label, rect.x + rect.w / 2, rect.y + rect.h / 2 + this.layout.fonts.tiny / 2, {
      font: `800 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color,
      align: 'center',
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

function stateCrewName(state: HeistState, id: string | null): string | null {
  if (!id) return null;
  return state.crew.find((crew) => crew.id === id)?.name ?? null;
}

export type { HeistSkin, HeistAction, HeistState };
