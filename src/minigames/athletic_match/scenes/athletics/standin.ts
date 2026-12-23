/**
 * TEMPORARY stand-in scene for match play (replaced by the boxing agent).
 *
 * A small cue-and-breath timing game that proves the shell, the kit and the result plumbing end to
 * end: a cue appears with a warning, the marker sweeps towards the zone, Enter/Space strikes, X
 * breathes, and the best moment is 250–400 ms after the cue — so the sensible-human bot scores
 * between 0.45 and 0.9 while idle, one-button and masher play stay under 0.35.
 *
 * This whole file is disposable: delete it when the real scene lands in this folder.
 */
import type { RandomStream } from '../../../../engine/rng';
import {
  Fx,
  clamp01,
  drawClockRing,
  drawPerson,
  drawPrompt,
  drawSpeechBubble,
  drawStaminaArc,
  defaultLook,
  hudColorsFrom,
  type BotWarning,
  type InputState,
  type PersonLook,
  type PoseName,
} from '../../../kit';
import type { SceneContext, SceneDebug, SceneFrame, SceneModule, SceneResult, SceneView } from '../contract';

interface StandinState {
  readonly durationMs: number;
  readonly difficulty: number;
  readonly cueMs: number;
  readonly gapMs: number;
  readonly periodMs: number;
  readonly targetMs: number;
  readonly windowMs: number;
  readonly expectedCues: number;
  readonly firstCueAtMs: number;
  readonly rng: RandomStream;

  elapsedMs: number;
  nextCueAtMs: number;
  cueIndex: number;
  inCue: boolean;
  cueResolved: boolean;
  cueStartMs: number;
  marker: number;
  zonePos: number;
  zoneHalf: number;

  energy: number;
  breatheCooldownMs: number;
  lastBreatheWarnAtMs: number;
  breatheWarnCount: number;

  attempts: number;
  hits: number;
  misses: number;
  skipped: number;
  qualitySum: number;
  exhausted: number;
  bestQuality: number;

  outcome: 'none' | 'hit' | 'miss';
  outcomeQuality: number;
  outcomeAtMs: number;
  pose: PoseName;
  poseUntilMs: number;

  warnings: BotWarning[];
  look: PersonLook;
  rival: PersonLook;
  fx: Fx;
  sound: SceneContext['sound'];
}

const FIRST_CUE_AT_MS = 250;
const CUE_MS = 480;
const TARGET_MS = 325;
const START_ENERGY = 1;
const ENERGY_PER_ATTEMPT = 0.14;
const BREATHE_ENERGY = 0.36;
const BREATHE_COOLDOWN_MS = 520;
const BREATHE_HOLD_MS = 220;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function standinParams(difficulty: number): { difficulty: number; cueMs: number; gapMs: number; periodMs: number; targetMs: number; windowMs: number } {
  const d = clamp01(difficulty);
  const cueMs = CUE_MS;
  const gapMs = Math.round(900 - 380 * d);
  return {
    difficulty: d,
    cueMs,
    gapMs,
    periodMs: cueMs + gapMs,
    targetMs: TARGET_MS,
    windowMs: Math.round(135 - 53 * d),
  };
}

/** Number of cues that will be offered in a session. */
export function countStandinCues(durationMs: number, difficulty: number): number {
  const p = standinParams(difficulty);
  const count = Math.floor((durationMs - FIRST_CUE_AT_MS - p.cueMs) / p.periodMs) + 1;
  return Math.max(0, count);
}

function create(ctx: SceneContext): StandinState {
  const p = standinParams(ctx.difficulty);
  const expected = Math.max(1, countStandinCues(ctx.durationMs, ctx.difficulty));
  const state: StandinState = {
    durationMs: ctx.durationMs,
    difficulty: p.difficulty,
    cueMs: p.cueMs,
    gapMs: p.gapMs,
    periodMs: p.periodMs,
    targetMs: p.targetMs,
    windowMs: p.windowMs,
    expectedCues: expected,
    firstCueAtMs: FIRST_CUE_AT_MS,
    rng: ctx.rng,
    elapsedMs: 0,
    nextCueAtMs: FIRST_CUE_AT_MS,
    cueIndex: 0,
    inCue: false,
    cueResolved: false,
    cueStartMs: 0,
    marker: 0,
    zonePos: p.targetMs / p.cueMs,
    zoneHalf: p.windowMs / p.cueMs,
    energy: START_ENERGY,
    breatheCooldownMs: 0,
    lastBreatheWarnAtMs: -10000,
    breatheWarnCount: 0,
    attempts: 0,
    hits: 0,
    misses: 0,
    skipped: 0,
    qualitySum: 0,
    exhausted: 0,
    bestQuality: 0,
    outcome: 'none',
    outcomeQuality: 0,
    outcomeAtMs: -10000,
    pose: 'idle',
    poseUntilMs: 0,
    warnings: [],
    look: defaultLook(101, { year: ctx.year, age: 0.28, outfit: 'sport' }),
    rival: defaultLook(202, { year: ctx.year, age: 0.36, outfit: 'sport' }),
    fx: new Fx({ seed: 0x51a7 + ctx.durationMs, max: 220 }),
    sound: ctx.sound,
  };
  state.fx.setBounds({ x: 0, y: 0, w: 1920, h: 1080 });
  return state;
}

function startCue(state: StandinState): void {
  state.inCue = true;
  state.cueResolved = false;
  state.cueIndex += 1;
  state.cueStartMs = state.elapsedMs;
  state.marker = 0;
  state.warnings.push({ id: `cue-${state.cueIndex}`, atMs: state.cueStartMs, action: 'confirm' });
  state.sound.play('tick', { volume: 0.7 });
}

function endCue(state: StandinState): void {
  if (state.inCue && !state.cueResolved) state.skipped += 1;
  state.inCue = false;
  state.cueResolved = false;
  state.nextCueAtMs = state.cueStartMs + state.periodMs;
  state.pose = 'idle';
  state.poseUntilMs = state.elapsedMs;
}

function resolveAttempt(state: StandinState, input: InputState): void {
  const t = state.elapsedMs - state.cueStartMs;
  const dt = t - state.targetMs;
  const weak = state.energy <= 0.02;
  let quality = 0;
  if (Math.abs(dt) <= state.windowMs) {
    quality = clamp01(1 - 0.75 * (Math.abs(dt) / Math.max(1, state.windowMs)));
    if (weak) {
      quality *= 0.45;
      state.exhausted += 1;
    }
    state.hits += 1;
    state.qualitySum += quality;
    state.bestQuality = Math.max(state.bestQuality, quality);
    state.outcome = 'hit';
    state.outcomeQuality = quality;
    state.outcomeAtMs = state.elapsedMs;
    state.pose = 'punch';
    state.poseUntilMs = state.elapsedMs + 260;
    state.sound.play('hit', { volume: 0.9 });
    state.fx.popup(quality > 0.8 ? 'CLEAN!' : 'GOOD', 960, 520, { color: '#ffd166', size: 40 });
    state.fx.sparks(1080, 620, { count: 10 });
  } else {
    state.misses += 1;
    state.outcome = 'miss';
    state.outcomeQuality = 0;
    state.outcomeAtMs = state.elapsedMs;
    state.pose = 'duck';
    state.poseUntilMs = state.elapsedMs + 200;
    state.sound.play('swish', { volume: 0.7 });
    state.fx.dust(1060, 760, { count: 6 });
  }
  if (!weak) state.energy = Math.max(0, state.energy - ENERGY_PER_ATTEMPT);
  state.attempts += 1;
  state.cueResolved = true;
  state.poseUntilMs = Math.max(state.poseUntilMs, state.elapsedMs + 120);
}

function step(state: StandinState, frame: SceneFrame): boolean | void {
  const input = frame.input;
  state.elapsedMs = Math.min(frame.elapsedMs, state.durationMs);
  const dtMs = frame.stepMs;

  state.breatheCooldownMs = Math.max(0, state.breatheCooldownMs - dtMs);
  if (state.poseUntilMs <= state.elapsedMs && state.pose !== 'idle') state.pose = 'idle';

  // breathe: hold X / Shift for a moment to recover breath (tapping it does nothing)
  if (input.holding('alt', BREATHE_HOLD_MS) && state.breatheCooldownMs <= 0 && state.energy < 0.995) {
    state.energy = clamp01(state.energy + BREATHE_ENERGY);
    state.breatheCooldownMs = BREATHE_COOLDOWN_MS;
    state.pose = 'run';
    state.poseUntilMs = state.elapsedMs + 160;
    state.sound.play('step', { volume: 0.6 });
    state.fx.popup('BREATHE', 960, 560, { color: '#a8e6ff', size: 30 });
  }

  // ask the sensible bot to breathe when the tank runs low (spaced out, never nagging)
  if (state.energy < 0.42 && state.elapsedMs - state.lastBreatheWarnAtMs >= 1300) {
    state.breatheWarnCount += 1;
    state.lastBreatheWarnAtMs = state.elapsedMs;
    state.warnings.push({ id: `breathe-${state.breatheWarnCount}`, atMs: state.elapsedMs, action: 'alt', holdMs: 320 });
  }

  if (state.inCue) {
    state.marker = clamp((state.elapsedMs - state.cueStartMs) / state.cueMs, 0, 1);
    if (input.wasPressed('confirm') && !state.cueResolved) resolveAttempt(state, input);
    if (state.elapsedMs - state.cueStartMs >= state.cueMs) endCue(state);
  } else {
    state.marker = 0;
    if (state.elapsedMs >= state.nextCueAtMs && state.nextCueAtMs + state.cueMs <= state.durationMs) {
      startCue(state);
      state.marker = 0;
    }
  }

  state.fx.update(dtMs / 1000);
  return false;
}

function scoreOf(state: StandinState): number {
  const timing = clamp01(state.qualitySum / Math.max(1, state.expectedCues));
  const accuracy = state.attempts > 0 ? clamp01(state.hits / state.attempts) : 0;
  const control = clamp01(1 - state.exhausted * 0.34);
  const participation = clamp01(state.attempts / Math.max(1, state.expectedCues * 0.35));
  return clamp01(0.55 * timing + (0.2 * accuracy + 0.25 * control) * participation);
}

function metricsOf(state: StandinState): Record<string, number> {
  const timing = clamp01(state.qualitySum / Math.max(1, state.expectedCues));
  const accuracy = state.attempts > 0 ? clamp01(state.hits / state.attempts) : 0;
  return {
    cues: state.cueIndex,
    expectedCues: state.expectedCues,
    attempts: state.attempts,
    hits: state.hits,
    misses: state.misses,
    skipped: state.skipped,
    qualitySum: round3(state.qualitySum),
    timing: round3(timing),
    accuracy: round3(accuracy),
    energyLeft: round3(clamp01(state.energy)),
    exhausted: state.exhausted,
    bestQuality: round3(state.bestQuality),
    sessionSeconds: round3(state.elapsedMs / 1000),
  };
}

function headlineOf(state: StandinState): string {
  return scoreOf(state) >= 0.6 ? 'Arms up — that is the way to finish.' : 'The bell goes. Next time.';
}

/** Sport-specific metrics every match play scene must report (mark/place, scored/chances, rounds). */
function sportMetrics(ctx: SceneContext, score: number): Record<string, number> {
  const s = clamp01(score);
  if (ctx.sportId === 'boxing') {
    return { rounds: Math.max(1, Math.round(3 + 4 * s)), knockdowns: s >= 0.85 ? 1 : 0 };
  }
  if (ctx.sportId === 'athletics') {
    const event = ctx.event.toLowerCase();
    const field = /jump|shot|throw|discus|javelin|high|long|triple|pole/.test(event);
    const distance = /800|1500|mile|5000|10k|marathon|cross/.test(event);
    const mark = field ? round3(4.2 + 4.8 * s) : distance ? round3(165 - 6.5 * (s * 10)) : round3(13.5 - 3.8 * s);
    return { mark, place: Math.max(1, Math.round(8 - 7 * s)) };
  }
  const chances = 6;
  return { scored: Math.min(chances, Math.round(chances * clamp01(s * 1.05))), chances };
}

function result(state: StandinState, ctx: SceneContext): SceneResult {
  const score = scoreOf(state);
  const metrics = metricsOf(state);
  const incidents: string[] = [];
  if (state.exhausted > 0) incidents.push('ran_out_of_gas');
  if (state.misses >= 3) incidents.push('off_the_pace');
  if (state.attempts > 0 && state.exhausted === 0 && (metrics.accuracy ?? 0) >= 0.85 && (metrics.timing ?? 0) >= 0.55) {
    incidents.push('clean_performance');
  }
  if ((metrics.timing ?? 0) >= 0.9) incidents.push('record_pace');
  const won = score >= 0.6;
  return {
    score,
    metrics: { ...metrics, ...sportMetrics(ctx, score), form: ctx.form, win: won ? 1 : 0 },
    incidents,
    headline: headlineOf(state),
  };
}

function auto(ctx: SceneContext, ability: number): SceneResult {
  const p = standinParams(ctx.difficulty);
  const expected = Math.max(1, countStandinCues(ctx.durationMs, ctx.difficulty));
  const a = clamp01(ability);
  const hits = Math.round(expected * a);
  const timing = clamp01(a * 0.95);
  const accuracy = clamp01(0.35 + 0.7 * a);
  const metrics: Record<string, number> = {
    cues: expected,
    expectedCues: expected,
    attempts: hits,
    hits,
    misses: 0,
    skipped: 0,
    qualitySum: round3(expected * a),
    timing: round3(timing),
    accuracy: round3(accuracy),
    energyLeft: 0.4,
    exhausted: 0,
    bestQuality: round3(clamp01(0.5 + 0.5 * a)),
    sessionSeconds: round3(ctx.durationMs / 1000),
    ...sportMetrics(ctx, a),
    form: ctx.form,
    win: a >= 0.6 ? 1 : 0,
    cueMs: p.cueMs,
    windowMs: p.windowMs,
  };
  return {
    score: a,
    metrics,
    incidents: a >= 0.6 ? ['clean_performance'] : [],
    headline: a >= 0.6 ? 'A sharp day.' : 'Not quite today.',
  };
}

function debug(state: StandinState, ctx: SceneContext): SceneDebug {
  const res = result(state, ctx);
  return {
    score: res.score,
    metrics: res.metrics,
    status: state.inCue ? 'cue' : 'between cues',
  };
}

function warnings(state: StandinState): readonly BotWarning[] {
  return state.warnings;
}

/* ------------------------------------------------------------------ drawing */

interface StandinLayout {
  readonly width: number;
  readonly height: number;
  readonly ui: number;
  readonly groundY: number;
  readonly player: { x: number; y: number; scale: number };
  readonly rival: { x: number; y: number; scale: number };
  readonly zoneBar: { x: number; y: number; w: number; h: number };
  readonly timer: { x: number; y: number; radius: number };
  readonly energy: { x: number; y: number; radius: number };
  readonly promptY: number;
}

/** Screen layout for a given view size (all rectangles inside the view). */
export function computeStandinLayout(width: number, height: number): StandinLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(240, Number.isFinite(height) ? height : 720);
  const ui = clamp(h / 1080, 0.35, 4);
  const groundY = h * 0.72;
  const scale = Math.min(h * 0.42, w * 0.2);
  const barW = Math.min(w * 0.62, 1500);
  const barH = Math.max(18, h * 0.045);
  const zones = {
    width: w,
    height: h,
    ui,
    groundY,
    player: { x: w * 0.27, y: groundY, scale },
    rival: { x: w * 0.73, y: groundY, scale },
    zoneBar: { x: (w - barW) / 2, y: h * 0.5, w: barW, h: barH },
    timer: { x: w - Math.max(58, 78 * ui), y: Math.max(54, 74 * ui), radius: Math.max(26, 36 * ui) },
    energy: { x: w * 0.27, y: groundY + Math.max(18, 20 * ui), radius: Math.max(20, 28 * ui) },
    promptY: h - Math.max(26, 38 * ui),
  };
  return zones;
}

function draw(ctx: CanvasRenderingContext2D, state: StandinState, view: SceneView): void {
  const p = view.palette;
  const layout = computeStandinLayout(view.width, view.height);
  const { width: w, height: h, ui } = layout;

  // sky + ground
  const sky = ctx.createLinearGradient(0, 0, 0, layout.groundY);
  sky.addColorStop(0, p.skyTop);
  sky.addColorStop(1, p.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, layout.groundY);
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, layout.groundY, w, h - layout.groundY);
  ctx.fillStyle = p.groundAlt;
  ctx.fillRect(0, layout.groundY, w, Math.max(2, 4 * ui));
  // running lanes / ring skirt
  ctx.strokeStyle = p.roadLine;
  ctx.lineWidth = Math.max(2, 3 * ui);
  ctx.setLineDash([Math.max(14, 28 * ui), Math.max(10, 20 * ui)]);
  ctx.beginPath();
  ctx.moveTo(0, layout.groundY + (h - layout.groundY) * 0.45);
  ctx.lineTo(w, layout.groundY + (h - layout.groundY) * 0.45);
  ctx.stroke();
  ctx.setLineDash([]);

  // simple stands behind the field so the scene reads as a venue
  ctx.fillStyle = p.wallDark;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(w * 0.12, layout.groundY - h * 0.16, w * 0.76, h * 0.06);
  ctx.fillRect(w * 0.18, layout.groundY - h * 0.1, w * 0.64, h * 0.04);
  ctx.globalAlpha = 1;

  // people: you and the rival (the rival reacts: guards, ducks on your hit, slumps on your miss)
  const yourPose: PoseName = view.ending ? 'cheer' : state.pose;
  const rivalPose: PoseName = view.ending ? (scoreOf(state) >= 0.6 ? 'fall' : 'cheer') : state.outcome === 'hit' && state.elapsedMs - state.outcomeAtMs < 260 ? 'duck' : 'guard';
  drawPerson(ctx, {
    x: layout.player.x,
    y: layout.player.y,
    scale: layout.player.scale,
    facing: 1,
    look: state.look,
    pose: yourPose,
    phase: state.elapsedMs / 1000,
    time: state.elapsedMs / 1000,
  });
  drawPerson(ctx, {
    x: layout.rival.x,
    y: layout.rival.y,
    scale: layout.rival.scale * 0.98,
    facing: -1,
    look: state.rival,
    pose: rivalPose,
    time: state.elapsedMs / 1000,
  });

  // cue zone bar
  const bar = layout.zoneBar;
  ctx.fillStyle = 'rgba(10, 12, 16, 0.55)';
  ctx.fillRect(bar.x - 6 * ui, bar.y - 6 * ui, bar.w + 12 * ui, bar.h + 12 * ui);
  ctx.fillStyle = p.road;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  const zoneX = bar.x + (state.zonePos - state.zoneHalf) * bar.w;
  const zoneW = state.zoneHalf * 2 * bar.w;
  ctx.fillStyle = state.inCue ? p.accent : p.wallTrim;
  ctx.globalAlpha = state.inCue ? 0.95 : 0.55;
  ctx.fillRect(zoneX, bar.y, zoneW, bar.h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = p.good;
  ctx.lineWidth = Math.max(2, 3 * ui);
  ctx.strokeRect(zoneX + 1, bar.y + 1, Math.max(1, zoneW - 2), Math.max(1, bar.h - 2));
  if (state.inCue && !state.cueResolved) {
    const mx = bar.x + state.marker * bar.w;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mx - Math.max(2, 3 * ui), bar.y - 12 * ui, Math.max(4, 6 * ui), bar.h + 24 * ui);
  }
  // marker label
  ctx.fillStyle = p.text;
  ctx.font = `700 ${Math.round(16 * ui + 4)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(view.ending ? 'TIME' : state.inCue ? 'STRIKE IN THE ZONE' : 'WATCH FOR THE CUE', bar.x + bar.w / 2, bar.y - 22 * ui);

  // HUD: score, clock ring, stamina arc, prompt
  const sc = scoreOf(state);
  ctx.fillStyle = p.panel;
  ctx.globalAlpha = 0.82;
  ctx.fillRect(16 * ui, 16 * ui, 250 * ui, 68 * ui);
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.text;
  ctx.font = `800 ${Math.round(28 * ui + 4)}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(sc * 100)}%`, 30 * ui, 42 * ui);
  ctx.fillStyle = p.textDim;
  ctx.font = `700 ${Math.round(13 * ui + 2)}px Arial, sans-serif`;
  ctx.fillText(`match play · ${view.sportId.replace(/_/g, ' ')}`, 30 * ui, 66 * ui);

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
    drawPrompt(ctx, {
      x: w / 2,
      y: layout.promptY,
      align: 'center',
      text: 'Strike in the zone · X breathe · P pause',
      keys: ['Enter', 'X'],
      pad: ['A'],
      alpha: view.helpAlpha,
      fontSize: Math.max(13, Math.round(20 * ui)),
      colors: hudColorsFrom(p),
    });
  }

  // end picture: caption bubble + painted confetti
  if (view.ending) {
    const headline = headlineOf(state);
    drawSpeechBubble(ctx, {
      x: layout.player.x,
      y: layout.player.y - layout.player.scale * 1.28,
      text: headline,
      align: 'center',
      maxWidth: Math.max(220, w * 0.34),
      fontSize: Math.max(13, Math.round(22 * ui)),
      fill: '#f7f0dc',
      ink: '#1e1912',
      outline: '#1e1912',
      tailX: layout.player.x,
      tailY: layout.player.y - layout.player.scale * 1.04,
    });
    const colors = [p.accent, p.accentAlt, p.warm, '#f2f2f2'];
    for (let i = 0; i < 26; i++) {
      const fx = w * ((i * 47) % 100) / 100;
      const fy = h * (0.06 + ((i * 31) % 48) / 100);
      ctx.fillStyle = colors[i % colors.length]!;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(i * 0.7);
      ctx.fillRect(-5 * ui, -3 * ui, 10 * ui, 6 * ui);
      ctx.restore();
    }
  }

  state.fx.draw(ctx, { x: 0, y: 0, w, h });
}

export const createScene = create;
const sceneModule: SceneModule<StandinState> = { create, step, draw, result, auto, debug, warnings };
export { create, step, draw, result, auto, debug, warnings };
export default sceneModule;
export type { StandinState };
