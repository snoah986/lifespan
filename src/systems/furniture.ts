/**
 * Furniture: real things with an era, a price in weeks of local pay, a place in the room and a small honest effect. They
 * are bought with money, wear out, are carried from home to home and fetch less than anybody hoped. Brands are parodies.
 */
import { yearOfDay, type Day } from '../engine/calendar';
import { formatMoney, multiply, sub, zero, type Money } from '../engine/money';
import { ageOf, type Sim } from '../engine/sim';
import type { GameState } from '../engine/state';
import type { FurnitureItem } from './homeTypes';
import { homeOf, placeOf, roomsOf, type Room, type RoomType } from './homeState';
import { findSpot, placedIn, planOf, spotBlocker, turned } from './placement';
import type { Spot } from './floorPlan';
import { finishesFor } from './decor';
import { askingPrice, inPurse } from './homeMarket';

export type Slot = 'bed' | 'seat' | 'table' | 'light' | 'rug' | 'screen' | 'music' | 'wall' | 'plant' | 'storage' | 'desk' | 'cooker' | 'fridge' | 'washer' | 'heat' | 'outside' | 'play' | 'fittings';
export const SLOT_WORD: Record<Slot, string> = {
  bed: 'Bed', seat: 'Seat', table: 'Table', light: 'Light', rug: 'Floor', screen: 'Screen', music: 'Music', wall: 'Wall', plant: 'Plant', storage: 'Storage', desk: 'Desk', cooker: 'Cooker', fridge: 'Cold food', washer: 'Washing', heat: 'Heat', outside: 'Outside', play: 'Play', fittings: 'Fittings',
};

/** The drawing the cutaway uses for it (src/ui/home/furnitureArt.tsx). */
export type Art =
  | 'iron_bed' | 'divan' | 'pine_bed' | 'low_bed' | 'armchair' | 'settee' | 'corner_sofa' | 'beanbag' | 'kitchen_chairs' | 'dining_table' | 'coffee_table'
  | 'gateleg' | 'standard_lamp' | 'lava_lamp' | 'uplighter' | 'smart_lamp' | 'rag_rug' | 'swirl_rug' | 'plain_rug' | 'wireless' | 'bush_tv' | 'colour_tv' | 'flat_tv'
  | 'gramophone' | 'radiogram' | 'hifi' | 'speaker' | 'piano' | 'picture' | 'ducks' | 'poster' | 'mirror' | 'aspidistra' | 'cheese_plant' | 'fig' | 'bookcase' | 'wardrobe'
  | 'flat_shelves' | 'writing_desk' | 'computer_desk' | 'range' | 'gas_cooker' | 'electric_oven' | 'meat_safe' | 'fridge' | 'fridge_freezer' | 'twin_tub' | 'washing_machine'
  | 'paraffin' | 'gas_fire' | 'oil_radiator' | 'bench' | 'swing' | 'barbecue' | 'toy_box' | 'train_set' | 'bath_mat' | 'towel_rail';

export interface FurnitureModel {
  id: string;
  name: string;
  slot: Slot;
  rooms: RoomType[];
  art: Art;
  from: number;
  to: number;
  /** Price in weeks of average pay. */
  weeks: number;
  comfort: number;
  mood: number;
  company: number;
  /** Years of ordinary use. */
  years: number;
  line: string;
  /** Something a child may buy for their own room. */
  kids?: boolean;
}

const BEDS: RoomType[] = ['bed', 'bedsit'];
const SIT: RoomType[] = ['living', 'bedsit'];
const ANY: RoomType[] = ['living', 'bedsit', 'bed', 'dining', 'study'];

const F = (id: string, m: Omit<FurnitureModel, 'id'>): FurnitureModel => ({ id, ...m });

export const MODELS: readonly FurnitureModel[] = [
  // Beds
  F('iron_bed', { name: 'Iron bedstead', slot: 'bed', rooms: BEDS, art: 'iron_bed', from: 1900, to: 1962, weeks: 0.9, comfort: 3, mood: 0, company: 0, years: 40, line: 'Sprung in 1911 and still discussing it.' }),
  F('divan', { name: 'Slumbermere divan', slot: 'bed', rooms: BEDS, art: 'divan', from: 1950, to: 2005, weeks: 1.6, comfort: 6, mood: 1, company: 0, years: 14, line: 'Interior sprung, with a headboard nobody asked for.' }),
  F('pine_bed', { name: 'Stripped-pine bed', slot: 'bed', rooms: BEDS, art: 'pine_bed', from: 1974, to: 2012, weeks: 0.7, comfort: 4, mood: 1, company: 0, years: 12, line: 'Everybody had one. Everybody’s creaked.' }),
  F('low_bed', { name: 'Natt bed, flat-packed', slot: 'bed', rooms: BEDS, art: 'low_bed', from: 1990, to: 9999, weeks: 0.45, comfort: 5, mood: 1, company: 0, years: 9, line: 'Two people, four hours, one bolt left over.' }),
  F('cloud_bed', { name: 'Nimbus mattress in a box', slot: 'bed', rooms: BEDS, art: 'low_bed', from: 2014, to: 9999, weeks: 1.3, comfort: 9, mood: 2, company: 0, years: 11, line: 'Arrives rolled up. Exhales for a day and a half.' }),
  // Seats
  F('fireside_chair', { name: 'Fireside chair', slot: 'seat', rooms: [...SIT, 'study'], art: 'armchair', from: 1900, to: 1970, weeks: 0.7, comfort: 4, mood: 1, company: 0, years: 25, line: 'Moquette, wooden arms, a view of the grate.' }),
  F('settee', { name: 'H-Plan settee', slot: 'seat', rooms: SIT, art: 'settee', from: 1953, to: 1985, weeks: 2.6, comfort: 6, mood: 1, company: 2, years: 20, line: 'Teak legs. It is the future, on the never-never.' }),
  F('leather_sofa', { name: 'Ambassador leather suite', slot: 'seat', rooms: SIT, art: 'corner_sofa', from: 1980, to: 9999, weeks: 3.2, comfort: 7, mood: 1, company: 3, years: 16, line: 'Cold in January, adhesive in July.' }),
  F('klipp_sofa', { name: 'Klumpen sofa, flat-packed', slot: 'seat', rooms: SIT, art: 'settee', from: 1988, to: 9999, weeks: 0.8, comfort: 5, mood: 1, company: 2, years: 8, line: 'The cover comes off to be washed. It has never been washed.' }),
  F('beanbag', { name: 'Beanbag', slot: 'seat', rooms: [...SIT, 'bed'], art: 'beanbag', from: 1970, to: 9999, weeks: 0.15, comfort: 1, mood: 1, company: 1, years: 6, kids: true, line: 'Easy to get into.' }),
  // Tables
  F('gateleg', { name: 'Gateleg table and two chairs', slot: 'table', rooms: ['kitchen', 'bedsit', 'dining', 'living'], art: 'gateleg', from: 1900, to: 1975, weeks: 0.8, comfort: 2, mood: 0, company: 2, years: 40, line: 'Seats four if nobody breathes in.' }),
  F('formica_table', { name: 'Formitop table and chairs', slot: 'table', rooms: ['kitchen', 'dining', 'bedsit'], art: 'kitchen_chairs', from: 1955, to: 1990, weeks: 0.6, comfort: 2, mood: 1, company: 2, years: 20, line: 'Yellow. Wipes clean. Outlives everyone.' }),
  F('dining_table', { name: 'Oak table for six', slot: 'table', rooms: ['dining', 'living', 'kitchen'], art: 'dining_table', from: 1900, to: 9999, weeks: 2.8, comfort: 3, mood: 1, company: 5, years: 60, line: 'For Christmas, homework and difficult conversations.' }),
  F('coffee_table', { name: 'Smoked-glass coffee table', slot: 'table', rooms: ['living'], art: 'coffee_table', from: 1968, to: 9999, weeks: 0.4, comfort: 2, mood: 0, company: 1, years: 15, line: 'At exactly shin height.' }),
  F('flat_table', { name: 'Bord table, flat-packed', slot: 'table', rooms: ['kitchen', 'dining', 'bedsit'], art: 'kitchen_chairs', from: 1990, to: 9999, weeks: 0.2, comfort: 2, mood: 0, company: 2, years: 9, line: 'Level, if you fold the instructions under one leg.' }),
  // Light
  F('standard_lamp', { name: 'Standard lamp with a fringe', slot: 'light', rooms: ANY, art: 'standard_lamp', from: 1900, to: 1980, weeks: 0.3, comfort: 2, mood: 1, company: 0, years: 25, line: 'Kinder than the bulb on the ceiling.' }),
  F('lava_lamp', { name: 'Astra Glow lamp', slot: 'light', rooms: ANY, art: 'lava_lamp', from: 1964, to: 9999, weeks: 0.12, comfort: 0, mood: 2, company: 0, years: 10, kids: true, line: 'Gives almost no light and a great deal of pleasure.' }),
  F('uplighter', { name: 'Halogen uplighter', slot: 'light', rooms: ANY, art: 'uplighter', from: 1985, to: 2015, weeks: 0.12, comfort: 2, mood: 0, company: 0, years: 8, line: 'Illuminates the ceiling and the moths.' }),
  F('smart_lamp', { name: 'Lumo lamp', slot: 'light', rooms: ANY, art: 'smart_lamp', from: 2013, to: 9999, weeks: 0.08, comfort: 2, mood: 1, company: 0, years: 8, kids: true, line: 'Sixteen million colours. You use the one.' }),
  // Floor
  F('rag_rug', { name: 'Rag rug', slot: 'rug', rooms: ANY, art: 'rag_rug', from: 1900, to: 1965, weeks: 0.12, comfort: 2, mood: 0, company: 0, years: 15, line: 'Made of everybody’s old coats.' }),
  F('swirl_carpet', { name: 'Swirl-pattern carpet', slot: 'rug', rooms: ANY, art: 'swirl_rug', from: 1958, to: 1992, weeks: 1.4, comfort: 4, mood: 1, company: 0, years: 15, line: 'Orange and brown. Hides anything, including the cat.' }),
  F('plain_rug', { name: 'Wool rug', slot: 'rug', rooms: ANY, art: 'plain_rug', from: 1975, to: 9999, weeks: 0.4, comfort: 3, mood: 1, company: 0, years: 12, kids: true, line: 'Warm underfoot, and the wine stain faces the wall.' }),
  // Screen
  F('wireless', { name: 'Eckington wireless', slot: 'screen', rooms: [...SIT, 'kitchen'], art: 'wireless', from: 1930, to: 1962, weeks: 1.8, comfort: 1, mood: 2, company: 3, years: 20, line: 'Takes a minute to warm up, like most of the family.' }),
  F('bush_tv', { name: 'Hedgerow 12-inch television', slot: 'screen', rooms: SIT, art: 'bush_tv', from: 1950, to: 1972, weeks: 5.5, comfort: 1, mood: 3, company: 5, years: 12, line: 'The street will want to come round.' }),
  F('colour_tv', { name: 'Fergus colour television', slot: 'screen', rooms: SIT, art: 'colour_tv', from: 1968, to: 2006, weeks: 3.5, comfort: 1, mood: 3, company: 3, years: 11, line: 'Everybody on it is slightly orange.' }),
  F('portable_tv', { name: 'Portable television', slot: 'screen', rooms: ['bed', 'bedsit', 'kitchen'], art: 'bush_tv', from: 1978, to: 2006, weeks: 0.6, comfort: 1, mood: 2, company: 0, years: 9, kids: true, line: 'With an aerial that must be held.' }),
  F('flat_tv', { name: 'Pansung flat television', slot: 'screen', rooms: [...SIT, 'bed'], art: 'flat_tv', from: 2005, to: 9999, weeks: 0.7, comfort: 2, mood: 3, company: 2, years: 8, line: 'Larger than the window and better informed.' }),
  // Music
  F('gramophone', { name: 'Wind-up gramophone', slot: 'music', rooms: ANY, art: 'gramophone', from: 1900, to: 1956, weeks: 1.1, comfort: 0, mood: 2, company: 3, years: 30, line: 'Three minutes a side, then somebody has to get up.' }),
  F('danset', { name: 'Dancetta record player', slot: 'music', rooms: ANY, art: 'gramophone', from: 1956, to: 1975, weeks: 0.9, comfort: 0, mood: 3, company: 2, years: 12, kids: true, line: 'Stacks ten singles and scratches nine.' }),
  F('radiogram', { name: 'Walnut radiogram', slot: 'music', rooms: SIT, art: 'radiogram', from: 1948, to: 1972, weeks: 4, comfort: 1, mood: 3, company: 4, years: 20, line: 'A sideboard that sings.' }),
  F('hifi', { name: 'Stacked hi-fi', slot: 'music', rooms: ANY, art: 'hifi', from: 1976, to: 2008, weeks: 1.8, comfort: 0, mood: 4, company: 2, years: 14, line: 'Four boxes, sixty lights and a lead that is never long enough.' }),
  F('wifi_speaker', { name: 'Sonnos speaker', slot: 'music', rooms: [...ANY, 'kitchen'], art: 'speaker', from: 2010, to: 9999, weeks: 0.3, comfort: 1, mood: 2, company: 1, years: 7, kids: true, line: 'Plays anything ever recorded. You play the same four albums.' }),
  F('piano', { name: 'Upright piano', slot: 'music', rooms: ['living', 'dining'], art: 'piano', from: 1900, to: 9999, weeks: 5, comfort: 0, mood: 4, company: 6, years: 80, line: 'Out of tune in a way the whole family knows by heart.' }),
  // Wall
  F('framed_print', { name: 'Framed print of a stag', slot: 'wall', rooms: ANY, art: 'picture', from: 1900, to: 1985, weeks: 0.15, comfort: 1, mood: 1, company: 0, years: 40, line: 'He has seen everything that has happened in here.' }),
  F('flying_ducks', { name: 'Three flying ducks', slot: 'wall', rooms: ['living', 'bedsit', 'dining', 'kitchen'], art: 'ducks', from: 1938, to: 1990, weeks: 0.1, comfort: 0, mood: 2, company: 0, years: 60, line: 'Heading for the window since before the war.' }),
  F('poster', { name: 'Band poster', slot: 'wall', rooms: ['bed', 'bedsit', 'study'], art: 'poster', from: 1963, to: 9999, weeks: 0.02, comfort: 0, mood: 1, company: 0, years: 5, kids: true, line: 'Up with drawing pins. The wall will remember.' }),
  F('big_mirror', { name: 'Overmantel mirror', slot: 'wall', rooms: ANY, art: 'mirror', from: 1900, to: 9999, weeks: 0.5, comfort: 1, mood: 1, company: 0, years: 60, line: 'Doubles the room, and everyone in it.' }),
  // Plants
  F('aspidistra', { name: 'Aspidistra', slot: 'plant', rooms: ANY, art: 'aspidistra', from: 1900, to: 1968, weeks: 0.05, comfort: 0, mood: 1, company: 1, years: 30, line: 'Impossible to kill. People have tried.' }),
  F('cheese_plant', { name: 'Swiss cheese plant', slot: 'plant', rooms: ANY, art: 'cheese_plant', from: 1965, to: 9999, weeks: 0.08, comfort: 1, mood: 1, company: 1, years: 15, kids: true, line: 'It would like your room, in time.' }),
  F('fig', { name: 'Fiddle-leaf fig', slot: 'plant', rooms: ANY, art: 'fig', from: 2012, to: 9999, weeks: 0.08, comfort: 1, mood: 1, company: 0, years: 2, line: 'Dies if you look at it, and if you do not.' }),
  // Storage
  F('wardrobe', { name: 'Walnut wardrobe', slot: 'storage', rooms: ['bed', 'bedsit'], art: 'wardrobe', from: 1900, to: 1985, weeks: 1.6, comfort: 3, mood: 0, company: 0, years: 50, line: 'Went up the stairs once and will not come down.' }),
  F('bookcase', { name: 'Oak bookcase', slot: 'storage', rooms: ['living', 'study', 'dining', 'bedsit', 'bed'], art: 'bookcase', from: 1900, to: 9999, weeks: 1.1, comfort: 2, mood: 2, company: 0, years: 50, line: 'Two hundred books, of which you will admit to finishing sixty.' }),
  F('flat_shelves', { name: 'Billig shelves, flat-packed', slot: 'storage', rooms: [...ANY, 'kitchen'], art: 'flat_shelves', from: 1984, to: 9999, weeks: 0.15, comfort: 2, mood: 0, company: 0, years: 10, kids: true, line: 'Leaning, but then so is the wall.' }),
  // Desks
  F('writing_desk', { name: 'Writing desk', slot: 'desk', rooms: ['study', 'bed', 'bedsit', 'living'], art: 'writing_desk', from: 1900, to: 9999, weeks: 0.9, comfort: 1, mood: 1, company: 0, years: 50, kids: true, line: 'One drawer sticks. It has the letters in it.' }),
  F('computer_desk', { name: 'Computer desk with a sliding tray', slot: 'desk', rooms: ['study', 'bed', 'bedsit', 'living'], art: 'computer_desk', from: 1986, to: 9999, weeks: 0.2, comfort: 1, mood: 1, company: 0, years: 9, kids: true, line: 'Wood, in the sense that it is brown.' }),
  // Kitchen
  F('range', { name: 'Black-leaded range', slot: 'cooker', rooms: ['kitchen', 'bedsit'], art: 'range', from: 1900, to: 1955, weeks: 1.5, comfort: 3, mood: 0, company: 1, years: 40, line: 'Cooks the dinner, heats the room, blackens the cook.' }),
  F('gas_cooker', { name: 'New Realm gas cooker', slot: 'cooker', rooms: ['kitchen', 'bedsit'], art: 'gas_cooker', from: 1930, to: 1995, weeks: 2.2, comfort: 4, mood: 0, company: 1, years: 18, line: 'With an eye-level grill, for watching toast burn.' }),
  F('electric_oven', { name: 'Fan oven and hob', slot: 'cooker', rooms: ['kitchen', 'bedsit'], art: 'electric_oven', from: 1982, to: 9999, weeks: 0.9, comfort: 4, mood: 0, company: 1, years: 12, line: 'The clock has said 00:00 since it was fitted.' }),
  F('meat_safe', { name: 'Meat safe', slot: 'fridge', rooms: ['kitchen'], art: 'meat_safe', from: 1900, to: 1960, weeks: 0.2, comfort: 1, mood: 0, company: 0, years: 30, line: 'A cupboard with holes in. It keeps the flies honest.' }),
  F('small_fridge', { name: 'Electrolox refrigerator', slot: 'fridge', rooms: ['kitchen', 'bedsit'], art: 'fridge', from: 1948, to: 9999, weeks: 3.4, comfort: 4, mood: 1, company: 0, years: 16, line: 'Hums in B flat.' }),
  F('fridge_freezer', { name: 'Tall fridge-freezer', slot: 'fridge', rooms: ['kitchen'], art: 'fridge_freezer', from: 1978, to: 9999, weeks: 1.1, comfort: 5, mood: 1, company: 0, years: 11, line: 'The bottom drawer is peas and mystery.' }),
  F('twin_tub', { name: 'Hotspur twin-tub', slot: 'washer', rooms: ['kitchen'], art: 'twin_tub', from: 1957, to: 1986, weeks: 3.2, comfort: 4, mood: 1, company: 0, years: 14, line: 'Walks across the floor on spin.' }),
  F('washing_machine', { name: 'Automatic washing machine', slot: 'washer', rooms: ['kitchen'], art: 'washing_machine', from: 1967, to: 9999, weeks: 1.4, comfort: 6, mood: 1, company: 0, years: 10, line: 'Returns an odd number of socks.' }),
  // Heat
  F('paraffin', { name: 'Paraffin heater', slot: 'heat', rooms: ['bedsit', 'living', 'bed'], art: 'paraffin', from: 1930, to: 1978, weeks: 0.5, comfort: 3, mood: 0, company: 0, years: 10, line: 'Warm, wet and slightly alarming.' }),
  F('gas_fire', { name: 'Three-bar gas fire', slot: 'heat', rooms: ['bedsit', 'living'], art: 'gas_fire', from: 1955, to: 2002, weeks: 1, comfort: 4, mood: 0, company: 0, years: 18, line: 'Toasts one side of you at a time.' }),
  F('oil_radiator', { name: 'Oil-filled radiator', slot: 'heat', rooms: ['bedsit', 'living', 'bed', 'study'], art: 'oil_radiator', from: 1975, to: 9999, weeks: 0.12, comfort: 2, mood: 0, company: 0, years: 10, line: 'On wheels, so that you can follow it about.' }),
  // Bath
  F('bath_mat', { name: 'Candlewick bath mat', slot: 'rug', rooms: ['bath'], art: 'bath_mat', from: 1950, to: 9999, weeks: 0.04, comfort: 1, mood: 0, company: 0, years: 6, line: 'With one shaped to fit the pedestal, for reasons nobody gives.' }),
  F('towel_rail', { name: 'Heated towel rail', slot: 'fittings', rooms: ['bath'], art: 'towel_rail', from: 1970, to: 9999, weeks: 0.35, comfort: 3, mood: 1, company: 0, years: 18, line: 'The single greatest thing in the house.' }),
  // Outside
  F('bench', { name: 'Garden bench', slot: 'outside', rooms: ['garden'], art: 'bench', from: 1900, to: 9999, weeks: 0.35, comfort: 1, mood: 2, company: 2, years: 14, line: 'Faces the only hour of sun.' }),
  F('swing', { name: 'Garden swing', slot: 'play', rooms: ['garden'], art: 'swing', from: 1900, to: 9999, weeks: 0.4, comfort: 0, mood: 2, company: 3, years: 12, line: 'It will be used by everyone after nine o’clock at night.' }),
  F('barbecue', { name: 'Kettle barbecue', slot: 'cooker', rooms: ['garden'], art: 'barbecue', from: 1972, to: 9999, weeks: 0.25, comfort: 0, mood: 1, company: 4, years: 8, line: 'Raw in the middle since 1972.' }),
  // A child's own
  F('toy_box', { name: 'Toy box', slot: 'play', rooms: ['bed'], art: 'toy_box', from: 1900, to: 9999, weeks: 0.05, comfort: 0, mood: 2, company: 0, years: 12, kids: true, line: 'Everything important is at the bottom.' }),
  F('train_set', { name: 'Clockwork train set', slot: 'play', rooms: ['bed', 'study'], art: 'train_set', from: 1920, to: 9999, weeks: 0.4, comfort: 0, mood: 3, company: 1, years: 20, kids: true, line: 'An oval, a tunnel and a serious accident at the points.' }),
];

export const FURNITURE: Readonly<Record<string, FurnitureModel>> = Object.fromEntries(MODELS.map((m) => [m.id, m]));

/** Too far gone to be any use. */
export const itemWorks = (f: FurnitureItem): boolean => f.condition >= 12;
export const inOwnRoom = (s: GameState, room: Room): boolean => {
  const furnish = placeOf(s).furnish;
  return furnish === 'all' || (furnish === 'own_room' && Boolean(room.mine));
};

export function furniturePrice(sim: Sim, model: FurnitureModel): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return inPurse(sim, askingPrice(multiply(awe, model.weeks), sim.state.day));
}

/** What a dealer would give: half the price of a new one on a good day, less the wear. */
export function resaleValue(sim: Sim, f: FurnitureItem): Money {
  const model = FURNITURE[f.model];
  if (!model || !itemWorks(f) || f.paid.units === 0n) return zero(sim.state.player.money.currency);
  return multiply(furniturePrice(sim, model), 0.45 * (f.condition / 100));
}

export function wearWord(f: FurnitureItem): string {
  if (!itemWorks(f)) return 'Finished';
  return f.condition >= 85 ? 'Like new' : f.condition >= 60 ? 'Good' : f.condition >= 35 ? 'Worn' : 'On its last legs';
}

const minor = (s: GameState): boolean => ageOf(s.player, s.day) < 18;

/** What the shops have for this room this year, cheapest first. */
export function furnitureFor(sim: Sim, room: Room): FurnitureModel[] {
  const year = yearOfDay(sim.state.day);
  const place = placeOf(sim.state);
  return MODELS.filter((m) => m.rooms.includes(room.type) && m.from <= year && year <= m.to && (place.furnish !== 'own_room' || m.kids)).sort((a, b) => a.weeks - b.weeks || a.id.localeCompare(b.id));
}

/** Where a new piece would go in a room, if it fits at all. */
function spotFor(sim: Sim, roomId: string, model: FurnitureModel, ignore?: string): Spot | undefined {
  const plan = planOf(sim.state);
  return findSpot(plan, placedIn(plan, sim.state.home?.furniture ?? []), model, roomId, ignore);
}

export function furnitureBlocker(sim: Sim, room: Room, model: FurnitureModel): string | undefined {
  const s = sim.state;
  if (!inOwnRoom(s, room)) return placeOf(s).furnish === 'none' ? 'Nothing here is yours to change.' : 'Only your own room is yours to change.';
  const age = ageOf(s.player, s.day);
  if (age < 5) return 'You have opinions, but no money.';
  if (minor(s) && !model.kids) return 'Your parents choose the big things.';
  const price = furniturePrice(sim, model);
  if (s.player.money.units < price.units) return `You are ${formatMoney(sub(price, s.player.money), { date: s.day })} short.`;
  if (!spotFor(sim, room.id, model)) return `There is no space for it in the ${room.label.toLowerCase()}.`;
  return undefined;
}

type Result = { ok: boolean; message: string };

/** Buy a piece for a room. With a spot it goes exactly there; without one it finds the first good place. */
export function buyFurniture(sim: Sim, roomId: string, modelId: string, spot?: Spot, finish?: string): Result {
  const s = sim.state;
  const model = FURNITURE[modelId];
  const room = roomsOf(placeOf(s), s).find((r) => r.id === roomId);
  if (!model || !room || !furnitureFor(sim, room).includes(model)) return { ok: false, message: 'Not in the shops.' };
  const why = furnitureBlocker(sim, room, model);
  if (why) return { ok: false, message: why };
  const plan = planOf(s);
  const at = spot ?? spotFor(sim, roomId, model)!;
  const blocked = spotBlocker(plan, placedIn(plan, s.home?.furniture ?? []), model, roomId, at);
  if (blocked) return { ok: false, message: blocked };
  const home = homeOf(sim);
  const price = furniturePrice(sim, model);
  s.player.money = sub(s.player.money, price);
  const colour = finish && finishesFor(model, yearOfDay(s.day)).some((f) => f.id === finish) ? finish : undefined;
  home.furniture.push({ id: `f${home.seq++}`, model: model.id, room: room.id, at, bought: s.day, paid: price, condition: 100, ...(colour ? { finish: colour } : {}) });
  return { ok: true, message: `${model.name}, ${formatMoney(price, { date: s.day })}. ${model.line}` };
}

export function sellFurniture(sim: Sim, itemId: string): Result {
  const home = homeOf(sim);
  const i = home.furniture.findIndex((f) => f.id === itemId);
  if (i < 0) return { ok: false, message: 'It has gone already.' };
  const item = home.furniture[i]!;
  const value = resaleValue(sim, item);
  home.furniture.splice(i, 1);
  sim.state.player.money = { ...sim.state.player.money, units: sim.state.player.money.units + value.units };
  const name = FURNITURE[item.model]?.name ?? 'It';
  return { ok: true, message: value.units > 0n ? `${name} goes for ${formatMoney(value, { date: sim.state.day })}. The buyer brings a van and a low opinion.` : `${name} goes to the tip. Nobody would pay for it.` };
}

/** Carry a piece to another room, or out of storage, to a spot or the first good one. */
export function moveFurniture(sim: Sim, itemId: string, roomId: string, spot?: Spot): Result {
  const s = sim.state;
  const home = homeOf(sim);
  const item = home.furniture.find((f) => f.id === itemId);
  const model = item && FURNITURE[item.model];
  const room = roomsOf(placeOf(s), s).find((r) => r.id === roomId);
  if (!item || !model || !room || !model.rooms.includes(room.type) || !inOwnRoom(s, room)) return { ok: false, message: 'It does not go there.' };
  const plan = planOf(s);
  const others = placedIn(plan, home.furniture);
  const at = spot ?? findSpot(plan, others, model, roomId, item.id);
  if (!at) return { ok: false, message: `There is no space for it in the ${room.label.toLowerCase()}.` };
  const blocked = spotBlocker(plan, others, model, roomId, at, item.id);
  if (blocked) return { ok: false, message: blocked };
  const moved = item.room !== roomId;
  item.room = roomId;
  item.at = at;
  return { ok: true, message: moved ? `The ${model.name.toLowerCase()} goes in the ${room.label.toLowerCase()}.` : `The ${model.name.toLowerCase()} is moved.` };
}

/** Turn a piece a quarter round where it stands. */
export function turnFurniture(sim: Sim, itemId: string): Result {
  const item = sim.state.home?.furniture.find((f) => f.id === itemId);
  if (!item?.room || !item.at) return { ok: false, message: 'It is in a box.' };
  let spot = item.at;
  for (let k = 1; k < 4; k++) {
    spot = turned(spot);
    if (moveFurniture(sim, itemId, item.room, spot).ok) return { ok: true, message: `The ${FURNITURE[item.model]!.name.toLowerCase()} is turned round.` };
  }
  return { ok: false, message: 'There is no room to turn it.' };
}

/** Take a piece out of the room and into a box. */
export function boxFurniture(sim: Sim, itemId: string): Result {
  const item = sim.state.home?.furniture.find((f) => f.id === itemId);
  if (!item) return { ok: false, message: 'It has gone already.' };
  delete item.room;
  delete item.at;
  return { ok: true, message: `The ${FURNITURE[item.model]?.name.toLowerCase() ?? 'thing'} goes in a box.` };
}

/** The family's cast-offs: a bed, a table and a lamp, worth nothing to anybody else. */
export function starterItems(sim: Sim): FurnitureItem[] {
  const home = homeOf(sim);
  const year = yearOfDay(sim.state.day);
  const give = (id: string): FurnitureItem => ({ id: `f${home.seq++}`, model: id, bought: sim.state.day, paid: zero(sim.state.player.money.currency), condition: 45 });
  return [year < 1965 ? 'iron_bed' : year < 1995 ? 'divan' : 'pine_bed', year < 1975 ? 'gateleg' : 'formica_table'].map(give);
}

/** What the family (or a landlord) already has in a room, for the drawing: era-right and nobody's to sell. */
export function familyThings(s: GameState, room: Room, day: Day = s.day): FurnitureModel[] {
  const place = placeOf(s);
  const furnished = place.dwelling.furnished || place.status === 'room';
  if (!furnished && place.furnish === 'all') return [];
  if (place.status === 'cell' || place.status === 'barracks' || room.type === 'dorm') return [];
  // Families keep what they bought when the children were small.
  const year = yearOfDay(day) - 6;
  const cheap = furnished || s.player.socialClass === 'working';
  const slots: Slot[] = furnished ? ['bed', 'table', 'cooker', 'light'] : room.mine ? ['bed', 'storage'] : ['bed', 'seat', 'table', 'light', 'rug', 'screen', 'cooker', 'fridge', 'washer', 'wall', 'storage', 'outside'];
  const out: FurnitureModel[] = [];
  for (const slot of slots) {
    const options = MODELS.filter((m) => m.slot === slot && m.rooms.includes(room.type) && m.from <= year && year <= m.to && (cheap ? m.weeks < 4 : true)).sort((a, b) => a.weeks - b.weeks || a.id.localeCompare(b.id));
    const pick = cheap ? options[0] : options[Math.min(options.length - 1, Math.floor(options.length * 0.7))];
    if (pick) out.push(pick);
  }
  return out;
}

/** A month of use. */
export function wearFurniture(sim: Sim): void {
  for (const f of sim.state.home?.furniture ?? []) {
    const model = FURNITURE[f.model];
    if (model && f.room) f.condition = Math.max(0, f.condition - 100 / (model.years * 12));
  }
}
