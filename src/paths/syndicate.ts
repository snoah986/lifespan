/**
 * Bankrolled organised crime. A fortune can found a syndicate or buy out an existing firm instead of grinding the
 * street: hire lieutenants, lock down supply routes, push customs heat down with bribes, wash the profit through real
 * fronts, and live with what money cannot fix — rival wars, informants and the raid that takes everything.
 *
 * It sits on top of the crime path (paths/crime.ts and crimeScale.ts): founding one switches the crime path on,
 * raises its rank and fills in the lieutenants, squads, supply route and fronts the Crime tab already shows.
 *
 * Pure. Monthly checks draw from day-seeded streams (ventures.ts); the player's own moves use the `events` stream.
 */
import { log, systemCard } from '../engine/events';
import { add, multiply, neg, zero, type Money } from '../engine/money';
import { minimumAge } from '../engine/ageRules';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import type { Card, SyndicateState } from '../engine/state';
import { week } from '../engine/depthState';
import { recordCrimeCase } from '../engine/justiceLedger';
import { ensureScale, FACTIONS, factionsOf, rivalName } from './crimeScale';
import { joinBlocker, joinPath } from './effects';
import { inPrison, paths } from './paths';
import { addInto, bribedJudgeDismisses, cashText, cooledFor, enforcement, markUsed, ventureRoll, ventureState } from './ventures';
import { byCountry } from '../world/countries';

export const SYNDICATE_GAP_DAYS = 28;

export const ROUTES: readonly { id: string; label: string; hint: string; yield: number; customs: number }[] = [
  { id: 'city', label: 'City distribution', hint: 'Every block, every night.', yield: 1, customs: 0 },
  { id: 'port', label: 'The port', hint: 'Containers with two manifests.', yield: 2.2, customs: 3 },
  { id: 'airport', label: 'Air freight', hint: 'Fast, small, closely watched.', yield: 1.6, customs: 4 },
  { id: 'border', label: 'Overland corridor', hint: 'Lorries, lay-bys and a bent driver.', yield: 1.8, customs: 2.5 },
];

const FOUND_WEEKS = 600;
const TAKEOVER_WEEKS = 2500;

const weeks = (sim: Sim, n: number): Money => multiply(week(sim), n);

export function syndicateOf(sim: Sim): SyndicateState | undefined {
  return sim.state.syndicate;
}

export interface SyndicateStart {
  id: 'found' | 'takeover';
  label: string;
  hint: string;
  cost: Money;
  tags: string[];
  reason?: string;
}

export function syndicateStarts(sim: Sim): SyndicateStart[] {
  const s = sim.state;
  const base = playerAge(sim) < minimumAge(sim, 'crimeSyndicate') ? `Over ${minimumAge(sim, 'crimeSyndicate')}s only.` : syndicateOf(sim) ? 'You already run one.' : inPrison(sim) ? 'Not from a cell.' : paths(sim).crime.active ? undefined : joinBlocker(sim, 'crime');
  const gate = (cost: Money) => base ?? (s.player.money.units < cost.units ? `Needs ${cashText(sim, cost)} of your own money.` : undefined);
  const found = weeks(sim, FOUND_WEEKS);
  const takeover = weeks(sim, TAKEOVER_WEEKS);
  return [
    { id: 'found', label: 'Bankroll a new syndicate', hint: 'Your money, a few hard people, a city route.', cost: found, tags: ['Rank: Organised', '1 lieutenant', 'City route', '+Police heat'], reason: gate(found) },
    { id: 'takeover', label: 'Buy out an established firm', hint: 'The old boss retires to Spain. His people are yours.', cost: takeover, tags: ['Rank: Cartel', '3 lieutenants', 'Port route', 'Rival war likely'], reason: gate(takeover) },
  ];
}

function hire(sim: Sim, role: string): { npcId: string; loyalty: number; role: string } {
  const npc = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, 28 + sim.rng.npc.int(0, 15)), context: 'work', bond: 'acquaintance', relationship: 20, occupation: role });
  return { npcId: npc.id, loyalty: 55 + sim.rng.events.int(0, 20), role };
}

export function startSyndicate(sim: Sim, id: SyndicateStart['id']): string {
  const start = syndicateStarts(sim).find((x) => x.id === id);
  if (!start) return 'Not on offer.';
  if (start.reason) return start.reason;
  const s = sim.state;
  if (!paths(sim).crime.active && !joinPath(sim, 'crime')) return 'The underworld will not have you.';
  // joinPath replaces the path object, so read it afterwards.
  const crime = paths(sim).crime;
  addMoney(sim, neg(start.cost));
  const takeover = id === 'takeover';
  const name = sim.rng.text.pick(byCountry(s.country, { UK: ['the Thameside Company', 'the Harrow Road Firm', 'the Estuary Syndicate'], US: ['the Hudson Combination', 'the Ferry Street Outfit', 'the Atlantic Syndicate'], DE: ['the Spree Combine', 'the Hermannstraße Ring', 'the Havel Syndicate'] }));
  const syndicate: SyndicateState = {
    name,
    founded: s.day,
    invested: start.cost,
    lieutenants: Array.from({ length: takeover ? 3 : 1 }, (_, i) => hire(sim, i === 0 ? 'underboss' : 'lieutenant')),
    routes: takeover ? { city: 60, port: 45 } : { city: 30 },
    turf: takeover ? 55 : 25,
    customsHeat: takeover ? 25 : 5,
    informants: takeover ? 1 : 0,
    pipeline: 0,
    ...(takeover ? { rivalWar: { faction: 'docks', intensity: 40, since: s.day } } : {}),
  };
  s.syndicate = syndicate;
  crime.rank = Math.max(crime.rank, takeover ? 4 : 2);
  crime.peakRank = Math.max(crime.peakRank, crime.rank);
  crime.heat = clamp(crime.heat + (takeover ? 20 : 10), 0, 100);
  const scale = ensureScale(crime);
  scale.lieutenants = Math.max(scale.lieutenants, syndicate.lieutenants.length);
  scale.squads = Math.max(scale.squads, takeover ? 4 : 1);
  if (takeover) scale.supply = { route: 'import', quality: 75 };
  log(sim, { kind: 'milestone', title: takeover ? `Bought out a firm: ${name}` : `Founded ${name}`, text: `${cashText(sim, start.cost)} of your own money into organised crime.`, significance: 5, eventId: 'syndicate_start' });
  return takeover ? `The old boss takes the money and a one-way ticket. ${name} is yours, along with its enemies.` : `A lock-up, three phones and one hard man you trust. ${name} begins.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Running it: one big order a month

export interface SyndicateMove {
  id: 'lieutenant' | 'route' | 'front' | 'customs' | 'hunt' | 'war' | 'peace';
  label: string;
  hint: string;
  cost?: Money;
  tags: string[];
  reason?: string;
}

function nextRoute(syn: SyndicateState): (typeof ROUTES)[number] | undefined {
  return ROUTES.find((r) => (syn.routes[r.id] ?? 0) < 80);
}

export function syndicateMoves(sim: Sim): SyndicateMove[] {
  const syn = syndicateOf(sim);
  if (!syn) return [];
  const busy = inPrison(sim) ? 'Not from a cell.' : cooledFor(sim, 'syndicate', SYNDICATE_GAP_DAYS) ? undefined : 'One big order a month.';
  const cash = sim.state.player.money;
  const pay = (cost: Money) => busy ?? (cash.units < cost.units ? `Needs ${cashText(sim, cost)}.` : undefined);
  const lieu = weeks(sim, 60);
  const route = nextRoute(syn);
  const routeCost = weeks(sim, 150);
  const front = weeks(sim, 300 * (syn.pipeline + 1));
  const customs = weeks(sim, 90);
  const war = weeks(sim, 120);
  return [
    { id: 'lieutenant', label: 'Hire a lieutenant', hint: 'Someone to run a borough so you never have to.', cost: lieu, tags: ['+Turf reach', 'Loyalty to keep', 'Snitch risk'], reason: pay(lieu) ?? (syn.lieutenants.length >= 6 ? 'Six is the most one boss can watch.' : undefined) },
    { id: 'route', label: route ? `Lock down: ${route.label}` : 'Every route locked', hint: route?.hint ?? 'Nothing left to take.', cost: routeCost, tags: ['++Monthly take', '+Customs heat'], reason: route ? pay(routeCost) : 'Every route is already yours.' },
    { id: 'front', label: syn.pipeline >= 3 ? 'Pipeline at full size' : 'Buy a front for the pipeline', hint: 'A car wash, a nail bar, a haulage firm. Real books, dirty money.', cost: front, tags: ['+Laundered monthly', 'Clean money in'], reason: syn.pipeline >= 3 ? 'Three fronts is as much as the books can carry.' : pay(front) },
    { id: 'customs', label: 'Pay off customs', hint: 'A handler at the port, a supervisor at the depot.', cost: customs, tags: ['--Customs heat', 'Bribery case risk'], reason: pay(customs) },
    { id: 'hunt', label: 'Find the informant', hint: 'Phones checked, stories compared, someone leaves town.', tags: ['-Informants', '+Police heat', 'May hit the wrong man'], reason: busy },
    { id: 'war', label: syn.rivalWar ? 'Escalate the war' : 'Move on a rival firm', hint: 'Take their corners. Expect them to try to take yours back.', cost: war, tags: ['++Turf', '+Police heat', 'Lieutenant at risk'], reason: pay(war) },
    { id: 'peace', label: 'Sit down with the rivals', hint: 'A restaurant, a back room, a handshake.', tags: ['Ends the war', '-Turf'], reason: busy ?? (syn.rivalWar ? undefined : 'No war to end.') },
  ];
}

export function syndicateMove(sim: Sim, id: SyndicateMove['id']): string {
  const syn = syndicateOf(sim);
  const move = syndicateMoves(sim).find((m) => m.id === id);
  if (!syn || !move) return 'Nothing to order.';
  if (move.reason) return move.reason;
  if (move.cost) addMoney(sim, neg(move.cost));
  if (move.cost) syn.invested = addInto(sim, syn.invested, move.cost);
  markUsed(sim, 'syndicate');
  const crime = paths(sim).crime;
  const rng = sim.rng.events;
  const scale = ensureScale(crime);
  switch (id) {
    case 'lieutenant':
      syn.lieutenants.push(hire(sim, 'lieutenant'));
      scale.lieutenants = Math.max(scale.lieutenants, syn.lieutenants.length);
      syn.turf = clamp(syn.turf + 5, 0, 100);
      return 'A new lieutenant, vouched for by two people you trust and one you do not.';
    case 'route': {
      const route = nextRoute(syn)!;
      syn.routes[route.id] = clamp((syn.routes[route.id] ?? 0) + 35, 0, 100);
      syn.customsHeat = clamp(syn.customsHeat + route.customs * 3, 0, 100);
      if (route.id !== 'city') scale.supply = { route: 'import', quality: Math.max(scale.supply.quality, 75) };
      return `${route.label}: ${Math.round(syn.routes[route.id]!)}% yours. The product moves; so does the customs service.`;
    }
    case 'front':
      syn.pipeline += 1;
      (crime.fronts ??= []).push({ kind: rng.pick(['car wash', 'nail bar', 'haulage firm', 'tanning salon']), bought: sim.state.day });
      return 'A front with real customers and better books. The pipeline grows.';
    case 'customs':
      syn.customsHeat = clamp(syn.customsHeat - 25, 0, 100);
      ventureState(sim).bribed.officials += 1;
      if (rng.chance(0.1 + enforcement(sim))) {
        recordCrimeCase(sim, { crimeType: 'bribery', forensicClues: ['a customs officer’s bank statements'] }).status = 'investigating';
        return 'The handler takes the money and, it turns out, notes.';
      }
      return 'A handler at the port with a new car and a short memory.';
    case 'hunt':
      crime.heat = clamp(crime.heat + 6, 0, 100);
      if (syn.informants > 0 && rng.chance(0.6)) {
        syn.informants -= 1;
        return 'The phones tell the story. Someone leaves the city and does not write.';
      }
      if (!syn.lieutenants.length) return 'A week of suspicion and nothing found. There is nobody working for you to suspect, which narrows it down to people who are not.';
      for (const l of syn.lieutenants) l.loyalty = clamp(l.loyalty - 6, 0, 100);
      return 'A week of suspicion and nothing found. Your own people are frightened of you now.';
    case 'war': {
      const faction = syn.rivalWar?.faction ?? rng.pick(factionsOf(crime, sim.state.day).length ? factionsOf(crime, sim.state.day) : FACTIONS).id;
      syn.rivalWar = { faction, intensity: clamp((syn.rivalWar?.intensity ?? 20) + 25, 0, 100), since: syn.rivalWar?.since ?? sim.state.day };
      syn.turf = clamp(syn.turf + 12, 0, 100);
      crime.heat = clamp(crime.heat + 10, 0, 100);
      scale.factions[faction] = clamp((scale.factions[faction] ?? 0) - 30, -100, 100);
      if (syn.lieutenants.length > 1 && rng.chance(0.25)) {
        const lost = syn.lieutenants.splice(rng.int(0, syn.lieutenants.length - 1), 1)[0]!;
        const npc = sim.state.npcs[lost.npcId];
        if (npc && npc.deathDay === undefined) npc.deathDay = sim.state.day;
        return `You take three of their corners. They take one of your lieutenants. The funeral is well attended.`;
      }
      return 'Three of their corners by Sunday. Their reply is coming.';
    }
    case 'peace': {
      const faction = syn.rivalWar!.faction;
      syn.rivalWar = undefined;
      syn.turf = clamp(syn.turf - 6, 0, 100);
      scale.factions[faction] = clamp((scale.factions[faction] ?? 0) + 25, -100, 100);
      return 'A long lunch, a map drawn on a napkin, a handshake that holds for now.';
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Monthly: money in, laundering, loyalty, informants, the raid

export function syndicateGross(sim: Sim, syn: SyndicateState): Money {
  const routeYield = ROUTES.reduce((sum, r) => sum + ((syn.routes[r.id] ?? 0) / 100) * r.yield, 0);
  const warDrag = syn.rivalWar ? 1 - syn.rivalWar.intensity / 250 : 1;
  return weeks(sim, (syn.turf / 100) * routeYield * 40 * (1 + syn.lieutenants.length * 0.12) * warDrag);
}

/** Chance of a raid card this month: heat and customs together, plus every informant inside. 0 while one is fresh. */
export function syndicateRaidRisk(sim: Sim): number {
  const syn = syndicateOf(sim);
  if (!syn || !cooledFor(sim, 'syndicate_raid', 240)) return 0;
  const crime = paths(sim).crime;
  return (crime.heat >= 80 && syn.customsHeat >= 60 ? 0.25 : 0) + syn.informants * 0.04;
}

export function tickSyndicate(sim: Sim): Card | undefined {
  const syn = syndicateOf(sim);
  if (!syn) return undefined;
  const crime = paths(sim).crime;
  const rng = ventureRoll(sim, 'syndicate');
  const enf = enforcement(sim);
  if (inPrison(sim)) {
    syn.turf = clamp(syn.turf - 3, 0, 100);
    return undefined;
  }
  const gross = syndicateGross(sim, syn);
  syn.lastGross = gross;
  // Laundering: each front washes a slice at a fee; the rest goes in the stash.
  const washShare = Math.min(0.75, syn.pipeline * 0.25);
  const washed = multiply(gross, washShare * 0.85);
  addMoney(sim, washed);
  crime.stash = addInto(sim, crime.stash ?? zero(gross.currency), multiply(gross, 1 - washShare));
  // Heat: routes draw customs; enforcement bills make everything hotter.
  const routeHeat = ROUTES.reduce((sum, r) => sum + ((syn.routes[r.id] ?? 0) / 100) * r.customs, 0);
  syn.customsHeat = clamp(syn.customsHeat + routeHeat * (1 + enf) - 1.5 - Math.min(3, (sim.state.ventures?.bribed.officials ?? 0) * 0.5), 0, 100);
  crime.heat = clamp(crime.heat + syn.turf / 100 + enf * 3, 0, 100);
  // Loyalty: a war or a frightened month wears it down; the money props it up.
  for (const l of syn.lieutenants) l.loyalty = clamp(l.loyalty + (syn.rivalWar ? -1.5 : 0.3) + (rng.next() - 0.5) * 2, 0, 100);
  const shaky = syn.lieutenants.filter((l) => l.loyalty < 35).length;
  if (rng.chance(0.02 + shaky * 0.04 + enf / 5)) syn.informants += 1;
  if (syn.rivalWar) {
    syn.rivalWar.intensity = clamp(syn.rivalWar.intensity - 2, 0, 100);
    syn.turf = clamp(syn.turf + (rng.chance(0.5) ? 1 : -2), 0, 100);
    if (syn.rivalWar.intensity <= 0) syn.rivalWar = undefined;
  }
  // Informants feed a case; heat plus customs plus informants bring the raid.
  if (syn.informants > 0 && !(sim.state.justiceLedger ?? []).some((c) => c.crimeType === 'trafficking' && c.perpetratorIds.includes(sim.state.player.id) && ['unsolved', 'investigating', 'charged'].includes(c.status))) {
    recordCrimeCase(sim, { crimeType: 'trafficking', forensicClues: ['an informant’s statements'], stolenAmount: gross.units }).status = 'investigating';
  }
  if (!rng.chance(syndicateRaidRisk(sim))) return undefined;
  markUsed(sim, 'syndicate_raid');
  return systemCard(sim, 'syndicate_raid', {
    title: 'Dawn raids',
    body: `Forty addresses at once. Customs heat ${Math.round(syn.customsHeat)}, ${syn.informants} informant${syn.informants === 1 ? '' : 's'} inside. Your lawyer is already calling.`,
    interrupt: 'danger',
    category: 'crime',
    significance: 4,
    choices: [
      { id: 'sacrifice', label: 'Give them a lieutenant', hint: 'Someone takes the weight. Everyone sees you do it.', tags: ['-1 lieutenant', '-Loyalty', 'You walk'] },
      { id: 'seize_hit', label: 'Let the assets go', hint: 'Lose the stash and the routes; keep the people.', tags: ['-Stash', '-Routes', 'Heat cools'] },
      { id: 'fight_it', label: 'Fight it in court', hint: 'The best lawyers money can buy, and a bought judge if you have one.', tags: ['-Cash', 'Charge risk'] },
    ],
  });
}

export function resolveSyndicateCard(sim: Sim, card: Card, choiceId: string): string {
  const syn = syndicateOf(sim);
  if (card.eventId !== 'syndicate_raid' || !syn) return '';
  const crime = paths(sim).crime;
  const rng = sim.rng.events;
  if (choiceId === 'sacrifice' && syn.lieutenants.length) {
    syn.lieutenants.shift();
    for (const l of syn.lieutenants) l.loyalty = clamp(l.loyalty - 12, 0, 100);
    crime.heat = clamp(crime.heat - 20, 0, 100);
    syn.informants = Math.max(0, syn.informants - 1);
    return 'Your underboss takes twelve years and your name stays out of it. The others will remember what you did.';
  }
  if (choiceId === 'seize_hit') {
    const lost = crime.stash ?? zero(sim.state.player.money.currency);
    crime.stash = zero(lost.currency);
    for (const r of Object.keys(syn.routes)) syn.routes[r] = Math.max(0, (syn.routes[r] ?? 0) - 30);
    syn.customsHeat = clamp(syn.customsHeat - 30, 0, 100);
    crime.heat = clamp(crime.heat - 25, 0, 100);
    log(sim, { kind: 'event', title: 'Assets seized', text: `${cashText(sim, lost)} in cash and goods seized in raids.`, significance: 4, eventId: 'syndicate_seized' });
    return `${cashText(sim, lost)} in cash, cars and containers, on a table for the photographers.`;
  }
  const fees = weeks(sim, 80);
  addMoney(sim, neg(sim.state.player.money.units >= fees.units ? fees : sim.state.player.money));
  const judge = bribedJudgeDismisses(sim);
  if (judge || rng.chance(0.5)) {
    crime.heat = clamp(crime.heat - 10, 0, 100);
    return judge ? 'The judge finds the warrants defective. Everyone walks, and everyone knows why.' : 'Procedural errors, a disclosure failure, a collapsed trial.';
  }
  const c = recordCrimeCase(sim, { crimeType: 'conspiracy_to_supply', forensicClues: ['wiretaps', 'seized ledgers'], stolenAmount: (syn.lastGross ?? zero(sim.state.player.money.currency)).units });
  c.status = 'charged';
  return 'The wiretaps are good and the ledgers are better. You are charged.';
}

/** Summary for the Crime tab. */
export function syndicateView(sim: Sim) {
  const syn = syndicateOf(sim);
  if (!syn) return undefined;
  return {
    name: syn.name,
    turf: Math.round(syn.turf),
    customsHeat: Math.round(syn.customsHeat),
    informants: syn.informants,
    pipeline: syn.pipeline,
    lieutenants: syn.lieutenants.map((l) => ({ name: `${sim.state.npcs[l.npcId]?.firstName ?? 'Someone'} ${sim.state.npcs[l.npcId]?.surname ?? ''}`.trim(), role: l.role, loyalty: Math.round(l.loyalty) })),
    routes: ROUTES.map((r) => ({ id: r.id, label: r.label, control: Math.round(syn.routes[r.id] ?? 0) })),
    war: syn.rivalWar ? { name: rivalName(paths(sim).crime, syn.rivalWar.faction), intensity: Math.round(syn.rivalWar.intensity) } : undefined,
    monthly: cashText(sim, syndicateGross(sim, syn)),
    invested: cashText(sim, syn.invested),
    washShare: Math.round(Math.min(0.75, syn.pipeline * 0.25) * 100),
  };
}
