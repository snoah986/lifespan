/**
 * Household finance for Milestone 1: weekly income minus living costs, all in exact money.
 * Children live off their parents (no personal finance until 16 or leaving school).
 */
import { add, compare, multiply, sub, type Money } from '../engine/money';
import { addMoney, gbp, isAlive, playerAge, weeklyWage, type Sim } from '../engine/sim';
import { mailOverdraftIfDue } from './mail';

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
  const base = multiply(awe, 0.2);
  const lifestyle = multiply(income, 0.75);
  const childCost = multiply(awe, 0.08 * children);
  return add(compare(lifestyle, base) > 0 ? lifestyle : base, childCost);
}

/** Apply `weeks` of income and costs. */
export function tickFinance(sim: Sim, weeks: number): void {
  if (weeks <= 0) return;
  const net = sub(weeklyIncome(sim), weeklyCosts(sim));
  addMoney(sim, multiply(net, weeks));
  const p = sim.state.player;
  if (p.money.units < 0n) {
    p.stress = Math.min(100, p.stress + Math.round(weeks / 4));
    mailOverdraftIfDue(sim);
  }
}
