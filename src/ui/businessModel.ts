import { fromMajor, multiply, type Money } from '../engine/money';
import type { Sim } from '../engine/sim';

export interface FounderHolding {
  name: string;
  stage: string;
  valuation: Money;
  equityPct: number;
  value: Money;
}

const FOUNDER_STAGES = ['Pre-seed', 'Seed', 'Series A', 'Series B', 'IPO / exit'] as const;

/** Read the notable Founder Console stake for Business and net-worth displays without duplicating saved state. */
export function founderHolding(sim: Sim): FounderHolding | undefined {
  const track = sim.state.notable?.tracks.founder;
  if (!track?.active) return undefined;
  const equityPct = Math.max(0, Math.min(100, track.metrics.equity ?? 0));
  if (equityPct <= 0) return undefined;
  const amountInPounds = Math.max(0, Math.round((track.metrics.valuation ?? 0) * 1_000_000));
  const valuationGBP = fromMajor('GBP', amountInPounds, sim.state.day);
  const valuation = valuationGBP.currency === sim.state.player.money.currency
    ? valuationGBP
    : sim.economy.convert(valuationGBP, sim.state.player.money.currency, sim.state.day);
  return {
    name: 'Founder Console startup',
    stage: FOUNDER_STAGES[Math.max(0, Math.min(FOUNDER_STAGES.length - 1, track.tier))]!,
    valuation,
    equityPct,
    value: multiply(valuation, equityPct / 100),
  };
}
