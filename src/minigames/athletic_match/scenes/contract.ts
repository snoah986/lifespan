/**
 * Match play scene contract (§8 of docs/MINIGAME_REBUILDS.md).
 *
 * `athletic_match` is a shell: it picks one scene from `params.sportId` and gives it the canvas,
 * input, loop, pause, sound and result plumbing. Each scene lives in its own folder:
 *
 *   scenes/boxing/     params.sportId = 'boxing'
 *   scenes/athletics/  params.sportId = 'athletics', or no sportId
 *   scenes/team/       params.sportId = 'rugby_union' | 'basketball' | 'handball'
 *
 * A scene folder's `index.ts` exports `create`, `step`, `draw`, `result` (plus optional `auto`,
 * `debug` and `warnings`) and a default `SceneModule` object. A scene agent replaces ONLY its own
 * folder; nothing else in the folder tree needs to change.
 *
 * The shell owns everything else: canvas and DPR scaling, the fixed 1/120 s loop, `handleAction` /
 * `handlePointer`, pause, progress, `debugSnapshot`, the 1.5 s end-picture hold, and the final
 * `MinigameResult` (with `score` where 0.6+ counts as a win, and `match_injury` only if reported).
 * Scenes must not add DOM listeners.
 */
import type { RandomStream } from '../../../engine/rng';
import type { BotWarning, Camera, InputState, KitPalette, SoundBoard } from '../../kit';
import type { MinigameAction, MinigameInput } from '../../types';
import type { AthleticSkin } from '../skins';

/** Which folder under `scenes/` runs the match. */
export type SceneKey = 'boxing' | 'athletics' | 'team';

/** The resolved sport: three scenes, five sports (team covers three of them). */
export type SportId = 'athletics' | 'boxing' | 'rugby_union' | 'basketball' | 'handball';

/** Everything a scene needs to build its state. Fixed for the whole session. */
export interface SceneContext {
  /** The frozen minigame input (skin, year, city, attributes, mastery, difficulty, targetDurationSec, params). */
  readonly input: MinigameInput;
  /** Seeded random stream for this session. Never use Math.random. */
  readonly rng: RandomStream;
  /** The skin resolved by `resolveAthleticSkin` (venue, attributes, decade palette). */
  readonly skin: AthleticSkin;
  /** Which scene folder is running. */
  readonly key: SceneKey;
  /** The resolved sport (athletics | boxing | rugby_union | basketball | handball). */
  readonly sportId: SportId;
  /** `params.event` for athletics events (e.g. '100m', 'long_jump'). Empty when unset. */
  readonly event: string;
  /** `params.form`: how sharp you are today, 0–100 (default 50). */
  readonly form: number;
  /** Session length from `targetDurationSec`, in milliseconds. The scene must end within 10%. */
  readonly durationMs: number;
  /** Difficulty 0..1. Changes speed, numbers and opponent cunning; never hides information. */
  readonly difficulty: number;
  /** Kit palette for the session's year and city (already day/night/rain chosen by the scene if needed). */
  readonly palette: KitPalette;
  /** In-game year. */
  readonly year: number;
  /** City key string from the input (e.g. 'london', 'new_york', 'berlin'). */
  readonly city: string;
  /** Shell-owned sound board; respects the game's mute/volume settings and pause. */
  readonly sound: SoundBoard;
  /** Shell-owned camera; call shake(), slowMo() and freeze() for hit-stop and drama. */
  readonly camera: Camera;
}

/** Passed to `step` once per fixed 1/120 s step. */
export interface SceneFrame {
  /** Kit input state, already updated for this step (held, wasPressed, wasTapped, buffered, pointer). */
  readonly input: InputState;
  /** Simulation time before this step, in milliseconds. */
  readonly elapsedMs: number;
  /** Session length in milliseconds (`ctx.durationMs`). */
  readonly durationMs: number;
  /** Fixed step length: 1000/120 ms. */
  readonly stepMs: number;
}

/** Passed to `draw` every frame. All coordinates are CSS pixels of the view (0,0 top-left). */
export interface SceneView {
  readonly width: number;
  readonly height: number;
  /** Scale factor relative to 1080p: clamp(height / 1080, 0.35, 4). Use it for sizes and line widths. */
  readonly ui: number;
  readonly palette: KitPalette;
  readonly skin: AthleticSkin;
  readonly sportId: SportId;
  readonly event: string;
  /** Simulated session time so far (stops at durationMs). */
  readonly elapsedMs: number;
  readonly durationMs: number;
  /** True while the 1.5 s end picture is held, and after the result has been sent. */
  readonly ending: boolean;
  /** Fades 1 → 0 between 5.3 s and 6.5 s so opening control prompts can disappear. */
  readonly helpAlpha: number;
}

/** What a scene reports. The shell turns it into a `MinigameResult`. */
export interface SceneResult {
  /** 0..1; 0.6 or more counts as a win. */
  readonly score: number;
  /** Scene metrics (e.g. mark/place for athletics, scored/chances for team play). */
  readonly metrics: Record<string, number>;
  /** Incidents; include `match_injury` only when it really happened. */
  readonly incidents?: readonly string[];
  /** Optional one-line caption for the end picture. */
  readonly headline?: string;
}

export interface SceneDebug {
  readonly score: number;
  readonly metrics: Record<string, number>;
  readonly status?: string;
}

/**
 * A scene module. `step` advances one fixed 1/120 s step; return `true` to ask for the end picture
 * early (the shell only honours it after 90% of the target length; otherwise the session ends at
 * `durationMs` and holds the ending picture for 1.5 s).
 */
export interface SceneModule<S = unknown> {
  /** Build the scene state. Called once per session. */
  create(ctx: SceneContext): S;
  /** Advance one fixed step. Return true to start the ending picture (honoured after 90% of target). */
  step(state: S, frame: SceneFrame): boolean | void;
  /** Draw the whole view (background, people, HUD). The canvas transform already includes DPR and camera. */
  draw(ctx: CanvasRenderingContext2D, state: S, view: SceneView): void;
  /** Current/final result; must be safe to call at any time (including elapsed 0) for debug snapshots. */
  result(state: S, ctx: SceneContext): SceneResult;
  /** Optional stat-based auto-resolve simulation: given the ability score (0..0.7), return a result. */
  auto?(ctx: SceneContext, ability: number): SceneResult;
  /** Optional live debug snapshot (defaults to `result`). */
  debug?(state: S, ctx: SceneContext): SceneDebug;
  /** Optional test hook: warnings raised so far, for the kit sensible-human bot. */
  warnings?(state: S): readonly BotWarning[];
}

/** Warnings a scene exposes for `kit/bot.ts`. */
export type SceneWarning = BotWarning;

/** Convenience alias for a scene state that knows which actions it uses. */
export type SceneAction = MinigameAction;
