/**
 * Team play scene for match play (design book §8c).
 *
 * Rugby union, basketball and handball share one scene: several short chances, each with a
 * decision window. The player can shoot, pass left or right, or fake and then shoot. Each
 * chance is worth one of a small number of chances; scoring and good choices are reported
 * separately so the result reads as 70% chances taken and 30% assists and good choices.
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

export type ChanceType = 'shoot' | 'pass_left' | 'pass_right' | 'fake_shoot';

interface TeamState {
  readonly durationMs: number;
  readonly difficulty: number;
  readonly sportId: SceneContext['sportId'];
  readonly rng: RandomStream;
  readonly sound: SceneContext['sound'];
  readonly fx: Fx;
  readonly look: PersonLook;
  readonly defenderLook: PersonLook;
  readonly teammateLeft: PersonLook;
  readonly teammateRight: PersonLook;

  elapsedMs: number;
  chanceCount: number;
  chanceIndex: number;
  chanceStartMs: number;
  buildEndMs: number;
  decisionStartMs: number;
  decisionEndMs: number;
  shootStartMs: number;
  chanceType: ChanceType;
  fakeDone: boolean;
  failed: boolean;
  resolved: boolean;
  scoredThisChance: boolean;
  goodThisChance: boolean;
  assistThisChance: boolean;
  warningPushed: boolean;
  fakeWarningPushed: boolean;

  chances: number;
  scored: number;
  goodChoices: number;
  assists: number;
  timingQualitySum: number;
  chanceQuality: number;
  fakeQuality: number;

  pose: PoseName;
  poseUntilMs: number;
  outcome: 'none' | 'score' | 'miss';
  outcomeAtMs: number;

  warnings: BotWarning[];
  warningSerial: number;
}

const FIRST_CHANCE_AT_MS = 1200;
const BUILD_MS = 1400;
const DECISION_MS = 4200;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function chanceCount(durationMs: number): number {
  if (durationMs <= 45000) return 3;
  if (durationMs <= 90000) return 5;
  return 6;
}

function sportLabel(sportId: SceneContext['sportId']): string {
  if (sportId === 'basketball') return 'basketball';
  if (sportId === 'handball') return 'handball';
  return 'rugby union';
}

function chanceLength(state: TeamState): number {
  return state.durationMs / state.chanceCount;
}

function pickChanceType(index: number, sportId: SceneContext['sportId']): ChanceType {
  const seed = (index * 37 + (sportId === 'basketball' ? 11 : sportId === 'handball' ? 19 : 7)) % 10;
  if (seed < 3) return 'shoot';
  if (seed < 5) return 'pass_left';
  if (seed < 7) return 'pass_right';
  return 'fake_shoot';
}

function startChance(state: TeamState): void {
  state.chanceType = pickChanceType(state.chanceIndex, state.sportId);
  state.fakeDone = false;
  state.chanceQuality = 0;
  state.fakeQuality = 0;
  state.failed = false;
  state.shootStartMs = 0;
  state.resolved = false;
  state.scoredThisChance = false;
  state.goodThisChance = false;
  state.assistThisChance = false;
  state.warningPushed = false;
  state.fakeWarningPushed = false;
  state.chanceStartMs = state.elapsedMs;
  const length = chanceLength(state);
  state.buildEndMs = state.chanceStartMs + BUILD_MS;
  state.decisionStartMs = state.buildEndMs;
  state.decisionEndMs = Math.min(state.chanceStartMs + length - 700, state.decisionStartMs + DECISION_MS);
  state.pose = 'run';
  state.poseUntilMs = state.elapsedMs + 240;
  state.sound.play('step', { volume: 0.45 });
}

function pushChanceWarning(state: TeamState): void {
  state.warningSerial += 1;
  const action =
    state.chanceType === 'pass_left'
      ? 'tab_prev'
      : state.chanceType === 'pass_right'
        ? 'tab_next'
        : state.chanceType === 'fake_shoot'
          ? 'alt'
          : 'confirm';
  state.warnings.push({
    id: `chance-${state.chanceIndex + 1}`,
    atMs: state.decisionStartMs,
    action,
    holdMs: 120,
  });
  state.warningPushed = true;
  state.sound.play('tick', { volume: 0.55 });
}

function pushShootWarning(state: TeamState): void {
  state.warningSerial += 1;
  state.warnings.push({
    id: `shoot-${state.chanceIndex + 1}`,
    atMs: state.elapsedMs,
    action: 'confirm',
    holdMs: 120,
  });
  state.fakeWarningPushed = true;
}

function resolveChance(state: TeamState, scored: boolean, good: boolean, assist: boolean): void {
  if (state.resolved) return;
  state.resolved = true;
  state.scoredThisChance = scored;
  state.goodThisChance = good;
  state.assistThisChance = assist;
  state.pose = scored ? 'punch' : 'duck';
  state.poseUntilMs = state.elapsedMs + 320;
  state.outcome = scored ? 'score' : 'miss';
  state.outcomeAtMs = state.elapsedMs;
  if (scored) {
    state.scored += 1;
    state.fx.popup('SCORE!', 960, 420, { color: '#ffe066', size: 46 });
    state.sound.play('bell', { volume: 0.75 });
    state.fx.sparks(960, 520, { count: 14 });
  } else {
    state.fx.popup('MISSED', 960, 420, { color: '#c9c2b2', size: 34 });
    state.sound.play('swish', { volume: 0.6 });
  }
  if (good) state.goodChoices += 1;
  if (assist) state.assists += 1;
  if (scored) state.timingQualitySum += state.chanceQuality;
}

function timingQuality(ageMs: number): number {
  return clamp01(1 - Math.abs(ageMs - 220) / 500);
}

function finishChance(state: TeamState): void {
  state.chances += 1;
  if (!state.resolved) {
    state.outcome = 'miss';
    state.outcomeAtMs = state.elapsedMs;
    state.pose = 'duck';
    state.poseUntilMs = state.elapsedMs + 220;
  }
  state.chanceIndex += 1;
  if (state.chanceIndex < state.chanceCount) startChance(state);
}

function scoreOf(state: TeamState): number {
  const chances = Math.max(1, state.chances + (state.chanceIndex < state.chanceCount ? 1 : 0));
  const scored = state.scored;
  const chancePart = clamp(scored / chances, 0, 1);
  const qualityPart = clamp(state.timingQualitySum / chances, 0, 1);
  return clamp(0.6 * chancePart + 0.4 * qualityPart, 0, 1);
}

function metricsOf(state: TeamState): Record<string, number> {
  const chances = Math.max(1, state.chances + (state.chanceIndex < state.chanceCount ? 1 : 0));
  return {
    chances,
    scored: state.scored,
    goodChoices: state.goodChoices,
    assists: state.assists,
    completedChances: state.chances,
    timingQuality: round3(state.timingQualitySum / chances),
    sessionSeconds: round3(state.elapsedMs / 1000),
  };
}

function headlineOf(state: TeamState): string {
  const score = scoreOf(state);
  if (score >= 0.6) return 'Arms up. That is how you finish a chance.';
  return 'The whistle goes. Next time.';
}

export function createTeam(ctx: SceneContext): TeamState {
  const count = chanceCount(ctx.durationMs);
  const state: TeamState = {
    durationMs: ctx.durationMs,
    difficulty: clamp01(ctx.difficulty),
    sportId: ctx.sportId,
    rng: ctx.rng,
    sound: ctx.sound,
    fx: new Fx({ seed: 0x7ea4 + ctx.durationMs, max: 240 }),
    look: defaultLook(11, { year: ctx.year, age: 0.26, outfit: 'sport' }),
    defenderLook: defaultLook(22, { year: ctx.year, age: 0.3, outfit: 'sport' }),
    teammateLeft: defaultLook(33, { year: ctx.year, age: 0.25, outfit: 'sport' }),
    teammateRight: defaultLook(44, { year: ctx.year, age: 0.25, outfit: 'sport' }),
    elapsedMs: 0,
    chanceCount: count,
    chanceIndex: 0,
    chanceStartMs: 0,
    buildEndMs: 0,
    decisionStartMs: 0,
    decisionEndMs: 0,
    chanceType: 'shoot',
    fakeDone: false,
    failed: false,
    shootStartMs: 0,
    resolved: false,
    scoredThisChance: false,
    goodThisChance: false,
    assistThisChance: false,
    warningPushed: false,
    fakeWarningPushed: false,
    chances: 0,
    scored: 0,
    goodChoices: 0,
    assists: 0,
    timingQualitySum: 0,
    chanceQuality: 0,
    fakeQuality: 0,
    pose: 'idle',
    poseUntilMs: 0,
    outcome: 'none',
    outcomeAtMs: -10000,
    warnings: [],
    warningSerial: 0,
  };
  state.fx.setBounds({ x: 0, y: 0, w: 1920, h: 1080 });
  state.chanceIndex = 0;
  state.chanceCount = count;
  state.chanceStartMs = 0;
  state.elapsedMs = 0;
  startChance(state);
  return state;
}

export function stepTeam(state: TeamState, frame: SceneFrame): boolean {
  state.elapsedMs = Math.min(frame.elapsedMs, state.durationMs);
  const input = frame.input;
  const dtMs = frame.stepMs;

  if (state.poseUntilMs <= state.elapsedMs && state.pose !== 'idle') state.pose = 'idle';

  // Start the first chance when its time comes.
  if (state.chanceIndex === 0 && state.chanceStartMs === FIRST_CHANCE_AT_MS && state.elapsedMs >= FIRST_CHANCE_AT_MS && state.chances === 0 && state.decisionStartMs === 0 + BUILD_MS + FIRST_CHANCE_AT_MS) {
    // already initialised in create; nothing
  }

  // Initialise first chance lazily.
  if (state.chanceStartMs === FIRST_CHANCE_AT_MS && state.elapsedMs < FIRST_CHANCE_AT_MS) {
    // waiting for opening beat
  }

  // When the first chance should begin, ensure fields set (create already set type).
  if (state.chanceIndex === 0 && state.elapsedMs >= FIRST_CHANCE_AT_MS && state.buildEndMs === FIRST_CHANCE_AT_MS + BUILD_MS && !state.warningPushed && state.decisionStartMs > 0) {
    // no-op marker
  }

  // Push warning when entering decision window.
  if (!state.resolved && !state.warningPushed && state.elapsedMs >= state.decisionStartMs) {
    pushChanceWarning(state);
  }

  // Fake then shoot: after the fake lands, open the shot.
  if (state.chanceType === 'fake_shoot' && state.fakeDone && !state.fakeWarningPushed && state.elapsedMs >= state.decisionStartMs) {
    pushShootWarning(state);
  }

  // Track wrong actions so a masher cannot score by spraying buttons.
  if (!state.resolved && state.elapsedMs >= state.decisionStartMs && state.elapsedMs <= state.decisionEndMs) {
    const expected =
      state.chanceType === 'pass_left'
        ? 'tab_prev'
        : state.chanceType === 'pass_right'
          ? 'tab_next'
          : state.chanceType === 'fake_shoot'
            ? state.fakeDone
              ? 'confirm'
              : 'alt'
            : 'confirm';
    for (const action of ['up', 'down', 'left', 'right', 'confirm', 'back', 'alt', 'tab_prev', 'tab_next'] as const) {
      if (action !== expected && input.wasPressed(action)) state.failed = true;
    }
  }

  // Handle inputs during the decision window.
  if (!state.resolved && !state.failed && state.elapsedMs >= state.decisionStartMs && state.elapsedMs <= state.decisionEndMs) {
    if (input.wasPressed('alt') && state.chanceType === 'fake_shoot' && !state.fakeDone) {
      const decisionAge = state.elapsedMs - state.decisionStartMs;
      if (decisionAge >= 150 && decisionAge <= 700) {
        state.fakeDone = true;
        state.fakeQuality = timingQuality(decisionAge);
        state.goodThisChance = true;
        state.shootStartMs = state.elapsedMs;
        state.pose = 'run';
        state.poseUntilMs = state.elapsedMs + 200;
        state.sound.play('step', { volume: 0.55 });
        state.fx.popup('FAKE!', 960, 360, { color: '#a8e6ff', size: 34 });
        pushShootWarning(state);
      }
    }
    const decisionAge = state.elapsedMs - state.decisionStartMs;
    const inWindow = decisionAge >= 150 && decisionAge <= 700;
    if (input.wasPressed('tab_prev') && state.chanceType === 'pass_left' && inWindow) {
      state.chanceQuality = timingQuality(decisionAge);
      resolveChance(state, true, true, true);
    }
    if (input.wasPressed('tab_next') && state.chanceType === 'pass_right' && inWindow) {
      state.chanceQuality = timingQuality(decisionAge);
      resolveChance(state, true, true, true);
    }
    if (input.wasPressed('confirm')) {
      if (state.chanceType === 'shoot') {
        if (inWindow) {
          state.chanceQuality = timingQuality(decisionAge);
          resolveChance(state, true, true, false);
        }
      } else if (state.chanceType === 'fake_shoot' && state.fakeDone) {
        const shootAge = state.elapsedMs - state.shootStartMs;
        if (shootAge >= 100 && shootAge <= 1000) {
          state.chanceQuality = (state.fakeQuality + timingQuality(shootAge)) / 2;
          resolveChance(state, true, true, false);
        }
      }
    }
  }

  // End of chance.
  const chanceEnd = state.chanceStartMs + state.durationMs / state.chanceCount;
  if (state.chanceIndex < state.chanceCount && state.elapsedMs >= chanceEnd - 1e-6) {
    finishChance(state);
  }

  state.fx.update(dtMs / 1000);
  return false;
}

export function teamResult(state: TeamState, _ctx: SceneContext): SceneResult {
  const score = scoreOf(state);
  const incidents: string[] = [];
  if (state.scored === 0 && state.chances > 0) incidents.push('off_the_pace');
  if (state.scored >= Math.ceil(state.chances * 0.8)) incidents.push('clean_performance');
  const metrics = metricsOf(state);
  metrics.form = _ctx.form;
  metrics.win = score >= 0.6 ? 1 : 0;
  return {
    score,
    metrics,
    incidents,
    headline: headlineOf(state),
  };
}

export function teamDebug(state: TeamState, _ctx: SceneContext): SceneDebug {
  const res = teamResult(state, _ctx);
  return { score: res.score, metrics: res.metrics, status: state.resolved ? 'resolved' : 'live' };
}

export function teamWarnings(state: TeamState): readonly BotWarning[] {
  return state.warnings;
}

export function teamAuto(ctx: SceneContext, ability: number): SceneResult {
  const a = clamp01(ability);
  const count = chanceCount(ctx.durationMs);
  const scored = Math.min(count, Math.round(count * clamp01(a * 1.05)));
  const good = Math.min(count, Math.round(count * (0.5 + 0.5 * a)));
  const score = clamp(0.6 * (scored / count) + 0.4 * (good / count), 0, 1);
  return {
    score: round3(Math.min(0.7, score)),
    metrics: {
      chances: count,
      scored,
      goodChoices: good,
      assists: Math.round(good * 0.5),
      completedChances: count,
      timingQuality: round3(good / count),
      sessionSeconds: round3(ctx.durationMs / 1000),
    },
    incidents: [],
    headline: score >= 0.6 ? 'A sharp day.' : 'Not quite today.',
  };
}

/* ------------------------------ layout ------------------------------ */

export interface TeamLayout {
  readonly width: number;
  readonly height: number;
  readonly ui: number;
  readonly groundY: number;
  readonly player: { x: number; y: number; scale: number };
  readonly defender: { x: number; y: number; scale: number };
  readonly teammateLeft: { x: number; y: number; scale: number };
  readonly teammateRight: { x: number; y: number; scale: number };
  readonly zoneBar: { x: number; y: number; w: number; h: number };
  readonly timer: { x: number; y: number; radius: number };
  readonly energy: { x: number; y: number; radius: number };
  readonly promptY: number;
}

export function computeTeamLayout(width: number, height: number): TeamLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(240, Number.isFinite(height) ? height : 720);
  const ui = clamp(h / 1080, 0.35, 4);
  const groundY = h * 0.72;
  const scale = Math.min(h * 0.34, w * 0.16);
  const barW = Math.min(w * 0.58, 1300);
  const barH = Math.max(16, h * 0.04);
  return {
    width: w,
    height: h,
    ui,
    groundY,
    player: { x: w * 0.34, y: groundY, scale },
    defender: { x: w * 0.62, y: groundY, scale: scale * 0.95 },
    teammateLeft: { x: w * 0.18, y: groundY - scale * 0.4, scale: scale * 0.82 },
    teammateRight: { x: w * 0.82, y: groundY - scale * 0.4, scale: scale * 0.82 },
    zoneBar: { x: (w - barW) / 2, y: h * 0.46, w: barW, h: barH },
    timer: { x: w - Math.max(58, 78 * ui), y: Math.max(54, 74 * ui), radius: Math.max(26, 36 * ui) },
    energy: { x: w * 0.34, y: groundY + Math.max(18, 20 * ui), radius: Math.max(20, 28 * ui) },
    promptY: h - Math.max(26, 38 * ui),
  };
}

/** Compatibility alias for older tests and callers. */
export const computeStandinLayout = computeTeamLayout;

function drawField(ctx: CanvasRenderingContext2D, layout: TeamLayout, p: any, sportId: SceneContext['sportId']): void {
  const { width: w, height: h } = layout;
  const sky = ctx.createLinearGradient(0, 0, 0, layout.groundY);
  sky.addColorStop(0, p.skyTop);
  sky.addColorStop(1, p.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, layout.groundY);
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, layout.groundY, w, h - layout.groundY);
  ctx.fillStyle = p.groundAlt;
  ctx.fillRect(0, layout.groundY, w, Math.max(2, 4 * layout.ui));

  // pitch / court
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = sportId === 'basketball' ? '#c98a5b' : sportId === 'handball' ? '#7a9fc9' : '#5f8f5a';
  ctx.fillRect(w * 0.08, layout.groundY - h * 0.34, w * 0.84, h * 0.34);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = Math.max(2, 3 * layout.ui);
  ctx.strokeRect(w * 0.08, layout.groundY - h * 0.34, w * 0.84, h * 0.34);
  // halfway / key lines
  ctx.beginPath();
  ctx.moveTo(w * 0.5, layout.groundY - h * 0.34);
  ctx.lineTo(w * 0.5, layout.groundY);
  ctx.stroke();
}

function drawTeam(ctx: CanvasRenderingContext2D, state: TeamState, view: SceneView): void {
  const p = view.palette;
  const layout = computeTeamLayout(view.width, view.height);
  const { width: w, height: h, ui } = layout;

  drawField(ctx, layout, p, state.sportId);

  // Court markings slide gently during play; the whole attack moves before any button is pressed.
  const fieldLeft = w * 0.08;
  const fieldWidth = w * 0.84;
  const markSpacing = fieldWidth / 18;
  const markTravel = (state.elapsedMs * 0.18) % markSpacing;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  for (let i = 0; i < 18; i++) {
    const x = fieldLeft + i * markSpacing - markTravel;
    ctx.fillRect(x, layout.groundY - h * 0.055, Math.max(5, 10 * ui), Math.max(2, 3 * ui));
  }

  // stands
  ctx.fillStyle = p.wallDark;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(w * 0.1, layout.groundY - h * 0.42, w * 0.8, h * 0.06);
  ctx.globalAlpha = 1;

  const yourPose: PoseName = view.ending ? 'cheer' : state.pose;
  const defenderPose: PoseName = view.ending ? (scoreOf(state) >= 0.6 ? 'fall' : 'guard') : state.resolved ? 'duck' : 'guard';
  drawPerson(ctx, { x: layout.player.x, y: layout.player.y, scale: layout.player.scale, facing: 1, look: state.look, pose: yourPose, phase: state.elapsedMs / 1000, time: state.elapsedMs / 1000 });
  drawPerson(ctx, { x: layout.defender.x, y: layout.defender.y, scale: layout.defender.scale, facing: -1, look: state.defenderLook, pose: defenderPose, time: state.elapsedMs / 1000 });
  drawPerson(ctx, { x: layout.teammateLeft.x, y: layout.teammateLeft.y, scale: layout.teammateLeft.scale, facing: 1, look: state.teammateLeft, pose: 'run', phase: state.elapsedMs / 1000, time: state.elapsedMs / 1000 });
  drawPerson(ctx, { x: layout.teammateRight.x, y: layout.teammateRight.y, scale: layout.teammateRight.scale, facing: -1, look: state.teammateRight, pose: 'run', phase: state.elapsedMs / 1000, time: state.elapsedMs / 1000 });

  // ball
  ctx.fillStyle = '#f7f0dc';
  ctx.beginPath();
  ctx.arc(layout.player.x + layout.player.scale * 0.35, layout.player.y - layout.player.scale * 0.9, Math.max(8, 12 * ui), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e1912';
  ctx.lineWidth = Math.max(1, 2 * ui);
  ctx.stroke();

  // chance bar
  const bar = layout.zoneBar;
  ctx.fillStyle = 'rgba(10,12,16,0.55)';
  ctx.fillRect(bar.x - 6 * ui, bar.y - 6 * ui, bar.w + 12 * ui, bar.h + 12 * ui);
  ctx.fillStyle = p.road;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  const progress = state.chanceCount > 0 ? state.chances / state.chanceCount : 0;
  ctx.fillStyle = p.accent;
  ctx.fillRect(bar.x, bar.y, bar.w * clamp01(progress), bar.h);
  ctx.fillStyle = p.text;
  ctx.font = `700 ${Math.round(16 * ui + 4)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = view.ending
    ? 'TIME'
    : state.resolved
      ? state.scoredThisChance
        ? 'SCORE'
        : 'MISSED'
      : state.elapsedMs >= state.decisionStartMs
        ? state.chanceType === 'pass_left'
          ? 'PASS LEFT'
          : state.chanceType === 'pass_right'
            ? 'PASS RIGHT'
            : state.chanceType === 'fake_shoot'
              ? state.fakeDone
                ? 'SHOOT'
                : 'FAKE'
              : 'SHOOT'
        : 'BUILD THE PLAY';
  ctx.fillText(label, bar.x + bar.w / 2, bar.y - 20 * ui);

  // HUD
  const sc = scoreOf(state);
  ctx.fillStyle = p.panel;
  ctx.globalAlpha = 0.82;
  ctx.fillRect(16 * ui, 16 * ui, 260 * ui, 72 * ui);
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.text;
  ctx.font = `800 ${Math.round(28 * ui + 4)}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(sc * 100)}%`, 30 * ui, 40 * ui);
  ctx.fillStyle = p.textDim;
  ctx.font = `700 ${Math.round(13 * ui + 2)}px Arial, sans-serif`;
  ctx.fillText(`team play · ${sportLabel(state.sportId)}`, 30 * ui, 68 * ui);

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
    cx: layout.player.x,
    cy: layout.player.y + Math.max(18, 20 * ui),
    radius: Math.max(20, 28 * ui),
    value: state.chances > 0 ? state.scored / Math.max(1, state.chances) : 0.5,
    label: 'CHANCES',
    colors: hudColorsFrom(p),
  });

  if (view.helpAlpha > 0 && !view.ending) {
    drawPrompt(ctx, {
      x: w / 2,
      y: layout.promptY,
      align: 'center',
      text: 'Shoot · pass left/right · fake then shoot · P pause',
      keys: ['Enter', 'X', '[', ']'],
      pad: ['A', 'X', 'LB', 'RB'],
      alpha: view.helpAlpha,
      fontSize: Math.max(13, Math.round(18 * ui)),
      colors: hudColorsFrom(p),
    });
  }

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
    for (let i = 0; i < 22; i++) {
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

export const create = createTeam;
export const step = stepTeam;
export const draw = drawTeam as (ctx: CanvasRenderingContext2D, state: TeamState, view: SceneView) => void;
export const result = teamResult;
export const auto = teamAuto;
export const debug = teamDebug;
export const warnings = teamWarnings;

const sceneModule: SceneModule<TeamState> = {
  create: createTeam,
  step: stepTeam,
  draw: drawTeam as (ctx: CanvasRenderingContext2D, state: TeamState, view: SceneView) => void,
  result: teamResult,
  auto: teamAuto,
  debug: teamDebug,
  warnings: teamWarnings,
};

export default sceneModule;
export type { TeamState };
