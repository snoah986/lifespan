/**
 * Score and label formatting for the Factory Conveyor (B-PT-08): scores read as percentages, and the
 * three-letter crate codes have a visible key so CEL / MOD / SEN / BOA are not cryptic.
 */
import type { EraTheme } from './skins';

export function formatScore(score: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, Number.isFinite(score) ? score : 0)) * 100);
  return `${pct}%`;
}

export function codeKey(theme: EraTheme): string {
  return `CODES   ${theme.productNames.map((name) => `${name.slice(0, 3)} = ${name}`).join('   ·   ')}`;
}

export const SCORE_HINT = 'Score is a percentage of a perfect shift.';
