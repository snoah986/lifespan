import { alpha, clamp01, fitText, roundRect } from './primitives';

export interface SportsHighlight {
  readonly minute: number;
  readonly side: 'home' | 'away';
  readonly label: string;
}

export interface SportsPitchOptions {
  readonly width: number;
  readonly height: number;
  readonly homeLabel: string;
  readonly awayLabel: string;
  readonly homeScore?: number;
  readonly awayScore?: number;
  readonly minute?: number;
  /** Chronological momentum samples in -1 (away) .. 1 (home). */
  readonly momentum?: readonly number[];
  readonly highlights?: readonly SportsHighlight[];
  readonly sport?: 'football' | 'rugby' | 'basketball' | string;
}

const HOME = '#e3c15c';
const AWAY = '#6fb7d9';

/** Deterministic match-momentum board: pitch, scoreline, highlight pins and momentum trace. */
export function renderSportsPitch(ctx: CanvasRenderingContext2D, options: SportsPitchOptions): void {
  const width = Math.max(240, Number.isFinite(options.width) ? options.width : 640);
  const height = Math.max(160, Number.isFinite(options.height) ? options.height : 360);
  const minute = Math.max(0, Number.isFinite(options.minute) ? options.minute! : 0);
  const homeScore = Math.max(0, Math.round(options.homeScore ?? 0));
  const awayScore = Math.max(0, Math.round(options.awayScore ?? 0));
  const momentum = options.momentum?.length ? options.momentum : [0, 0];
  const highlights = options.highlights ?? [];

  const margin = Math.max(8, width * 0.025);
  const boardH = Math.max(30, height * 0.11);
  const traceH = Math.max(34, height * 0.2);
  const pitch = {
    x: margin,
    y: margin + boardH + margin * 0.5,
    w: width - margin * 2,
    h: height - boardH - traceH - margin * 2.5,
  };

  ctx.save();
  ctx.fillStyle = '#13231a';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#1c3325';
  roundRect(ctx, margin, margin, width - margin * 2, boardH, 6);
  ctx.fill();
  ctx.fillStyle = '#e9f3e9';
  ctx.font = `800 ${Math.max(11, boardH * 0.36)}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, options.homeLabel, width * 0.34), margin + 10, margin + boardH / 2);
  ctx.textAlign = 'right';
  ctx.fillText(fitText(ctx, options.awayLabel, width * 0.34), width - margin - 10, margin + boardH / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4d778';
  ctx.font = `900 ${Math.max(14, boardH * 0.5)}px "Courier New", monospace`;
  ctx.fillText(`${homeScore}  ·  ${awayScore}`, width / 2, margin + boardH / 2);
  ctx.fillStyle = '#9db8a4';
  ctx.font = `700 ${Math.max(9, boardH * 0.24)}px Arial, sans-serif`;
  ctx.fillText(`${Math.round(minute)}'`, width / 2, margin + boardH * 0.82);

  ctx.fillStyle = '#1f3b2a';
  roundRect(ctx, pitch.x, pitch.y, pitch.w, pitch.h, 5);
  ctx.fill();
  ctx.strokeStyle = alpha('#dfeadf', 0.4);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pitch.x + 2, pitch.y + 2, pitch.w - 4, pitch.h - 4);
  ctx.beginPath();
  ctx.moveTo(pitch.x + pitch.w / 2, pitch.y + 2);
  ctx.lineTo(pitch.x + pitch.w / 2, pitch.y + pitch.h - 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pitch.x + pitch.w / 2, pitch.y + pitch.h / 2, Math.min(pitch.w, pitch.h) * 0.14, 0, Math.PI * 2);
  ctx.stroke();
  const boxW = pitch.w * 0.17;
  const boxH = pitch.h * 0.46;
  ctx.strokeRect(pitch.x + 3, pitch.y + (pitch.h - boxH) / 2, boxW, boxH);
  ctx.strokeRect(pitch.x + pitch.w - boxW - 3, pitch.y + (pitch.h - boxH) / 2, boxW, boxH);

  const traceY = pitch.y + pitch.h + margin * 0.6;
  const trace = { x: margin, y: traceY, w: width - margin * 2, h: traceH };
  ctx.fillStyle = '#17251b';
  roundRect(ctx, trace.x, trace.y, trace.w, trace.h, 5);
  ctx.fill();
  const midY = trace.y + trace.h / 2;
  ctx.strokeStyle = alpha('#dfeadf', 0.18);
  ctx.beginPath();
  ctx.moveTo(trace.x + 6, midY);
  ctx.lineTo(trace.x + trace.w - 6, midY);
  ctx.stroke();
  ctx.beginPath();
  momentum.forEach((raw, index) => {
    const value = Math.max(-1, Math.min(1, Number.isFinite(raw) ? raw : 0));
    const x = trace.x + 6 + ((trace.w - 12) * index) / Math.max(1, momentum.length - 1);
    const y = midY - value * (trace.h * 0.36);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#e3c15c';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (const highlight of highlights) {
    const x = pitch.x + 10 + (pitch.w - 20) * clamp01(highlight.minute / 90);
    const y = highlight.side === 'home' ? pitch.y + 12 : pitch.y + pitch.h - 12;
    ctx.fillStyle = highlight.side === 'home' ? HOME : AWAY;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e9f3e9';
    ctx.font = '700 8px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, highlight.label, 72), x, y + (highlight.side === 'home' ? -8 : 14));
  }

  ctx.fillStyle = '#8fa795';
  ctx.font = '700 9px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${options.sport ?? 'match'} · momentum`, trace.x + 8, trace.y + 11);
  ctx.restore();
}
