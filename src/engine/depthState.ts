/** Shared helpers for monthly beats: the depth record, cool-downs and the average week (engine/depth.ts). Pure. */
import type { Day } from './calendar';
import type { Money } from './money';
import type { Sim } from './sim';
import type { DepthState } from './state';
import { createRng } from './rng';

export function depthState(sim: Sim): DepthState {
  return (sim.state.depth ??= { last: {}, positions: [], seq: 1 });
}

/** True when the beat `key` has not fired within `days`. */
export function cooled(sim: Sim, key: string, days: number): boolean {
  const last = sim.state.depth?.last[key];
  return last === undefined || sim.state.day - last >= days;
}

export function mark(sim: Sim, key: string, day: Day = sim.state.day): void {
  depthState(sim).last[key] = day;
}

/** The average week in the player's currency: every price and stake here is measured in it. */
export function week(sim: Sim): Money {
  const s = sim.state;
  return sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
}

/** Money measured in average weeks (for tiers and thresholds). */
export function inWeeks(sim: Sim, m: Money): number {
  const w = week(sim);
  return w.units <= 0n ? 0 : Number(m.units) / Number(w.units);
}

/**
 * Whether a beat fires this month. Drawn from a stream derived from the save seed, the beat and the day (as minigame
 * sessions are), so checking for a beat never shifts a gameplay roll; only a beat that actually fires does.
 */
export function beatRoll(sim: Sim, key: string, odds: number): boolean {
  return createRng(`${sim.state.seed}:beat:${key}:${sim.state.day}`, 'events').chance(odds);
}
