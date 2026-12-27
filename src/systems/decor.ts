/**
 * Decorating (docs/HOME_REDESIGN.md, round 2): the colour a piece is bought in, and the paint, paper, tiles and floors of
 * each room, all from the years they were sold in. Owners decorate as they please. Tenants ask first: a private landlord
 * or the housing office says yes or no and remembers it for a year. Decorating anyway is allowed, and costs the deposit
 * when the keys go back.
 */
import { yearOfDay, type Day } from '../engine/calendar';
import { formatMoney, min, multiply, sub, zero, type Money } from '../engine/money';
import { ageOf, type Sim } from '../engine/sim';
import type { GameState } from '../engine/state';
import type { City, Country } from '../world/historyTypes';
import type { Dwelling } from './homeTypes';
import type { Art, FurnitureModel } from './furniture';
import { TILE_M, type FloorPlan, type PlanKind } from './floorPlan';
import { askingPrice, inPurse } from './homeMarket';
import { homeOf, placeOf } from './homeState';
import { planOf } from './placement';
import { streamFor } from './lettings';

export interface Finish { id: string; name: string; colour: string; from: number; to: number }
const fin = (id: string, name: string, colour: string, from = 1900, to = 9999): Finish => ({ id, name, colour, from, to });

// ---------------------------------------------------------------------------------------------------------------------
// What a piece is made in

const WOODS: Finish[] = [fin('walnut', 'Walnut', '#5a3a26', 1900, 1975), fin('oak', 'Oak', '#9a7446'), fin('mahogany', 'Mahogany', '#6b2f22', 1900, 1965), fin('teak', 'Teak', '#a0603a', 1953, 1982), fin('pine', 'Pine', '#d2a96a', 1970, 2012), fin('black_ash', 'Black ash', '#2b2a28', 1984, 2001), fin('white', 'White', '#ece8df', 1985), fin('birch', 'Birch', '#dcc59a', 1992), fin('walnut_new', 'Walnut', '#5f4330', 2012)];
const FABRICS: Finish[] = [fin('moquette_brown', 'Brown moquette', '#6a4a35', 1900, 1965), fin('moquette_green', 'Green moquette', '#4d5e3a', 1900, 1965), fin('tweed', 'Grey tweed', '#77746c', 1950, 1975), fin('mustard', 'Mustard', '#c4962f', 1964, 1982), fin('orange', 'Burnt orange', '#b5552a', 1966, 1980), fin('avocado', 'Avocado', '#7d8a3f', 1966, 1982), fin('brown_cord', 'Brown cord', '#5c4130', 1970, 1985), fin('peach', 'Peach', '#e3a98a', 1982, 1994), fin('dusky_pink', 'Dusky pink', '#c9908f', 1983, 1995), fin('navy', 'Navy', '#2d3a5c', 1988, 2010), fin('cream', 'Cream', '#e9dfc8', 1990), fin('charcoal', 'Charcoal', '#45474a', 2000), fin('grey', 'Pale grey', '#a9acae', 2006), fin('teal', 'Teal', '#2f6f73', 2014), fin('green_velvet', 'Green velvet', '#2f5a45', 2017)];
const ENAMELS: Finish[] = [fin('cream_enamel', 'Cream enamel', '#e8dcc0', 1900, 1965), fin('white_enamel', 'White', '#f2f2ee'), fin('harvest_gold', 'Harvest gold', '#c99a3c', 1966, 1982), fin('avocado_enamel', 'Avocado', '#7f8b45', 1966, 1982), fin('brown_enamel', 'Brown', '#5d4636', 1974, 1986), fin('steel', 'Stainless steel', '#b8bcbf', 1998), fin('black', 'Black', '#26272a', 2008)];
const RUGS: Finish[] = [fin('rug_red', 'Red and brown', '#8a3b2c', 1900, 1975), fin('rug_orange', 'Orange and brown', '#b0642c', 1962, 1985), fin('rug_green', 'Green', '#55703f', 1965, 1990), fin('rug_blue', 'Blue', '#3f5a80', 1975), fin('rug_cream', 'Cream', '#e6dcc4', 1985), fin('rug_grey', 'Grey', '#8f9396', 2005)];

const WOOD_ART: ReadonlySet<Art> = new Set<Art>(['iron_bed', 'pine_bed', 'low_bed', 'kitchen_chairs', 'dining_table', 'coffee_table', 'gateleg', 'bookcase', 'wardrobe', 'flat_shelves', 'writing_desk', 'computer_desk', 'piano', 'radiogram', 'bench', 'toy_box']);
const FABRIC_ART: ReadonlySet<Art> = new Set<Art>(['armchair', 'settee', 'corner_sofa', 'beanbag', 'divan']);
const ENAMEL_ART: ReadonlySet<Art> = new Set<Art>(['gas_cooker', 'electric_oven', 'fridge', 'fridge_freezer', 'twin_tub', 'washing_machine', 'range']);
const RUG_ART: ReadonlySet<Art> = new Set<Art>(['rag_rug', 'swirl_rug', 'plain_rug', 'bath_mat']);

/** The colours and materials a piece was sold in that year; empty when it only ever came one way. */
export function finishesFor(model: Pick<FurnitureModel, 'art' | 'id'>, year: number): Finish[] {
  const list = WOOD_ART.has(model.art) ? WOODS : FABRIC_ART.has(model.art) ? FABRICS : ENAMEL_ART.has(model.art) ? ENAMELS : RUG_ART.has(model.art) ? RUGS : [];
  if (model.id === 'iron_bed') return [];
  return list.filter((f) => f.from <= year && year <= f.to);
}

const ALL_FINISHES: Readonly<Record<string, Finish>> = Object.fromEntries([...WOODS, ...FABRICS, ...ENAMELS, ...RUGS].map((f) => [f.id, f]));
/** The finish a piece shows: the one chosen, or the first it was sold in that year. */
export function finishOf(model: Pick<FurnitureModel, 'art' | 'id'>, chosen: string | undefined, boughtYear: number): Finish | undefined {
  return (chosen ? ALL_FINISHES[chosen] : undefined) ?? finishesFor(model, boughtYear)[0];
}

// ---------------------------------------------------------------------------------------------------------------------
// Walls and floors

export interface Surface extends Finish {
  kind: 'paint' | 'paper' | 'tiles' | 'boards' | 'lino' | 'carpet' | 'parquet' | 'laminate' | 'stone';
  /** Weeks of average pay per square metre, fitted. */
  weeks: number;
  /** Only in these rooms; all indoor rooms when absent. */
  rooms?: PlanKind[];
  pattern?: 'floral' | 'atomic' | 'geometric' | 'woodchip' | 'stripe' | 'plain';
}
const sur = (id: string, name: string, colour: string, kind: Surface['kind'], weeks: number, from = 1900, to = 9999, more: Partial<Surface> = {}): Surface => ({ id, name, colour, kind, weeks, from, to, ...more });
const WET: PlanKind[] = ['kitchen', 'bath'];

export const WALLS: readonly Surface[] = [
  sur('distemper', 'Cream distemper', '#e4d8b6', 'paint', 0.004, 1900, 1962),
  sur('floral_paper', 'Floral paper', '#7a4f57', 'paper', 0.012, 1900, 1966, { pattern: 'floral' }),
  sur('atomic_paper', 'Atomic-pattern paper', '#4f7a80', 'paper', 0.014, 1954, 1970, { pattern: 'atomic' }),
  sur('geometric_paper', 'Bold geometric paper', '#b0642c', 'paper', 0.014, 1965, 1983, { pattern: 'geometric' }),
  sur('woodchip', 'Woodchip, painted magnolia', '#efe3c8', 'paper', 0.008, 1970, 2002, { pattern: 'woodchip' }),
  sur('stripe_paper', 'Regency stripe', '#7d3f4a', 'paper', 0.014, 1984, 2000, { pattern: 'stripe' }),
  sur('magnolia', 'Magnolia emulsion', '#f1e7cf', 'paint', 0.004, 1975),
  sur('white_paint', 'Brilliant white', '#f7f6f1', 'paint', 0.004),
  sur('sage', 'Sage green', '#a7b39a', 'paint', 0.005, 1995),
  sur('grey_paint', 'Pale grey', '#c9ccca', 'paint', 0.005, 2008),
  sur('dark_green', 'Deep green', '#2f4a3b', 'paint', 0.005, 2016),
  sur('feature_paper', 'Feature wallpaper', '#8a6f9c', 'paper', 0.018, 2005, 9999, { pattern: 'floral' }),
  sur('white_tiles', 'White tiles', '#eef0ee', 'tiles', 0.05, 1900, 9999, { rooms: WET }),
  sur('patterned_tiles', 'Patterned tiles', '#a4743c', 'tiles', 0.05, 1962, 1988, { rooms: WET }),
  sur('metro_tiles', 'Metro tiles', '#f2f2ef', 'tiles', 0.06, 2008, 9999, { rooms: WET }),
];

export const FLOORS: readonly Surface[] = [
  sur('boards', 'Bare boards', '#8a6744', 'boards', 0.004),
  sur('lino', 'Linoleum', '#7b6a4a', 'lino', 0.02, 1900, 1985),
  sur('carpet_red', 'Patterned carpet', '#8a3b2c', 'carpet', 0.05, 1950, 1990),
  sur('carpet_brown', 'Brown carpet', '#6a4e36', 'carpet', 0.04, 1965, 1992),
  sur('carpet_beige', 'Beige carpet', '#c2ab86', 'carpet', 0.035, 1980),
  sur('carpet_grey', 'Grey carpet', '#8d8f92', 'carpet', 0.035, 2002),
  sur('parquet', 'Oak parquet', '#9a7446', 'parquet', 0.08),
  sur('sanded', 'Sanded boards', '#b48a5c', 'boards', 0.015, 1975),
  sur('laminate', 'Laminate', '#b89466', 'laminate', 0.025, 1994),
  sur('vinyl', 'Cushioned vinyl', '#cdbf9e', 'lino', 0.02, 1970, 9999, { rooms: WET }),
  sur('quarry_tiles', 'Quarry tiles', '#8f4630', 'stone', 0.06, 1900, 9999, { rooms: WET }),
  sur('floor_tiles', 'Ceramic tiles', '#d9d6cf', 'stone', 0.06, 1975, 9999, { rooms: WET }),
];
const SURFACES: Readonly<Record<string, Surface>> = Object.fromEntries([...WALLS, ...FLOORS].map((f) => [f.id, f]));
export const surface = (id: string | undefined): Surface | undefined => (id ? SURFACES[id] : undefined);

/** What is on sale for a wall or floor of a room this year. */
export function surfacesFor(part: 'wall' | 'floor', kind: PlanKind, year: number): Surface[] {
  return (part === 'wall' ? WALLS : FLOORS).filter((f) => f.from <= year && year <= f.to && (!f.rooms || f.rooms.includes(kind)));
}

/** Cities whose old flats were laid with parquet in the good rooms. */
const PARQUET_OLD: Record<City, boolean> = { london: false, new_york: false, berlin: true };
/** How likely a private landlord is to let a tenant decorate. */
const LANDLORD_YES: Record<Country, number> = { UK: 0.5, US: 0.5, DE: 0.7 };

/** What a room was left with when nobody chose: the fashion of the years it was last done, and what such homes had. */
export function surfaceOf(d: Pick<Dwelling, 'decor' | 'builtYear' | 'city' | 'id'>, room: { id: string; kind: PlanKind }, part: 'wall' | 'floor', lastDone: number): Surface {
  const chosen = surface(d.decor?.[room.id]?.[part]);
  if (chosen) return chosen;
  const year = Math.max(d.builtYear, lastDone);
  if (part === 'wall') {
    if (room.kind === 'bath' || room.kind === 'kitchen') return SURFACES[year < 1962 || year > 2008 ? 'white_tiles' : year < 1988 ? 'patterned_tiles' : 'white_tiles']!;
    const fashion = surfacesFor('wall', room.kind, year).filter((f) => f.kind !== 'tiles' && f.id !== 'white_paint');
    return fashion.at(-1) ?? SURFACES['white_paint']!;
  }
  if (room.kind === 'bath' || room.kind === 'kitchen') return SURFACES[year < 1970 ? 'lino' : 'vinyl']!;
  // Berlin's old flats have parquet in the good rooms; everywhere else wears what the decade laid.
  if (PARQUET_OLD[d.city] && d.builtYear < 1919 && (room.kind === 'living' || room.kind === 'dining')) return SURFACES['parquet']!;
  if (year < 1960) return SURFACES[room.kind === 'living' ? 'lino' : 'boards']!;
  return SURFACES[year < 1980 ? 'carpet_brown' : year < 2002 ? 'carpet_beige' : year < 2010 ? 'laminate' : 'carpet_grey']!;
}

// ---------------------------------------------------------------------------------------------------------------------
// Doing a room

/** Square metres of wall in a room (doors and windows are not taken off: the decorator charges for them anyway). */
export function wallArea(plan: FloorPlan, roomId: string): number {
  const r = plan.rooms.find((x) => x.id === roomId);
  return r ? 2 * (r.w + r.d) * TILE_M * plan.ceilingM : 0;
}
export function floorAreaOf(plan: FloorPlan, roomId: string): number {
  const r = plan.rooms.find((x) => x.id === roomId);
  return r ? r.w * r.d * TILE_M * TILE_M : 0;
}

export function decorCost(sim: Sim, roomId: string, part: 'wall' | 'floor', id: string): Money {
  const plan = planOf(sim.state);
  const f = surface(id);
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (!f) return zero(awe.currency);
  const area = part === 'wall' ? wallArea(plan, roomId) : floorAreaOf(plan, roomId);
  return inPurse(sim, askingPrice(multiply(awe, f.weeks * area), sim.state.day));
}

/** Who says yes to changing the walls. */
type Say = 'yours' | 'ask' | 'yes' | 'no' | 'never';
export function consentOf(s: GameState): Say {
  const place = placeOf(s);
  if (place.status === 'own') return 'yours';
  if (place.furnish !== 'all' || place.status === 'room' || place.status === 'social' || place.dwelling.hostel) return 'never';
  const asked = place.dwelling.consent;
  if (asked && s.day - asked.day < 365) return asked.yes ? 'yes' : 'no';
  return 'ask';
}

const WHO: Record<string, string> = { council: 'the housing office', rented: 'the landlord' };

/** Ask whoever owns the place whether you may decorate. The answer stands for a year. */
export function askToDecorate(sim: Sim): { ok: boolean; message: string } {
  const s = sim.state;
  const place = placeOf(s);
  const say = consentOf(s);
  if (say === 'yours') return { ok: false, message: 'It is yours. Nobody needs asking.' };
  if (say === 'never') return { ok: false, message: 'This is not a place you can decorate.' };
  if (say !== 'ask') return { ok: false, message: `You asked already: ${say === 'yes' ? 'yes' : 'no'}.` };
  const who = WHO[place.status] ?? 'the landlord';
  // Council officers say yes to the plain jobs; private landlords are a mixed lot, German ones used to tenants painting.
  const chance = place.status === 'council' ? 0.75 : LANDLORD_YES[s.country];
  const yes = streamFor(sim, `decorate:${place.dwelling.id}:${Math.floor(s.day / 365)}`).next() < chance;
  place.dwelling.consent = { yes, day: s.day };
  return { ok: true, message: yes ? `You write to ${who}. The answer is yes, so long as it is nothing too bright.` : `You write to ${who}. The answer is no. The walls are to stay as they are.` };
}

export function decorBlocker(sim: Sim, roomId: string, part: 'wall' | 'floor', id: string, anyway = false): string | undefined {
  const s = sim.state;
  if (ageOf(s.player, s.day) < 18) return 'Not until you have walls of your own.';
  const plan = planOf(s);
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room || !room.furnishable || room.outdoor) return 'There is nothing to decorate there.';
  const say = consentOf(s);
  if (say === 'never') return 'This is not a place you can decorate.';
  if (say === 'ask' && !anyway) return 'Ask first.';
  if (say === 'no' && !anyway) return 'The answer was no.';
  if (!surfacesFor(part, room.kind, yearOfDay(s.day)).some((f) => f.id === id)) return 'Not in the shops.';
  const cost = decorCost(sim, roomId, part, id);
  if (s.player.money.units < cost.units) return `You are ${formatMoney(sub(cost, s.player.money), { date: s.day })} short.`;
  return undefined;
}

/** Paint, paper, tile or lay a floor in a room. A tenant who never got a yes may do it anyway. */
export function decorate(sim: Sim, roomId: string, part: 'wall' | 'floor', id: string, anyway = false): { ok: boolean; message: string } {
  const why = decorBlocker(sim, roomId, part, id, anyway);
  if (why) return { ok: false, message: why };
  const s = sim.state;
  const d = placeOf(s).dwelling;
  const cost = decorCost(sim, roomId, part, id);
  s.player.money = sub(s.player.money, cost);
  const unasked = consentOf(s) === 'ask' || consentOf(s) === 'no';
  const entry = (d.decor ??= {})[roomId] ??= { year: yearOfDay(s.day) };
  entry[part] = id;
  entry.year = yearOfDay(s.day);
  if (unasked) entry.unapproved = true;
  homeOf(sim);
  const name = surface(id)!.name.toLowerCase();
  return { ok: true, message: `${name.replace(/^./, (c) => c.toUpperCase())}, ${formatMoney(cost, { date: s.day })}.${unasked ? ' Nobody said you could. It will look lovely until the inspection.' : ''}` };
}

/** What a landlord keeps from the deposit for walls and floors changed without a yes: the cost of putting them back. */
export function decorCharge(sim: Sim, deposit: Money): Money {
  const d = sim.state.home?.dwelling;
  let owed = zero(deposit.currency);
  for (const [roomId, e] of Object.entries(d?.decor ?? {})) {
    if (!e.unapproved) continue;
    if (e.wall) owed = { ...owed, units: owed.units + decorCost(sim, roomId, 'wall', 'magnolia').units };
    if (e.floor) owed = { ...owed, units: owed.units + decorCost(sim, roomId, 'floor', 'carpet_beige').units };
  }
  return min(owed, deposit);
}

/** The year a room was last done, for its look. */
export const lastDone = (d: Dwelling, roomId: string, since?: Day): number => d.decor?.[roomId]?.year ?? (since !== undefined ? yearOfDay(since) - 9 : d.builtYear);
