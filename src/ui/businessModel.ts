import { multiply, type Money } from '../engine/money';
import type { Sim } from '../engine/sim';
import { ventureSummary } from '../systems/venture';

export interface FounderHolding {
  name: string;
  stage: string;
  valuation: Money;
  equityPct: number;
  value: Money;
}

/** The player's start-up (systems/venture.ts) as a holding, for Business and net worth. */
export function founderHolding(sim: Sim): FounderHolding | undefined {
  const v = sim.state.venture;
  if (!v?.active || v.equityPct <= 0) return undefined;
  const weekly = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  const valuation = multiply(weekly, v.valuationWeeks);
  return {
    name: v.name,
    stage: ventureSummary(sim.state)?.stage ?? 'Idea',
    valuation,
    equityPct: v.equityPct,
    value: multiply(valuation, v.equityPct / 100),
  };
}
