import { alpha, clamp01, clamp100, fitText, roundRect } from './primitives';

export interface FameRadarOptions {
  readonly width: number;
  readonly height: number;
  /** 0..100: how far the fanbase reaches. */
  readonly reach?: number;
  /** 0..100: hostile press attention. */
  readonly pressHeat?: number;
  /** 0..100: how safe brands consider the talent. */
  readonly brandSafety?: number;
  readonly title?: string;
}

const AXES = [
  { key: 'reach', label: 'FANBASE REACH', color: '#d05f9f' },
  { key: 'pressHeat', label: 'PRESS HEAT', color: '#d45745' },
  { key: 'brandSafety', label: 'BRAND SAFETY', color: '#6fb184' },
] as const;

/** Deterministic clout/reputation radar with three labelled meters underneath. */
export function renderFameRadar(ctx: CanvasRenderingContext2D, options: FameRadarOptions): void {
  const width = Math.max(260, Number.isFinite(options.width) ? options.width : 640);
  const height = Math.max(180, Number.isFinite(options.height) ? options.height : 360);
  const values: Record<(typeof AXES)[number]['key'], number> = {
    reach: clamp100(options.reach ?? 0),
    pressHeat: clamp100(options.pressHeat ?? 0),
    brandSafety: clamp100(options.brandSafety ?? 0),
  };
  const margin = Math.max(10, width * 0.03);
  const headerH = Math.max(24, height * 0.09);
  const metersH = Math.max(42, height * 0.2);

  ctx.save();
  ctx.fillStyle = '#211827';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#33243d';
  roundRect(ctx, margin, margin, width - margin * 2, headerH, 5);
  ctx.fill();
  ctx.fillStyle = '#f4e8f4';
  ctx.font = `800 ${Math.max(10, headerH * 0.42)}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, options.title ?? 'Clout vs reputation', width * 0.55), margin + 9, margin + headerH / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = values.brandSafety >= 55 ? '#8fc9a0' : '#e18a7a';
  ctx.font = `800 ${Math.max(9, headerH * 0.32)}px "Courier New", monospace`;
  ctx.fillText(`SAFETY ${Math.round(values.brandSafety)}`, width - margin - 9, margin + headerH / 2);

  const cx = width * 0.5;
  const cy = margin + headerH + (height - headerH - metersH - margin * 2) * 0.54;
  const radius = Math.min(width * 0.25, (height - headerH - metersH - margin * 2) * 0.42);
  const point = (index: number, scale: number) => {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / AXES.length;
    return { x: cx + Math.cos(angle) * radius * scale, y: cy + Math.sin(angle) * radius * scale };
  };

  [0.33, 0.66, 1].forEach((scale, ring) => {
    ctx.beginPath();
    AXES.forEach((_, index) => {
      const p = point(index, scale);
      if (index === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.strokeStyle = alpha('#f0d9ee', ring === 2 ? 0.4 : 0.18);
    ctx.lineWidth = ring === 2 ? 1.5 : 1;
    ctx.stroke();
  });
  AXES.forEach((axis, index) => {
    const p = point(index, 1);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = alpha('#f0d9ee', 0.2);
    ctx.stroke();
    const label = point(index, 1.20);
    ctx.fillStyle = axis.color;
    ctx.font = `800 ${Math.max(7, radius * 0.09)}px Arial, sans-serif`;
    ctx.textAlign = label.x < cx - 4 ? 'right' : label.x > cx + 4 ? 'left' : 'center';
    ctx.fillText(axis.label, label.x, label.y);
  });

  ctx.beginPath();
  AXES.forEach((axis, index) => {
    const p = point(index, clamp01(values[axis.key] / 100));
    if (index === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.fillStyle = alpha('#d05f9f', 0.26);
  ctx.fill();
  ctx.strokeStyle = '#e58abb';
  ctx.lineWidth = 2;
  ctx.stroke();
  AXES.forEach((axis, index) => {
    const p = point(index, clamp01(values[axis.key] / 100));
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = axis.color;
    ctx.fill();
  });

  const barX = margin;
  const barW = width - margin * 2;
  const barH = Math.max(5, metersH * 0.16);
  const gap = (metersH - barH * AXES.length) / (AXES.length + 1);
  AXES.forEach((axis, index) => {
    const y = height - metersH + gap * (index + 1) + barH * index;
    const value = values[axis.key];
    ctx.fillStyle = '#3a2b42';
    roundRect(ctx, barX, y, barW, barH, barH / 2);
    ctx.fill();
    ctx.fillStyle = axis.color;
    roundRect(ctx, barX, y, barW * clamp01(value / 100), barH, barH / 2);
    ctx.fill();
    ctx.fillStyle = '#e9d9e9';
    ctx.font = `700 ${Math.max(7, barH * 1.1)}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(axis.label, barX, y - 3);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(value)}`, barX + barW, y - 3);
  });
  ctx.restore();
}
