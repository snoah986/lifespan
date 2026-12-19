/**
 * One line on what a fast-forward did (B-PT-09): the routine matchday count only appears when the stop itself is
 * about football, never on unrelated event cards or the plain feed header.
 */
import type { AdvanceResult } from '../../engine/game';

const FOOTBALL = /football|match|matchday|scout|club|cup|training|coach|academy|league/i;

export function advanceSummary(result: AdvanceResult): string | undefined {
  if (!result.turningPoint) return undefined;
  const played = result.breezed ? `${result.breezed} routine matchday${result.breezed > 1 ? 's' : ''} played on the way. ` : '';
  if (FOOTBALL.test(result.turningPoint)) return `${played}Stopped for: ${result.turningPoint}.`;
  return `Stopped for: ${result.turningPoint}.`;
}
