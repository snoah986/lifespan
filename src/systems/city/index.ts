/** Out of the front door (docs/LIVING_CITY.md, milestone 1). */
import type { Card } from '../../engine/state';
import type { Sim } from '../../engine/sim';
import { inPrison } from '../../paths/paths';
import { causesMonthly } from './causes';
import { hauntsMonthly } from './haunts';
import { commuteMonthly } from './journey';
import { cityOf } from './state';

export function cityMonthly(sim: Sim): Card[] {
  if (sim.state.ended) return [];
  cityOf(sim).months++;
  const cards = commuteMonthly(sim);
  if (!inPrison(sim)) hauntsMonthly(sim);
  causesMonthly(sim);
  return cards;
}
