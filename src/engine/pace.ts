/**
 * How often a thing can be done. A click takes no time, so without this a life could hold thirty court cases or a
 * year of coaching in one afternoon. The first try is always allowed; the next waits its turn. Pure.
 */
import type { Sim } from './sim';

export const MONTH = 28;
export const YEAR = 365;

/** Why it is too soon (undefined = go ahead). Looks only; `pace` also takes the turn. */
export function tooSoon(sim: Sim, key: string, days = MONTH): string | undefined {
  const last = sim.state.paced?.[key];
  if (last === undefined || sim.state.day - last >= days) return undefined;
  const wait = days - (sim.state.day - last);
  return wait > 300 ? 'You did this not long ago. Leave it until next year.' : wait > 45 ? `You did this not long ago. Leave it about ${Math.round(wait / 30)} months.` : 'You have done this already this month. Let some time pass.';
}

/** Take the turn, or say why not. Call it once everything else has been checked. */
export function pace(sim: Sim, key: string, days = MONTH): string | undefined {
  const why = tooSoon(sim, key, days);
  if (!why) sim.state.paced = { ...sim.state.paced, [key]: sim.state.day };
  return why;
}
