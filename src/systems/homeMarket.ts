/**
 * The housing market: the one source of what a home costs and what it lets for. A price is the city's average home
 * (economics packs and the cycle) × the area's own pressure × the kind of home × its catch and repair. A rent is always
 * a share of that price, between 4% and 6% a year, so a home to rent, a home to buy and a home you let can never
 * disagree. Asking prices are rounded the way an agent would write them.
 *
 * Listings come from a stream named after the city, the slot and the quarter, so they never move another roll, are the
 * same after a save and a load, and stay on the market for three months.
 */
// Loaded first on purpose: finance reaches the action registry through the paths, and the registry needs events ready.
import '../engine/events';
import { dayFromYmd, yearOfDay, ymdFromDay, type Day } from '../engine/calendar';
import { DECIMAL_DAY, formatMoney, fromMajor, multiply, ratio, toMajor, type Money } from '../engine/money';
import { createRng, type RandomStream } from '../engine/rng';
import type { Sim } from '../engine/sim';
import { STREETS } from '../data/streets';
import { LONDON_REGION_TOWNS } from '../data/london';
import { byCity } from '../world/countries';
import { regionTownIn } from '../world/regionTowns';
import { neighbourhoodsOf } from '../world/countries';
import type { City } from '../world/historyTypes';
import { neighbourhoodProfile } from '../world/neighbourhoods';
import { areaNow } from '../world/areas';
import { cityEconomyOf } from './economy';
import { homePrice } from './finance';
import type { CatchId, Dwelling, DwellingKind, HomeListing, WorkId } from './homeTypes';

interface KindDef {
  /** Share of the city's average home. */
  price: number;
  /** Added to the area's yield, in basis points: small homes let for more of their price. */
  yieldBp: number;
  sqm: [number, number];
  bedrooms: number;
  names: Record<City, string>;
}

export const KINDS: Record<DwellingKind, KindDef> = {
  // Not sold: a room is let out of somebody else's house, so its rent is that share of a house's rent.
  room: { price: 0.18, yieldBp: 40, sqm: [11, 16], bedrooms: 1, names: { london: 'Furnished room', new_york: 'Furnished room', berlin: 'Furnished room' } },
  bedsit: { price: 0.42, yieldBp: 40, sqm: [20, 30], bedrooms: 1, names: { london: 'Studio flat', new_york: 'Studio apartment', berlin: 'One-room flat' } },
  one_bed: { price: 0.62, yieldBp: 15, sqm: [38, 52], bedrooms: 1, names: { london: 'One-bedroom flat', new_york: 'One-bedroom apartment', berlin: 'Two-room flat' } },
  two_bed: { price: 0.85, yieldBp: 0, sqm: [56, 76], bedrooms: 2, names: { london: 'Two-bedroom flat', new_york: 'Two-bedroom apartment', berlin: 'Three-room flat' } },
  house: { price: 1.12, yieldBp: -15, sqm: [80, 100], bedrooms: 3, names: { london: 'Three-bedroom terrace', new_york: 'Three-bedroom row house', berlin: 'Terraced house' } },
  big_house: { price: 1.7, yieldBp: -35, sqm: [130, 180], bedrooms: 4, names: { london: 'Four-bedroom house', new_york: 'Four-bedroom house', berlin: 'Villa with a garden' } },
  shared_house: { price: 1.6, yieldBp: 65, sqm: [120, 160], bedrooms: 5, names: { london: 'House let by the room', new_york: 'Three-family house', berlin: 'Large flat let by the room' } },
  shop_flat: { price: 1.3, yieldBp: 55, sqm: [95, 130], bedrooms: 2, names: { london: 'Shop with a flat above', new_york: 'Store with an apartment above', berlin: 'Shop with a flat above' } },
};

const HOSTEL_NAME: Record<City, string> = { london: 'Room in a hostel', new_york: 'Room in a city shelter hotel', berlin: 'Room in a hostel' };
/** What a kind of home was called before a given year. */
const OLD_NAMES: Record<City, Partial<Record<DwellingKind, [before: number, name: string]>>> = {
  london: { bedsit: [1985, 'Bedsit'], shared_house: [1975, 'Lodging house'] }, new_york: {}, berlin: {},
};

/** What the kind of home is called there and then: a studio was a bedsit until the agents got hold of it. */
export function kindName(d: Pick<Dwelling, 'kind' | 'city' | 'hostel'>, year: number): string {
  if (d.hostel) return HOSTEL_NAME[d.city];
  const old = OLD_NAMES[d.city][d.kind];
  if (old && year < old[0]) return old[1];
  return KINDS[d.kind].names[d.city];
}

export interface CatchDef {
  text: string | ((city: City) => string);
  /** What it does to the price. */
  priceBp: number;
  /** What it does to living there. */
  comfort: number;
  from?: number;
  to?: number;
  cities?: City[];
  areas?: string[];
  kinds?: DwellingKind[];
  tenure?: 'rent' | 'sale';
  condition?: number;
  /** The job that puts it right. */
  fix?: WorkId;
}

const FLATS: DwellingKind[] = ['bedsit', 'one_bed', 'two_bed'];

const inCity = (words: Record<City, string>) => (c: City): string => words[c];

export const CATCHES: Record<CatchId, CatchDef> = {
  plain: { text: 'No catch that anybody will admit to, and priced accordingly.', priceBp: 300, comfort: 2 },
  railway: { text: inCity({ london: 'The railway runs past the bedroom window. The 5.40 is punctual.', new_york: 'The elevated runs past the bedroom window. The 5:40 is punctual.', berlin: 'The S-Bahn runs past the bedroom window. The 5.40 is punctual.' }), priceBp: -700, comfort: -5 },
  no_bath: { text: inCity({ london: 'The lavatory is in the yard and the bath hangs on a nail.', new_york: 'The bathtub is in the kitchen and the toilet is down the hall.', berlin: 'The lavatory is half a flight down and shared with the Schmidts.' }), priceBp: -900, comfort: -9, to: 1972, kinds: ['one_bed', 'two_bed', 'house'], fix: 'bathroom' },
  damp: { text: 'Damp in the back wall. The agent calls it character.', priceBp: -700, comfort: -7, condition: 48, fix: 'damp' },
  needs_work: { text: 'Needs everything doing. The last owner stopped in the middle of something.', priceBp: -1300, comfort: -8, condition: 22, tenure: 'sale', fix: 'refurbish' },
  top_floor: { text: inCity({ london: 'Top floor, and the lift is a rumour.', new_york: 'Fifth-floor walk-up. The sofa will be the last thing you ever carry.', berlin: 'Top floor, and the lift is a rumour.' }), priceBp: -400, comfort: -3, kinds: FLATS },
  pub: { text: inCity({ london: 'Above a pub. You will know every closing time.', new_york: 'Over a bar with a jukebox and a loyal clientele.', berlin: 'Above a corner Kneipe that does not believe in Sundays.' }), priceBp: -500, comfort: -5, kinds: ['bedsit', 'one_bed', 'two_bed', 'room'] },
  short_lease: { text: 'The lease is short, and the price knows it.', priceBp: -900, comfort: 0, from: 1965, cities: ['london'], kinds: FLATS, tenure: 'sale' },
  north_facing: { text: 'Faces north. The sun is something that happens to other people.', priceBp: -250, comfort: -2 },
  thin_walls: { text: 'The walls are thin. You will come to know next door’s views on most things.', priceBp: -300, comfort: -3, kinds: ['room', 'bedsit', 'one_bed', 'two_bed', 'house'] },
  meter: { text: 'The gas is on a coin meter, and the landlord has the key.', priceBp: -300, comfort: -4, to: 1982, cities: ['london'], kinds: ['room', 'bedsit', 'one_bed'], tenure: 'rent' },
  cold: { text: (c) => (c === 'berlin' ? 'Heated by a tiled coal stove. The coal lives in the cellar; you live on the third floor.' : 'One fire in the front room and frost on the inside of the rest.'), priceBp: -500, comfort: -6, to: 1984, cities: ['london', 'berlin'], fix: 'heating' },
  the_wall: { text: 'The Wall is at the end of the street. It is, at least, quiet.', priceBp: -800, comfort: -3, from: 1962, to: 1989, cities: ['berlin'], areas: ['Kreuzberg', 'Wedding', 'Neukölln', 'Gesundbrunnen', 'Reinickendorf', 'Frohnau', 'Märkisches Viertel'] },
  steam_heat: { text: 'The steam heat is either off or tropical, and the super decides which.', priceBp: -200, comfort: -2, cities: ['new_york'], kinds: FLATS },
  main_road: { text: 'On the main road. The windows open, in theory.', priceBp: -450, comfort: -4 },
};

export function catchText(d: Pick<Dwelling, 'catch' | 'city'>): string {
  const { text } = CATCHES[d.catch];
  return typeof text === 'function' ? text(d.city) : text;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rounding

const STEPS = [0.01, 0.025, 0.05, 0.125, 0.25, 0.5, 1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000];

/** Round to the largest tidy step that moves the figure by less than about `share` of itself. */
function tidy(value: Money, day: Day, share: number): Money {
  const major = toMajor(value, day);
  if (major <= 0) return value;
  // Nobody asked for odd pence: before Decimal Day the smallest step is sixpence.
  const steps = value.currency === 'GBP' && day < DECIMAL_DAY ? STEPS.filter((s) => s >= 0.025) : STEPS;
  let step = steps[0]!;
  for (const s of steps) if (s <= major * share) step = s;
  return fromMajor(value.currency, Math.max(step, Math.round(major / step) * step), day);
}

/** An asking price as an agent would print it: £245,000, not £244,873.12. */
export const askingPrice = (value: Money, day: Day): Money => tidy(value, day, 0.012);

const MONTHLY: ReadonlySet<City> = new Set<City>(['new_york', 'berlin']);
/** London lets by the week; New York and Berlin by the month. */
export const rentsMonthly = (city: City): boolean => MONTHLY.has(city);

function askingRent(weekly: Money, city: City, day: Day): Money {
  if (!rentsMonthly(city)) return tidy(weekly, day, 0.022);
  return multiply(tidy(multiply(weekly, 52 / 12), day, 0.022), 12 / 52);
}

/** "£150 a week", "$1,450 a month": the rent as that city quotes it. */
export function rentText(weekly: Money, city: City, day: Day): string {
  if (!rentsMonthly(city)) return `${formatMoney(weekly, { date: day })} a week`;
  const m = multiply(weekly, 52 / 12);
  const major = toMajor(m, day);
  return `${formatMoney(fromMajor(m.currency, major >= 20 ? Math.round(major) : Math.round(major * 20) / 20, day), { date: day })} a month`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Price and rent

/** The area's pull on rent and price, from its own profile and any housing law in force. */
function areaPressureBp(sim: Sim, city: City, area: string): number {
  const profile = neighbourhoodProfile(city, area, yearOfDay(sim.state.day), sim.state.activeLaws, cityEconomyOf(sim, city), areaNow(sim, area, city));
  // Outer commuter towns have cheaper homes than central London. This is a modelled regional gap.
  const regionalDiscount = regionTownIn(city, area)?.housingDiscountBp ?? 0;
  return profile.rentBp - regionalDiscount + (city === sim.state.city ? sim.state.policyModifiers.housingCostBp : 0);
}

const areaFactor = (bp: number): number => Math.max(0.55, Math.min(2.6, 1 + (bp * 1.6) / 10_000));

export const WORK_VALUE: Record<WorkId, number> = { decorate: 0, refurbish: 0, damp: 0, bathroom: 0, heating: 0.03, kitchen: 0.035, glazing: 0.02, attic: 0.09 };

/** The catch still in force: gone once the job that cures it has been done. */
export function openCatch(d: Dwelling): CatchDef {
  const def = CATCHES[d.catch];
  return def.fix && d.works.includes(def.fix) ? { text: '', priceBp: 0, comfort: 0 } : def;
}

const qualityOf = (d: Dwelling): number =>
  1 + (openCatch(d).priceBp + d.quirkBp) / 10_000 + ((d.condition - 60) / 100) * 0.15 + d.works.reduce((t, w) => t + WORK_VALUE[w], 0);

/** Bend a home's own quirk until it prices at a figure already on the books (older saves, purchases made elsewhere). */
export function fitPrice(sim: Sim, d: Dwelling, value: Money): void {
  if (value.units <= 0n) return;
  const quality = qualityOf(d);
  const factor = ratio(value, rawPrice(sim, d));
  d.quirkBp = Math.round(d.quirkBp + quality * (Math.max(0.1, Math.min(20, factor)) - 1) * 10_000);
}

/** What a home is worth today, before an agent rounds it. */
function rawPrice(sim: Sim, d: Dwelling): Money {
  const pressure = areaFactor(areaPressureBp(sim, d.city, d.area));
  return multiply(homePrice(sim, d.city), KINDS[d.kind].price * pressure * Math.max(0.1, qualityOf(d)));
}

/** The price of a home: what it is listed at, what it is valued at, and what it sells for. */
export function dwellingPrice(sim: Sim, d: Dwelling): Money {
  return askingPrice(rawPrice(sim, d), sim.state.day);
}

/** Gross yield in basis points: 4–6% a year, dearer areas at the bottom of it. */
export function yieldBp(sim: Sim, d: Pick<Dwelling, 'kind' | 'city' | 'area'>): number {
  return Math.round(Math.max(425, Math.min(575, 505 + KINDS[d.kind].yieldBp - areaPressureBp(sim, d.city, d.area) * 0.02)));
}

/** The market rent of a home, by the week. */
export function dwellingRent(sim: Sim, d: Dwelling): Money {
  return askingRent(multiply(dwellingPrice(sim, d), yieldBp(sim, d) / 10_000 / 52), d.city, sim.state.day);
}

/** Council, public-housing and municipal rents: a quarter of the market's. */
export const SOCIAL_RENT = 0.25;
export function socialRent(sim: Sim, d: Dwelling): Money {
  return askingRent(multiply(dwellingRent(sim, d), d.hostel ? 0.6 : SOCIAL_RENT), d.city, sim.state.day);
}

/** The going rent for a plain room in an area: what a household pays before it signs for anything of its own. */
export function roomRent(sim: Sim, area = sim.state.player.neighbourhood, city: City = sim.state.city): Money {
  return dwellingRent(sim, typicalDwelling('room', area, city));
}

/** An ordinary home of its kind: no catch, no quirk, fair repair. */
export function typicalDwelling(kind: DwellingKind, area: string, city: City, id = 'typical'): Dwelling {
  return { id, kind, address: '', area, city, builtYear: 1900, sqm: KINDS[kind].sqm[0], garden: false, catch: 'north_facing', quirkBp: -CATCHES.north_facing.priceBp, condition: 60, works: [] };
}

// ---------------------------------------------------------------------------------------------------------------------
// Dealing out homes

const ORDINALS = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth'];

/** How an address is written there: number and Apt, street and floor, or Flat and number. */
const ADDRESS: Record<City, (rng: RandomStream, street: string, kind: DwellingKind, flat: boolean, top: boolean) => string> = {
  new_york: (rng, street, kind, flat, top) => {
    const no = `${rng.int(11, 480)} ${street}`;
    if (kind === 'room') return `${no}, room ${rng.int(1, 9)}`;
    return flat ? `${no}, Apt ${top ? 5 : rng.int(1, 4)}${rng.pick(['A', 'B', 'C', 'D'])}` : no;
  },
  berlin: (rng, street, _kind, flat, top) => {
    const no = `${street} ${rng.int(2, 140)}`;
    return flat ? `${no}, ${top ? 'fourth' : (ORDINALS[rng.int(0, 3)]!).toLowerCase()} floor` : no;
  },
  london: (rng, street, kind, flat, top) => {
    const no = rng.int(2, 160);
    if (kind === 'room') return `Room ${rng.int(1, 8)}, ${no} ${street}`;
    return flat ? `Flat ${top ? rng.int(9, 14) : rng.int(1, 8)}, ${no} ${street}` : `${no} ${street}`;
  },
};

function writeAddress(rng: RandomStream, city: City, kind: DwellingKind, top: boolean): string {
  const street = rng.pick(STREETS[city]);
  const flat = kind === 'room' || kind === 'bedsit' || kind === 'one_bed' || kind === 'two_bed';
  return ADDRESS[city](rng, street, kind, flat, top);
}

/** The share of two-bedroom flats with a garden of their own. */
const GARDEN_FLATS: Record<City, number> = { london: 0.25, new_york: 0, berlin: 0 };

function builtIn(rng: RandomStream, city: City, kind: DwellingKind, year: number): number {
  const spans: [number, number, number][] = city === 'berlin' ? [[1880, 1914, 5], [1950, 1972, 3], [1973, 1995, 1], [2000, 2025, 1]] : [[1870, 1914, 5], [1920, 1939, 3], [1955, 1975, 2], [1980, 2000, 1], [2003, 2025, kind === 'house' ? 1 : 2]];
  const open = spans.filter(([from]) => from < year - 1);
  const [from, to] = rng.weighted((open.length ? open : [spans[0]!]).map((s) => ({ item: s, weight: s[2] })));
  return Math.min(year - 1, rng.int(from, to));
}

function catchesFor(city: City, area: string, kind: DwellingKind, year: number, tenure: 'rent' | 'sale'): CatchId[] {
  return (Object.keys(CATCHES) as CatchId[]).filter((id) => {
    const c = CATCHES[id];
    return (c.from ?? 0) <= year && year <= (c.to ?? 9999) && (!c.cities || c.cities.includes(city)) && (!c.areas || c.areas.includes(area)) && (!c.kinds || c.kinds.includes(kind)) && (!c.tenure || c.tenure === tenure);
  });
}

/** On the market, neighbouring slots step through the catches, so one page is not five homes that face north. */
const pickCatch = (rng: RandomStream, all: CatchId[], turn?: number): CatchId => (turn === undefined ? rng.pick(all) : all[turn % all.length]!);

/** Deal one home from its own named stream: the same key always gives the same home. */
export function dealDwelling(seed: string, key: string, at: { city: City; area: string; kind: DwellingKind; year: number; tenure: 'rent' | 'sale'; plain?: boolean; turn?: number }): Dwelling {
  const rng = createRng(seed, `home:${key}`);
  const id = `dw_${key.replace(/[^a-zA-Z0-9]+/g, '_')}`;
  const def = KINDS[at.kind];
  const theCatch = at.plain ? 'north_facing' : pickCatch(rng, catchesFor(at.city, at.area, at.kind, at.year, at.tenure), at.turn);
  const builtYear = builtIn(rng, at.city, at.kind, at.year);
  const garden = at.kind === 'house' || at.kind === 'big_house' || (at.kind === 'two_bed' && GARDEN_FLATS[at.city] > 0 && rng.chance(GARDEN_FLATS[at.city]));
  return {
    id,
    kind: at.kind,
    address: writeAddress(rng, at.city, at.kind, theCatch === 'top_floor'),
    area: at.area,
    city: at.city,
    builtYear,
    sqm: rng.int(def.sqm[0], def.sqm[1]),
    garden,
    catch: theCatch,
    quirkBp: rng.int(-500, 500),
    condition: CATCHES[theCatch].condition ?? rng.int(50, 80),
    works: at.year - builtYear < 15 && at.year >= 1970 ? ['heating'] : [],
    ...(at.tenure === 'rent' && (at.kind === 'room' || at.kind === 'bedsit') ? { furnished: true } : {}),
  };
}

/** What is always on the market: something at the bottom, something at the top, and several areas between. */
const SLOTS: readonly { kind: DwellingKind; tenure: 'rent' | 'sale'; where: 'own' | 'working' | 'middle' | 'upper'; letOnly?: true }[] = [
  { kind: 'room', tenure: 'rent', where: 'own' },
  { kind: 'room', tenure: 'rent', where: 'middle' },
  { kind: 'bedsit', tenure: 'rent', where: 'working' },
  { kind: 'one_bed', tenure: 'rent', where: 'middle' },
  { kind: 'one_bed', tenure: 'rent', where: 'own' },
  { kind: 'two_bed', tenure: 'rent', where: 'working' },
  { kind: 'house', tenure: 'rent', where: 'middle' },
  { kind: 'two_bed', tenure: 'rent', where: 'upper' },
  { kind: 'bedsit', tenure: 'sale', where: 'working' },
  { kind: 'one_bed', tenure: 'sale', where: 'working' },
  { kind: 'one_bed', tenure: 'sale', where: 'middle' },
  { kind: 'two_bed', tenure: 'sale', where: 'own' },
  { kind: 'two_bed', tenure: 'sale', where: 'middle' },
  { kind: 'house', tenure: 'sale', where: 'working' },
  { kind: 'house', tenure: 'sale', where: 'middle' },
  { kind: 'one_bed', tenure: 'sale', where: 'upper' },
  { kind: 'big_house', tenure: 'sale', where: 'upper' },
  { kind: 'shared_house', tenure: 'sale', where: 'working', letOnly: true },
  { kind: 'shop_flat', tenure: 'sale', where: 'middle', letOnly: true },
];

/** Additive London-region stock: old city listings keep the same slot numbers and RNG keys. */
const REGION_SLOTS = LONDON_REGION_TOWNS.flatMap((town) => [
  { town: town.name, kind: 'house' as const, tenure: 'rent' as const },
  { town: town.name, kind: 'house' as const, tenure: 'sale' as const },
]);
const regionSlots = (city: City) => byCity(city, { london: REGION_SLOTS, new_york: [], berlin: [] });

export const LISTING_MONTHS = 3;
export const monthOf = (day: Day): number => {
  const { year, month } = ymdFromDay(day);
  return year * 12 + month - 1;
};

function dealListing(sim: Sim, slot: number, turn: number): HomeListing {
  const s = sim.state;
  const region = slot >= SLOTS.length ? regionSlots(s.city)[slot - SLOTS.length] : undefined;
  const def = region ? { ...region, where: 'own' as const } : SLOTS[slot]!;
  const firstMonth = turn * LISTING_MONTHS + (slot % LISTING_MONTHS);
  const year = yearOfDay(dayFromYmd(Math.floor(firstMonth / 12), (firstMonth % 12) + 1, 1));
  const key = `${s.city}:${slot}:${turn}`;
  const pick = createRng(s.seed, `home-area:${key}`);
  const areas = neighbourhoodsOf(s.city, year);
  const area = region?.town ?? (def.where === 'own' ? s.player.neighbourhood : pick.pick(areas[def.where].length ? areas[def.where] : areas.working));
  const dwelling = dealDwelling(s.seed, key, { city: s.city, area, kind: def.kind, year, tenure: def.tenure, turn: pick.int(0, 1) + slot * 2 + turn * 5 });
  return {
    id: `li_${dwelling.id}`,
    slot,
    dwelling,
    tenure: def.tenure,
    ...(def.letOnly ? { letOnly: true } : {}),
    price: dwellingPrice(sim, dwelling),
    rentWeekly: dwellingRent(sim, dwelling),
    untilMonth: firstMonth + LISTING_MONTHS,
  };
}

/**
 * The homes on the market this month. Listings already seen keep their address and their asking price until they come
 * off; pure, so opening the page changes nothing. `keepMarket` stores the result when the month turns or a deal is done.
 */
export function listings(sim: Sim): HomeListing[] {
  const month = monthOf(sim.state.day);
  const kept = sim.state.home?.market;
  const live = kept && kept.city === sim.state.city ? kept : undefined;
  if (live?.month === month) {
    const current = live.items.filter((l) => !live.taken.includes(l.id));
    if (!regionSlots(sim.state.city).length) return current;
    // Old saves have a cached market made before the outer-town stock existed. Add only missing regional slots.
    const missing = REGION_SLOTS.flatMap((_, index) => {
      const slot = SLOTS.length + index;
      if (live.items.some((item) => item.slot === slot)) return [];
      const item = dealListing(sim, slot, Math.floor((month - (slot % LISTING_MONTHS)) / LISTING_MONTHS));
      return live.taken.includes(item.id) ? [] : [item];
    });
    return [...current, ...missing];
  }
  const out: HomeListing[] = [];
  const slotCount = SLOTS.length + regionSlots(sim.state.city).length;
  for (let slot = 0; slot < slotCount; slot++) {
    const old = live?.items.find((l) => l.slot === slot && l.untilMonth > month);
    const item = old ?? dealListing(sim, slot, Math.floor((month - (slot % LISTING_MONTHS)) / LISTING_MONTHS));
    if (!live?.taken.includes(item.id)) out.push(item);
  }
  return out;
}

/** Store the month's listings (and what has been taken) on the save. */
export function keepMarket(sim: Sim, takenId?: string): void {
  const home = sim.state.home;
  if (!home) return;
  const items = listings(sim);
  const taken = home.market?.city === sim.state.city ? home.market.taken.slice(-40) : [];
  if (takenId) taken.push(takenId);
  home.market = { city: sim.state.city, month: monthOf(sim.state.day), items: items.filter((l) => l.id !== takenId), taken };
}

/** The money of the country a home stands in, turned into what is in the player's purse. */
export const inPurse = (sim: Sim, m: Money): Money =>
  m.currency === sim.state.player.money.currency ? m : sim.economy.convert(m, sim.state.player.money.currency, sim.state.day);
