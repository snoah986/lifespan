/**
 * Household finance for Milestone 1: weekly income minus living costs, all in exact money.
 * Children live off their parents (no personal finance until 16 or leaving school).
 */
import { add, compare, multiply, sub, type Money } from '../engine/money';
import { addMoney, gbp, isAlive, playerAge, weeklyWage, type Sim } from '../engine/sim';

export function weeklyIncome(sim: Sim): Money {
  const p = sim.state.player;
  const awe = sim.economy.averageWeeklyEarnings('UK', sim.state.day);
  if (p.job) return weeklyWage(sim);
  if (p.retired) return multiply(awe, 0.25); // state pension (+ a little saved)
  if (p.education.stage === 'university') return multiply(awe, 0.3); // grant
  if (playerAge(sim) >= 16 && p.education.stage === 'finished') return multiply(awe, 0.15); // dole
  return gbp(0n);
}

export function weeklyCosts(sim: Sim): Money {
  const p = sim.state.player;
  const age = playerAge(sim);
  const awe = sim.economy.averageWeeklyEarnings('UK', sim.state.day);
  if (age < 16 || (p.education.stage !== 'finished' && p.education.stage !== 'university')) return gbp(0n);
  const income = weeklyIncome(sim);
  const children = Object.values(sim.state.npcs).filter((n) => n.relation === 'child' && isAlive(n) && n.birthDay > sim.state.day - 18 * 365).length;
  // Housing: rent or a mortgage while working age; mostly paid off in retirement; housing benefit when out of work.
  const housingShare = p.retired ? 0.05 : p.job ? 0.18 : p.education.stage === 'university' ? 0.1 : 0.08;
  const housing = multiply(awe, housingShare);
  // Everything else: most of what comes in goes out (a typical saving rate is under 10%), with a subsistence floor.
  const floor = multiply(awe, 0.15);
  const lifestyle = multiply(income, 0.72);
  const childCost = multiply(awe, 0.08 * children);
  return add(add(housing, compare(lifestyle, floor) > 0 ? lifestyle : floor), childCost);
}

/** Apply `weeks` of income and costs. */
export function tickFinance(sim: Sim, weeks: number): void {
  if (weeks <= 0) return;
  const net = sub(weeklyIncome(sim), weeklyCosts(sim));
  addMoney(sim, multiply(net, weeks));
  const p = sim.state.player;
  if (p.money.units < 0n) p.stress = Math.min(100, p.stress + Math.round(weeks / 4));
}
