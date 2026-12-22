/**
 * The family name across generations (A-M2-04): what passes to the heir besides cash and property.
 *
 * A handover carries the family's standing and scandals, any unpaid debt, and a snapshot of the living people who owe
 * the family a favour or hold a grudge. The people themselves stay in `state.npcs`; this module makes the transfer
 * explicit, writes a row for each generation handover and records debts that outlive the estate.
 */
import type { Day } from '../engine/calendar';
import { add, neg, zero, type Money } from '../engine/money';
import { log } from '../engine/events';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { addMoney, isAlive, type Sim } from '../engine/sim';
import type { SocialClass } from '../data/london';
import type { FamilyHandover, FamilyState, GameState, Npc } from '../engine/state';

export const FAMILY_START_REPUTATION = 50;
const HANDOVER_LIMIT = 24;
const PEOPLE_LIMIT = 12;

export interface HeirLegacy {
  /** Starting cash after kept assets and any inherited debt is paid down. */
  money: Money;
  /** Family flags the heir starts with (`family_*`, `legacy_title_*`). */
  flags: string[];
  /** Reputation tags carried by the family name (content reputation tag ids). */
  reputationTags: string[];
  family: FamilyState;
}

/** Read the family state without creating it (old saves and a fresh life have none yet). */
export function readFamily(state: GameState): FamilyState {
  return (
    state.family ?? {
      reputation: FAMILY_START_REPUTATION,
      tags: [],
      debt: zero(state.player.money.currency),
      handovers: [],
    }
  );
}

/** Get or create the family state on this save. */
export function ensureFamily(state: GameState): FamilyState {
  state.family ??= readFamily(state);
  return state.family;
}

/** Add an unpaid estate shortfall to the family debt the heir must carry. */
export function recordFamilyDebt(state: GameState, deficit: Money): void {
  if (deficit.units <= 0n) return;
  const family = ensureFamily(state);
  const amount: Money = { currency: family.debt.currency, units: deficit.units };
  family.debt = add(family.debt, amount);
}

/**
 * What the home, car, savings and let property the heir keeps are worth after their own loans; negative when the loans
 * are bigger. Those loans go with them, so they must not be counted again as family debt.
 */
export function keptEquity(state: GameState): bigint {
  const a = state.player.assets;
  const own = a
    ? a.savings.units + a.indexFund.units + a.pensionPot.units + a.housing.homeValue.units - a.housing.mortgageBalance.units + (a.vehicle ? a.vehicle.value.units - a.vehicle.loanBalance.units : 0n)
    : 0n;
  return (state.property?.owned ?? []).reduce((sum, p) => sum + p.value.units - p.mortgage.units, own);
}

/** What the family still owes, in the player's currency. */
export function familyDebt(state: GameState): Money {
  const debt = state.family?.debt;
  return debt && debt.currency === state.player.money.currency ? debt : zero(state.player.money.currency);
}

function payFamilyDebt(sim: Sim, units: bigint): void {
  const family = ensureFamily(sim.state);
  addMoney(sim, neg({ currency: family.debt.currency, units }));
  family.debt = { currency: family.debt.currency, units: family.debt.units - units };
  const record = sim.state.legacy.find((member) => member.id === sim.state.player.id);
  if (record) record.familyDebt = family.debt;
  if (family.debt.units > 0n) return;
  log(sim, { kind: 'milestone', title: 'The family debt is paid', text: 'The last of what the family owed went out this month. Nobody rang a bell.', significance: 3, eventId: 'family_debt_paid' });
  addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Estate solicitor', subject: 'Account closed', body: 'We confirm that the outstanding balance on the family estate has been settled in full. No further payments are due.' });
}

/** The creditors take a twentieth of the cash in hand each month, and nothing from somebody with nothing. */
export function familyDebtMonthly(sim: Sim): void {
  const owed = familyDebt(sim.state).units;
  const cash = sim.state.player.money.units;
  if (owed <= 0n || cash <= 0n) return;
  const due = cash / 20n || 1n;
  payFamilyDebt(sim, due < owed ? due : owed);
}

/** Why the debt cannot be cleared in one go (undefined = it can). */
export function clearDebtBlocker(state: GameState): string | undefined {
  const owed = familyDebt(state).units;
  if (owed <= 0n) return 'The family owes nothing.';
  return state.player.money.units < owed ? 'You do not have that much in hand.' : undefined;
}

export function clearFamilyDebt(sim: Sim): string {
  const why = clearDebtBlocker(sim.state);
  if (why) return why;
  payFamilyDebt(sim, familyDebt(sim.state).units);
  return 'Paid, all of it. You keep the receipt in the same drawer as the letters.';
}

/** Tags the family name earns from the life just lived. Hidden traits are never read or stored. */
export function lifeFamilyTags(state: GameState): string[] {
  const p = state.player;
  const paths = p.paths;
  const tags = new Set<string>(p.reputationTags ?? []);
  if (p.flags.includes('criminal_record') && !p.flags.includes('record_spent')) tags.add('family_criminal_record');
  if ((paths.fame.scandals ?? 0) > 0) tags.add('family_scandal');
  if (p.office || state.politics?.office) tags.add('family_office');
  if ((paths.fame.peakRank ?? 0) > 0) tags.add('family_fame');
  if ((paths.crime.peakRank ?? 0) > 0) tags.add('family_underworld');
  if ((paths.military.peakRank ?? 0) > 0) tags.add('family_service');
  if ((paths.intelligence.peakRank ?? 0) > 0) tags.add('family_intelligence');
  for (const flag of p.flags) if (flag.startsWith('legacy_title_')) tags.add(flag);
  return [...tags];
}

/** The family name's standing after the parent's life, 0–100, blended with the standing they inherited. */
export function familyStanding(state: GameState): number {
  const p = state.player;
  const paths = p.paths;
  let score = readFamily(state).reputation;
  const fame = paths.fame;
  if (fame.active || (fame.peakRank ?? 0) > 0 || fame.reputation !== undefined) {
    score = score * 0.5 + (fame.reputation ?? 50) * 0.5;
    score -= Math.min(20, (fame.scandals ?? 0) * 3);
  }
  if ((paths.crime.convictions ?? 0) > 0) score -= Math.min(30, (paths.crime.convictions ?? 0) * 5);
  if (p.flags.includes('criminal_record') && !p.flags.includes('record_spent')) score -= 15;
  score += Math.min(15, (paths.military.peakRank ?? 0) * 3);
  score += Math.min(10, (paths.intelligence.peakRank ?? 0) * 2);
  if (p.office || state.politics?.office) score += 12;
  if (state.memoir?.legacyTitle) score += 4;
  return Math.round(Math.max(0, Math.min(100, score)));
}

/**
 * Build the explicit handover for the next generation: pay down family debt from the heir's cash, carry the family
 * name's standing and tags, flag inherited family facts, and snapshot living grudges and favours. Returns the heir's
 * starting cash, starting flags and the updated family ledger.
 */
export function settleFamilyHandover(state: GameState, child: Npc, cashAfterKeptAssets: Money, keptAssets: Money): HeirLegacy {
  const currency = state.player.money.currency;
  const family = structuredClone(readFamily(state));
  const cash = cashAfterKeptAssets.currency === currency ? cashAfterKeptAssets : zero(currency);
  let cashUnits = cash.units > 0n ? cash.units : 0n;
  let debtUnits = family.debt.currency === currency ? family.debt.units : 0n;
  const paid = cashUnits < debtUnits ? cashUnits : debtUnits;
  cashUnits -= paid;
  debtUnits -= paid;
  const money: Money = { currency, units: cashUnits };
  const debt: Money = { currency, units: debtUnits };

  const tags = [...new Set([...family.tags, ...lifeFamilyTags(state)])];
  const inheritedFlags = tags.filter((tag) => tag.startsWith('family_') || tag.startsWith('legacy_title_'));
  const reputationTags = tags.filter((tag) => !tag.startsWith('family_') && !tag.startsWith('legacy_title_'));
  const reputation = familyStanding(state);

  const living = Object.values(state.npcs).filter((npc) => npc.id !== child.id && npc.id !== state.player.id && isAlive(npc));
  const grudges = living
    .filter((npc) => npc.nemesis || npc.grudge > 0)
    .map((npc) => ({ id: npc.id, name: `${npc.firstName} ${npc.surname}`, grudge: npc.grudge }))
    .sort((a, b) => b.grudge - a.grudge)
    .slice(0, PEOPLE_LIMIT);
  const favours = living
    .filter((npc) => npc.favour > 0)
    .map((npc) => ({ id: npc.id, name: `${npc.firstName} ${npc.surname}`, favour: npc.favour }))
    .sort((a, b) => b.favour - a.favour)
    .slice(0, PEOPLE_LIMIT);

  const record = state.legacy.find((member) => member.id === child.id);
  const handover: FamilyHandover = {
    day: state.day,
    from: `${state.player.firstName} ${state.player.surname}`,
    to: `${child.firstName} ${child.surname}`,
    generation: record?.generation ?? family.handovers.length + 1,
    wealth: money,
    keptAssets: keptAssets.currency === currency ? keptAssets : zero(currency),
    debts: debt,
    grudges,
    favours,
    reputation,
    tags,
    neighbourhood: state.player.neighbourhood,
    socialClass: state.player.socialClass,
  };
  family.reputation = reputation;
  family.tags = tags;
  family.debt = debt;
  family.handovers = [...family.handovers, handover].slice(-HANDOVER_LIMIT);
  return { money, flags: inheritedFlags, reputationTags, family };
}
