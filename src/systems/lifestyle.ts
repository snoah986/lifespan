/**
 * Lifestyle, status and the upper-echelon party circuit. Money buys things that raise clout; clout opens doors; the
 * doors lead to rooms where power, fame and organised crime are introduced to each other. Hosting your own party is a
 * balance sheet of networking and kompromat against leaks, raids, lawsuits and RICO.
 */
import { feedHabit } from './vices';
import { log } from '../engine/events';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import { add, formatMoney, multiply, neg, sub, zero, type Money } from '../engine/money';
import { paths } from '../paths/paths';
import { yearOfDay } from '../engine/calendar';
import { depthState } from '../engine/depthState';
import type { HubId, LifestyleState, PartyRecord, StashMethod } from '../engine/state';

const awe = (sim: Sim): Money => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);
const cash = (sim: Sim, value: Money): string => formatMoney(value, { date: sim.state.day });

export interface StatusItem {
  id: string;
  label: string;
  hint: string;
  weeks: number;
  tier: number;
  /** Weeks of average pay a year to keep it: crew, moorings, wages, fuel. */
  yearly?: number;
  clout: number;
  attractiveness?: number;
  fame?: number;
  safety?: number;
}

export const STATUS_ITEMS: StatusItem[] = [
  { id: 'watch', label: 'A custom watch', hint: 'Small, heavy, and recognised by exactly the right people.', weeks: 9, tier: 1, clout: 4, attractiveness: 1 },
  { id: 'security', label: 'A security detail', hint: 'Two quiet men and a car that is always outside. Nobody asks their names.', weeks: 14, tier: 1, yearly: 70, clout: 5, safety: 8 },
  { id: 'supercar', label: 'A supercar', hint: 'Loud in a way that opens doors and closes others.', weeks: 32, tier: 2, clout: 10, attractiveness: 2, fame: 1 },
  { id: 'penthouse', label: 'A penthouse', hint: 'The address does more for the guest list than the view does.', weeks: 130, tier: 3, clout: 20, attractiveness: 1 },
  { id: 'jet', label: 'A private jet', hint: 'Aircraft tail numbers are a social language. This is your accent.', weeks: 260, tier: 4, yearly: 80, clout: 32, fame: 2 },
  { id: 'yacht', label: 'A yacht', hint: 'The afterparty venue that cannot be raided without a coastguard.', weeks: 320, tier: 4, yearly: 55, clout: 40, fame: 3 },
];

/** What the shop still sells. Cars are in the garage and homes on the Home page; old saves keep what they bought. */
export const FOR_SALE = STATUS_ITEMS.filter((i) => i.id !== 'supercar' && i.id !== 'penthouse');

/** Keeping it all, for one week. */
export function statusUpkeep(sim: Sim): Money {
  const weeks = STATUS_ITEMS.reduce((n, i) => n + (hasStatus(sim, i.id) ? i.yearly ?? 0 : 0), 0);
  return multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), weeks / 52);
}

/** Sell it, or let the men go. Half of what it costs today, and it stops costing you. */
export function sellStatus(sim: Sim, id: string): string {
  const item = STATUS_ITEMS.find((entry) => entry.id === id);
  if (!item || !hasStatus(sim, id)) return 'You do not have one.';
  const state = lifestyleState(sim);
  state.items = state.items.filter((x) => x !== id);
  state.clout = clamp(state.clout - item.clout, 0, 100);
  if (id === 'security') return 'You shake their hands. The car is gone by the evening.';
  const back = multiply(awe(sim), item.weeks / 2);
  addMoney(sim, back);
  return `Sold for ${cash(sim, back)}. The buyer does not haggle, which tells you something.`;
}

export function lifestyleState(sim: Sim): LifestyleState {
  if (!sim.state.lifestyle) {
    const currency = sim.state.player.money.currency;
    sim.state.lifestyle = { items: [], stash: { buried: zero(currency), crypto: zero(currency), offshore: zero(currency) }, blackmail: 0, clout: 0, parties: [] };
  }
  return sim.state.lifestyle;
}

export function hasStatus(sim: Sim, id: string): boolean {
  return sim.state.lifestyle?.items.includes(id) ?? false;
}

/** All hidden cash, for the lifestyle header. */
export function stashTotal(sim: Sim): Money {
  const stash = sim.state.lifestyle?.stash;
  if (!stash) return zero(sim.state.player.money.currency);
  return Object.values(stash).reduce((sum, value) => add(sum, value), zero(sim.state.player.money.currency));
}

export function buyStatus(sim: Sim, id: string): string {
  const item = STATUS_ITEMS.find((entry) => entry.id === id);
  if (!item) return 'That is not in the catalogue.';
  const state = lifestyleState(sim);
  if (state.items.includes(id)) return 'You already have one.';
  const cost = multiply(awe(sim), item.weeks);
  if (sim.state.player.money.units < cost.units) return `${item.label} costs ${item.weeks} weeks of average pay. Not this week.`;
  addMoney(sim, neg(cost));
  state.items.push(id);
  state.clout = clamp(state.clout + item.clout, 0, 100);
  const attributes = sim.state.player.attributes;
  if (item.attractiveness) attributes.appearance = clamp(attributes.appearance + item.attractiveness, 1, 20);
  if (item.fame && sim.state.player.paths.fame.active) {
    sim.state.player.paths.fame.reputation = clamp((sim.state.player.paths.fame.reputation ?? 50) + item.fame, 0, 100);
  }
  if (item.fame) sim.state.player.flags.push('flashy_assets');
  log(sim, { kind: 'milestone', title: `Bought: ${item.label}`, text: `${item.label} joins the estate. It is not an investment; it is a sentence in a language other people read.`, significance: 2, eventId: `status_${id}` });
  return `${item.label} is yours. People will notice.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Stash and wash

const STASH_SECRECY: Record<StashMethod, number> = { buried: 0.55, crypto: 0.75, offshore: 0.92 };

export function stashLabel(method: StashMethod): string {
  return method === 'buried' ? 'Buried cash' : method === 'crypto' ? 'Cold wallet' : 'Offshore account';
}

export const STASH_HINTS: Record<StashMethod, string> = {
  buried: 'Easiest to reach, easiest to find. A police search can take most of it.',
  crypto: 'A cold wallet and a seed phrase. Hard to trace, easy to lose.',
  offshore: 'A Dubai or Swiss account. The hardest to touch, and the paperwork stays off-screen.',
};

/** Move clean money out of sight. Hidden money is not counted in the estate until it is brought back. */
export function hideCash(sim: Sim, method: StashMethod, amount: Money): string {
  const state = lifestyleState(sim);
  if (amount.units <= 0n) return 'Nothing to move.';
  if (sim.state.player.money.units < amount.units) return 'You do not have that much clean money.';
  addMoney(sim, neg(amount));
  state.stash[method] = add(state.stash[method], amount);
  log(sim, { kind: 'system', title: `Cash moved: ${stashLabel(method)}`, text: `${cash(sim, amount)} goes off the books.`, significance: 2, eventId: `stash_${method}` });
  return `${stashLabel(method)} now holds ${cash(sim, state.stash[method])}. It is out of the bank and out of the estate.`;
}

/** Bring hidden money back into the open. */
export function recoverCash(sim: Sim, method: StashMethod): string {
  const state = lifestyleState(sim);
  const amount = state.stash[method];
  if (amount.units <= 0n) return 'There is nothing there.';
  state.stash[method] = zero(amount.currency);
  addMoney(sim, amount);
  return `${cash(sim, amount)} comes back into the account.`;
}

export type WashMethod = 'front' | 'property' | 'crypto';

/** How dirty money gets clean: each route has a fee, a speed and a trail. Scrutiny builds with volume. */
export const WASH_METHODS: Record<WashMethod, { label: string; hint: string; fee: number; scrutinyPerWeek: number; tags: string[] }> = {
  front: { label: 'Through a front business', hint: 'Takings that were never taken. Slow and believable.', fee: 0.1, scrutinyPerWeek: 0.25, tags: ['10% fee', 'Safest trail', '+Scrutiny'] },
  property: { label: 'Through a let property', hint: 'Rent from tenants who do not quite exist.', fee: 0.12, scrutinyPerWeek: 0.35, tags: ['12% fee', '+Scrutiny'] },
  crypto: { label: 'Through a crypto mixer', hint: 'Fast, deniable, and occasionally on the news.', fee: 0.2, scrutinyPerWeek: 0.12, tags: ['20% fee', 'Fast', 'Leak risk', '+Police heat'] },
};

/** Why a washing route is closed, or undefined. */
export function washBlocker(sim: Sim, method: WashMethod): string | undefined {
  const s = sim.state;
  if (method === 'front') {
    const front = (s.business?.companies ?? []).some((company) => company.status !== 'exited' && company.playerManaged) || (paths(sim).crime.fronts?.length ?? 0) > 0;
    return front ? undefined : 'Needs a business or a front.';
  }
  if (method === 'property') return (s.property?.owned.length ?? 0) > 0 ? undefined : 'Needs a let property.';
  return yearOfDay(s.day) >= 2013 ? undefined : 'Not invented yet.';
}

export function scrutinyOf(sim: Sim): number {
  return Math.round(sim.state.lifestyle?.scrutiny ?? 0);
}

/**
 * Turn dirty money clean. Dirty money comes out of the crime stash first; otherwise the cash on hand is pushed
 * through the books (a clean explanation for money with a messy past). The fee depends on the route; every route
 * adds scrutiny, and the mixer can leak.
 */
export function washCash(sim: Sim, amount: Money, method?: WashMethod): string {
  const s = sim.state;
  if (amount.units <= 0n) return 'Nothing to wash.';
  const route = method ?? (['front', 'property', 'crypto'] as const).find((m) => !washBlocker(sim, m));
  if (!route) return 'You need a business or a let property to wash money through.';
  const blocked = washBlocker(sim, route);
  if (blocked) return blocked;
  const crime = paths(sim).crime;
  const fromStash = (crime.stash?.units ?? 0n) >= amount.units;
  if (!fromStash && s.player.money.units < amount.units) return 'You do not have that much cash to wash.';
  const def = WASH_METHODS[route];
  const fee = multiply(amount, def.fee);
  if (fromStash) {
    crime.stash = sub(crime.stash!, amount);
    addMoney(sim, sub(amount, fee));
  } else addMoney(sim, neg(fee));
  if (!s.player.flags.includes('washed_cash')) s.player.flags.push('washed_cash');
  const state = lifestyleState(sim);
  const weeks = awe(sim).units <= 0n ? 0 : Number(amount.units) / Number(awe(sim).units);
  state.scrutiny = clamp((state.scrutiny ?? 0) + Math.min(40, weeks * def.scrutinyPerWeek), 0, 100);
  let leak = '';
  if (route === 'crypto' && sim.rng.events.chance(0.25)) {
    crime.heat = clamp(crime.heat + 12, 0, 100);
    leak = ' A wallet you used turns up in a court filing; the police take an interest.';
  } else if (crime.active) crime.heat = clamp(crime.heat + 3, 0, 100);
  log(sim, { kind: 'system', title: 'Money washed', text: `${cash(sim, amount)} ${def.label.toLowerCase()}, minus ${cash(sim, fee)}.`, significance: 2, eventId: 'wash_cash' });
  return `The books absorb it. You lose ${cash(sim, fee)} to the fee and gain a clean explanation.${leak}`;
}

/** Monthly check: a high-heat life can lose part of a stash to a freeze or a search. */
export function auditStash(sim: Sim): void {
  const state = sim.state.lifestyle;
  if (!state) return;
  if (state.lastAuditDay !== undefined && sim.state.day - state.lastAuditDay < 28) return;
  state.lastAuditDay = sim.state.day;
  if (state.scrutiny) state.scrutiny = Math.max(0, state.scrutiny - 4);
  const crime = paths(sim).crime;
  const risk = clamp((crime.heat / 220) + (state.items.includes('yacht') ? -0.05 : 0), 0.02, 0.4);
  if (!sim.rng.events.chance(risk)) return;
  const method = (['buried', 'crypto', 'offshore'] as const).find((key) => state.stash[key].units > 0n);
  if (!method) return;
  const pot = state.stash[method];
  const seized = multiply(pot, 1 - STASH_SECRECY[method]);
  state.stash[method] = sub(pot, seized);
  log(sim, { kind: 'system', title: 'A stash is found', text: `A search turns up ${cash(sim, seized)} of the ${stashLabel(method).toLowerCase()}. The rest stays hidden.`, significance: 3, eventId: 'stash_seized' });
}

export function spendBlackmail(sim: Sim): string {
  const state = lifestyleState(sim);
  if (state.blackmail < 30) return 'You do not know enough yet to frighten anybody.';
  state.blackmail -= 30;
  const crime = paths(sim).crime;
  crime.heat = clamp(crime.heat - 22, 0, 100);
  addMoney(sim, multiply(awe(sim), 4));
  log(sim, { kind: 'system', title: 'A favour called in', text: 'A photograph, a name and a quiet conversation. A problem stops being a problem.', significance: 3, eventId: 'blackmail_spent' });
  return 'A problem goes away, and an envelope arrives.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Parties

export type GuestTier = 'mixed' | 'power' | 'underworld';
export type PartySecurity = 'nda' | 'phones' | 'none';
export type PartyVibe = 'networking' | 'wild' | 'charity';

export const PARTY_GUEST_LABELS: Record<GuestTier, string> = { mixed: 'Mixed room', power: 'Power and money', underworld: 'People with no business cards' };
export const PARTY_SECURITY_LABELS: Record<PartySecurity, string> = { nda: 'NDAs at the door', phones: 'Phones in a bowl', none: 'No checks' };
export const PARTY_VIBE_LABELS: Record<PartyVibe, string> = { networking: 'Networking', wild: 'Wild', charity: 'Charity gala' };
export const PARTY_OUTCOME_LABELS: Record<PartyRecord['outcome'], string> = {
  clean: 'No fallout',
  leak: 'Tape leaked',
  raid: 'Police raid',
  arrest: 'Arrested',
  lawsuit: 'Lawsuit',
  rico: 'Organised-crime file',
};

export interface PartyConfig {
  guestTier: GuestTier;
  security: PartySecurity;
  vibe: PartyVibe;
  wildness: 1 | 2 | 3;
}

export const PARTY_DEFAULTS: PartyConfig = { guestTier: 'mixed', security: 'nda', vibe: 'networking', wildness: 1 };

/** 0 = nobody, 4 = the room everyone wants into. */
export function partyTier(sim: Sim): number {
  const s = sim.state;
  const weeks = awe(sim).units <= 0n ? 0 : Number(s.player.money.units) / Number(awe(sim).units);
  const fameRank = s.player.paths.fame.active ? s.player.paths.fame.rank : 0;
  const crimeRank = s.player.paths.crime.active ? s.player.paths.crime.rank : 0;
  const office = s.player.office ? 1 : 0;
  const clout = lifestyleState(sim).clout / 40;
  const score = Math.max(weeks / 45, fameRank, crimeRank, clout) + office * 0.5;
  if (score >= 4) return 4;
  if (score >= 2.6) return 3;
  if (score >= 1.5) return 2;
  if (score >= 0.6) return 1;
  return 0;
}

export function partyAccess(sim: Sim): string {
  const tier = partyTier(sim);
  if (tier === 0) return 'The guest lists are closed to you. Money, fame, office or a serious criminal reputation opens them.';
  if (tier < 3) return 'You are on the list for other people’s parties. Hosting your own needs more weight.';
  return 'You are the sort of person whose invitations get framed. You can host.';
}

export function partyRisk(sim: Sim, config: PartyConfig): number {
  const security = config.security === 'none' ? 0.18 : config.security === 'phones' ? 0.04 : 0.1;
  const guest = config.guestTier === 'underworld' ? 0.14 : config.guestTier === 'power' ? 0.07 : 0.02;
  const ownedSafety = hasStatus(sim, 'security') ? 0.05 : 0;
  return clamp(0.02 + config.wildness * 0.07 + security + guest - ownedSafety, 0.01, 0.75);
}

function invite(sim: Sim, occupation: string): string | undefined {
  const npc = createNpc(sim, sim.rng.npc, {
    birthDay: birthDayForAge(sim, sim.rng.npc, sim.rng.npc.int(28, 62)),
    context: 'other',
    bond: 'acquaintance',
    relationship: 25 + sim.rng.npc.int(0, 20),
    occupation,
  });
  return npc.id;
}

export function attendParty(sim: Sim): string {
  const s = sim.state;
  if (playerAge(sim) < 21) return 'Not yet. These rooms have a door policy older than you.';
  const tier = partyTier(sim);
  if (tier < 1) return partyAccess(sim);
  const state = lifestyleState(sim);
  if (state.lastPartyDay !== undefined && s.day - state.lastPartyDay < 30) return 'You were out last month. The circuit notices desperation.';
  const cost = multiply(awe(sim), 4);
  if (s.player.money.units < cost.units) return 'The outfit, the gift and the car cost four weeks of average pay. You do not have it.';
  addMoney(sim, neg(cost));
  state.lastPartyDay = s.day;
  const guests = 20 + tier * 20;
  const guestOccupations = tier >= 3 ? ['a cabinet minister', 'a hedge fund partner', 'a stadium singer', 'a shipping family'] : ['a fund manager', 'a club owner', 'a television producer', 'a property developer'];
  const contact = invite(sim, guestOccupations[sim.rng.npc.int(0, guestOccupations.length - 1)]!);
  if (contact) depthState(sim).pendingGuest = { npcId: contact, kind: 'attended', tier: tier >= 3 ? 'power' : 'mixed' };
  state.clout = clamp(state.clout + 8 + tier * 4, 0, 100);
  state.blackmail = clamp(state.blackmail + 5 + tier * 3, 0, 100);
  s.player.happiness = clamp(s.player.happiness + 4, 0, 100);
  feedHabit(sim, 'drink', 5);
  const risk = 0.03 + (tier >= 3 ? 0.08 : 0.02);
  const record: PartyRecord = { day: s.day, kind: 'attended', headline: 'An afterparty', guests, wildness: 1, outcome: 'clean' };
  if (sim.rng.events.chance(risk)) {
    record.outcome = 'leak';
    s.player.flags.push('leaked_tape');
    if (s.player.paths.fame.active) s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 6, 0, 100);
    state.blackmail = clamp(state.blackmail - 5, 0, 100);
  }
  state.parties.push(record);
  log(sim, { kind: 'milestone', title: record.outcome === 'clean' ? 'Inside the room' : 'A photograph gets out', text: record.outcome === 'clean' ? `${guests} people, none of whom are photographed arriving. You leave with names and favours.` : 'A phone camera catches more than the room agreed. The photograph is everywhere by morning.', significance: 3, eventId: 'party_attend' });
  return record.outcome === 'clean'
    ? `You spend the night in a room where a minister, a striker and a man nobody introduces are laughing together. People remember you were there.`
    : 'It is a good night until a phone comes out. The photograph is online before the cars arrive.';
}

export function partyCost(sim: Sim, config: PartyConfig): Money {
  const guest = config.guestTier === 'power' ? 12 : config.guestTier === 'underworld' ? 6 : 0;
  const security = config.security === 'nda' ? 5 : config.security === 'phones' ? 3 : 0;
  return multiply(awe(sim), 8 + config.wildness * 8 + guest + security);
}

export function hostParty(sim: Sim, config: PartyConfig): string {
  const s = sim.state;
  if (playerAge(sim) < 21) return 'You are not old enough to host this room.';
  const tier = partyTier(sim);
  if (tier < 3) return `Hosting this needs more weight than you have. ${partyAccess(sim)}`;
  const state = lifestyleState(sim);
  const cost = partyCost(sim, config);
  if (s.player.money.units < cost.units) return `The party costs ${cash(sim, cost)}. You cannot cover the staff alone.`;
  addMoney(sim, neg(cost));
  state.lastPartyDay = s.day;
  const guestCount = 20 + config.wildness * 25 + (config.guestTier === 'power' ? 30 : config.guestTier === 'underworld' ? 10 : 0);
  const guestOccupation = config.guestTier === 'power' ? 'a minister' : config.guestTier === 'underworld' ? 'a man with no company' : 'a face from the screen';
  const keyGuest = invite(sim, guestOccupation);
  invite(sim, config.guestTier === 'underworld' ? 'a nightclub owner' : 'a private banker');
  if (keyGuest) depthState(sim).pendingGuest = { npcId: keyGuest, kind: 'hosted', tier: config.guestTier };
  const gain = 10 + config.wildness * 6 + (config.guestTier === 'power' ? 10 : config.guestTier === 'underworld' ? 6 : 2) + (config.vibe === 'charity' ? 4 : 0);
  state.clout = clamp(state.clout + gain, 0, 100);
  state.blackmail = clamp(state.blackmail + (config.security === 'none' ? 4 : 10) + config.wildness * 4 + (config.guestTier === 'power' ? 6 : 0), 0, 100);
  s.player.happiness = clamp(s.player.happiness + 6, 0, 100);
  s.player.stress = clamp(s.player.stress - 8, 0, 100);
  feedHabit(sim, config.wildness >= 3 ? 'pills' : 'drink', 3 + config.wildness * 3);
  const risk = partyRisk(sim, config);
  const record: PartyRecord = { day: s.day, kind: 'hosted', headline: `${PARTY_GUEST_LABELS[config.guestTier]} ${PARTY_VIBE_LABELS[config.vibe].toLowerCase()} party`, guests: guestCount, wildness: config.wildness, outcome: 'clean' };
  let text = `${guestCount} guests, ${PARTY_SECURITY_LABELS[config.security].toLowerCase()}, and a night that will be described differently by everyone there.`;
  if (sim.rng.events.chance(risk)) {
    const hazard = sim.rng.events.next();
    if (hazard < 0.45) {
      record.outcome = 'leak';
      s.player.flags.push('leaked_tape');
      if (s.player.paths.fame.active) s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 10, 0, 100);
      state.blackmail = clamp(state.blackmail - 12, 0, 100);
      text = 'Someone kept a phone. The tape is cut, captioned and online by lunchtime; the room’s denials make it worse.';
    } else if (hazard < 0.72) {
      record.outcome = 'raid';
      const crime = paths(sim).crime;
      crime.heat = clamp(crime.heat + 25, 0, 100);
      s.player.flags.push('party_raid');
      text = 'The police come through the service entrance at two in the morning. Nobody is charged tonight, but every guest is now a name in a notebook.';
    } else if (hazard < 0.9) {
      record.outcome = 'arrest';
      const crime = paths(sim).crime;
      crime.heat = clamp(crime.heat + 30, 0, 100);
      s.player.flags.push('party_arrest');
      text = 'The police put the host in the back of a car while the guests film it. You are home before morning; the clip is not.';
    } else if (hazard < 0.97) {
      record.outcome = 'lawsuit';
      const damages = multiply(awe(sim), 25);
      addMoney(sim, neg(damages.units > s.player.money.units ? s.player.money : damages));
      s.player.flags.push('civil_suit');
      text = 'A guest sues over what happened on the balcony. The settlement is confidential and expensive.';
    } else {
      record.outcome = 'rico';
      const crime = paths(sim).crime;
      crime.heat = clamp(crime.heat + 35, 0, 100);
      s.player.flags.push('rico_target');
      text = 'A guest turns out to be someone else’s witness. The file that lands on a prosecutor’s desk has your name in the first paragraph.';
    }
  }
  state.parties.push(record);
  log(sim, { kind: record.outcome === 'clean' ? 'milestone' : 'system', title: record.outcome === 'clean' ? 'A party people will lie about' : 'The party follows you home', text, significance: 4, eventId: `party_host_${record.outcome}` });
  return text;
}

export function recentParties(sim: Sim): PartyRecord[] {
  return [...(sim.state.lifestyle?.parties ?? [])].slice(-6).reverse();
}

export function hubLabel(hub: HubId): string {
  return hub === 'london' ? 'London' : hub === 'new_york' ? 'New York / US metros' : hub === 'dubai' ? 'Dubai' : hub === 'marbella' ? 'Marbella' : 'Non-extradition bolt-hole';
}

