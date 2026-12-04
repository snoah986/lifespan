/**
 * Shared canvas feedback: hit/miss flashes, streak-tier glow and timing grades.
 *
 * The action minigames all need the same juice — a pulse when a play lands, a red pulse when it
 * misses, a breathing outline past a streak and a readable verdict on how tight the timing was.
 * This module is pure maths over a mutable state object: no canvas, no DOM, no clock of its own.
 */

export type FlashKind = 'good' | 'bad' | 'neutral';

export interface FlashState {
  /** What the last play was worth, so the caller can pick a colour. */
  kind: FlashKind;
  /** Remaining life in milliseconds. */
  life: number;
  /** Life at trigger, so progress stays stable while the pulse fades. */
  duration: number;
}

export const FLASH_DEFAULT_MS = 820;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function createFlash(): FlashState {
  return { kind: 'neutral', life: 0, duration: FLASH_DEFAULT_MS };
}

/** Start a pulse. Re-triggering restarts the clock, so rapid plays always read. */
export function triggerFlash(
  flash: FlashState,
  kind: FlashKind = 'good',
  durationMs: number = FLASH_DEFAULT_MS,
): FlashState {
  flash.kind = kind;
  flash.duration = Math.max(1, Number.isFinite(durationMs) ? durationMs : FLASH_DEFAULT_MS);
  flash.life = flash.duration;
  return flash;
}

export function tickFlash(flash: FlashState, deltaMs: number): void {
  if (flash.life <= 0) return;
  flash.life = Math.max(0, flash.life - (Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0));
}

export function flashActive(flash: FlashState): boolean {
  return flash.life > 0;
}

/** 0 at trigger, 1 when spent. */
export function flashProgress(flash: FlashState): number {
  if (flash.duration <= 0) return 1;
  return clamp01(1 - flash.life / flash.duration);
}

/** Fade envelope, 1 → 0 after a short hold: outlines, glows and tinted panels. */
export function flashEnvelope(flash: FlashState): number {
  if (flash.life <= 0) return 0;
  const progress = flashProgress(flash);
  if (progress < 0.15) return 1;
  return clamp01(1 - (progress - 0.15) / 0.85);
}

/** Pop curve, 0 → 1 → 0: expanding rings and labels that rise and fade. */
export function flashRise(flash: FlashState): number {
  if (flash.life <= 0) return 0;
  return Math.sin(flashProgress(flash) * Math.PI);
}

/**
 * Breathing glow for the streak tier: 0 below a two-hit streak, strongest while blazing.
 * `elapsedMs` is the session clock the caller already tracks; no wall clock is read here.
 */
export function streakGlow(streak: number, elapsedMs: number, periodMs = 900): number {
  if (!Number.isFinite(streak) || streak < 2) return 0;
  const tier = streak >= 7 ? 1 : streak >= 4 ? 0.72 : 0.46;
  const period = Math.max(120, periodMs);
  const phase = ((Number.isFinite(elapsedMs) ? elapsedMs : 0) / period) * Math.PI * 2;
  return clamp01(tier * (0.55 + 0.45 * Math.sin(phase)));
}

export type TimingGrade = 'perfect' | 'clean' | 'late' | 'closed';

/** Grade a play from the share of its window still remaining when it was made. */
export function timingGrade(remainingFraction: number): TimingGrade {
  const fraction = clamp01(remainingFraction);
  if (fraction >= 0.72) return 'perfect';
  if (fraction >= 0.4) return 'clean';
  if (fraction > 0) return 'late';
  return 'closed';
}

/** Small, deterministic reward for crisp timing; additive so base payouts stay readable. */
export function timingBonus(grade: TimingGrade): number {
  return grade === 'perfect' ? 2 : grade === 'clean' ? 1 : 0;
}

export function timingLabel(grade: TimingGrade): string {
  return grade === 'perfect' ? 'PERFECT' : grade === 'clean' ? 'CLEAN' : grade === 'late' ? 'LATE' : 'MISSED';
}
