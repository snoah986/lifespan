import { alpha, clamp01, clamp100, fitText, roundRect } from './primitives';

export interface CrimeCrewNode {
  readonly name: string;
  readonly role: string;
  readonly readiness: number;
  readonly heat: number;
}

export interface CrimeTerritory {
  readonly name: string;
  readonly control: number;
}

export interface CrimeHeatOptions {
  readonly width: number;
  readonly height: number;
  readonly heat?: number;
  readonly exposure?: number;
  readonly crews?: readonly CrimeCrewNode[];
  readonly territories?: readonly CrimeTerritory[];
  readonly title?: string;
}

const CREW = '#d9a35a';
const HOT = '#d45745';
const SAFE = '#6fb184';

/** Deterministic heat/crew web: concentric pressure rings, crew spokes and territory bars. */
export function renderCrimeHeat(ctx: CanvasRenderingContext2D, options: CrimeHeatOptions): void {
  const width = Math.max(260, Number.isFinite(options.width) ? options.width : 640);
  const height = Math.max(180, Number.isFinite(options.height) ? options.height : 360);
  const heat = clamp100(options.heat ?? 0);
  const exposure = clamp100(options.exposure ?? 0);
  const crews = (options.crews ?? []).slice(0, 6);
  const territories = (options.territories ?? []).slice(0, 5);
  const margin = Math.max(10, width * 0.03);
  const headerH = Math.max(24, height * 0.09);

  ctx.save();
  ctx.fillStyle = '#1b1719';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#2b2225';
  roundRect(ctx, margin, margin, width - margin * 2, headerH, 5);
  ctx.fill();
  ctx.fillStyle = '#f0e4dc';
  ctx.font = `800 ${Math.max(10, headerH * 0.42)}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, options.title ?? 'Crime heat & crew web', width * 0.5 - margin), margin + 9, margin + headerH / 2);
  ctx.fillStyle = heat > 65 ? HOT : '#d9a35a';
  ctx.textAlign = 'right';
  ctx.font = `800 ${Math.max(9, headerH * 0.34)}px "Courier New", monospace`;
  ctx.fillText(`HEAT ${Math.round(heat)} · EXPOSURE ${Math.round(exposure)}`, width - margin - 9, margin + headerH / 2);

  const web = {
    cx: margin + (width - margin * 2) * 0.34,
    cy: margin + headerH + (height - headerH - margin * 2) * 0.46,
    r: Math.min(width * 0.19, height * 0.28),
  };
  const ringColors = ['#4a393c', '#6a4543', '#8f5048', '#ba5b4a'];
  ringColors.forEach((color, index) => {
    ctx.beginPath();
    ctx.arc(web.cx, web.cy, web.r * (0.32 + index * 0.22), 0, Math.PI * 2);
    ctx.strokeStyle = alpha(color, 0.9);
    ctx.lineWidth = index === 3 ? 2 : 1;
    ctx.stroke();
  });
  ctx.fillStyle = '#352a2d';
  ctx.beginPath();
  ctx.arc(web.cx, web.cy, web.r * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = heat > 65 ? '#f08a72' : '#e3c15c';
  ctx.font = `900 ${Math.max(11, web.r * 0.2)}px "Courier New", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(heat)}`, web.cx, web.cy - web.r * 0.04);
  ctx.fillStyle = '#b9a4a0';
  ctx.font = `700 ${Math.max(7, web.r * 0.1)}px Arial, sans-serif`;
  ctx.fillText('HEAT', web.cx, web.cy + web.r * 0.1);

  crews.forEach((crew, index) => {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / Math.max(1, crews.length);
    const radius = web.r * 0.78;
    const x = web.cx + Math.cos(angle) * radius;
    const y = web.cy + Math.sin(angle) * radius;
    const ready = clamp01(crew.readiness);
    const crewHeat = clamp100(crew.heat);
    ctx.beginPath();
    ctx.moveTo(web.cx, web.cy);
    ctx.lineTo(x, y);
    ctx.strokeStyle = alpha(crewHeat > 65 ? HOT : CREW, 0.32 + ready * 0.5);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#2c2326';
    ctx.fill();
    ctx.strokeStyle = crewHeat > 65 ? HOT : SAFE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f2e8e2';
    ctx.font = '800 9px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, crew.name.slice(0, 1).toUpperCase(), 12), x, y);
    ctx.fillStyle = '#c9b5af';
    ctx.font = '700 7px Arial, sans-serif';
    ctx.fillText(fitText(ctx, crew.role, 70), x, y + 17);
    ctx.fillStyle = ready > 0.6 ? SAFE : CREW;
    ctx.fillText(`${Math.round(ready * 100)}%`, x, y + 25);
  });

  const panelX = margin + (width - margin * 2) * 0.65;
  const panelW = width - margin - panelX;
  const rowH = Math.max(18, (height - headerH - margin * 3) / Math.max(3, territories.length + 1));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#c9b5af';
  ctx.font = '700 9px Arial, sans-serif';
  ctx.fillText('TERRITORY CONTROL', panelX, margin + headerH + rowH * 0.55);
  territories.forEach((territory, index) => {
    const y = margin + headerH + rowH * (index + 1.3);
    const value = clamp01(territory.control);
    ctx.fillStyle = '#33282b';
    roundRect(ctx, panelX, y, panelW, rowH * 0.48, 3);
    ctx.fill();
    ctx.fillStyle = value > 0.55 ? SAFE : value > 0.3 ? CREW : HOT;
    roundRect(ctx, panelX, y, panelW * value, rowH * 0.48, 3);
    ctx.fill();
    ctx.fillStyle = '#e5d6d0';
    ctx.font = '700 8px Arial, sans-serif';
    ctx.fillText(fitText(ctx, territory.name, panelW * 0.7), panelX, y - 5);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(value * 100)}%`, panelX + panelW, y - 5);
    ctx.textAlign = 'left';
  });

  const exposureY = height - margin - 10;
  ctx.fillStyle = '#33282b';
  roundRect(ctx, margin, exposureY, width - margin * 2, 6, 3);
  ctx.fill();
  ctx.fillStyle = exposure > 70 ? HOT : '#d9a35a';
  roundRect(ctx, margin, exposureY, (width - margin * 2) * (exposure / 100), 6, 3);
  ctx.fill();
  ctx.fillStyle = '#bda8a3';
  ctx.font = '700 8px Arial, sans-serif';
  ctx.fillText('exposure', margin, exposureY - 7);
  ctx.restore();
}
