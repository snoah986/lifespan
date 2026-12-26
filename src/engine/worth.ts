/**
 * What the player is worth, in one place: every page that shows a net worth reads this, so they cannot disagree.
 * Everything is in the player's own currency. Pure reads; no RNG stream is touched.
 */
import { add, money, multiply, zero, type Money } from './money';
import { netWorth, type Sim } from './sim';
import { portfolioNetWorth } from '../world/property';
import { isOwnCompany, ownStake } from '../world/companyWorth';

export interface Worth {
  /** Cash, savings, funds, pension, the home and the car, less what is owed on them. */
  household: Money;
  /** Homes let out, less their loans. */
  lets: Money;
  /** The player's share of their companies, once the companies' lenders are paid. */
  companies: Money;
  /** A start-up that has not listed yet. */
  startup: Money;
  /** Shares, funds and private stakes. */
  shares: Money;
  /** Open bets on share prices. */
  bets: Money;
  /** The big plays: funds, buyouts, clubs and papers, less their debt. */
  bigPlays: Money;
  total: Money;
}

export function worthOf(sim: Sim): Worth {
  const s = sim.state;
  const currency = s.player.money.currency;
  const own = (m: Money): Money => (m.currency === currency ? m : sim.economy.convert(m, currency, s.day));
  const sum = (list: readonly Money[]): Money => list.reduce((total, m) => add(total, own(m)), zero(currency));

  const companies = (s.business?.companies ?? []).filter(isOwnCompany);
  // Listed shares bought in your own company are already in your share of it.
  const held = (s.business?.positions ?? []).filter((p) => !(p.kind === 'public_stock' && companies.some((c) => c.id === p.companyId)));
  const v = s.venture;
  const startup = v?.active && v.equityPct > 0
    ? multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), (v.valuationWeeks * v.equityPct) / 100)
    : zero(currency);

  const parts = {
    household: netWorth(s.player),
    lets: own(portfolioNetWorth(sim)),
    companies: sum(companies.map(ownStake)),
    startup: own(startup),
    shares: sum(held.map((p) => p.currentValue)),
    bets: sum((s.business?.optionContracts ?? []).filter((o) => o.status === 'open').map((o) => o.currentValue)),
    bigPlays: sum((s.depth?.positions ?? []).map((p) => money(p.value.currency, p.value.units - (p.debt?.units ?? 0n)))),
  };
  return { ...parts, total: Object.values(parts).reduce(add) };
}

/** Everything the player owns, less everything they owe. */
export const estateValue = (sim: Sim): Money => worthOf(sim).total;
