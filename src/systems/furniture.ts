/**
 * Furniture: real things with an era, a price in weeks of local pay, a place in the room and a small honest effect. They
 * are bought with money, wear out, are carried from home to home and fetch less than anybody hoped. Brands are parodies.
 */
import { yearOfDay, type Day } from '../engine/calendar';
import { formatMoney, multiply, sub, zero, type Money } from '../engine/money';
import { ageOf, type Sim } from '../engine/sim';
import { createRng } from '../engine/rng';
import type { GameState } from '../engine/state';
import type { City } from '../world/historyTypes';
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
  | 'paraffin' | 'gas_fire' | 'oil_radiator' | 'bench' | 'swing' | 'barbecue' | 'toy_box' | 'train_set' | 'bath_mat' | 'towel_rail'
  // Round 2 (drawn in 3D; the old cutaway borrows the nearest drawing)
  | 'four_poster' | 'bunk_bed' | 'cot' | 'rocking_chair' | 'recliner' | 'sideboard' | 'cocktail_cabinet' | 'chest' | 'dressing_table' | 'computer' | 'console'
  | 'jukebox' | 'clock' | 'desk_lamp' | 'microwave' | 'stove' | 'shed' | 'trampoline' | 'hot_tub' | 'rocking_horse' | 'dolls_house';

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
  /** Sold only in these cities (a Berlin tiled stove). */
  cities?: City[];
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
  // ---- Round 2: more of everything, by era ----
  // Beds
  F('brass_bed', { name: 'Brass bedstead', slot: 'bed', rooms: BEDS, art: 'iron_bed', from: 1972, to: 2002, weeks: 2.4, comfort: 5, mood: 2, company: 0, years: 50, line: 'Victorian, apparently. The knobs unscrew and get lost.' }),
  F('waterbed', { name: 'Tidal waterbed', slot: 'bed', rooms: BEDS, art: 'low_bed', from: 1978, to: 1996, weeks: 2.8, comfort: 6, mood: 2, company: 0, years: 10, line: 'Heated, sloshing, and a worry for the people downstairs.' }),
  F('futon', { name: 'Futon', slot: 'bed', rooms: [...BEDS, 'study'], art: 'low_bed', from: 1986, to: 9999, weeks: 0.6, comfort: 3, mood: 1, company: 0, years: 8, line: 'A bed by night, a regret by day.' }),
  F('four_poster', { name: 'Four-poster bed', slot: 'bed', rooms: ['bed'], art: 'four_poster', from: 1900, to: 9999, weeks: 6, comfort: 9, mood: 3, company: 0, years: 70, line: 'Curtains on a bed. You feel like minor royalty, and dust it like staff.' }),
  F('bunk_beds', { name: 'Bunk beds', slot: 'bed', rooms: ['bed'], art: 'bunk_bed', from: 1955, to: 9999, weeks: 1.2, comfort: 4, mood: 2, company: 1, years: 14, kids: true, line: 'Two to a room and a long war over the top one.' }),
  F('cot', { name: 'Drop-side cot', slot: 'bed', rooms: ['bed'], art: 'cot', from: 1900, to: 9999, weeks: 0.7, comfort: 4, mood: 1, company: 0, years: 20, kids: true, line: 'Rattled by three babies and teethed on by all of them.' }),
  // Seats
  F('rocking_chair', { name: 'Rocking chair', slot: 'seat', rooms: [...SIT, 'bed', 'study'], art: 'rocking_chair', from: 1900, to: 9999, weeks: 0.9, comfort: 4, mood: 2, company: 0, years: 40, line: 'Creaks at the speed of your thoughts.' }),
  F('chesterfield', { name: 'Chesterfield', slot: 'seat', rooms: SIT, art: 'settee', from: 1900, to: 9999, weeks: 4.5, comfort: 6, mood: 2, company: 3, years: 50, line: 'Buttoned leather that has heard everything.' }),
  F('egg_chair', { name: 'Egg chair', slot: 'seat', rooms: SIT, art: 'armchair', from: 1962, to: 1978, weeks: 2.2, comfort: 5, mood: 3, company: 0, years: 20, line: 'Swivels. Makes anybody in it look like a villain.' }),
  F('recliner', { name: 'Leisureman recliner', slot: 'seat', rooms: SIT, art: 'recliner', from: 1972, to: 9999, weeks: 1.8, comfort: 7, mood: 2, company: 0, years: 14, line: 'There is a lever. Nobody else is allowed to touch the lever.' }),
  F('sofa_bed', { name: 'Sofa bed', slot: 'seat', rooms: [...SIT, 'study'], art: 'settee', from: 1970, to: 9999, weeks: 1.6, comfort: 4, mood: 1, company: 2, years: 10, line: 'Neither a good sofa nor a good bed, which is why guests leave on time.' }),
  F('gaming_chair', { name: 'Racing-seat gaming chair', slot: 'seat', rooms: ['bed', 'study', 'bedsit'], art: 'armchair', from: 2012, to: 9999, weeks: 0.6, comfort: 4, mood: 2, company: 0, years: 6, kids: true, line: 'Built for a racing car. Used for nine hours of something else.' }),
  // Tables
  F('nest_tables', { name: 'Nest of tables', slot: 'table', rooms: ['living', 'bedsit'], art: 'coffee_table', from: 1935, to: 1995, weeks: 0.5, comfort: 1, mood: 1, company: 1, years: 30, line: 'Three tables pretending to be one, out for visitors.' }),
  F('pine_table', { name: 'Farmhouse pine table', slot: 'table', rooms: ['kitchen', 'dining'], art: 'dining_table', from: 1975, to: 2012, weeks: 1.1, comfort: 3, mood: 1, company: 4, years: 30, line: 'Ringed by twenty years of mugs.' }),
  F('glass_table', { name: 'Glass dining table', slot: 'table', rooms: ['dining', 'living', 'kitchen'], art: 'dining_table', from: 1995, to: 9999, weeks: 1.4, comfort: 2, mood: 1, company: 4, years: 15, line: 'You can see everybody’s knees.' }),
  // Storage
  F('sideboard', { name: 'Teak sideboard', slot: 'storage', rooms: ['living', 'dining'], art: 'sideboard', from: 1953, to: 1982, weeks: 2.1, comfort: 2, mood: 1, company: 1, years: 40, line: 'Holds the good glasses, the will and a bag of old batteries.' }),
  F('dresser', { name: 'Oak dresser', slot: 'storage', rooms: ['kitchen', 'dining'], art: 'sideboard', from: 1900, to: 9999, weeks: 2.6, comfort: 2, mood: 1, company: 1, years: 80, line: 'Plates on display that nobody may eat off.' }),
  F('cocktail_cabinet', { name: 'Cocktail cabinet', slot: 'storage', rooms: ['living', 'dining'], art: 'cocktail_cabinet', from: 1950, to: 1988, weeks: 1.9, comfort: 1, mood: 2, company: 3, years: 30, line: 'Lights up when opened. Contains advocaat.' }),
  F('chest_drawers', { name: 'Chest of drawers', slot: 'storage', rooms: ['bed', 'bedsit'], art: 'chest', from: 1900, to: 9999, weeks: 0.8, comfort: 2, mood: 0, company: 0, years: 40, kids: true, line: 'The bottom drawer has not opened since 1974.' }),
  F('dressing_table', { name: 'Kidney dressing table', slot: 'storage', rooms: ['bed'], art: 'dressing_table', from: 1930, to: 1985, weeks: 1.3, comfort: 2, mood: 2, company: 0, years: 35, line: 'Three mirrors, so you can see the back of your head, if you must.' }),
  F('fitted_wardrobe', { name: 'Fitted wardrobes', slot: 'storage', rooms: ['bed'], art: 'wardrobe', from: 1972, to: 9999, weeks: 2.4, comfort: 4, mood: 1, company: 0, years: 25, line: 'Mirrored sliding doors. You meet yourself every morning.' }),
  F('display_cabinet', { name: 'Display cabinet', slot: 'storage', rooms: ['living', 'dining'], art: 'bookcase', from: 1930, to: 2000, weeks: 1.5, comfort: 1, mood: 1, company: 1, years: 40, line: 'For the wedding china and a commemorative mug.' }),
  F('pax_wardrobe', { name: 'Garderob wardrobe, flat-packed', slot: 'storage', rooms: ['bed', 'bedsit'], art: 'wardrobe', from: 1990, to: 9999, weeks: 0.5, comfort: 3, mood: 0, company: 0, years: 12, line: 'Fourteen hours to build. Leans like a tired man.' }),
  // Desks
  F('bureau', { name: 'Walnut bureau', slot: 'desk', rooms: ['living', 'study', 'dining'], art: 'writing_desk', from: 1900, to: 1985, weeks: 1.6, comfort: 1, mood: 1, company: 0, years: 60, line: 'The flap comes down and the bills come out.' }),
  F('office_desk', { name: 'Sit-stand desk', slot: 'desk', rooms: ['study', 'bed', 'bedsit', 'living'], art: 'computer_desk', from: 2014, to: 9999, weeks: 0.9, comfort: 2, mood: 1, company: 0, years: 10, line: 'Stood at for a week, sat at for ever after.' }),
  // Screens and computers
  F('tv_video', { name: 'Television and video recorder', slot: 'screen', rooms: SIT, art: 'colour_tv', from: 1979, to: 2004, weeks: 4.2, comfort: 1, mood: 4, company: 4, years: 10, line: 'The clock flashes 12:00 for the rest of its life.' }),
  F('widescreen_tv', { name: 'Widescreen television', slot: 'screen', rooms: SIT, art: 'colour_tv', from: 1998, to: 2010, weeks: 2.2, comfort: 1, mood: 4, company: 3, years: 9, line: 'Everybody looks slightly wider, and nobody minds.' }),
  F('big_flat_tv', { name: 'Pansung sixty-five inch', slot: 'screen', rooms: SIT, art: 'flat_tv', from: 2012, to: 9999, weeks: 1.6, comfort: 2, mood: 4, company: 3, years: 8, line: 'The room is now arranged around it, like a shrine.' }),
  F('home_computer', { name: 'Spectre 48K home computer', slot: 'screen', rooms: ['bed', 'living', 'study'], art: 'computer', from: 1982, to: 1993, weeks: 1.4, comfort: 0, mood: 4, company: 1, years: 6, kids: true, line: 'Loads a game from tape in seven minutes, if nobody breathes.' }),
  F('family_pc', { name: 'Beige family computer', slot: 'desk', rooms: ['study', 'living', 'bed', 'bedsit'], art: 'computer', from: 1994, to: 2010, weeks: 3, comfort: 1, mood: 3, company: 1, years: 6, line: 'Shared by four people and one virus.' }),
  F('games_console', { name: 'Nintoy games console', slot: 'play', rooms: ['living', 'bed', 'bedsit', 'study'], art: 'console', from: 1986, to: 2001, weeks: 0.8, comfort: 0, mood: 4, company: 2, years: 7, kids: true, line: 'Blow in the cartridge. It never helps. You always do it.' }),
  F('modern_console', { name: 'PlayStage console', slot: 'play', rooms: ['living', 'bed', 'bedsit', 'study'], art: 'console', from: 1995, to: 9999, weeks: 0.6, comfort: 0, mood: 4, company: 2, years: 7, kids: true, line: 'One more go, said at eleven and again at two.' }),
  // Music
  F('jukebox', { name: 'Wurlitzen jukebox', slot: 'music', rooms: ['living', 'dining'], art: 'jukebox', from: 1950, to: 9999, weeks: 9, comfort: 0, mood: 5, company: 5, years: 40, line: 'Forty records, all of them yours, all of them 1958.' }),
  F('turntable', { name: 'Turntable', slot: 'music', rooms: ANY, art: 'gramophone', from: 2008, to: 9999, weeks: 0.7, comfort: 0, mood: 3, company: 2, years: 12, line: 'Your parents threw theirs away for this.' }),
  F('boombox', { name: 'Ghettoblaster', slot: 'music', rooms: [...ANY, 'kitchen'], art: 'hifi', from: 1979, to: 1998, weeks: 0.7, comfort: 0, mood: 3, company: 1, years: 7, kids: true, line: 'Eats batteries. Plays one tape louder than strictly necessary.' }),
  // Walls
  F('clock', { name: 'Wall clock', slot: 'wall', rooms: ['living', 'kitchen', 'dining', 'bedsit', 'study'], art: 'clock', from: 1900, to: 9999, weeks: 0.15, comfort: 1, mood: 0, company: 0, years: 40, line: 'Five minutes fast, on purpose, for thirty years.' }),
  F('sunburst_mirror', { name: 'Sunburst mirror', slot: 'wall', rooms: ['living', 'dining', 'bed'], art: 'mirror', from: 1955, to: 1975, weeks: 0.4, comfort: 0, mood: 2, company: 0, years: 40, line: 'Gilt rays and a round face in the middle: yours.' }),
  F('family_photos', { name: 'Family photographs', slot: 'wall', rooms: ANY, art: 'picture', from: 1900, to: 9999, weeks: 0.08, comfort: 1, mood: 2, company: 1, years: 60, line: 'Weddings, schools, a christening and a haircut everybody regrets.' }),
  F('weeping_lad', { name: 'Print of a weeping boy', slot: 'wall', rooms: ['living', 'bed', 'dining'], art: 'picture', from: 1970, to: 1990, weeks: 0.06, comfort: 0, mood: 1, company: 0, years: 20, line: 'Hung in a million front rooms. Nobody knows why he is upset.' }),
  F('canvas', { name: 'Abstract canvas', slot: 'wall', rooms: ANY, art: 'picture', from: 1998, to: 9999, weeks: 0.3, comfort: 1, mood: 1, company: 0, years: 30, line: 'Chosen to go with the sofa. Goes with the sofa.' }),
  F('bathroom_cabinet', { name: 'Mirrored bathroom cabinet', slot: 'wall', rooms: ['bath'], art: 'mirror', from: 1930, to: 9999, weeks: 0.3, comfort: 2, mood: 0, company: 0, years: 25, line: 'Out-of-date tablets and somebody else’s razor.' }),
  // Plants
  F('spider_plant', { name: 'Spider plant', slot: 'plant', rooms: [...ANY, 'kitchen', 'bath'], art: 'aspidistra', from: 1968, to: 9999, weeks: 0.03, comfort: 0, mood: 1, company: 0, years: 20, line: 'Has babies faster than you can find pots.' }),
  F('yucca', { name: 'Yucca', slot: 'plant', rooms: ANY, art: 'fig', from: 1978, to: 2002, weeks: 0.1, comfort: 1, mood: 1, company: 0, years: 15, line: 'Spiky, upright and in the corner of every office too.' }),
  F('monstera', { name: 'Monstera in a basket', slot: 'plant', rooms: ANY, art: 'cheese_plant', from: 2015, to: 9999, weeks: 0.15, comfort: 1, mood: 2, company: 0, years: 15, line: 'Your grandmother’s cheese plant, at four times the price.' }),
  // Light
  F('anglepoise', { name: 'Angled desk lamp', slot: 'light', rooms: ['study', 'bed', 'bedsit', 'living'], art: 'desk_lamp', from: 1935, to: 9999, weeks: 0.2, comfort: 2, mood: 1, company: 0, years: 30, line: 'Leans over your work like an interested heron.' }),
  F('arc_lamp', { name: 'Arc floor lamp', slot: 'light', rooms: ['living', 'bedsit', 'dining'], art: 'uplighter', from: 2005, to: 9999, weeks: 0.5, comfort: 2, mood: 2, company: 0, years: 15, line: 'Swoops over the sofa like a crane on a building site.' }),
  // Floors
  F('shag_rug', { name: 'Shagpile rug', slot: 'rug', rooms: ANY, art: 'plain_rug', from: 1968, to: 1984, weeks: 0.5, comfort: 4, mood: 2, company: 0, years: 10, line: 'Swallows earrings, coins and small toys whole.' }),
  F('persian_rug', { name: 'Persian rug', slot: 'rug', rooms: ANY, art: 'plain_rug', from: 1900, to: 9999, weeks: 2.5, comfort: 3, mood: 2, company: 0, years: 80, line: 'Older than the house and worth more than the car.' }),
  // Kitchen
  F('microwave', { name: 'Microwave oven', slot: 'cooker', rooms: ['kitchen', 'bedsit'], art: 'microwave', from: 1979, to: 9999, weeks: 0.5, comfort: 3, mood: 1, company: 0, years: 9, line: 'Ping. Scalding at the edges, frozen at the heart.' }),
  F('aga', { name: 'Rayne cast-iron range', slot: 'cooker', rooms: ['kitchen'], art: 'range', from: 1930, to: 9999, weeks: 9, comfort: 7, mood: 2, company: 2, years: 60, line: 'Always on. The dog sleeps against it. So, at times, do you.' }),
  F('american_fridge', { name: 'American fridge-freezer', slot: 'fridge', rooms: ['kitchen'], art: 'fridge_freezer', from: 1998, to: 9999, weeks: 2.2, comfort: 6, mood: 1, company: 0, years: 12, line: 'Dispenses ice, water and, eventually, a plumber.' }),
  F('chest_freezer', { name: 'Chest freezer', slot: 'fridge', rooms: ['kitchen'], art: 'fridge_freezer', from: 1965, to: 9999, weeks: 1.4, comfort: 4, mood: 0, company: 0, years: 18, line: 'Archaeology at the bottom: a joint from a previous government.' }),
  F('dishwasher', { name: 'Dishwasher', slot: 'washer', rooms: ['kitchen'], art: 'washing_machine', from: 1972, to: 9999, weeks: 1.6, comfort: 4, mood: 1, company: 0, years: 11, line: 'Ends one argument about the washing up and starts one about loading it.' }),
  F('tumble_dryer', { name: 'Tumble dryer', slot: 'washer', rooms: ['kitchen'], art: 'washing_machine', from: 1968, to: 9999, weeks: 1.2, comfort: 3, mood: 0, company: 0, years: 10, line: 'Shrinks one jumper a year, at random.' }),
  // Heat
  F('bar_fire', { name: 'Two-bar electric fire', slot: 'heat', rooms: ['bedsit', 'living', 'bed'], art: 'gas_fire', from: 1935, to: 1990, weeks: 0.4, comfort: 3, mood: 0, company: 0, years: 15, line: 'Scorches your shins and leaves your back in Siberia.' }),
  F('storage_heater', { name: 'Night storage heater', slot: 'heat', rooms: ['bedsit', 'living', 'bed', 'study'], art: 'oil_radiator', from: 1962, to: 2015, weeks: 0.9, comfort: 3, mood: 0, company: 0, years: 25, line: 'Roasting at seven in the morning, stone cold by tea time.' }),
  F('wood_burner', { name: 'Wood-burning stove', slot: 'heat', rooms: ['living', 'dining'], art: 'stove', from: 2003, to: 9999, weeks: 4, comfort: 6, mood: 3, company: 2, years: 30, line: 'Everyone sits in front of it, nobody admits to the cost of logs.' }),
  F('tiled_stove', { name: 'Tiled coal stove', slot: 'heat', rooms: ['living', 'bed', 'dining'], art: 'stove', from: 1900, to: 1995, weeks: 3, comfort: 6, mood: 2, company: 1, years: 80, cities: ['berlin'], line: 'Floor to ceiling, glazed green, and warm until the small hours if you carried up the coal.' }),
  // Outside
  F('deckchair', { name: 'Striped deckchair', slot: 'outside', rooms: ['garden'], art: 'bench', from: 1900, to: 9999, weeks: 0.1, comfort: 1, mood: 2, company: 1, years: 8, line: 'Folds up on you, and occasionally with you in it.' }),
  F('patio_set', { name: 'Patio table and chairs', slot: 'outside', rooms: ['garden'], art: 'kitchen_chairs', from: 1975, to: 9999, weeks: 0.6, comfort: 1, mood: 2, company: 4, years: 10, line: 'White plastic, green by the second summer.' }),
  F('shed', { name: 'Garden shed', slot: 'outside', rooms: ['garden'], art: 'shed', from: 1900, to: 9999, weeks: 2, comfort: 1, mood: 3, company: 0, years: 30, line: 'A door you can shut, and a radio, and a tin of screws nobody needs.' }),
  F('trampoline', { name: 'Trampoline', slot: 'play', rooms: ['garden'], art: 'trampoline', from: 1995, to: 9999, weeks: 0.9, comfort: 0, mood: 3, company: 3, years: 8, kids: true, line: 'Netted, after the first summer.' }),
  F('paddling_pool', { name: 'Paddling pool', slot: 'play', rooms: ['garden'], art: 'trampoline', from: 1965, to: 9999, weeks: 0.1, comfort: 0, mood: 2, company: 2, years: 3, kids: true, line: 'Twenty minutes to fill, two to fill with grass.' }),
  F('hot_tub', { name: 'Hot tub', slot: 'outside', rooms: ['garden'], art: 'hot_tub', from: 2002, to: 9999, weeks: 5, comfort: 2, mood: 4, company: 4, years: 10, line: 'For the neighbours to talk about, mostly.' }),
  F('gnome', { name: 'Garden gnome', slot: 'outside', rooms: ['garden'], art: 'aspidistra', from: 1950, to: 9999, weeks: 0.04, comfort: 0, mood: 1, company: 0, years: 40, line: 'Fishing for fifty years and has not caught a thing.' }),
  // A child's own
  F('rocking_horse', { name: 'Rocking horse', slot: 'play', rooms: ['bed', 'study'], art: 'rocking_horse', from: 1900, to: 9999, weeks: 1.5, comfort: 0, mood: 3, company: 1, years: 60, kids: true, line: 'Dapple grey, glass-eyed, and ridden to exhaustion by three generations.' }),
  F('dolls_house', { name: 'Dolls’ house', slot: 'play', rooms: ['bed', 'study'], art: 'dolls_house', from: 1900, to: 9999, weeks: 0.8, comfort: 0, mood: 3, company: 1, years: 40, kids: true, line: 'A smaller home with better furniture than yours.' }),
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

const soldIn = (m: FurnitureModel, s: GameState): boolean => !m.cities || m.cities.includes(s.city);
const minor = (s: GameState): boolean => ageOf(s.player, s.day) < 18;

/** What the shops have for this room this year, cheapest first. */
export function furnitureFor(sim: Sim, room: Room): FurnitureModel[] {
  const year = yearOfDay(sim.state.day);
  const place = placeOf(sim.state);
  return MODELS.filter((m) => m.rooms.includes(room.type) && m.from <= year && year <= m.to && soldIn(m, sim.state) && (place.furnish !== 'own_room' || m.kids)).sort((a, b) => a.weeks - b.weeks || a.id.localeCompare(b.id));
}

/** Where a new piece would go in a room, if it fits at all. */
function spotFor(sim: Sim, roomId: string, model: FurnitureModel, ignore?: string): Spot | undefined {
  const plan = planOf(sim.state);
  return findSpot(plan, placedIn(plan, sim.state.home?.furniture ?? []), model, roomId, ignore);
}

export function furnitureBlocker(sim: Sim, room: Room, model: FurnitureModel, at?: Money): string | undefined {
  const s = sim.state;
  if (!inOwnRoom(s, room)) return placeOf(s).furnish === 'none' ? 'Nothing here is yours to change.' : 'Only your own room is yours to change.';
  const age = ageOf(s.player, s.day);
  if (age < 5) return 'You have opinions, but no money.';
  if (minor(s) && !model.kids) return 'Your parents choose the big things.';
  const price = at ?? furniturePrice(sim, model);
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

/** One piece in the second-hand shop this week. */
export interface SecondHand { id: string; model: FurnitureModel; condition: number; price: Money; years: number }

/**
 * The junk shop, the small ads and the house clearances: older things, some no longer made, at a fraction of the price
 * and with somebody else's wear on them. The stock changes every week and is the same for everyone who looks.
 */
export function secondHandFor(sim: Sim, room: Room): SecondHand[] {
  const s = sim.state;
  const year = yearOfDay(s.day);
  const week = Math.floor(s.day / 7);
  const place = placeOf(s);
  const pool = MODELS.filter((m) => m.rooms.includes(room.type) && m.from <= year && m.from >= year - 70 && soldIn(m, s) && (place.furnish !== 'own_room' || m.kids) && m.slot !== 'fittings');
  if (!pool.length) return [];
  const rng = createRng(`secondhand:${s.city}:${room.type}`, String(week));
  const out: SecondHand[] = [];
  const taken = new Set<string>();
  for (let i = 0; i < 8 && taken.size < pool.length; i++) {
    const model = pool[rng.int(0, pool.length - 1)]!;
    if (taken.has(model.id)) continue;
    taken.add(model.id);
    // Anything older than its working life is either a bargain or an antique.
    // Nothing is younger than the last year it was made.
    const youngest = Math.max(1, year - model.to);
    const oldest = Math.max(youngest, year - model.from);
    const age = Math.min(oldest, youngest + rng.int(0, Math.max(0, Math.round(model.years * 1.2))));
    const condition = Math.max(20, Math.min(85, Math.round(90 - (age / model.years) * 55 + rng.int(-10, 10))));
    const antique = year - model.from >= 50 && model.years >= 40;
    const share = antique ? 0.6 + condition / 250 : 0.15 + (condition / 100) * 0.3;
    const units = (furniturePrice(sim, model).units * BigInt(Math.round(share * 1000))) / 1000n;
    out.push({ id: `${model.id}@${week}`, model, condition, price: { ...s.player.money, units }, years: age });
  }
  return out.sort((a, b) => (a.price.units < b.price.units ? -1 : 1));
}

export function buySecondHand(sim: Sim, roomId: string, offerId: string, spot?: Spot): Result {
  const s = sim.state;
  const room = roomsOf(placeOf(s), s).find((r) => r.id === roomId);
  const offer = room && secondHandFor(sim, room).find((o) => o.id === offerId);
  if (!room || !offer) return { ok: false, message: 'Somebody else got there first.' };
  const why = furnitureBlocker(sim, room, offer.model, offer.price);
  if (why) return { ok: false, message: why };
  const plan = planOf(s);
  const at = spot ?? spotFor(sim, roomId, offer.model);
  const blocked = at ? spotBlocker(plan, placedIn(plan, s.home?.furniture ?? []), offer.model, roomId, at) : 'It does not fit there.';
  if (blocked || !at) return { ok: false, message: blocked ?? 'It does not fit there.' };
  const home = homeOf(sim);
  s.player.money = sub(s.player.money, offer.price);
  home.furniture.push({ id: `f${home.seq++}`, model: offer.model.id, room: room.id, at, bought: s.day, paid: offer.price, condition: offer.condition, secondHand: true });
  return { ok: true, message: `${offer.model.name}, second-hand, ${formatMoney(offer.price, { date: s.day })}. ${offer.condition < 45 ? 'It has seen things.' : 'Somebody looked after it.'}` };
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
    const options = MODELS.filter((m) => m.slot === slot && m.rooms.includes(room.type) && m.from <= year && year <= m.to && soldIn(m, s) && !m.kids && (cheap ? m.weeks < 4 : true)).sort((a, b) => a.weeks - b.weeks || a.id.localeCompare(b.id));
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
