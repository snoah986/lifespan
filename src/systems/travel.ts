/**
 * Travel and relocation. London and the US metros are the two simulated cities; Dubai, Marbella and a non-extradition
 * bolt-hole are bases rather than new maps: they change tax, legal exposure, who can reach you, and what a warrant is
 * worth. Border checks are blunt: a serious record closes some doors and opens others.
 */
import { log } from '../engine/events';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { multiply, neg, type Money } from '../engine/money';
import { paths } from '../paths/paths';
import type { HubId, TravelState } from '../engine/state';
import { cityOfHub, cityProfile, homeHubOf } from '../world/countries';

export interface HubDef {
  id: HubId;
  label: string;
  hint: string;
  taxBp: number;
  extradition: 'full' | 'limited' | 'none';
  minWeeks: number;
  felonyVisa: boolean;
  note: string;
}

export const HUBS: Record<HubId, HubDef> = {
  london: {
    id: 'london',
    label: 'London',
    hint: 'Home. The tax office, the police and a press that knows your address.',
    taxBp: 4000,
    extradition: 'full',
    minWeeks: 0,
    felonyVisa: false,
    note: 'UK law. Warrants travel easily, the press knows the address, and the tax is heavy.',
  },
  new_york: {
    id: 'new_york',
    label: 'New York / US metros',
    hint: 'Bigger rooms, bigger lawyers, federal attention.',
    taxBp: 3700,
    extradition: 'full',
    minWeeks: 10,
    felonyVisa: true,
    note: 'US law. A felony record needs a waiver that is rarely granted.',
  },
  berlin: {
    id: 'berlin',
    label: 'Berlin',
    hint: 'Cheap rooms for most of the century, a federal capital from 1999, and paperwork for everything.',
    // Top marginal income tax rate 42% (45% for very high incomes): en.wikipedia "Taxation in Germany".
    taxBp: 4200,
    extradition: 'full',
    minWeeks: 8,
    felonyVisa: false,
    note: 'German law. Registration at a fixed address is compulsory, and the Finanzamt finds it.',
  },
  dubai: {
    id: 'dubai',
    label: 'Dubai',
    hint: 'No income tax, gold visas, and a skyline full of people who left somewhere quickly.',
    taxBp: 0,
    extradition: 'limited',
    minWeeks: 60,
    felonyVisa: true,
    note: 'Tax-free luxury. Extradition is possible but slow and political.',
  },
  marbella: {
    id: 'marbella',
    label: 'Marbella',
    hint: 'Expat sun, a marina of familiar faces, and paperwork that can be arranged.',
    taxBp: 2400,
    extradition: 'limited',
    minWeeks: 25,
    felonyVisa: false,
    note: 'Spanish law. An underworld haven with a working extradition treaty.',
  },
  safe_haven: {
    id: 'safe_haven',
    label: 'Non-extradition bolt-hole',
    hint: 'A small country with a large fee, no treaty and very little to do.',
    taxBp: 0,
    extradition: 'none',
    minWeeks: 120,
    felonyVisa: false,
    note: 'No extradition. The crew runs remotely and the phone calls are watched by someone else.',
  },
};

const awe = (sim: Sim): Money => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);

export function travelState(sim: Sim): TravelState {
  return (sim.state.travel ??= { hub: homeHubOf(sim.state.country), since: sim.state.day, moves: 0, exile: false });
}

export function hubOf(sim: Sim): HubDef {
  return HUBS[travelState(sim).hub];
}

export function cashWeeks(sim: Sim): number {
  const weekly = awe(sim);
  return weekly.units <= 0n ? 0 : Number(sim.state.player.money.units) / Number(weekly.units);
}

/** What stops this move, or undefined if the move is possible. */
export function relocationBlocker(sim: Sim, hub: HubId): string | undefined {
  const s = sim.state;
  const current = travelState(sim);
  if (hub === current.hub) return 'You already live there.';
  const city = cityOfHub(hub);
  if (city && !cityProfile(city).playable) return `${HUBS[hub].label} is not open in this version yet.`;
  if (playerAge(sim) < 18) return 'You cannot relocate as a minor.';
  const target = HUBS[hub];
  if (cashWeeks(sim) < target.minWeeks) return `${target.label} needs about ${target.minWeeks} weeks of average pay behind the move.`;
  const crime = s.player.paths.crime;
  const seriousRecord = s.player.flags.includes('criminal_record') || (crime.convictions ?? 0) > 0 || s.player.flags.includes('rico_target');
  if (target.felonyVisa && seriousRecord && !s.player.flags.includes('golden_visa')) {
    return `${target.label} will not issue a visa over that record without a waiver. Buy a golden visa or pick a softer landing.`;
  }
  if (hub === 'safe_haven' && crime.heat < 25 && !seriousRecord) return 'A bolt-hole only makes sense when somebody is actually looking for you.';
  const cost = multiply(awe(sim), 10);
  if (s.player.money.units < cost.units) return 'The move itself costs ten weeks of average pay: flights, deposits, the people who arrange things.';
  return undefined;
}

export function moveCost(sim: Sim): Money {
  return multiply(awe(sim), 10);
}

export function relocate(sim: Sim, hub: HubId): string {
  const blocker = relocationBlocker(sim, hub);
  if (blocker) return blocker;
  const s = sim.state;
  const target = HUBS[hub];
  const travel = travelState(sim);
  const wasExile = travel.exile;
  const cost = moveCost(sim);
  addMoney(sim, neg(cost));
  travel.hub = hub;
  travel.since = s.day;
  travel.moves += 1;
  travel.exile = hub === 'safe_haven' || (wasExile && cityOfHub(hub) === undefined);
  travel.denied = undefined;
  if (hub === 'dubai') s.player.flags.push('dubai_base');
  if (hub === 'marbella') s.player.flags.push('marbella_base');
  if (hub === 'safe_haven') s.player.flags.push('in_exile');
  const crime = s.player.paths.crime;
  if (target.taxBp === 0) crime.heat = clamp(crime.heat - 12, 0, 100);
  if (target.extradition === 'none') crime.heat = clamp(crime.heat - 10, 0, 100);
  log(sim, { kind: 'milestone', title: `Moved: ${target.label}`, text: `${target.note} The flight lands, the keys change hands and the address on the file changes with them.`, significance: 4, eventId: `relocate_${hub}` });
  return `You are based in ${target.label}. ${target.note} Tax break: ${((HUBS.london.taxBp - target.taxBp) / 100).toFixed(0)}% against London.`;
}

/** Flee a warrant: a bolt-hole move that cannot be blocked by a felony record. */
export function fleeAbroad(sim: Sim, hub: 'dubai' | 'marbella' | 'safe_haven'): string {
  const s = sim.state;
  const target = HUBS[hub];
  const cost = multiply(awe(sim), hub === 'safe_haven' ? 30 : 12);
  if (s.player.money.units < cost.units) return 'Fleeing costs money: tickets, a place to land and people who do not ask questions.';
  addMoney(sim, neg(cost));
  const travel = travelState(sim);
  travel.hub = hub;
  travel.since = s.day;
  travel.moves += 1;
  travel.exile = true;
  travel.denied = undefined;
  s.player.flags.push('in_exile');
  s.player.paths.crime.heat = clamp(s.player.paths.crime.heat - 25, 0, 100);
  log(sim, { kind: 'milestone', title: `Fled to ${target.label}`, text: 'The warrant still exists. It just cannot reach the balcony.', significance: 5, eventId: 'fled_abroad' });
  return `You leave on a one-way ticket and a different name at the desk. ${target.note}`;
}

export function returnHome(sim: Sim): string {
  const travel = travelState(sim);
  if (!travel.exile) return 'You are not in exile.';
  const s = sim.state;
  const crime = s.player.paths.crime;
  if (crime.heat > 60 || s.player.flags.includes('rico_target')) return 'Your lawyer says the airport is a trap. Stay put until the heat drops.';
  travel.exile = false;
  travel.hub = homeHubOf(s.country);
  travel.since = s.day;
  s.player.flags = s.player.flags.filter((flag) => flag !== 'in_exile');
  return 'You fly home. Nobody meets you at the airport, which is its own kind of answer.';
}

/** Tax rate to show and use in the UI. Offshore bases are zero-rated. */
export function taxRateBp(sim: Sim): number {
  return hubOf(sim).taxBp;
}

/** Tax relief relative to London, so a move changes the weekly cost without rebalancing the home economy. */
export function hubTaxReliefBp(sim: Sim): number {
  return taxRateBp(sim) - HUBS.london.taxBp;
}

/** Positive = how much less tax this base takes than London. Plain copy for the UI. */
export function taxBreakBp(sim: Sim): number {
  return HUBS.london.taxBp - taxRateBp(sim);
}

export function jurisdictionNote(sim: Sim): string {
  const hub = hubOf(sim);
  const crime = paths(sim).crime;
  if (hub.extradition === 'none') return `No extradition treaty. Police heat decays faster, but warrants never expire.`;
  if (hub.extradition === 'limited') return `Limited extradition. ${crime.heat > 50 ? 'A red notice would make travel risky.' : 'Nobody is looking for you yet.'}`;
  return `Full extradition. ${(crime.convictions ?? 0) > 0 ? 'Your record follows you through every border.' : 'A clean record keeps the borders simple.'}`;
}

export function hubList(): HubDef[] {
  return Object.values(HUBS).filter((h) => {
    const city = cityOfHub(h.id);
    return !city || cityProfile(city).playable;
  });
}

export const travelMath = { multiply, neg };
