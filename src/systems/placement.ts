/**
 * Where things stand (docs/HOME_REDESIGN.md, round 2): every piece of furniture has a footprint on the floor plan's
 * half-metre grid and faces one of four ways. Pictures hang on walls, rugs lie under things, and everything else needs
 * floor of its own, clear of the doors and of what is plumbed in. Pure: nothing here rolls a die.
 */
import type { GameState } from '../engine/state';
import type { FurnitureItem } from './homeTypes';
import { FURNITURE, type Art, type FurnitureModel } from './furniture';
import { backToWall, doorTiles, footRect, inside, overlaps, planFor, wallSpots, type FloorPlan, type PlanRoom, type Rect, type Rot, type Spot } from './floorPlan';
import { placeOf, roomsOf, type Place } from './homeState';

export type Layer = 'solid' | 'floor' | 'wall';

/** Tiles across the front and from back to front. */
const SIZE: Partial<Record<Art, [number, number]>> = {
  iron_bed: [3, 4], divan: [3, 4], pine_bed: [3, 4], low_bed: [3, 4],
  armchair: [2, 2], settee: [4, 2], corner_sofa: [5, 2], beanbag: [2, 2],
  kitchen_chairs: [3, 3], dining_table: [4, 3], coffee_table: [2, 1], gateleg: [3, 2],
  rag_rug: [4, 3], swirl_rug: [5, 4], plain_rug: [4, 3], bath_mat: [2, 1], train_set: [3, 3],
  bush_tv: [2, 1], colour_tv: [2, 1], flat_tv: [3, 1], radiogram: [3, 1], hifi: [2, 1], piano: [3, 2],
  picture: [2, 1], ducks: [2, 1], poster: [2, 1], mirror: [2, 1], towel_rail: [2, 1],
  bookcase: [2, 1], wardrobe: [3, 2], flat_shelves: [2, 1], writing_desk: [2, 1], computer_desk: [3, 2],
  range: [2, 2], gas_cooker: [2, 2], electric_oven: [2, 2], fridge: [2, 2], fridge_freezer: [2, 2], twin_tub: [2, 2], washing_machine: [2, 2],
  gas_fire: [2, 1], oil_radiator: [2, 1], bench: [3, 1], swing: [3, 3], barbecue: [2, 2], toy_box: [2, 1],
  four_poster: [4, 5], bunk_bed: [2, 4], cot: [2, 3], rocking_chair: [2, 2], recliner: [2, 2], sideboard: [4, 1], cocktail_cabinet: [2, 1],
  chest: [2, 1], dressing_table: [3, 1], computer: [2, 1], console: [1, 1], jukebox: [2, 1], clock: [1, 1], desk_lamp: [1, 1], microwave: [1, 1],
  stove: [2, 2], shed: [4, 4], trampoline: [6, 6], hot_tub: [4, 4], rocking_horse: [3, 1], dolls_house: [2, 1],
};
const FLOOR_ART: ReadonlySet<Art> = new Set<Art>(['rag_rug', 'swirl_rug', 'plain_rug', 'bath_mat', 'train_set']);
const WALL_ART: ReadonlySet<Art> = new Set<Art>(['picture', 'ducks', 'poster', 'mirror', 'towel_rail', 'clock']);
/** Things that stand in the middle of a room by choice. */
const CENTRE_ART: ReadonlySet<Art> = new Set<Art>(['kitchen_chairs', 'dining_table', 'coffee_table', 'gateleg', 'rag_rug', 'swirl_rug', 'plain_rug', 'train_set', 'swing', 'barbecue', 'beanbag', 'trampoline', 'hot_tub', 'rocking_horse']);

export const footprintOf = (m: Pick<FurnitureModel, 'art'> & { size?: readonly [number, number] }): [number, number] => {
  const s = m.size ?? SIZE[m.art] ?? [1, 1];
  return [s[0], s[1]];
};
export const layerOf = (m: Pick<FurnitureModel, 'art'> & { layer?: Layer }): Layer => m.layer ?? (FLOOR_ART.has(m.art) ? 'floor' : WALL_ART.has(m.art) ? 'wall' : 'solid');

// ---------------------------------------------------------------------------------------------------------------------
// The plan of where the player lives

const cache = new Map<string, FloorPlan>();
/** The floor plan of a place, kept while the walls stay the same. */
export function planOfPlace(place: Pick<Place, 'status' | 'dwelling'>, s?: GameState): FloorPlan {
  const d = place.dwelling;
  const rooms = roomsOf(place, s);
  const key = [d.id, d.kind, d.city, d.builtYear, d.sqm, d.garden, d.catch, d.works.join(','), rooms.map((r) => `${r.id}:${r.type}:${r.floor}:${r.label}`).join('|')].join('#');
  let plan = cache.get(key);
  if (!plan) {
    plan = planFor(d, rooms);
    if (cache.size > 64) cache.clear();
    cache.set(key, plan);
  }
  return plan;
}
export const planOf = (s: GameState): FloorPlan => planOfPlace(placeOf(s), s);

// ---------------------------------------------------------------------------------------------------------------------
// What stands where

export interface Placed { id: string; model: FurnitureModel; room: PlanRoom; spot: Spot; rect: Rect; layer: Layer }

export function rectOf(model: FurnitureModel, spot: Spot): Rect {
  const [w, d] = footprintOf(model);
  return footRect(spot, w, d);
}

/** Everything that has a place in this plan, with its rectangle. Things without a spot yet are left out. */
export function placedIn(plan: FloorPlan, items: readonly Pick<FurnitureItem, 'id' | 'model' | 'room' | 'at'>[]): Placed[] {
  const out: Placed[] = [];
  for (const f of items) {
    const model = FURNITURE[f.model];
    const room = f.room ? plan.rooms.find((r) => r.id === f.room) : undefined;
    if (!model || !room || !f.at) continue;
    out.push({ id: f.id, model, room, spot: f.at, rect: rectOf(model, f.at), layer: layerOf(model) });
  }
  return out;
}

/** Why a thing cannot stand at this spot, or nothing if it can. `others` are what already stands in the plan. */
export function spotBlocker(plan: FloorPlan, others: readonly Placed[], model: FurnitureModel, roomId: string, spot: Spot, ignore?: string): string | undefined {
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room || !room.furnishable) return 'That is not a room you can furnish.';
  const rect = rectOf(model, spot);
  if (!inside(rect, room)) return 'It does not fit there.';
  const layer = layerOf(model);
  if (layer === 'wall') {
    if (!backToWall(rect, room, spot.rot)) return 'It has to hang on a wall.';
    if (others.some((p) => p.id !== ignore && p.layer === 'wall' && p.room.floor === room.floor && overlaps(p.rect, rect))) return 'Something already hangs there.';
    return undefined;
  }
  const same = others.filter((p) => p.id !== ignore && p.room.floor === room.floor && p.layer === layer);
  if (same.some((p) => overlaps(p.rect, rect))) return layer === 'floor' ? 'There is a rug there already.' : 'Something is in the way.';
  if (layer === 'solid') {
    if (plan.fixtures.some((f) => f.floor === room.floor && overlaps(footRect(f, f.w, f.d), rect))) return 'The fittings are in the way.';
    if (doorTiles(plan, room.floor).some((t) => overlaps(t, rect))) return 'It would block a door.';
    if (plan.stairs && room.kind === 'hall' && overlaps(plan.stairs, rect)) return 'It would block the stairs.';
  }
  return undefined;
}

/** Every spot in a room, walls first for things that stand against one, the middle first for tables and rugs. */
function candidates(room: PlanRoom, model: FurnitureModel): Spot[] {
  const [w, d] = footprintOf(model);
  const walls = wallSpots(room, w, d);
  if (layerOf(model) === 'wall') return walls;
  const all: Spot[] = [];
  for (const rot of [0, 1, 2, 3] as Rot[]) {
    const r = footRect({ x: 0, y: 0, rot }, w, d);
    for (let y = room.y; y + r.d <= room.y + room.d; y++) for (let x = room.x; x + r.w <= room.x + room.w; x++) all.push({ x, y, rot });
  }
  if (CENTRE_ART.has(model.art)) {
    const cx = room.x + room.w / 2;
    const cy = room.y + room.d / 2;
    const dist = (s: Spot) => { const r = rectOf(model, s); return Math.abs(r.x + r.w / 2 - cx) + Math.abs(r.y + r.d / 2 - cy) + (s.rot % 2 === (room.w >= room.d ? 1 : 0) ? 0.5 : 0); };
    return all.sort((a, b) => dist(a) - dist(b));
  }
  return [...walls, ...all];
}

/** The first good spot for a thing in a room, or nothing if it will not go in. */
export function findSpot(plan: FloorPlan, others: readonly Placed[], model: FurnitureModel, roomId: string, ignore?: string): Spot | undefined {
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room) return undefined;
  return candidates(room, model).find((s) => !spotBlocker(plan, others, model, roomId, s, ignore));
}

/** Turn a spot a quarter round about the same corner. */
export const turned = (spot: Spot): Spot => ({ ...spot, rot: ((spot.rot + 1) % 4) as Rot });
