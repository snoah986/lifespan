/**
 * Shared bookkeeping for the high-stakes ventures: syndicates (syndicate.ts), white-collar schemes (fraud.ts) and the
 * power cards (powerCards.ts). Bought officials and judges, one-a-month cooldowns, and the day-seeded streams their
 * monthly checks roll on.
 *
 * Pure. A monthly check draws from a stream seeded by save seed, key and day, never from a shared gameplay stream,
 * so a life that never touches these systems rolls exactly as it did before they existed.
 */
import { add, formatMoney, multiply, type Money } from '../engine/money';
import { createRng, type RandomStream } from '../engine/rng';
import type { Sim } from '../engine/sim';
import type { Day } from '../engine/calendar';
import type { VenturesState } from '../engine/state';
import { week } from '../engine/depthState';

export function ventureState(sim: Sim): VenturesState {
  return (sim.state.ventures ??= { bribed: { officials: 0, judges: 0 }, last: {}, seq: 1 });
}

/** A stream for a monthly check: seed, key and day. */
export function ventureRoll(sim: Sim, key: string): RandomStream {
  return createRng(`${sim.state.seed}:power:${key}:${sim.state.day}`, 'events');
}

export const cashText = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day });
export const weeksOfPay = (sim: Sim, n: number): Money => multiply(week(sim), n);

export function cooledFor(sim: Sim, key: string, days: number): boolean {
  const last = sim.state.ventures?.last[key];
  return last === undefined || sim.state.day - last >= days;
}

export function markUsed(sim: Sim, key: string): void {
  ventureState(sim).last[key] = sim.state.day;
}

/** Next day this key frees up, or undefined when free. */
export function nextFree(sim: Sim, key: string, days: number): Day | undefined {
  const last = sim.state.ventures?.last[key];
  return last === undefined || sim.state.day - last >= days ? undefined : last + days;
}

/** Tougher policing (passed bills, a crackdown) as a 0–0.5 multiplier on heat and case risk. */
export function enforcement(sim: Sim): number {
  return Math.max(0, sim.state.policyModifiers.policeHeatBp ?? 0) / 10_000;
}

/** Record a successful bribe so later raids, customs and charges can use it. */
export function recordBribe(sim: Sim, target: 'official' | 'judge'): void {
  const v = ventureState(sim);
  if (target === 'judge') v.bribed.judges += 1;
  else v.bribed.officials += 1;
}

/** Spend a bought judge to throw out a charge. False when nobody is on the payroll. */
export function bribedJudgeDismisses(sim: Sim): boolean {
  const v = sim.state.ventures;
  if (!v || v.bribed.judges <= 0) return false;
  v.bribed.judges -= 1;
  return true;
}

/** Add to a running total kept in its own currency: a player who emigrates keeps old totals in the old money. */
export function addInto(sim: Sim, total: Money, amount: Money): Money {
  return add(total, amount.currency === total.currency ? amount : sim.economy.convert(amount, total.currency, sim.state.day));
}
