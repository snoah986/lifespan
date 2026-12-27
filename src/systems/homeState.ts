/**
 * Where the player lives. The financial side of a home stays on `assets.housing` (tenure, mortgage, tenancy); this module
 * gives it a place: an address, rooms, the people in it and how it is to live there. Before anything is signed the place
 * is worked out from the life itself: the family's home, a relative's, a children's home, a rented room, a council flat,
 * a cell or a barracks. Nothing here touches a gameplay stream.
 */
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { add, multiply, ratio, sub, zero, type Money } from '../engine/money';
import { ageOf, isAlive, type Sim } from '../engine/sim';
import type { GameState, Npc, OwnedProperty, Tenancy } from '../engine/state';
import { neighbourhoodsOf } from '../world/countries';
import type { City } from '../world/historyTypes';
import type { DwellingKind, Dwelling, FurnitureItem, HomeState, LetRecord } from './homeTypes';
import { KINDS, dealDwelling, dwellingPrice, dwellingRent, fitPrice, kindName, monthOf, openCatch, roomRent, socialRent } from './homeMarket';
import { FURNITURE, inOwnRoom, itemWorks, starterItems } from './furniture';
import { findSpot, placedIn, planOfPlace, spotBlocker, type Placed } from './placement';
import type { Spot } from './floorPlan';

type Housing = NonNullable<GameState['player']['assets']>['housing'];

export function homeOf(sim: Sim): HomeState {
  return (sim.state.home ??= { who: sim.state.player.id, furniture: [], lets: {}, seq: 0 });
}

const living = (s: GameState): Npc[] => Object.values(s.npcs).filter(isAlive);
const agePlayer = (s: GameState): number => ageOf(s.player, s.day);
/** Somebody shares the address: a spouse, or a partner who has moved in. */
const housemate = (s: GameState): Npc | undefined =>
  living(s).find((n) => n.bond === 'spouse' || (n.bond === 'partner' && s.partner?.living === 'together'));
const childrenAtHome = (s: GameState): Npc[] => living(s).filter((n) => n.relation === 'child' && ageOf(n, s.day) < 18);

// ---------------------------------------------------------------------------------------------------------------------
// The place

export type PlaceStatus = 'own' | 'rented' | 'council' | 'family' | 'relative' | 'care' | 'room' | 'social' | 'cell' | 'barracks';

export interface Place {
  status: PlaceStatus;
  dwelling: Dwelling;
  /** What kind of place, in the words of the day: "Two-bedroom flat". */
  title: string;
  /** One sentence on how you come to be there. */
  line: string;
  /** The player can furnish: all of it, only their own room, or nothing. */
  furnish: 'all' | 'own_room' | 'none';
  /** The home kept outside while the player is inside or in uniform. */
  waiting?: Dwelling;
}

const inPrisonState = (s: GameState): boolean => s.player.paths.crime.busy === 'prison';
const signed = (s: GameState): boolean => {
  const h = s.player.assets?.housing;
  return Boolean(h && (h.tenure !== 'renting' || h.tenancy));
};

/** The usual family home by class, and the areas where it is something else. */
const FAMILY_KIND: Record<City, Record<'working' | 'middle' | 'upper', { kind: DwellingKind; areas?: readonly string[]; elsewhere?: DwellingKind }>> = {
  london: { working: { kind: 'house' }, middle: { kind: 'house' }, upper: { kind: 'big_house' } },
  new_york: { working: { kind: 'two_bed' }, middle: { kind: 'house', areas: ['Forest Hills', 'Bay Ridge', 'Park Slope', 'Flushing'], elsewhere: 'two_bed' }, upper: { kind: 'big_house' } },
  berlin: { working: { kind: 'two_bed' }, middle: { kind: 'two_bed' }, upper: { kind: 'big_house', areas: ['Dahlem', 'Grunewald', 'Zehlendorf', 'Frohnau', 'Wannsee'], elsewhere: 'two_bed' } },
};
const CARE_LINE: Record<City, string> = {
  london: 'A children’s home. Six beds to a room, a locker each, and a rota for everything.',
  new_york: 'A foster home. The bed is yours for as long as the agency says so.',
  berlin: 'A children’s home. Six beds to a room, a locker each, and a rota for everything.',
};
const SOCIAL_LINE: Record<City, string> = {
  london: 'A council flat, with the rent book on a nail by the door.',
  new_york: 'A city housing authority apartment, let by the month.',
  berlin: 'A municipal flat, let by the month and swept on a rota.',
};
/** What a garden is called there. */
export const GARDEN_WORD: Record<City, string> = { london: 'garden', new_york: 'yard', berlin: 'garden' };

function familyKind(s: GameState): DwellingKind {
  const usual = FAMILY_KIND[s.city][s.player.socialClass];
  return usual.areas && !usual.areas.includes(s.player.neighbourhood) ? usual.elsewhere! : usual.kind;
}

const deal = (s: GameState, name: string, kind: DwellingKind, tenure: 'rent' | 'sale' = 'sale', plain = true): Dwelling =>
  dealDwelling(s.seed, `${name}:${s.city}:${s.player.neighbourhood}:${kind}`, {
    city: s.city, area: s.player.neighbourhood, kind, year: Math.max(1945, yearOfDay(s.player.birthDay)), tenure, plain,
  });

/** The home the player was dealt before signing for anything. */
function unsignedPlace(s: GameState): Omit<Place, 'title'> {
  const age = agePlayer(s);
  const parent = living(s).filter((n) => n.relation === 'mother' || n.relation === 'father');
  const alone = !housemate(s) && childrenAtHome(s).length === 0;
  if (alone && parent.length > 0 && age < 26 && s.player.education.stage !== 'university') {
    const names = parent.map((n) => n.firstName).join(' and ');
    return { status: 'family', dwelling: deal(s, 'family', familyKind(s)), furnish: 'own_room', line: age < 18 ? `The family home. You live here with ${names}.` : `Still at home with ${names}, and paying board.` };
  }
  if (age < 18) {
    const kin = living(s).find((n) => n.relation === 'grandparent') ?? living(s).find((n) => n.relation === 'sibling' && ageOf(n, s.day) >= 18);
    if (parent.length === 0 && kin) return { status: 'relative', dwelling: deal(s, `kin:${kin.id}`, 'two_bed'), furnish: 'own_room', line: `${kin.firstName} took you in. The box room was cleared for you.` };
    if (parent.length === 0) {
      const line = CARE_LINE[s.city];
      return { status: 'care', dwelling: deal(s, 'care', 'big_house'), furnish: 'none', line };
    }
    return { status: 'family', dwelling: deal(s, 'family', familyKind(s)), furnish: 'own_room', line: 'The family home.' };
  }
  if (!alone) {
    const line = SOCIAL_LINE[s.city];
    return { status: 'social', dwelling: deal(s, 'social', 'two_bed', 'rent'), furnish: 'all', line };
  }
  const line = s.player.education.stage === 'university' ? 'A student room: one bed, one desk, one ring to cook on.' : 'A rented room in somebody else’s house. Nothing signed, a week’s notice either way.';
  return { status: 'room', dwelling: deal(s, 'lodging', 'room', 'rent'), furnish: 'all', line };
}

/** Where the player lives today. Pure: opening the page never changes the save. */
export function placeOf(s: GameState): Place {
  const year = yearOfDay(s.day);
  const home = s.home?.dwelling;
  const finish = (p: Omit<Place, 'title'>, title?: string): Place => ({ ...p, title: title ?? kindName(p.dwelling, year) });
  const cellOf = (key: string) => ({ ...deal(s, key, 'room', 'rent'), address: '' });
  if (inPrisonState(s)) {
    return finish({ status: 'cell', dwelling: cellOf('cell'), furnish: 'none', line: 'A bed bolted to the wall and a door with no handle on this side.', ...(home ? { waiting: home } : {}) }, 'A cell');
  }
  if (home && signed(s)) {
    const h = s.player.assets!.housing;
    if (h.tenure === 'renting') {
      const council = h.tenancy?.kind === 'council';
      return finish({ status: council ? 'council' : 'rented', dwelling: home, furnish: 'all', line: council ? (home.hostel ? 'Somewhere to be while a proper place is found.' : 'Let to you by the housing office.') : home.furnished ? 'Rented, with the landlord’s furniture in it.' : 'Rented, and yours to fill.' });
    }
    return finish({ status: 'own', dwelling: home, furnish: 'all', line: h.tenure === 'owned' ? 'Yours outright, down to the last brick.' : 'Yours, and the bank’s.' });
  }
  const mil = s.player.paths.military;
  if (mil.active && !housemate(s) && childrenAtHome(s).length === 0) {
    return finish({ status: 'barracks', dwelling: cellOf('barracks'), furnish: 'none', line: 'A bed space in quarters: a locker, a blanket and an inspection at seven.' }, 'Service quarters');
  }
  return finish(unsignedPlace(s));
}

/** The weekly cost of a place nothing was signed for: board or a room at the going rate, council rent for a family. */
export function unsignedRent(sim: Sim): Money {
  const place = placeOf(sim.state);
  if (place.status === 'social') return socialRent(sim, place.dwelling);
  const room = roomRent(sim);
  // Service quarters are docked from pay at half the price of a room.
  return place.status === 'barracks' ? multiply(room, 0.5) : room;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rooms

export type RoomType = 'living' | 'kitchen' | 'bed' | 'bath' | 'dining' | 'study' | 'bedsit' | 'garden' | 'cell' | 'bunks' | 'dorm';
export interface Room {
  id: string;
  type: RoomType;
  label: string;
  /** 0 ground, 1 first, 2 attic. */
  floor: number;
  /** The child's own room in the family home. */
  mine?: boolean;
}

export function roomsOf(place: Pick<Place, 'status' | 'dwelling'>, s?: GameState): Room[] {
  const d = place.dwelling;
  if (place.status === 'cell') return [{ id: 'cell', type: 'cell', label: 'The cell', floor: 0 }];
  if (place.status === 'barracks') return [{ id: 'bunks', type: 'bunks', label: 'Bed space', floor: 0 }];
  const child = place.status === 'family' || place.status === 'relative';
  const attic: Room[] = d.works.includes('attic') ? [{ id: 'study', type: 'study', label: 'Attic room', floor: 2 }] : [];
  const garden: Room[] = d.garden ? [{ id: 'garden', type: 'garden', label: GARDEN_WORD[d.city].replace(/^./, (c) => c.toUpperCase()), floor: 0 }] : [];
  const yours = s && agePlayer(s) >= 18 ? 'Your old room' : 'Your room';
  const second: Room = child ? { id: 'bed_2', type: 'bed', label: yours, floor: 1, mine: true } : { id: 'bed_2', type: 'bed', label: 'Second bedroom', floor: 1 };
  const main: Room = { id: 'bed_main', type: 'bed', label: child ? (place.status === 'relative' ? 'Their bedroom' : 'Parents’ bedroom') : 'Bedroom', floor: 1 };
  const bath: Room[] = d.catch === 'no_bath' && !d.works.includes('bathroom') ? [] : [{ id: 'bath', type: 'bath', label: 'Bathroom', floor: 1 }];
  const down: Room[] = [{ id: 'living', type: 'living', label: 'Living room', floor: 0 }, { id: 'kitchen', type: 'kitchen', label: 'Kitchen', floor: 0 }];
  const flat = (rooms: Room[]): Room[] => rooms.map((r) => ({ ...r, floor: 0 }));
  if (place.status === 'care') return [...down, { id: 'dorm', type: 'dorm', label: 'Your dormitory', floor: 1, mine: true }, bath[0] ?? { id: 'bath', type: 'bath', label: 'Washroom', floor: 1 }];
  switch (d.kind) {
    case 'room': return [{ id: 'bedsit', type: 'bedsit', label: 'The room', floor: 0 }];
    case 'bedsit': return [{ id: 'bedsit', type: 'bedsit', label: 'The one room', floor: 0 }, ...flat(bath)];
    case 'one_bed': return flat([...down, main, ...bath]);
    case 'two_bed': case 'shop_flat': return [...flat([...down, main, second, ...bath]), ...garden];
    case 'house': case 'shared_house': return [...down, main, second, { id: 'bed_3', type: 'bed', label: 'Box room', floor: 1 }, ...bath, ...attic, ...garden];
    case 'big_house': return [...down, { id: 'dining', type: 'dining', label: 'Dining room', floor: 0 }, main, second, { id: 'bed_3', type: 'bed', label: 'Third bedroom', floor: 1 }, ...bath, { id: 'study', type: 'study', label: 'Study', floor: 2 }, ...garden];
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Who lives here

export interface Housemate { npc: Npc; as: string }

export function household(s: GameState): Housemate[] {
  const place = placeOf(s);
  if (place.status === 'cell' || place.status === 'barracks' || place.status === 'care' || place.status === 'room') return [];
  const out: Housemate[] = [];
  if (place.status === 'family') {
    for (const n of living(s)) {
      const age = ageOf(n, s.day);
      if (n.relation === 'mother' || n.relation === 'father') out.push({ npc: n, as: n.relation });
      else if (n.relation === 'sibling' && age < 20) out.push({ npc: n, as: n.sex === 'female' ? 'sister' : 'brother' });
    }
    return out;
  }
  if (place.status === 'relative') {
    const kin = living(s).find((n) => n.relation === 'grandparent') ?? living(s).find((n) => n.relation === 'sibling' && ageOf(n, s.day) >= 18);
    return kin ? [{ npc: kin, as: kin.relation === 'grandparent' ? (kin.sex === 'female' ? 'grandmother' : 'grandfather') : kin.sex === 'female' ? 'sister' : 'brother' }] : [];
  }
  const mate = housemate(s);
  if (mate) out.push({ npc: mate, as: mate.bond === 'spouse' ? (mate.sex === 'female' ? 'wife' : 'husband') : 'partner' });
  for (const n of childrenAtHome(s)) out.push({ npc: n, as: n.sex === 'female' ? 'daughter' : 'son' });
  const lodger = s.home?.lodger && s.npcs[s.home.lodger.npcId];
  if (lodger && isAlive(lodger)) out.push({ npc: lodger, as: 'lodger' });
  return out;
}

/** Bedrooms the household needs: one for the grown-ups, then one between two children. */
export function bedroomsNeeded(s: GameState): number {
  return 1 + Math.ceil(childrenAtHome(s).length / 2);
}
export function bedroomsOf(d: Dwelling): number {
  return KINDS[d.kind].bedrooms;
}

// ---------------------------------------------------------------------------------------------------------------------
// What it is like to live there

export interface Comfort {
  /** 0–100; 35 is a place you neither love nor mind. */
  score: number;
  company: number;
  mood: number;
  word: string;
  /** What is making the difference, in plain words. */
  reasons: { text: string; good: boolean }[];
}

export function comfortOf(s: GameState): Comfort {
  const place = placeOf(s);
  const d = place.dwelling;
  const reasons: Comfort['reasons'] = [];
  let score = 29;
  let company = 0;
  let mood = 0;
  const rooms = new Set(roomsOf(place, s).map((r) => r.id));
  const things = (s.home?.furniture ?? []).filter((f) => f.room && rooms.has(f.room) && itemWorks(f));
  let fromThings = 0;
  for (const f of things) {
    const model = FURNITURE[f.model];
    if (!model) continue;
    fromThings += model.comfort;
    company += model.company;
    mood += model.mood;
  }
  if (d.furnished) fromThings += 5;
  score += Math.min(40, fromThings);
  if (fromThings >= 14) reasons.push({ text: 'It is well furnished.', good: true });
  else if (fromThings < 4) reasons.push({ text: 'There is hardly anything in it.', good: false });
  const repair = (d.condition - 60) / 5;
  score += repair;
  if (d.condition < 35) reasons.push({ text: 'It is falling to bits.', good: false });
  else if (d.condition >= 80) reasons.push({ text: 'It is in good repair.', good: true });
  const snag = openCatch(d).comfort;
  score += snag;
  if (snag <= -3 && d.catch !== 'needs_work') reasons.push({ text: SNAG_WORDS[d.catch] ?? 'It has its drawbacks.', good: false });
  if (d.works.includes('heating')) { score += 6; reasons.push({ text: 'There is heating in every room.', good: true }); }
  if (d.works.includes('kitchen')) score += 4;
  if (d.works.includes('glazing')) score += 3;
  if (d.works.includes('attic')) score += 3;
  if (place.status !== 'cell' && place.status !== 'barracks' && place.status !== 'family') {
    const short = bedroomsNeeded(s) - bedroomsOf(d);
    if (short > 0) { score -= short * 6; reasons.push({ text: 'There are not enough bedrooms to go round.', good: false }); }
  }
  if (s.home?.lodger) { score -= 3; company += 2; reasons.push({ text: 'You share the bathroom with a lodger.', good: false }); }
  for (const n of s.home?.neighbours?.dwellingId === d.id ? s.home.neighbours.people : []) {
    const npc = s.npcs[n.npcId];
    if (n.noisy && npc && isAlive(npc) && npc.relationship < 30) { score -= 3; reasons.push({ text: `${npc.firstName} next door ${n.habit}.`, good: false }); }
  }
  score = Math.round(Math.max(0, Math.min(100, score)));
  const word = score < 18 ? 'Grim' : score < 30 ? 'Bare' : score < 44 ? 'Getting by' : score < 60 ? 'Comfortable' : score < 75 ? 'Very comfortable' : 'Hard to leave';
  return { score, company, mood, word, reasons };
}

const SNAG_WORDS: Partial<Record<Dwelling['catch'], string>> = {
  railway: 'The trains run past the window.', no_bath: 'There is no bathroom.', damp: 'The back wall is damp.', needs_work: 'It needs everything doing.',
  top_floor: 'It is a long way up.', pub: 'The bar downstairs keeps late hours.', thin_walls: 'The walls are thin.', meter: 'The gas runs on coins.',
  cold: 'It is cold from October to May.', the_wall: 'The Wall is at the end of the street.', main_road: 'The traffic never quite stops.',
};

// ---------------------------------------------------------------------------------------------------------------------
// Keeping the place and the paperwork in step

const PROPERTY_DWELLING: Record<OwnedProperty['kind'], DwellingKind> = { flat: 'one_bed', house: 'house', hmo: 'shared_house', commercial: 'shop_flat' };
export const DWELLING_PROPERTY: Record<DwellingKind, OwnedProperty['kind']> = { room: 'flat', bedsit: 'flat', one_bed: 'flat', two_bed: 'flat', house: 'house', big_house: 'house', shared_house: 'hmo', shop_flat: 'commercial' };
/** Insurance, ground rent and wear on a home that is let, as a share of its rent. */
export const LET_COSTS = 0.18;

/** Give every let on an older save its address, its price and its rent, keeping the share the bank owns. */
export function ensureLet(sim: Sim, property: OwnedProperty): LetRecord {
  const home = homeOf(sim);
  const have = home.lets[property.id];
  if (have) return have;
  const s = sim.state;
  const index = Object.keys(home.lets).length;
  const lists = neighbourhoodsOf(s.city, yearOfDay(s.day));
  const areas = [...lists.working, ...lists.middle];
  const kind = PROPERTY_DWELLING[property.kind];
  const area = areas[(index * 5 + areas.indexOf(s.player.neighbourhood) + areas.length) % areas.length]!;
  const dwelling = dealDwelling(s.seed, `let:${property.id}`, { city: s.city, area, kind, year: yearOfDay(property.bought), tenure: 'sale', plain: true });
  const price = dwellingPrice(sim, dwelling);
  const share = property.value.units > 0n ? Math.min(1, ratio(property.mortgage, property.value)) : 0;
  property.value = price;
  property.mortgage = multiply(price, share);
  property.rentWeekly = dwellingRent(sim, dwelling);
  property.costsWeekly = multiply(property.rentWeekly, LET_COSTS);
  const record: LetRecord = { dwelling, finance: share > 0 ? 'mortgage' : 'cash', ...(share > 0 ? { monthsLeft: 300 } : {}), tenants: 0, emptySince: s.day, notes: [] };
  home.lets[property.id] = record;
  return record;
}

/** Hand over the family's old bed and table the first time somebody leaves home with nothing. */
export function giveStarter(sim: Sim): void {
  const home = homeOf(sim);
  if (home.started) return;
  home.started = true;
  for (const item of starterItems(sim)) home.furniture.push(item);
}

/**
 * Put every piece where it fits in the current home; what does not fit goes in a box. A piece keeps its spot if it still
 * stands there; otherwise it finds one in its own room, then in any room it suits.
 */
export function arrange(sim: Sim): void {
  const home = homeOf(sim);
  const s = sim.state;
  const place = placeOf(s);
  const plan = planOfPlace(place, s);
  const rooms = roomsOf(place, s).filter((r) => inOwnRoom(s, r));
  const placed: Placed[] = [];
  const keep = (f: FurnitureItem, roomId: string, spot: Spot) => {
    f.room = roomId;
    f.at = spot;
    placed.push(...placedIn(plan, [f]));
  };
  const loose: FurnitureItem[] = [];
  for (const f of home.furniture) {
    const model = FURNITURE[f.model];
    const room = model && f.room ? rooms.find((r) => r.id === f.room && model.rooms.includes(r.type)) : undefined;
    if (model && room && f.at && !spotBlocker(plan, placed, model, room.id, f.at)) keep(f, room.id, f.at);
    else loose.push(f);
  }
  for (const f of loose) {
    const model = FURNITURE[f.model];
    const order = model ? [...rooms.filter((r) => r.id === f.room), ...rooms.filter((r) => r.id !== f.room)].filter((r) => model.rooms.includes(r.type)) : [];
    const found = order.map((r) => ({ r, spot: findSpot(plan, placed, model!, r.id) })).find((o) => o.spot);
    if (found) keep(f, found.r.id, found.spot!);
    else { delete f.room; delete f.at; }
  }
}

export function recordPast(sim: Sim): void {
  const home = homeOf(sim);
  if (!home.dwelling) return;
  const { address, area, city, kind } = home.dwelling;
  (home.past ??= []).push({ address, area, city, kind, from: home.since ?? sim.state.day, to: sim.state.day });
  if (home.past.length > 24) home.past.shift();
}

/** Set the home the household lives in now. Everything portable goes along. */
export function setDwelling(sim: Sim, dwelling: Dwelling | undefined, basis?: HomeState['basis']): void {
  const home = homeOf(sim);
  recordPast(sim);
  if (dwelling) {
    home.dwelling = dwelling;
    home.basis = basis;
    home.since = sim.state.day;
    giveStarter(sim);
  } else {
    delete home.dwelling;
    delete home.basis;
    delete home.since;
  }
  delete home.lodger;
  arrange(sim);
}

/** The kind of home that costs nearest to what is on the books. */
function closestKind(sim: Sim, value: Money): DwellingKind {
  const gap = (k: DwellingKind) => Math.abs(Math.log(Math.max(0.01, ratio(value, dwellingPrice(sim, deal(sim.state, 'bought', k))))));
  return (['two_bed', 'bedsit', 'one_bed', 'house', 'big_house'] as const).reduce<DwellingKind>((best, k) => (gap(k) < gap(best) ? k : best), 'two_bed');
}

const basisOf = (housing: Housing): HomeState['basis'] | undefined =>
  housing.tenure !== 'renting' ? 'own' : housing.tenancy ? housing.tenancy.kind : undefined;

/**
 * Match the place to the paperwork. An older save, a story card that moves the household, an eviction or a purchase made
 * elsewhere in the game all leave `assets.housing` right and the dwelling missing or stale; this deals the address that
 * goes with it, keeping the value and the rent already on the books.
 */
export function settleHome(sim: Sim): void {
  const s = sim.state;
  const housing = s.player.assets?.housing;
  if (!housing) return;
  for (const property of s.property?.owned ?? []) ensureLet(sim, property);
  if (s.home && s.home.who !== s.player.id) {
    if (s.home.who) for (const key of ['past', 'warmed', 'carry', 'lastVisit', 'lastPurchaseMonth', 'neighbours'] as const) delete s.home[key];
    s.home.who = s.player.id;
  }
  const basis = basisOf(housing);
  const home = s.home;
  if (!basis) {
    if (home?.dwelling) setDwelling(sim, undefined);
    return;
  }
  const old = home?.dwelling;
  if (old && old.city !== s.city && basis === 'own') {
    soldOnLeaving(sim, housing, old);
    return;
  }
  if (old && home.basis === basis && old.area === s.player.neighbourhood && old.city === s.city) return;
  const area = s.player.neighbourhood;
  const year = yearOfDay(s.day);
  const key = `${basis}:${housing.tenancy?.startedDay ?? housing.loan?.startedDay ?? s.day}:${area}`;
  if (basis === 'own') {
    const kind = old && home?.basis === 'own' ? old.kind : closestKind(sim, housing.homeValue);
    const d = dealDwelling(s.seed, key, { city: s.city, area, kind, year, tenure: 'sale', plain: true });
    // Keep the value on the books: the difference is this home's own, and stays with it.
    fitPrice(sim, d, housing.homeValue);
    setDwelling(sim, d, 'own');
    return;
  }
  const tenancy = housing.tenancy!;
  if (basis === 'council') {
    const alone = !housemate(s) && childrenAtHome(s).length === 0;
    const d = dealDwelling(s.seed, key, { city: s.city, area, kind: alone ? 'room' : 'two_bed', year, tenure: 'rent', plain: true });
    if (alone) d.hostel = true;
    setDwelling(sim, d, 'council');
    tenancy.rentWeekly = socialRent(sim, d);
    return;
  }
  const kind = old && home?.basis === 'private' ? old.kind : 'room';
  setDwelling(sim, dealDwelling(s.seed, key, { city: s.city, area, kind, year, tenure: 'rent', plain: true }), 'private');
}

/** Emigrating with a house behind you: it is sold, because nobody else is going to cut the grass. */
function soldOnLeaving(sim: Sim, housing: Housing, old: Dwelling): void {
  const p = sim.state.player;
  const net = sub(multiply(housing.homeValue, 0.97), housing.mortgageBalance);
  p.money = add(p.money, net);
  housing.tenure = 'renting';
  housing.homeValue = zero(housing.homeValue.currency);
  housing.mortgageBalance = zero(housing.homeValue.currency);
  housing.yearsLeft = 0;
  delete housing.loan;
  delete housing.tenancy;
  setDwelling(sim, undefined);
  log(sim, { kind: 'milestone', title: 'The old home is sold', text: `${old.address}, ${old.area}, is sold from a distance. The loan is settled first and the rest follows you.`, significance: 3, eventId: 'home_sold' });
}

/** A council tenancy found for a household that has just lost its home. */
export function councilHome(sim: Sim): Tenancy {
  const s = sim.state;
  const none = zero(s.player.money.currency);
  const housing = s.player.assets!.housing;
  const tenancy: Tenancy = { kind: 'council', rentWeekly: none, depositHeld: none, arrearsWeeks: 0, arrearsOwed: none, startedDay: s.day, neighbourhood: s.player.neighbourhood };
  housing.tenancy = tenancy;
  if (s.home) delete s.home.basis;
  settleHome(sim);
  return tenancy;
}

/** After this many months in a hostel the housing office finds a flat. */
export const HOSTEL_MONTHS = 9;

export function leaveHostel(sim: Sim): boolean {
  const s = sim.state;
  const home = s.home;
  const tenancy = s.player.assets?.housing.tenancy;
  if (!home?.dwelling?.hostel || !tenancy || monthOf(s.day) - monthOf(home.since ?? s.day) < HOSTEL_MONTHS) return false;
  const d = dealDwelling(s.seed, `council-flat:${s.day}`, { city: s.city, area: s.player.neighbourhood, kind: 'one_bed', year: yearOfDay(s.day), tenure: 'rent', plain: true });
  setDwelling(sim, d, 'council');
  tenancy.rentWeekly = socialRent(sim, d);
  tenancy.startedDay = s.day;
  log(sim, { kind: 'milestone', title: 'A flat of your own', text: `The housing office finds you ${d.address}, ${d.area}. It has a door that locks from the inside.`, significance: 3, eventId: 'home_council_flat' });
  return true;
}
