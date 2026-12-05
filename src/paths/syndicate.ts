/** Seeded, save-backed organised-crime enterprise layer. */
import { add, formatMoney, money, multiply, zero } from '../engine/money';
import { log } from '../engine/events';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { recordCrimeCase } from '../engine/justiceLedger';
import { createNpc, playerAge, type Sim } from '../engine/sim';
import type { SyndicateState } from '../engine/state';
import { crimeTier, ensureScale } from './crimeScale';
import { linkCrimeFront } from '../world/business';

const weekly = (sim: Sim, currency = sim.state.player.money.currency) => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), currency, sim.state.day);
const get = (sim: Sim): SyndicateState => {
  const currency = sim.state.player.money.currency;
  return (sim.state.syndicate ??= { active: false, bankroll: zero(currency), tier: 0, lieutenants: [], routes: 0, turf: 0, heat: 0, informants: 0, fronts: [] });
};
const spend = (sim: Sim, amount: bigint): void => {
  if (amount <= 0n || sim.state.player.money.units < amount) throw new Error('There is not enough clean cash for that move.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - amount);
};

export function startSyndicate(sim: Sim, weeks = 80): SyndicateState {
  const c = sim.state.player.paths.crime;
  if (playerAge(sim) < 18) throw new Error('This path opens at 18.');
  if (!c.active || crimeTier(c).index < 2) throw new Error('Build a serious crew first.');
  const cost = multiply(weekly(sim), Math.max(20, Math.min(500, weeks)));
  spend(sim, cost.units);
  const s = get(sim);
  s.active = true;
  s.bankroll = add(s.bankroll, cost);
  s.tier = Math.max(1, s.tier);
  log(sim, { kind: 'milestone', title: 'A syndicate takes shape', text: `${formatMoney(cost, { date: sim.state.day })} goes into people, safe places and quiet routes. The operation is bigger—and easier to notice.`, significance: 4, eventId: 'syndicate_started' });
  return s;
}

export function hireLieutenant(sim: Sim, role: SyndicateState['lieutenants'][number]['role'] = 'operations'): string {
  const s = get(sim);
  if (!s.active) throw new Error('Start the enterprise first.');
  if (s.lieutenants.length >= 5) throw new Error('The inner circle is full.');
  const cost = multiply(weekly(sim, s.bankroll.currency), 12);
  if (s.bankroll.units < cost.units) throw new Error('The syndicate needs more working cash.');
  s.bankroll = money(s.bankroll.currency, s.bankroll.units - cost.units);
  const npc = createNpc(sim, sim.rng.npc, { birthDay: sim.state.day - 38 * 365, context: 'work', occupation: role === 'enforcer' ? 'security' : 'business', relationship: 30 });
  s.lieutenants.push({ npcId: npc.id, name: `${npc.firstName} ${npc.surname}`, role, loyalty: sim.rng.npc.int(45, 85), cutPct: 8 + s.lieutenants.length * 2 });
  s.tier = Math.min(5, s.tier + 1);
  const scale = ensureScale(sim.state.player.paths.crime);
  scale.lieutenants = s.lieutenants.length;
  scale.squads = Math.max(scale.squads, s.lieutenants.length * 2);
  return `${npc.firstName} ${npc.surname} joins as ${role}. They take ${s.lieutenants.at(-1)!.cutPct}% of their division.`;
}

export function secureSupplyRoute(sim: Sim): string {
  const s = get(sim);
  if (!s.active) throw new Error('Start the enterprise first.');
  const cost = multiply(weekly(sim, s.bankroll.currency), 18 + s.routes * 10);
  if (s.bankroll.units < cost.units) throw new Error('The syndicate bankroll cannot cover a new route.');
  s.bankroll = money(s.bankroll.currency, s.bankroll.units - cost.units);
  s.routes = Math.min(6, s.routes + 1);
  s.heat = Math.min(100, s.heat + 7);
  const scale = ensureScale(sim.state.player.paths.crime);
  scale.supply = { route: 'import', quality: Math.min(95, 70 + s.routes * 3) };
  return `Route ${s.routes} is live. It should pay better, and customs will ask more questions.`;
}

export function fundInformant(sim: Sim): string {
  const s = get(sim);
  if (!s.active) throw new Error('Start the enterprise first.');
  const cost = multiply(weekly(sim, s.bankroll.currency), 8);
  if (s.bankroll.units < cost.units) throw new Error('There is not enough in the syndicate account.');
  s.bankroll = money(s.bankroll.currency, s.bankroll.units - cost.units);
  s.informants = Math.min(4, s.informants + 1);
  s.heat = Math.max(0, s.heat - 6);
  return 'A source is paid. Heat should cool for a while, but nobody stays bought forever.';
}

export function connectFront(sim: Sim, companyId: string): string {
  const s = get(sim);
  if (!s.active) throw new Error('Start the enterprise first.');
  linkCrimeFront(sim, companyId);
  if (!s.fronts.includes(companyId)) s.fronts.push(companyId);
  return 'The company is now a laundering route. Its books and your case risk are tied together.';
}

export function tickSyndicate(sim: Sim): void {
  const s = sim.state.syndicate;
  if (!s?.active) return;
  const month = Math.floor(sim.state.day / 30);
  if (s.lastMonth === month) return;
  s.lastMonth = month;
  const week = weekly(sim, s.bankroll.currency);
  const income = multiply(week, Math.max(1, s.tier * 0.8 + s.routes * 0.35 + s.turf / 40));
  const bankIncome = income.currency === s.bankroll.currency ? income : sim.economy.convert(income, s.bankroll.currency, sim.state.day);
  s.bankroll = add(s.bankroll, bankIncome);
  const stash = sim.state.player.paths.crime.stash ?? zero(week.currency);
  const stashIncome = bankIncome.currency === stash.currency ? bankIncome : sim.economy.convert(bankIncome, stash.currency, sim.state.day);
  sim.state.player.paths.crime.stash = add(stash, stashIncome);
  s.heat = Math.min(100, Math.max(0, s.heat + 1 + s.routes - s.informants * 2));
  for (const person of s.lieutenants) {
    const npc = sim.state.npcs[person.npcId];
    if (npc && sim.rng.legal.chance((100 - person.loyalty + s.heat / 3) / 700)) {
      person.loyalty = Math.max(0, person.loyalty - 8);
      const caseValue = sim.economy.convert(income, sim.state.player.money.currency, sim.state.day);
      const c = recordCrimeCase(sim, { crimeType: 'syndicate leak', perpetratorIds: [], stolenAmount: caseValue.units, forensicClues: ['cash-flow records', 'phone contact'], witnessIds: [person.npcId] });
      c.status = 'investigating';
      addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Case desk', subject: 'Questions about the enterprise', body: 'A source has put your operation on a case list. Expect more pressure if the books or messages surface.' });
      log(sim, { kind: 'milestone', title: 'A lieutenant talks', text: `${person.name} has given investigators a lead. The case file is open.`, significance: 4, eventId: 'syndicate_informant' });
    }
  }
}
