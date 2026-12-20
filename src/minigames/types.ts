/**
 * Minigame I/O contract (DESIGN.md §4.3, DECISIONS.md #25, #49, #50).
 *
 * The engine starts a session with a `MinigameInput` and gets back a `MinigameResult` — either from the player
 * playing the module, or from the module's pure `autoResolve`. Modules never touch the database, the engine or
 * hidden traits: they only see the input below (visible attributes only) and report a result.
 *
 * THIS FILE IS PURE: no DOM, PixiJS or React types, so the engine can import it headlessly. The rendering host type
 * is a generic parameter that the UI layer fills in (e.g. HTMLElement or a PixiJS Container).
 */
import { z } from 'zod';
import { VISIBLE_ATTRIBUTE_IDS, type VisibleAttributeId } from '../engine/attributes';
import type { RandomStream } from '../engine/rng';
import { CitySchema } from '../world/historyTypes';

// ---------------------------------------------------------------------------------------------------------------------
// Archetypes and intensity

/** ~12–15 shared archetypes, reskinned per job and era, plus bespoke games for headline careers. */
export const MINIGAME_ARCHETYPES = [
  // Shared archetypes
  'conveyor_rhythm', // factory line, sorting office, checkout
  'placement_puzzle', // building trades, packing, typesetting
  'route_optimiser', // delivery, cab, courier, bus
  'surveillance_monitor', // security, air traffic, lifeguard
  'order_juggling', // café, kitchen, bar, dispatcher
  'evidence_builder', // clerical, investigator, auditor
  'node_logic', // engineering, electrics, switchboard
  'source_verification', // journalism, research, fact-checking
  'negotiation', // sales, union rep, estate agent, diplomacy
  'crisis_control', // high-stakes paths: crime, fame, military/intel, executive/finance
  'resource_management', // farming, shopkeeping, small business
  'market_terminal', // equities, private business stakes, memecoin books
  'courtroom_trial', // defence, prosecution, civil/regulatory and parole boards
  'heist_ops', // street crime, crew heists, laundering, detective cases
  'live_performance', // concerts, film sets, championship matches, live broadcasts
  'live_arena', // club-to-stadium tours, film/broadcast sets, pro fixtures, election debates
  'interrogation_vetting', // police interviews, security vetting, press stings
  'training_circuit', // physical jobs, sports, military basic
  'precision_timing', // craft, surgery-lite, machining
  // Bespoke headline careers
  'diagnostic_puzzle', // doctor
  'legal_argument', // lawyer
  'code_puzzle', // programmer / hacker (TIS-100 style)
  'music_composition', // musician
  'athletic_match', // athlete competitive events
  'swipe_moment', // sport key moments: penalty, free kick, conversion, free throw… (context: contracts/sport.ts SwipeMomentContext)
] as const;
export type MinigameArchetype = (typeof MINIGAME_ARCHETYPES)[number];

export const INTENSITIES = ['minimal', 'standard', 'intense'] as const;
export type Intensity = (typeof INTENSITIES)[number];

/** Session frequency and reward scaling per intensity (v5 "Frequency Choice"). Tunable by the engine. */
export const INTENSITY_RULES: Readonly<
  Record<Intensity, { sessionsPerMonth: number; rewardMultiplier: number; masteryBonus: boolean }>
> = {
  minimal: { sessionsPerMonth: 1, rewardMultiplier: 0.6, masteryBonus: false },
  standard: { sessionsPerMonth: 4, rewardMultiplier: 1.0, masteryBonus: false },
  intense: { sessionsPerMonth: 20, rewardMultiplier: 1.2, masteryBonus: true },
};

/** Auto-resolved sessions can never score above this (DECISIONS.md #25: playing yourself is always better). */
export const AUTO_RESOLVE_SCORE_CAP = 0.7;

// ---------------------------------------------------------------------------------------------------------------------
// Input

export const MinigameSkinSchema = z.strictObject({
  /** e.g. "conveyor_biscuit_factory_1950s". */
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /** Job this skin represents, e.g. "factory_worker". */
  jobId: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /** Display name in the house voice, e.g. "Peek Frean's line, Bermondsey" (parody names only). */
  label: z.string().min(1),
  /** Palette key for the era/style system, e.g. "1950s_postwar". */
  palette: z.string().min(1),
});
export type MinigameSkin = z.infer<typeof MinigameSkinSchema>;

export const MinigameInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  archetype: z.enum(MINIGAME_ARCHETYPES),
  skin: MinigameSkinSchema,
  intensity: z.enum(INTENSITIES),
  /** 0 (trivial) … 1 (brutal). Set by the engine from job level, mastery and era. */
  difficulty: z.number().min(0).max(1),
  /** In-game date, for era-accurate visuals. */
  year: z.int().min(1900).max(2200),
  city: CitySchema,
  /** Visible attributes relevant to this game, 1–20. NEVER hidden traits (AGENTS.md invariant 6). */
  attributes: z.partialRecord(z.enum(VISIBLE_ATTRIBUTE_IDS), z.int().min(1).max(20)),
  /** Archetype-specific mastery stat (e.g. flowMastery), 0–20. */
  mastery: z.number().min(0).max(20).default(0),
  /** Target session length in seconds (the module may end earlier/later). */
  targetDurationSec: z.int().min(15).max(900).default(120),
  /** Archetype-specific tuning knobs from content (speeds, item lists, map ids…). */
  params: z.record(z.string(), z.unknown()).default({}),
  /** Optional world-linked payload: real case ids, suspects, clues, crews, clauses, etc. */
  context: z.record(z.string(), z.unknown()).optional(),
  /** Alias used by some world systems; modules treat it like `context`. */
  seedPayload: z.record(z.string(), z.unknown()).optional(),
});
export type MinigameInput = z.infer<typeof MinigameInputSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Result

export const GRADES = ['fail', 'poor', 'fair', 'good', 'excellent'] as const;
export type Grade = (typeof GRADES)[number];

export function gradeForScore(score: number): Grade {
  if (score < 0.2) return 'fail';
  if (score < 0.4) return 'poor';
  if (score < 0.6) return 'fair';
  if (score < 0.85) return 'good';
  return 'excellent';
}

export const MINIGAME_VERDICTS = ['acquitted', 'convicted', 'settled', 'paroled', 'denied'] as const;
export type MinigameVerdict = (typeof MINIGAME_VERDICTS)[number];

export const MinigameResultSchema = z
  .strictObject({
    sessionId: z.string().min(1),
    archetype: z.enum(MINIGAME_ARCHETYPES),
    /** Normalised performance 0–1. This is what the engine uses for pay, promotion and reputation. */
    score: z.number().min(0).max(1),
    grade: z.enum(GRADES),
    /** true = finished; false = quit early (the engine treats it as a poor session). */
    completed: z.boolean(),
    autoResolved: z.boolean(),
    durationMs: z.int().nonnegative(),
    /** Suggested attribute practice gains (the engine applies caps and scaling). Visible attributes only. */
    attributeGains: z.partialRecord(z.enum(VISIBLE_ATTRIBUTE_IDS), z.number().min(0).max(1)).default({}),
    /** Gain to the archetype's mastery stat (0–1 per session). */
    masteryGain: z.number().min(0).max(1).default(0),
    /** Archetype-specific numbers for the Chronicle and balancing, e.g. { itemsProcessed: 212, jams: 3 }. */
    metrics: z.record(z.string(), z.number()).default({}),
    /** Notable moments the engine may turn into events, e.g. "caught_defect_streak", "machine_jam_injury". */
    incidents: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).default([]),
    /** Optional legal outcome for courtroom-style modules. */
    verdict: z.enum(MINIGAME_VERDICTS).optional(),
    /** Multiplier applied by the engine to a sentence, if this result carries one. */
    sentenceMultiplier: z.number().min(0).max(5).optional(),
    /** Multiplier applied by the engine to a payout or damages award. */
    payoutMultiplier: z.number().min(0).max(5).optional(),
    /** Suggested reputation change, normalised -1..1. */
    reputationDelta: z.number().min(-1).max(1).optional(),
  })
  .superRefine((r, ctx) => {
    if (r.grade !== gradeForScore(r.score)) {
      ctx.addIssue({ code: 'custom', message: `grade "${r.grade}" does not match score ${r.score}`, path: ['grade'] });
    }
    if (r.autoResolved && r.score > AUTO_RESOLVE_SCORE_CAP) {
      ctx.addIssue({ code: 'custom', message: `auto-resolved score exceeds cap ${AUTO_RESOLVE_SCORE_CAP}`, path: ['score'] });
    }
  });
export type MinigameResult = z.infer<typeof MinigameResultSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Input actions (keyboard + gamepad are normalised by the UI shell — DECISIONS.md #50)

export const MINIGAME_ACTIONS = ['up', 'down', 'left', 'right', 'confirm', 'back', 'alt', 'pause', 'tab_prev', 'tab_next'] as const;
export type MinigameAction = (typeof MINIGAME_ACTIONS)[number];

/** Pointer input in the module's own coordinate space (mouse, or the virtual cursor on gamepad). */
export interface MinigamePointer {
  x: number;
  y: number;
  kind: 'move' | 'down' | 'up';
}

// ---------------------------------------------------------------------------------------------------------------------
// Module interface (implemented by each folder in src/minigames/<name>/)

export interface MinigameSessionCallbacks {
  /** Seeded stream for this session — never use Math.random(). */
  rng: RandomStream;
  /** Call exactly once when the session ends normally. */
  onFinish(result: MinigameResult): void;
  /** Call if the player quits; the engine will auto-resolve or score as abandoned. */
  onAbandon(elapsedMs: number): void;
  /** Optional progress 0–1 for the HUD. */
  onProgress?(progress: number): void;
}

export interface MinigameDebugSnapshot {
  /** Live score on the same 0–1 scale as the final result. */
  readonly score: number;
  /** Live, read-only metrics for the debug harness. */
  readonly metrics: Record<string, number>;
  readonly status?: string;
}

export interface MinigameHandle {
  /** Feed a normalised action (pressed = true on down, false on up). */
  handleAction(action: MinigameAction, pressed: boolean): void;
  /** Optional live view for the shared harness; never used by the engine. */
  debugSnapshot?(): MinigameDebugSnapshot;
  handlePointer(pointer: MinigamePointer): void;
  /** The host resized (CSS pixels). Modules must lay out for 1920×1080 → 3840×2160 and 16:10. */
  resize(width: number, height: number): void;
  pause(): void;
  resume(): void;
  /** Free all resources. The host calls this after onFinish/onAbandon or when navigating away. */
  destroy(): void;
}

export interface MinigameModule<THost = unknown> {
  /** Module id = folder name, e.g. "factory_conveyor". */
  readonly id: string;
  readonly archetype: MinigameArchetype;
  /**
   * Simulate a session from stats alone. MUST be pure and deterministic for a given rng state, and MUST respect
   * AUTO_RESOLVE_SCORE_CAP (use `capAutoResolve`).
   */
  autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult;
  /** Start an interactive session inside `host`. */
  mount(host: THost, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle;
}

// ---------------------------------------------------------------------------------------------------------------------
// Helpers for module authors

/**
 * Standard stat-based auto-resolve score: average of the relevant visible attributes (missing ones count as 10),
 * nudged by mastery, reduced by difficulty, with a little noise — then capped.
 */
export function autoResolveScore(
  input: MinigameInput,
  relevant: readonly VisibleAttributeId[],
  rng: RandomStream,
): number {
  const values = relevant.map((id) => input.attributes[id] ?? 10);
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 10;
  const base = (avg - 1) / 19; // 0..1
  const mastery = input.mastery / 20;
  const raw = 0.15 + 0.55 * base + 0.2 * mastery - 0.3 * input.difficulty + (rng.next() - 0.5) * 0.15;
  return Math.max(0, Math.min(AUTO_RESOLVE_SCORE_CAP, raw));
}

/** Build a valid auto-resolved result from a score. */
export function capAutoResolve(
  input: MinigameInput,
  score: number,
  extra: Partial<
    Pick<
      MinigameResult,
      | 'attributeGains'
      | 'masteryGain'
      | 'metrics'
      | 'incidents'
      | 'verdict'
      | 'sentenceMultiplier'
      | 'payoutMultiplier'
      | 'reputationDelta'
    >
  > = {},
): MinigameResult {
  const capped = Math.max(0, Math.min(AUTO_RESOLVE_SCORE_CAP, score));
  return {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: capped,
    grade: gradeForScore(capped),
    completed: true,
    autoResolved: true,
    durationMs: 0,
    attributeGains: extra.attributeGains ?? {},
    masteryGain: extra.masteryGain ?? 0,
    metrics: extra.metrics ?? {},
    incidents: extra.incidents ?? [],
    ...(extra.verdict !== undefined ? { verdict: extra.verdict } : {}),
    ...(extra.sentenceMultiplier !== undefined ? { sentenceMultiplier: extra.sentenceMultiplier } : {}),
    ...(extra.payoutMultiplier !== undefined ? { payoutMultiplier: extra.payoutMultiplier } : {}),
    ...(extra.reputationDelta !== undefined ? { reputationDelta: extra.reputationDelta } : {}),
  };
}
