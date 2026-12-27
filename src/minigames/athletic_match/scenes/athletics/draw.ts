import {
  clamp,
  drawClockRing,
  drawPerson,
  drawPrompt,
  drawSpeechBubble,
  drawStaminaArc,
  hudColorsFrom,
  type KitPalette,
} from '../../../kit';
import type { AthleticSkin } from '../../skins';
import type { SceneView } from '../contract';
import type { AthState } from './athletics';

interface AthleticsLayout {
  readonly width: number;
  readonly height: number;
  readonly ui: number;
  readonly groundY: number;
  readonly player: { x: number; y: number; scale: number };
  readonly rival: { x: number; y: number; scale: number };
  readonly track: { x: number; y: number; w: number; h: number };
  readonly progress: { x: number; y: number; w: number; h: number };
  readonly timer: { x: number; y: number; radius: number };
  readonly energy: { x: number; y: number; radius: number };
  readonly promptY: number;
}

export function computeAthleticsLayout(width: number, height: number): AthleticsLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(240, Number.isFinite(height) ? height : 720);
  const ui = clamp(h / 1080, 0.35, 4);
  const groundY = h * 0.74;
  const scale = Math.min(h * 0.4, w * 0.18);
  const trackW = Math.min(w * 0.78, 1500);
  const trackH = Math.max(24, h * 0.06);
  return {
    width: w,
    height: h,
    ui,
    groundY,
    player: { x: w * 0.24, y: groundY, scale },
    rival: { x: w * 0.72, y: groundY, scale: scale * 0.96 },
    track: { x: (w - trackW) / 2, y: groundY - trackH * 0.5, w: trackW, h: trackH },
    progress: { x: w * 0.18, y: h * 0.16, w: w * 0.64, h: Math.max(14, h * 0.035) },
    timer: { x: w - Math.max(58, 78 * ui), y: Math.max(54, 74 * ui), radius: Math.max(26, 36 * ui) },
    energy: { x: w * 0.2, y: groundY + Math.max(24, 30 * ui), radius: Math.max(20, 28 * ui) },
    promptY: h - Math.max(28, 40 * ui),
  };
}

export function drawAthletics(ctx: CanvasRenderingContext2D, state: AthState, view: SceneView): void {
  const p = view.palette;
  const skin = view.skin as AthleticSkin;
  const layout = computeAthleticsLayout(view.width, view.height);
  const { width: w, height: h, ui } = layout;

  // Sky and ground.
  const sky = ctx.createLinearGradient(0, 0, 0, layout.groundY);
  sky.addColorStop(0, p.skyTop);
  sky.addColorStop(1, p.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, layout.groundY);
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, layout.groundY, w, h - layout.groundY);
  ctx.fillStyle = p.groundAlt;
  ctx.fillRect(0, layout.groundY, w, Math.max(3, 5 * ui));

  // Track.
  const track = layout.track;
  ctx.fillStyle = p.road;
  ctx.fillRect(track.x, track.y, track.w, track.h);
  ctx.strokeStyle = p.roadLine;
  ctx.lineWidth = Math.max(2, 3 * ui);
  ctx.setLineDash([Math.max(18, 30 * ui), Math.max(12, 20 * ui)]);
  ctx.beginPath();
  ctx.moveTo(track.x, track.y + track.h * 0.5);
  ctx.lineTo(track.x + track.w, track.y + track.h * 0.5);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 5; i++) {
    const x = track.x + (track.w * i) / 4;
    ctx.fillStyle = p.roadLine;
    ctx.fillRect(x - 2 * ui, track.y - 8 * ui, 4 * ui, track.h + 16 * ui);
  }
  // Lane marks move past the runners, so even an untouched race feels underway.
  const markerSpacing = track.w / 18;
  const markerTravel = (state.elapsedMs * 0.22) % markerSpacing;
  ctx.fillStyle = p.roadLine;
  for (let i = 0; i < 18; i++) {
    const x = track.x + i * markerSpacing - markerTravel;
    ctx.fillRect(x, track.y + track.h * 0.78, Math.max(3, 7 * ui), Math.max(2, 3 * ui));
  }

  // Crowd stands.
  ctx.fillStyle = p.wallDark;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(w * 0.08, layout.groundY - h * 0.18, w * 0.84, h * 0.07);
  ctx.fillRect(w * 0.14, layout.groundY - h * 0.1, w * 0.72, h * 0.04);
  ctx.globalAlpha = 1;

  // Progress bar.
  const bar = layout.progress;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(bar.x - 4 * ui, bar.y - 4 * ui, bar.w + 8 * ui, bar.h + 8 * ui);
  ctx.fillStyle = p.road;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  ctx.fillStyle = state.eventMode === 'field' || state.eventMode === 'throw' ? p.accent : p.good;
  ctx.fillRect(bar.x, bar.y, bar.w * clamp(state.progress, 0, 1), bar.h);
  ctx.strokeStyle = p.text;
  ctx.lineWidth = Math.max(1, 2 * ui);
  ctx.strokeRect(bar.x, bar.y, bar.w, bar.h);
  ctx.fillStyle = p.text;
  ctx.font = `700 ${Math.round(14 * ui + 2)}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${skin.venue} · ${view.event || state.eventMode}`, bar.x, bar.y - 14 * ui);

  // Rival ahead.
  const rivalPose = view.ending ? (scoreOfState(state) >= 0.6 ? 'fall' : 'cheer') : state.outcome === 'hit' && state.elapsedMs - state.outcomeAtMs < 220 ? 'duck' : 'run';
  drawPerson(ctx, {
    x: layout.rival.x,
    y: layout.rival.y,
    scale: layout.rival.scale,
    facing: -1,
    look: state.rival,
    pose: rivalPose,
    phase: state.elapsedMs / 420,
    time: state.elapsedMs / 1000,
  });

  // A sharp flash of lane marks confirms a press before the next stride cue.
  const feedbackAge = state.elapsedMs - state.inputFeedbackAtMs;
  if (feedbackAge >= 0 && feedbackAge < 420) {
    const alpha = 1 - feedbackAge / 420;
    ctx.save();
    ctx.strokeStyle = p.accent;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(2, 4 * ui);
    const radius = layout.player.scale * (0.78 + feedbackAge / 1200);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(layout.player.x, layout.player.y - layout.player.scale * 0.6, radius, angle, angle + Math.PI / 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  const yourPose: 'run' | 'cheer' | 'idle' | 'duck' | 'throw' | 'kick' | 'jump' =
    view.ending ? 'cheer' : state.pose === 'idle' ? 'idle' : state.pose === 'throw' ? 'throw' : state.pose === 'duck' ? 'duck' : 'run';
  drawPerson(ctx, {
    x: layout.player.x,
    y: layout.player.y,
    scale: layout.player.scale,
    facing: 1,
    look: state.look,
    pose: yourPose,
    phase: state.elapsedMs / 420,
    time: state.elapsedMs / 1000,
  });

  // HUD.
  const score = scoreOfState(state);
  ctx.fillStyle = p.panel;
  ctx.globalAlpha = 0.84;
  ctx.fillRect(14 * ui, 14 * ui, 250 * ui, 70 * ui);
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.text;
  ctx.font = `800 ${Math.round(28 * ui + 4)}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(score * 100)}%`, 28 * ui, 40 * ui);
  ctx.fillStyle = p.textDim;
  ctx.font = `700 ${Math.round(13 * ui + 2)}px Arial, sans-serif`;
  ctx.fillText(`athletics · ${state.eventMode.replace('_', ' ')}`, 28 * ui, 66 * ui);

  const remaining = Math.max(0, 1 - view.elapsedMs / Math.max(1, view.durationMs));
  drawClockRing(ctx, {
    cx: layout.timer.x,
    cy: layout.timer.y,
    radius: layout.timer.radius,
    progress: remaining,
    label: `${Math.max(0, Math.ceil((view.durationMs - view.elapsedMs) / 1000))}`,
    colors: hudColorsFrom(p),
  });
  drawStaminaArc(ctx, {
    cx: layout.energy.x,
    cy: layout.energy.y,
    radius: layout.energy.radius,
    value: state.energy,
    label: 'BREATH',
    colors: hudColorsFrom(p),
  });

  if (view.helpAlpha > 0 && !view.ending) {
    const text =
      state.eventMode === 'field' || state.eventMode === 'throw'
        ? 'Time the effort · Enter go · X breathe'
        : 'Left/right in rhythm · X breathe';
    drawPrompt(ctx, {
      x: w / 2,
      y: layout.promptY,
      align: 'center',
      text,
      keys: state.eventMode === 'field' || state.eventMode === 'throw' ? ['Enter'] : ['Left', 'Right'],
      pad: ['A'],
      alpha: view.helpAlpha,
      fontSize: Math.max(13, Math.round(19 * ui)),
      colors: hudColorsFrom(p),
    });
  }

  if (view.ending) {
    const headline = score >= 0.6 ? 'Arms up — that is the way to finish.' : 'The bell goes. Next time.';
    drawSpeechBubble(ctx, {
      x: layout.player.x,
      y: layout.player.y - layout.player.scale * 1.3,
      text: headline,
      align: 'center',
      maxWidth: Math.max(220, w * 0.34),
      fontSize: Math.max(13, Math.round(22 * ui)),
      fill: '#f7f0dc',
      ink: '#1e1912',
      outline: '#1e1912',
      tailX: layout.player.x,
      tailY: layout.player.y - layout.player.scale * 1.05,
    });
    const colors = [p.accent, p.accentAlt, p.good, '#f2f2f2'];
    for (let i = 0; i < 24; i++) {
      const fx = w * ((i * 53) % 100) / 100;
      const fy = h * (0.08 + ((i * 29) % 44) / 100);
      ctx.fillStyle = colors[i % colors.length]!;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(i * 0.6);
      ctx.fillRect(-5 * ui, -3 * ui, 10 * ui, 6 * ui);
      ctx.restore();
    }
  }

  state.fx.draw(ctx, { x: 0, y: 0, w, h });
}

function clamp01(value: number): number { return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)); }

function scoreOfState(state: AthState): number {
  const race = state.eventMode === 'sprint' || state.eventMode === 'distance';
  if (race) {
    const timing = clamp01(state.strideQualitySum / Math.max(1, state.expectedStrides));
    const completion = state.progress;
    const control = clamp01(state.energy);
    const missed = clamp01(state.strideMisses / Math.max(1, state.expectedStrides));
    return clamp01(0.55 * timing + 0.3 * completion + 0.15 * control - 0.5 * missed);
  }
  const best = clamp01(state.bestAttemptQuality);
  const participation = clamp01(state.attempts / Math.max(1, state.attemptTimes.length));
  const control = clamp01(state.energy);
  return clamp01(0.6 * best + 0.2 * participation + 0.2 * control);
}
