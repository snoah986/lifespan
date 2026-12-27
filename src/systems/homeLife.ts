/**
 * Life at home: the month of wear, comfort and company; doing the place up; the lodger; the neighbours; a house-warming;
 * and the heights pencilled on the door frame each birthday. Everything reads and writes real state, and every roll comes
 * from a stream named after the home, so none of it moves another part of the life.
 */
import { yearOfDay } from '../engine/calendar';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { log } from '../engine/events';
import { formatMoney, max, min, multiply, neg, ratio, sub, zero, type Money } from '../engine/money';
import { addMoney, ageOf, clamp, createNpc, isAlive, type Sim } from '../engine/sim';
import type { GameState, Npc } from '../engine/state';
import { givenName, surname } from '../data/names';
import { regionOfCity } from '../world/countries';
import { CATCHES, askingPrice, dwellingPrice, dwellingRent, keepMarket, monthOf, rentText, roomRent } from './homeMarket';
import { arrange, bedroomsNeeded, bedroomsOf, comfortOf, giveStarter, homeOf, household, leaveHostel, placeOf, settleHome } from './homeState';
import type { Dwelling, HeightMark, WorkId } from './homeTypes';
import { wearFurniture } from './furniture';
import { HABITS, classOf, streamFor, workOf } from './lettings';

export interface Outcome { ok: boolean; message: string }
const no = (message: string): Outcome => ({ ok: false, message });
const show = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day });

// ---------------------------------------------------------------------------------------------------------------------
// Doing it up

interface WorkDef {
  label: string;
  line: string;
  weeks: number;
  /** Never cheaper than this share of what the home is worth. */
  share: number;
  from?: number;
}
export const WORKS: Record<WorkId, WorkDef> = {
  decorate: { label: 'Paint and paper', line: 'Fresh walls, mended sashes, and paint in the hair for a week.', weeks: 0.8, share: 0.012 },
  refurbish: { label: 'Do the whole place up', line: 'Back to the brick and out again. You live in one room with a kettle.', weeks: 20, share: 0.14 },
  damp: { label: 'Cure the damp', line: 'The plaster comes off, the course goes in, the smell goes out.', weeks: 4, share: 0.045 },
  bathroom: { label: 'Put in a bathroom', line: 'Hot water, a lock on the door, and nobody else’s hair.', weeks: 9, share: 0.06 },
  heating: { label: 'Central heating', line: 'Radiators in every room. The frost moves outside.', weeks: 6, share: 0.028, from: 1958 },
  kitchen: { label: 'A new kitchen', line: 'Fitted units, one drawer of which will never close.', weeks: 10, share: 0.038, from: 1955 },
  glazing: { label: 'Double glazing', line: 'A salesman, three visits, and then silence.', weeks: 5, share: 0.022, from: 1974 },
  attic: { label: 'Turn the attic into a room', line: 'A ladder becomes a staircase and the boxes lose their home.', weeks: 26, share: 0.09, from: 1970 },
};
const WORK_ORDER: WorkId[] = ['refurbish', 'bathroom', 'damp', 'heating', 'kitchen', 'glazing', 'attic', 'decorate'];

export function workCost(sim: Sim, d: Dwelling, id: WorkId): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  // Builders know what a finished house fetches: the work never costs less than nine tenths of what it adds.
  const adds = sub(dwellingPrice(sim, afterWork(d, id)), dwellingPrice(sim, d));
  const work = max(multiply(awe, WORKS[id].weeks), multiply(dwellingPrice(sim, d), WORKS[id].share));
  return askingPrice(max(work, multiply(adds, 0.9)), sim.state.day);
}

export interface WorkOffer { id: WorkId; label: string; line: string; cost: Money; adds: Money; effect: string; blocker?: string }

/** The home after a job, for the quote and the job itself. */
function afterWork(d: Dwelling, id: WorkId): Dwelling {
  const works = id === 'decorate' || d.works.includes(id) ? d.works : [...d.works, id];
  const condition = id === 'decorate' ? Math.min(90, d.condition + 18) : id === 'refurbish' ? Math.max(82, d.condition) : id === 'damp' ? Math.max(62, d.condition) : d.condition;
  return { ...d, works, condition };
}

/** Jobs worth doing here, with what each costs, adds and changes. `tenant` = somebody else owns the walls. */
export function worksFor(sim: Sim, d: Dwelling, tenant: boolean): WorkOffer[] {
  const year = yearOfDay(sim.state.day);
  const cure = CATCHES[d.catch].fix;
  const now = dwellingPrice(sim, d);
  return WORK_ORDER.filter((id) => {
    const def = WORKS[id];
    if ((def.from ?? 0) > year || (d.works.includes(id) && id !== 'decorate')) return false;
    if (id === 'refurbish' || id === 'damp' || id === 'bathroom') return cure === id;
    if (id === 'attic') return d.kind === 'house';
    if (id === 'decorate') return d.condition < 80;
    return true;
  }).filter((id) => !tenant || id === 'decorate').map((id) => {
    const cost = workCost(sim, d, id);
    const adds = sub(dwellingPrice(sim, afterWork(d, id)), now);
    const effect = id === 'decorate' ? 'In better repair' : id === 'attic' ? 'One more room' : id === 'heating' ? 'Warm in every room' : id === 'kitchen' ? 'A better kitchen' : id === 'glazing' ? 'Warmer and quieter' : id === 'bathroom' ? 'A bathroom' : id === 'damp' ? 'A dry wall' : 'Sound from top to bottom';
    const short = sub(cost, sim.state.player.money);
    return { id, label: WORKS[id].label, line: WORKS[id].line, cost, adds: adds.units > 0n ? adds : zero(cost.currency), effect, ...(short.units > 0n ? { blocker: `You are ${show(sim, short)} short.` } : {}) };
  });
}

function doWork(sim: Sim, d: Dwelling, id: WorkId, tenant: boolean): Outcome {
  const offer = worksFor(sim, d, tenant).find((w) => w.id === id);
  if (!offer) return no('There is nothing to do there.');
  if (offer.blocker) return no(offer.blocker);
  addMoney(sim, neg(offer.cost));
  Object.assign(d, afterWork(d, id));
  if (id === 'decorate' || id === 'refurbish') d.papered = yearOfDay(sim.state.day);
  return { ok: true, message: `${offer.line} It costs ${show(sim, offer.cost)}.` };
}

export function improveHome(sim: Sim, id: WorkId): Outcome {
  const home = sim.state.home;
  if (!home?.dwelling) return no('Nothing here is yours to change.');
  const out = doWork(sim, home.dwelling, id, home.basis !== 'own');
  if (out.ok) {
    if (home.basis === 'own') sim.state.player.assets!.housing.homeValue = dwellingPrice(sim, home.dwelling);
    sim.state.player.stress = clamp(sim.state.player.stress + (id === 'refurbish' ? 5 : 1), 0, 100);
    arrange(sim);
  }
  return out;
}

export function improveLet(sim: Sim, propertyId: string, id: WorkId): Outcome {
  const record = sim.state.home?.lets[propertyId];
  const property = sim.state.property?.owned.find((p) => p.id === propertyId);
  if (!record || !property) return no('You do not own that.');
  const cost = workCost(sim, record.dwelling, id);
  const out = doWork(sim, record.dwelling, id, false);
  if (out.ok) {
    property.value = dwellingPrice(sim, record.dwelling);
    if (record.tenant) record.tenant.content = clamp(record.tenant.content + 8, 0, 100);
    else property.rentWeekly = dwellingRent(sim, record.dwelling);
    record.notes.push({ day: sim.state.day, text: `${WORKS[id].label}: ${show(sim, cost)}.` });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// A lodger

export function lodgerBlocker(sim: Sim): string | undefined {
  const s = sim.state;
  const place = placeOf(s);
  if (!s.home?.dwelling || !['own', 'rented', 'council'].includes(place.status)) return 'You need a home of your own first.';
  if (s.home.lodger) return 'You have a lodger.';
  if (bedroomsOf(place.dwelling) - bedroomsNeeded(s) < 1) return bedroomsOf(place.dwelling) < 2 ? 'There is no spare bedroom.' : 'The children have the bedrooms.';
  return undefined;
}

export function takeLodger(sim: Sim): Outcome {
  const why = lodgerBlocker(sim);
  if (why) return no(why);
  const s = sim.state;
  const home = homeOf(sim);
  const d = home.dwelling!;
  const person = newNeighbour(sim, `lodger:${d.id}:${s.day}`, 21, 45);
  const rentWeekly = roomRent(sim, d.area, d.city);
  home.lodger = { npcId: person.npc.id, since: s.day, rentWeekly, habit: person.habit, monthsPaid: 0, monthsMissed: 0 };
  log(sim, { kind: 'milestone', title: 'A lodger', text: `${person.npc.firstName} ${person.npc.surname}, ${person.npc.occupation}, takes the spare room.`, significance: 2, npcIds: [person.npc.id], eventId: 'home_lodger' });
  return { ok: true, message: `${person.npc.firstName} ${person.npc.surname}, ${person.npc.occupation}, takes the spare room at ${rentText(rentWeekly, d.city, s.day)}, and ${person.habit}.` };
}

export function lodgerGoes(sim: Sim): Outcome {
  const home = sim.state.home;
  if (!home?.lodger) return no('There is no lodger.');
  const npc = sim.state.npcs[home.lodger.npcId];
  delete home.lodger;
  if (npc) npc.relationship = clamp(npc.relationship - 8, -100, 100);
  return { ok: true, message: `${npc?.firstName ?? 'The lodger'} packs one suitcase and four carrier bags. The bathroom is yours again.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Neighbours

const NOISY = ['practises the trombone', 'has the television on for the whole street', 'puts up shelves at night', 'is teaching a dog to sing'] as const;

function newNeighbour(sim: Sim, key: string, from: number, to: number, taken: readonly string[] = []): { npc: Npc; habit: string } {
  const rng = streamFor(sim, key);
  const s = sim.state;
  const place = placeOf(s).dwelling;
  const region = regionOfCity(place.city);
  const sex = rng.chance(0.5) ? 'female' : 'male';
  const age = rng.int(from, to);
  const last = surname(region, rng);
  const npc = createNpc(sim, rng, {
    sex, surname: last, birthDay: s.day - Math.round(age * 365.25) - rng.int(0, 300), bond: 'acquaintance', context: 'neighbourhood',
    occupation: age >= 66 ? 'retired' : workOf(rng, place.city, classOf(place.city, place.area), sex, yearOfDay(s.day)), relationship: rng.int(-4, 10),
  });
  // Two Davids over one fence is realism; it is also confusing.
  const near = new Set([...household(s).map((h) => h.npc.firstName), ...taken, s.player.firstName]);
  for (let i = 0; i < 6; i++) { npc.firstName = givenName(region, sex, yearOfDay(npc.birthDay), rng, last); if (!near.has(npc.firstName)) break; }
  return { npc, habit: rng.pick(HABITS) };
}

export function neighboursOf(s: GameState): { npc: Npc; habit: string; noisy: boolean }[] {
  const have = s.home?.neighbours;
  if (!have || have.dwellingId !== placeOf(s).dwelling.id) return [];
  return have.people.flatMap((n) => (s.npcs[n.npcId] ? [{ npc: s.npcs[n.npcId]!, habit: n.habit, noisy: n.noisy }] : []));
}

export function knockNextDoor(sim: Sim): Outcome {
  const s = sim.state;
  const place = placeOf(s);
  if (['cell', 'barracks', 'care'].includes(place.status)) return no('There is no next door here.');
  if (neighboursOf(s).length) return no('You have met.');
  const home = homeOf(sim);
  const rng = streamFor(sim, `next-door:${place.dwelling.id}`);
  const met: string[] = [];
  const people = [0, 1].map((i) => {
    const { npc, habit } = newNeighbour(sim, `neighbour:${place.dwelling.id}:${i}`, 28, 78, met);
    met.push(npc.firstName);
    const noisy = rng.chance(0.3);
    return { npcId: npc.id, habit: noisy ? rng.pick(NOISY) : habit, noisy };
  });
  home.neighbours = { dwellingId: place.dwelling.id, people };
  const names = people.map((p) => s.npcs[p.npcId]!.firstName);
  return { ok: true, message: `${names[0]} on one side and ${names[1]} on the other. You are lent a ladder within the hour.` };
}

const visitCost = (sim: Sim): Money => askingPrice(multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 0.04), sim.state.day);
export function visitBlocker(sim: Sim): string | undefined {
  if (sim.state.home?.lastVisit === monthOf(sim.state.day)) return 'Once a month is neighbourly. Twice is a campaign.';
  const cost = visitCost(sim);
  return sim.state.player.money.units < cost.units ? `Tea and something to go with it is ${show(sim, cost)}.` : undefined;
}
export function haveRound(sim: Sim, npcId: string): Outcome {
  const why = visitBlocker(sim);
  if (why) return no(why);
  const neighbour = neighboursOf(sim.state).find((n) => n.npc.id === npcId);
  if (!neighbour || !isAlive(neighbour.npc)) return no('They do not live here any more.');
  homeOf(sim).lastVisit = monthOf(sim.state.day);
  addMoney(sim, neg(visitCost(sim)));
  const before = neighbour.npc.relationship;
  neighbour.npc.relationship = clamp(before + 8, -100, 100);
  const quiet = neighbour.noisy && before < 30 && neighbour.npc.relationship >= 30;
  return { ok: true, message: `${neighbour.npc.firstName} comes round, admires the wrong thing and stays until six.${quiet ? ' The noise next door stops, as if by accident.' : ''}` };
}

// ---------------------------------------------------------------------------------------------------------------------
// The house-warming

const WARMING_MONTHS = 12;
export const warmingCost = (sim: Sim): Money => askingPrice(multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 0.35), sim.state.day);

function warmingGuests(s: GameState): Npc[] {
  const near = new Set(neighboursOf(s).map((n) => n.npc.id));
  const here = new Set(household(s).map((h) => h.npc.id));
  return Object.values(s.npcs).filter((n) => isAlive(n) && !here.has(n.id) && ageOf(n, s.day) >= 16 && (near.has(n.id) || n.bond === 'friend' || (n.relation && n.relation !== 'child' && n.relationship > -20)))
    .sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id)).slice(0, 8);
}

/** Only offered in the first year at an address, once. */
export function warmingOffer(sim: Sim): { cost: Money; guests: Npc[]; blocker?: string } | undefined {
  const s = sim.state;
  const home = s.home;
  if (!home?.dwelling || home.since === undefined || home.dwelling.hostel) return undefined;
  if (home.warmed?.includes(home.dwelling.id) || monthOf(s.day) - monthOf(home.since) > WARMING_MONTHS || ageOf(s.player, s.day) < 18) return undefined;
  const cost = warmingCost(sim);
  const guests = warmingGuests(s);
  const blocker = guests.length === 0 ? 'There is nobody to ask. Knock next door first.' : s.player.money.units < cost.units ? `Glasses, crisps and something for the neighbours come to ${show(sim, cost)}.` : undefined;
  return { cost, guests, ...(blocker ? { blocker } : {}) };
}

export function houseWarming(sim: Sim): Outcome {
  const offer = warmingOffer(sim);
  if (!offer) return no('The house is as warm as it is going to get.');
  if (offer.blocker) return no(offer.blocker);
  const s = sim.state;
  const home = homeOf(sim);
  addMoney(sim, neg(offer.cost));
  (home.warmed ??= []).push(home.dwelling!.id);
  const gain = 5 + Math.min(5, Math.round(comfortOf(s).company / 3));
  for (const n of offer.guests) n.relationship = clamp(n.relationship + gain, -100, 100);
  s.player.happiness = clamp(s.player.happiness + 4, 0, 100);
  s.player.stress = clamp(s.player.stress - 3, 0, 100);
  const names = offer.guests.map((n) => n.firstName);
  const came = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  log(sim, { kind: 'milestone', title: 'House-warming', text: `${came} came. Something was spilt on something, and the place was yours from then on.`, significance: 3, npcIds: offer.guests.map((n) => n.id), eventId: 'home_warming' });
  return { ok: true, message: `${came} came. Somebody brought a plant. Somebody else sat on it.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// The door frame

/** Height at an age, in centimetres: a plain growth curve, nudged a few percent either way for each person. */
export function heightCm(id: string, sex: 'female' | 'male', age: number): number {
  const curve = sex === 'female' ? [50, 74, 86, 95, 102, 109, 115, 121, 127, 133, 139, 145, 151, 157, 160, 162, 163, 163] : [50, 76, 88, 96, 103, 110, 116, 122, 128, 134, 139, 144, 150, 157, 164, 170, 174, 176];
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.round(curve[Math.min(17, Math.max(0, age))]! * (0.95 + ((h >>> 0) % 101) / 1000));
}

function markHeights(sim: Sim): void {
  const s = sim.state;
  const place = placeOf(s);
  if (['cell', 'barracks', 'care', 'room'].includes(place.status) || place.dwelling.hostel) return;
  const people: (Npc | GameState['player'])[] = household(s).filter((h) => ['daughter', 'son', 'sister', 'brother'].includes(h.as)).map((h) => h.npc);
  if (place.status === 'family') people.push(s.player);
  for (const p of people) {
    const age = ageOf(p, s.day);
    if (age < 3 || age > 16) continue;
    const marks = (homeOf(sim).marks ??= []);
    if (marks.some((m) => m.who === p.id && m.age === age)) continue;
    marks.push({ who: p.id, name: p.firstName, age, cm: heightCm(p.id, p.sex, age), day: s.day, dwellingId: place.dwelling.id });
  }
}

export function marksHere(s: GameState): HeightMark[] {
  const id = placeOf(s).dwelling.id;
  return (s.home?.marks ?? []).filter((m) => m.dwellingId === id);
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

/** Bring the rent up to what the street pays, once a year, as far as the lease and the law allow. */
function reviewMyRent(sim: Sim): void {
  const s = sim.state;
  const home = s.home;
  const tenancy = s.player.assets?.housing.tenancy;
  if (!home?.dwelling || home.basis !== 'private' || !tenancy || home.since === undefined) return;
  const months = monthOf(s.day) - monthOf(home.since);
  if (months <= 0 || months % 12 !== 0) return;
  const market = dwellingRent(sim, home.dwelling);
  if (market.units <= tenancy.rentWeekly.units) return;
  const lastYear = sim.economy.priceIndex(s.country, s.day - 365);
  const now = sim.economy.priceIndex(s.country, s.day);
  const inflation = lastYear && now ? Math.max(0, now / lastYear - 1) : 0;
  const rent = min(market, multiply(tenancy.rentWeekly, 1.05 + inflation));
  if (ratio(rent, tenancy.rentWeekly) < 1.01) return;
  tenancy.rentWeekly = rent;
  addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Your landlord', subject: 'The rent', body: `From this month the rent on ${home.dwelling.address} is ${rentText(rent, home.dwelling.city, s.day)}. The landlord thanks you for your understanding, in advance of any.` });
}

function lodgerMonth(sim: Sim, month: number): void {
  const s = sim.state;
  const home = s.home;
  const lodger = home?.lodger;
  if (!home || !lodger) return;
  const npc = s.npcs[lodger.npcId];
  const rng = streamFor(sim, `lodger:${lodger.npcId}:${month}`);
  const roll = rng.next();
  const go = rng.next();
  if (!npc || !isAlive(npc) || lodgerSqueezed(s)) {
    delete home.lodger;
    if (npc) log(sim, { kind: 'system', title: 'The spare room is empty', text: isAlive(npc) ? `${npc.firstName} gives up the room to the children.` : `${npc.firstName} ${npc.surname} has died. The room is very tidy.`, significance: 2, npcIds: [npc.id] });
    return;
  }
  if (roll < 0.96) { lodger.monthsPaid += 1; addMoney(sim, multiply(lodger.rentWeekly, 52 / 12)); } else lodger.monthsMissed += 1;
  npc.relationship = clamp(npc.relationship + (go < 0.5 ? 1 : 0), -100, 60);
  if (go > 0.965) {
    delete home.lodger;
    log(sim, { kind: 'system', title: 'The lodger moves on', text: `${npc.firstName} has found a place, and leaves you a casserole dish.`, significance: 2, npcIds: [npc.id] });
  }
}
const lodgerSqueezed = (s: GameState): boolean => bedroomsOf(placeOf(s).dwelling) - bedroomsNeeded(s) < 1;

/** Comfort, mood and company, a fraction of a point at a time. An ordinary home (35) changes nothing. */
function liveIn(sim: Sim): void {
  const s = sim.state;
  const home = homeOf(sim);
  const c = comfortOf(s);
  const carry = (home.carry ??= { stress: 0, happiness: 0, company: 0 });
  const p = s.player;
  const ease = clamp((c.score - 35) / 60, -0.5, 0.6);
  carry.stress -= Math.abs(ease) < 0.1 ? 0 : ease;
  carry.happiness += (Math.abs(ease) < 0.1 ? 0 : ease * 0.5) + Math.min(12, c.mood) * 0.02;
  carry.company += Math.min(20, c.company) * 0.02;
  // The needs that do harm on their own: a cold or dirty home wears the body down, the old and the small most; bad nights
  // wear the nerves.
  const age = ageOf(p, s.day);
  const frail = age >= 65 || age < 5;
  carry.health = (carry.health ?? 0) - (c.needs.warmth.level < 25 ? (frail ? 0.25 : 0.1) : 0) - (c.needs.hygiene.level < 20 ? 0.1 : 0);
  if (c.needs.sleep.level < 30) carry.stress += 0.4;
  const whole = (key: 'stress' | 'happiness' | 'company' | 'health'): number => { const n = Math.trunc(carry[key] ?? 0); carry[key] = (carry[key] ?? 0) - n; return n; };
  const hurt = whole('health');
  if (hurt < 0 && p.health > 25) p.health = Math.max(25, p.health + hurt);
  const stress = whole('stress');
  // A good home takes the edge off and lifts a flat mood; it does not cure anything or make anybody ecstatic.
  if (stress > 0 ? p.stress < 60 : p.stress > 15) p.stress = clamp(p.stress + stress, 0, 100);
  const happy = whole('happiness');
  if (happy < 0 ? p.happiness > 35 : p.happiness < 70) p.happiness = clamp(p.happiness + happy, 0, 100);
  const together = whole('company');
  if (together > 0) for (const { npc } of household(s)) if (npc.relationship < 70) npc.relationship = Math.min(70, npc.relationship + together);
}

/** Once for every month the clock passes. */
export function tickHomeLife(sim: Sim): void {
  const s = sim.state;
  if (!s.player.assets) return;
  settleHome(sim);
  const month = monthOf(s.day);
  const last = s.home?.lastMonth;
  if (last === month) return;
  const adult = ageOf(s.player, s.day) >= 18;
  const place = placeOf(s);
  if (adult && place.status === 'social') giveStarter(sim);
  if (adult || s.home) homeOf(sim).lastMonth = month;
  markHeights(sim);
  if (!s.home) return;
  leaveHostel(sim);
  const steps = Math.min(12, Math.max(1, last === undefined ? 1 : month - last));
  for (let i = 0; i < steps; i++) {
    wearFurniture(sim);
    if (adult && place.status !== 'cell' && place.status !== 'barracks' && place.status !== 'family') liveIn(sim);
    lodgerMonth(sim, month - i);
  }
  const d = s.home.dwelling;
  if (d) {
    d.condition = Math.max(8, d.condition - 0.1 * steps);
    if (s.home.basis === 'own') s.player.assets.housing.homeValue = dwellingPrice(sim, d);
    reviewMyRent(sim);
  }
  arrangeLoose(sim);
  if (adult) keepMarket(sim);
}

/** Things bought before a move find their room again without anybody opening the page. */
function arrangeLoose(sim: Sim): void {
  const s = sim.state;
  const id = placeOf(s).dwelling.id;
  const home = s.home!;
  // Older saves have pieces in rooms with no spot on the grid: they are found one on the first month.
  if ((home.arrangedFor === id && home.furniture.every((f) => !f.room || f.at)) || !home.furniture.length) return;
  arrange(sim);
  home.arrangedFor = id;
}

