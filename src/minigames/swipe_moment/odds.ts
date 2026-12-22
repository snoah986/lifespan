/**
 * How likely a key moment is to come off for a player of given visible skill. Shared by the engine (when the player
 * skips a moment) and the module (its auto result), so skipping is always the same bargain.
 *
 * Pure.
 */
import type { SwipeMomentContext } from '../../contracts/sport';

const BASE: Partial<Record<SwipeMomentContext['kind'], number>> = { penalty: 0.72, free_kick: 0.12, shot: 0.34, pass: 0.5, cross: 0.36 };

/** Mean of the skills that matter here, 0–1. */
export function skillLevel(ctx: Pick<SwipeMomentContext, 'skills'>): number {
  const v = Object.values(ctx.skills);
  return v.length ? (v.reduce((a, b) => a + b, 0) / v.length - 1) / 19 : 0.5;
}

export function momentOdds(ctx: SwipeMomentContext): number {
  const base = BASE[ctx.kind] ?? 0.4;
  const odds = base * (0.6 + skillLevel(ctx) * 0.75) * (1 - ctx.pressure * 0.15);
  return Math.min(0.9, Math.max(0.03, odds));
}
