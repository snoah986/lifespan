/**
 * Match play — pure shell logic.
 *
 * Picks the scene from `params.sportId`, reads `params.event` and `params.form`, builds the shared
 * `SceneContext` and turns a scene's `SceneResult` into a schema-valid `MinigameResult`. No DOM, no
 * clock, no Math.random: the shell's simulation lives in the scene folders and the kit loop.
 */
import {
  gradeForScore,
  MinigameResultSchema,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { Camera, SoundBoard, clamp, clamp01, pickPalette, type KitPalette } from '../kit';
import type { RandomStream } from '../../engine/rng';
import type { AthleticSkin } from './skins';
import type { SceneContext, SceneKey, SceneResult, SportId } from './scenes/contract';

export const ATHLETIC_MATCH_ID = 'athletic_match';
/** How long the end picture is held before `onFinish` is called. */
export const ENDING_HOLD_MS = 1500;
/** Largest real-time slice a single animation frame may simulate. */
export const MAX_FRAME_SEC = 0.1;
/** The shell will not honour an early scene finish before this fraction of the target length. */
export const EARLIEST_FINISH_FRACTION = 0.9;

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/* ------------------------------------------------------------------ params */

/** Scene folder for a `params.sportId` value. No sportId (or anything unknown) means athletics. */
export function chooseScene(sportId: unknown): SceneKey {
  const key = typeof sportId === 'string' ? sportId.trim().toLowerCase() : '';
  if (key === 'boxing' || key === 'box' || key === 'boxer') return 'boxing';
  if (key === 'rugby_union' || key === 'rugby' || key === 'basketball' || key === 'basket' || key === 'handball') return 'team';
  return 'athletics';
}

/** Resolved sport: boxing, one of the team sports, or athletics (the default). */
export function resolveSport(sportId: unknown): SportId {
  const key = typeof sportId === 'string' ? sportId.trim().toLowerCase() : '';
  if (key === 'boxing' || key === 'box' || key === 'boxer') return 'boxing';
  if (key === 'rugby_union' || key === 'rugby') return 'rugby_union';
  if (key === 'basketball' || key === 'basket') return 'basketball';
  if (key === 'handball') return 'handball';
  return 'athletics';
}

/** `params.event` for athletics events; empty when unset. */
export function readEvent(params: Record<string, unknown> | undefined): string {
  const value = params?.event;
  return typeof value === 'string' ? value.trim() : '';
}

/** `params.form` (how sharp you are today, 0–100); defaults to 50. */
export function readForm(params: Record<string, unknown> | undefined): number {
  const value = params?.form;
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 50;
  return Math.round(clamp(n, 0, 100));
}

/** Session length in milliseconds from `targetDurationSec` (15–900 s, default 75). */
export function targetDurationMs(input: MinigameInput): number {
  const sec = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  return Math.round(clamp(sec, 15, 900)) * 1000;
}

/** Opening control prompts are fully visible until 5.3 s, then fade to nothing by 6.5 s. */
export function helpAlphaAt(elapsedMs: number): number {
  return clamp01((6500 - Math.max(0, elapsedMs)) / 1200);
}

/* ------------------------------------------------------------------ context */

export function createSceneContext(
  input: MinigameInput,
  skin: AthleticSkin,
  key: SceneKey,
  sound: SoundBoard,
  camera: Camera,
  rng: RandomStream,
): SceneContext {
  const palette: KitPalette = pickPalette(input.year, input.city);
  return {
    input,
    rng,
    skin,
    key,
    sportId: resolveSport(input.params.sportId),
    event: readEvent(input.params),
    form: readForm(input.params),
    durationMs: targetDurationMs(input),
    difficulty: clamp01(input.difficulty),
    palette,
    year: input.year,
    city: input.city,
    sound,
    camera,
  };
}

/* ------------------------------------------------------------------ result */

/** Practice gains per skin attribute: the first listed attribute gains the most. */
export function attributeGainsFor(score: number, skin: AthleticSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(clamp(0.2 - index * 0.05 + 0.3 * s, 0, 1));
  });
  return gains as MinigameResult['attributeGains'];
}

/** Mastery gain 0.2–0.6 from the score. */
export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

/** Keep only finite numbers in a metrics record. */
export function sanitizeMetrics(metrics: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!metrics) return out;
  for (const [key, value] of Object.entries(metrics)) {
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

/** Incident ids must match the contract pattern; drop anything malformed instead of crashing the result. */
export function sanitizeIncidents(incidents: readonly string[] | undefined): string[] {
  if (!incidents) return [];
  const out: string[] = [];
  for (const id of incidents) {
    if (typeof id === 'string' && /^[a-z][a-z0-9_]*$/.test(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

export interface BuildResultOptions {
  readonly autoResolved: boolean;
  readonly completed?: boolean;
  readonly durationMs?: number;
}

/**
 * Turn a scene result into the frozen contract's `MinigameResult`. Score is clamped and rounded
 * to 3 decimals so the grade always matches it; metrics are sanitised; incidents pass through.
 */
export function buildResult(
  input: MinigameInput,
  context: SceneContext,
  sceneResult: SceneResult,
  options: BuildResultOptions,
): MinigameResult {
  const score = round3(clamp01(sceneResult.score));
  const metrics = sanitizeMetrics(sceneResult.metrics);
  if (Object.keys(metrics).length === 0) metrics.form = context.form;
  const result: MinigameResult = {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: options.completed ?? true,
    autoResolved: options.autoResolved,
    durationMs: Math.max(0, Math.round(options.durationMs ?? 0)),
    attributeGains: options.autoResolved ? {} : attributeGainsFor(score, context.skin),
    masteryGain: masteryGainFor(score),
    metrics,
    incidents: sanitizeIncidents(sceneResult.incidents),
  };
  return MinigameResultSchema.parse(result) as MinigameResult;
}

/* ------------------------------------------------------------------ shell layout */

export interface ShellRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ShellLayout {
  readonly width: number;
  readonly height: number;
  readonly ui: number;
  readonly full: ShellRect;
  readonly endCard: ShellRect;
  readonly pauseCard: ShellRect;
}

function clampToView(rect: ShellRect, width: number, height: number): ShellRect {
  const w = Math.min(rect.w, width);
  const h = Math.min(rect.h, height);
  return {
    x: clamp(rect.x, 0, Math.max(0, width - w)),
    y: clamp(rect.y, 0, Math.max(0, height - h)),
    w,
    h,
  };
}

/** Overlay geometry for the shell (end caption strip, pause card); always inside the view. */
export function computeShellLayout(width: number, height: number): ShellLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(240, Number.isFinite(height) ? height : 720);
  const ui = clamp(h / 1080, 0.35, 4);
  const endW = clamp(w * 0.5, Math.min(320, w), 900);
  const endH = clamp(h * 0.16, 96, 200);
  const pauseW = clamp(w * 0.36, Math.min(300, w), 720);
  const pauseH = clamp(h * 0.24, 140, 300);
  return {
    width: w,
    height: h,
    ui,
    full: { x: 0, y: 0, w, h },
    endCard: clampToView({ x: (w - endW) / 2, y: h * 0.07, w: endW, h: endH }, w, h),
    pauseCard: clampToView({ x: (w - pauseW) / 2, y: (h - pauseH) / 2, w: pauseW, h: pauseH }, w, h),
  };
}

/** True when a point is inside a rectangle. */
export function insideRect(rect: ShellRect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
