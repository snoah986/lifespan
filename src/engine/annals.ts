/**
 * Annals: one snapshot of the life per birthday (and one at death), for the Life / World / People analytics and the
 * Chronicle legacy recap. Pure reads of state; nothing here touches an RNG stream.
 *
 * The estate value is everything the player owns (engine/worth.ts), the same figure every page shows. `netWorth` (sim.ts)
 * stays the household figure the rest of the engine uses.
 */
import { add, type Money } from './money';
import { isAlive, netWorth, type Sim } from './sim';
import { worthOf } from './worth';
import { footballLevel } from '../systems/footballPay';

export interface AnnalSnapshot {
  age: number;
  day: number;
  cash: Money;
  /** Household net worth (cash, savings, funds, pension, home equity). */
  household: Money;
  /** Everything: household, homes let, companies, start-up, shares, bets and big plays. */
  estate: Money;
  /** Player's share of their companies and start-up, once company lenders are paid. */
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

export function snapshot(sim: Sim, age: number): AnnalSnapshot {
  const s = sim.state;
  const worth = worthOf(sim);
  const p = s.player;
  const fame = p.paths.fame;
  const living = Object.values(s.npcs).filter(isAlive);
  return {
    age,
    day: s.day,
    cash: p.money,
    household: netWorth(p),
    estate: worth.total,
    business: add(worth.companies, worth.startup),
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
