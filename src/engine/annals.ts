/**
 * Annals: one snapshot of the life per birthday (and one at death), for the Life / World / People analytics and the
 * Chronicle legacy recap. Pure reads of state; nothing here touches an RNG stream.
 *
 * The estate value is the whole of what the player owns: household net worth plus the player's share of their companies
 * and the market value of their portfolio. `netWorth` (sim.ts) stays the household figure the rest of the engine uses.
 */
import { add, money, multiply, type Money } from './money';
import { isAlive, netWorth, type Sim } from './sim';
import type { GameState } from './state';
import { footballLevel } from '../systems/footballPay';

export interface AnnalSnapshot {
  age: number;
  day: number;
  cash: Money;
  /** Household net worth (cash, savings, funds, pension, home equity). */
  household: Money;
  /** Household plus business equity and portfolio. */
  estate: Money;
  /** Player's share of company valuations, net of company debt. */
  business: Money;
  /** 0 out of work · 1–3 job level + 1. */
  careerLevel: number;
  fanbase: number;
  clout: number;
  reputation: number;
  /** Police heat (crime path). */
  heat: number;
  /** Campaign support, or 100 while holding a top office. */
  influence: number;
  happiness: number;
  health: number;
  stress: number;
  /** Living people who think well of the player (relationship ≥ 40). */
  allies: number;
  /** Living people who hold a grudge (≥ 40) or are nemeses. */
  rivals: number;
  /** Broken historical anchors so far. */
  divergences: number;
}

/** Keep the record bounded; a 110-year life is well inside it. */
const MAX_ANNALS = 130;

/** What the player still owned of a company on the day they died: the estate has passed on, but the life was worth it. */
function leftOnDeath(state: GameState, companyId: string): number {
  if (!state.ended) return 0;
  return (state.business?.ownershipTransfers ?? [])
    .filter((t) => t.companyId === companyId && t.reason === 'inheritance' && t.day === state.player.deathDay)
    .reduce((sum, t) => sum + t.equityPct, 0);
}

/** The player's share of each company they hold, net of that company's debt, in the player's currency. */
export function businessEquity(state: GameState): Money {
  const currency = state.player.money.currency;
  let total = money(currency, 0n);
  for (const c of state.business?.companies ?? []) {
    if (c.status === 'exited' || c.valuation.currency !== currency) continue;
    const net = c.valuation.units - c.debt.units;
    if (net <= 0n) continue;
    total = add(total, multiply(money(currency, net), (c.equityPct + leftOnDeath(state, c.id)) / 100));
  }
  return total;
}

/** Market value of portfolio positions (public and private stakes, funds) in the player's currency. */
export function portfolioValue(state: GameState): Money {
  const currency = state.player.money.currency;
  let total = money(currency, 0n);
  for (const p of state.business?.positions ?? []) if (p.currentValue.currency === currency) total = add(total, p.currentValue);
  return total;
}

/** Everything the player owns: household net worth, business equity and the portfolio. */
export function estateValue(state: GameState): Money {
  return add(add(netWorth(state.player), businessEquity(state)), portfolioValue(state));
}

export function snapshot(sim: Sim, age: number): AnnalSnapshot {
  return snapshotOf(sim.state, age);
}

/** The same snapshot from a bare state (the Chronicle has no Sim). */
export function snapshotOf(s: GameState, age: number): AnnalSnapshot {
  const p = s.player;
  const fame = p.paths.fame;
  const living = Object.values(s.npcs).filter(isAlive);
  return {
    age,
    day: s.day,
    cash: p.money,
    household: netWorth(p),
    estate: estateValue(s),
    business: businessEquity(s),
    careerLevel: Math.max(p.job ? p.job.level + 1 : 0, footballLevel(s)),
    fanbase: Math.round(fame.fanbase ?? 0),
    clout: Math.round(fame.clout ?? 0),
    reputation: Math.round(fame.reputation ?? 50),
    heat: Math.round(p.paths.crime.heat),
    influence: p.office
      ? 100
      : s.politics?.office
        ? Math.round(60 + (s.politics.standing?.approval ?? 45) * 0.4)
        : Math.round(s.politics?.campaign?.support ?? 0),
    happiness: Math.round(p.happiness),
    health: Math.round(p.health),
    stress: Math.round(p.stress),
    allies: living.filter((n) => n.relationship >= 40).length,
    rivals: living.filter((n) => n.nemesis || n.grudge >= 40).length,
    divergences: s.brokenAnchors.length,
  };
}

/** Record the year (replacing a snapshot already taken at the same age, e.g. at death on a birthday). */
export function recordAnnal(sim: Sim, age: number): void {
  const annals = (sim.state.annals ??= []);
  const snap = snapshot(sim, age);
  if (annals.at(-1)?.age === age) annals[annals.length - 1] = snap;
  else annals.push(snap);
  if (annals.length > MAX_ANNALS) annals.splice(0, annals.length - MAX_ANNALS);
}
