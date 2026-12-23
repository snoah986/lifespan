/**
 * Kit HUD — the few HUD parts the design allows: a clock ring, a stamina arc, a one-line prompt
 * with key/pad icons and a speech bubble. Small, readable, and never a wall of boxes.
 */

export interface HudColors {
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly panel: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly outline?: string;
}

export const DEFAULT_HUD_COLORS: HudColors = {
  text: '#f4eedf',
  dim: '#b9b09a',
  accent: '#e8b13c',
  panel: 'rgba(18, 20, 24, 0.78)',
  good: '#4fbf6a',
  warn: '#e0a52e',
  bad: '#d6472f',
  outline: '#14110c',
};

/** Build HUD colours from a kit palette. */
export function hudColorsFrom(p: {
  readonly text: string;
  readonly textDim: string;
  readonly accent: string;
  readonly panel: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly outline: string;
}): HudColors {
  return { text: p.text, dim: p.textDim, accent: p.accent, panel: p.panel, good: p.good, warn: p.warn, bad: p.bad, outline: p.outline };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** Word-wrap a single string to a pixel width using the current context font. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, font?: string): string[] {
  if (font) ctx.font = font;
  const words = String(text ?? '').trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!word) continue;
    const attempt = current ? `${current} ${word}` : word;
    let width = 0;
    try {
      width = ctx.measureText(attempt).width;
    } catch {
      width = attempt.length * 8;
    }
    if (!Number.isFinite(width) || width <= 0) width = attempt.length * 8;
    if (width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = attempt;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface ClockRingOptions {
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  /** Elapsed fraction 0..1; the ring empties as it grows. */
  readonly progress: number;
  readonly label?: string;
  readonly sublabel?: string;
  readonly color?: string;
  readonly trackColor?: string;
  readonly lineWidth?: number;
  readonly colors?: HudColors;
}

/** A ring that drains as time runs out, with the time written inside. */
export function drawClockRing(ctx: CanvasRenderingContext2D, options: ClockRingOptions): void {
  const colors = options.colors ?? DEFAULT_HUD_COLORS;
  const { cx, cy, radius } = options;
  const line = Math.max(3, options.lineWidth ?? Math.max(4, radius * 0.16));
  const progress = clamp01(options.progress);
  const color = options.color ?? (progress > 0.82 ? colors.bad : progress > 0.6 ? colors.warn : colors.accent);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = line;
  ctx.strokeStyle = options.trackColor ?? 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (progress > 0) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();
  }

  if (options.label !== undefined) {
    ctx.fillStyle = colors.text;
    ctx.font = `800 ${Math.max(10, Math.round(radius * 0.62))}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.label, cx, cy - (options.sublabel ? radius * 0.12 : 0));
  }
  if (options.sublabel !== undefined) {
    ctx.fillStyle = colors.dim;
    ctx.font = `700 ${Math.max(8, Math.round(radius * 0.26))}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.sublabel, cx, cy + radius * 0.42);
  }
  ctx.restore();
}

export interface StaminaArcOptions {
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  /** Remaining stamina 0..1. */
  readonly value: number;
  readonly width?: number;
  readonly color?: string;
  readonly trackColor?: string;
  readonly startAngle?: number;
  readonly endAngle?: number;
  readonly label?: string;
  readonly colors?: HudColors;
}

/** A partial arc gauge (default 240° across the bottom) for breath or stamina. */
export function drawStaminaArc(ctx: CanvasRenderingContext2D, options: StaminaArcOptions): void {
  const colors = options.colors ?? DEFAULT_HUD_COLORS;
  const value = clamp01(options.value);
  const start = options.startAngle ?? Math.PI * 0.75;
  const end = options.endAngle ?? Math.PI * 2.25;
  const line = Math.max(3, options.width ?? Math.max(4, options.radius * 0.14));
  const color = options.color ?? (value > 0.55 ? colors.good : value > 0.28 ? colors.warn : colors.bad);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = line;
  ctx.strokeStyle = options.trackColor ?? 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(options.cx, options.cy, options.radius, start, end);
  ctx.stroke();
  if (value > 0) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(options.cx, options.cy, options.radius, start, start + (end - start) * value);
    ctx.stroke();
  }
  if (options.label !== undefined) {
    ctx.fillStyle = colors.text;
    ctx.font = `700 ${Math.max(8, Math.round(options.radius * 0.34))}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.label, options.cx, options.cy + options.radius * 0.28);
  }
  ctx.restore();
}

/** Draw one key-cap icon; returns the width used. */
export function drawKeyCap(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  size: number,
  colors: HudColors = DEFAULT_HUD_COLORS,
  filled = true,
): number {
  const text = label.trim();
  const fontSize = Math.max(8, Math.round(size * 0.54));
  ctx.save();
  ctx.font = `700 ${fontSize}px "Courier New", monospace`;
  let textW = 0;
  try {
    textW = ctx.measureText(text).width;
  } catch {
    textW = text.length * fontSize * 0.62;
  }
  if (!Number.isFinite(textW) || textW <= 0) textW = text.length * fontSize * 0.62;
  const w = Math.max(size, textW + size * 0.55);
  const h = size;
  const r = size * 0.22;
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = filled ? colors.outline ?? '#14110c' : colors.panel;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.07);
  ctx.strokeStyle = filled ? colors.text : colors.outline ?? '#14110c';
  ctx.stroke();
  // Filled key caps are dark in every palette, so their label is always a light ink.
  ctx.fillStyle = filled ? '#f6f0e2' : colors.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + fontSize * 0.06);
  ctx.restore();
  return w;
}

export interface PromptOptions {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  /** Keyboard key labels, e.g. ['Enter'] or ['A','D']. */
  readonly keys?: readonly string[];
  /** Gamepad labels, e.g. ['A'] or ['Stick']. */
  readonly pad?: readonly string[];
  readonly align?: 'left' | 'center' | 'right';
  readonly alpha?: number;
  readonly fontSize?: number;
  readonly colors?: HudColors;
  readonly panel?: boolean;
  readonly maxWidth?: number;
}

/**
 * One-line control prompt: key caps, pad caps, then the words. Returns the size drawn.
 * Use `alpha` to fade it out after the opening seconds.
 */
export function drawPrompt(ctx: CanvasRenderingContext2D, options: PromptOptions): { width: number; height: number } {
  const colors = options.colors ?? DEFAULT_HUD_COLORS;
  const alpha = clamp01(options.alpha ?? 1);
  if (alpha <= 0) return { width: 0, height: 0 };
  const size = Math.max(12, options.fontSize ?? 20);
  const pad = Math.round(size * 0.42);
  const gap = Math.round(size * 0.28);
  const maxWidth = options.maxWidth ?? 900;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 ${Math.round(size * 0.82)}px Arial, sans-serif`;
  const textW = (() => {
    try {
      const w = ctx.measureText(options.text).width;
      return Number.isFinite(w) && w > 0 ? w : options.text.length * size * 0.5;
    } catch {
      return options.text.length * size * 0.5;
    }
  })();

  const keys = options.keys ?? [];
  const pads = options.pad ?? [];
  const capW = (labels: readonly string[]): number =>
    labels.reduce((total, label, index) => {
      ctx.font = `700 ${Math.max(8, Math.round(size * 0.54))}px "Courier New", monospace`;
      let w = size;
      try {
        const mw = ctx.measureText(label).width;
        if (Number.isFinite(mw) && mw > 0) w = Math.max(size, mw + size * 0.55);
      } catch {
        w = Math.max(size, label.length * size * 0.34 + size * 0.55);
      }
      return total + w + (index < labels.length - 1 ? gap * 0.5 : 0);
    }, 0);

  const keysW = capW(keys);
  const padsW = capW(pads);
  const showPad = pads.length > 0;
  const contentW = Math.min(maxWidth, keysW + (keys.length ? gap : 0) + (showPad ? padsW + (keys.length ? gap * 0.4 : 0) + gap : 0) + textW);
  const totalW = contentW + pad * 2;
  const totalH = Math.round(size * 2.2);

  let left = options.x;
  if (options.align === 'center') left = options.x - totalW / 2;
  else if (options.align === 'right') left = options.x - totalW;

  if (options.panel !== false) {
    roundRectPath(ctx, left, options.y - totalH / 2, totalW, totalH, totalH * 0.3);
    ctx.fillStyle = colors.panel;
    ctx.fill();
  }

  let cursor = left + pad;
  const capY = options.y - size / 2;
  for (let i = 0; i < keys.length; i++) {
    const w = drawKeyCap(ctx, keys[i]!, cursor, capY, size, colors, true);
    cursor += w + (i < keys.length - 1 ? gap * 0.5 : 0);
  }
  if (keys.length) cursor += gap;
  if (showPad) {
    ctx.font = `700 ${Math.round(size * 0.7)}px Arial, sans-serif`;
    ctx.fillStyle = colors.dim;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const orW = Math.min(size * 1.6, 30);
    if (keys.length) {
      ctx.fillText('/', cursor, options.y + 1);
      cursor += Math.max(10, size * 0.5);
    }
    for (let i = 0; i < pads.length; i++) {
      const w = drawKeyCap(ctx, pads[i]!, cursor, capY, size, colors, false);
      cursor += w + (i < pads.length - 1 ? gap * 0.5 : 0);
    }
    cursor += gap;
  }

  ctx.font = `700 ${Math.round(size * 0.82)}px Arial, sans-serif`;
  ctx.fillStyle = colors.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(options.text, cursor, options.y + 1, Math.max(20, left + totalW - pad - cursor));
  ctx.restore();
  return { width: totalW, height: totalH };
}

export interface SpeechBubbleOptions {
  /** Top-left corner of the bubble, unless `align` centres or right-aligns it on x. */
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly maxWidth?: number;
  readonly fontSize?: number;
  readonly fill?: string;
  readonly ink?: string;
  readonly outline?: string;
  readonly alpha?: number;
  readonly align?: 'left' | 'center' | 'right';
  /** Optional tail tip in canvas coordinates (pointing at the speaker). */
  readonly tailX?: number;
  readonly tailY?: number;
  /** Fade the bubble in/out scale 0..1. */
  readonly pop?: number;
}

/**
 * Speech bubble with word-wrap and an optional tail pointing at the speaker. Keeps dialogue short
 * (wrap width is capped) and returns the box so callers can lay out around it.
 */
export function drawSpeechBubble(ctx: CanvasRenderingContext2D, options: SpeechBubbleOptions): { x: number; y: number; width: number; height: number } {
  const alpha = clamp01(options.alpha ?? 1);
  if (alpha <= 0) return { x: options.x, y: options.y, width: 0, height: 0 };
  const fontSize = Math.max(10, options.fontSize ?? 22);
  const fill = options.fill ?? '#f7f0dc';
  const ink = options.ink ?? '#1e1912';
  const outline = options.outline ?? '#1e1912';
  const maxWidth = Math.max(120, Math.min(options.maxWidth ?? 520, 720));
  const font = `600 ${fontSize}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  const padX = fontSize * 0.72;
  const padY = fontSize * 0.55;
  const lineH = Math.round(fontSize * 1.28);

  ctx.save();
  ctx.globalAlpha = alpha;
  const lines = wrapText(ctx, options.text, maxWidth - padX * 2, font);
  let textW = 0;
  ctx.font = font;
  for (const line of lines) {
    try {
      const w = ctx.measureText(line).width;
      if (Number.isFinite(w) && w > textW) textW = w;
    } catch {
      textW = Math.max(textW, line.length * fontSize * 0.52);
    }
  }
  const width = Math.min(maxWidth, Math.max(fontSize * 2.4, textW + padX * 2));
  const height = lines.length * lineH + padY * 2;
  const pop = clamp(options.pop ?? 1, 0.5, 1);
  let x = options.x;
  if (options.align === 'center') x = options.x - width / 2;
  else if (options.align === 'right') x = options.x - width;
  const y = options.y;

  // Tail first (behind the bubble)
  if (options.tailX !== undefined && options.tailY !== undefined) {
    const baseX = clamp(options.tailX, x + 18, x + width - 18);
    const baseY = options.tailY > y + height / 2 ? y + height - 2 : y + 2;
    ctx.beginPath();
    ctx.moveTo(baseX - fontSize * 0.55, baseY);
    ctx.lineTo(options.tailX, options.tailY);
    ctx.lineTo(baseX + fontSize * 0.55, baseY);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.scale(pop, pop);
  ctx.translate(-(x + width / 2), -(y + height / 2));
  const radius = Math.min(fontSize * 0.8, height * 0.4);
  roundRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = outline;
  ctx.stroke();

  ctx.font = font;
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((line, index) => {
    ctx.fillText(line, x + padX, y + padY + lineH * (index + 0.5));
  });
  ctx.restore();
  ctx.restore();
  return { x, y, width, height };
}
