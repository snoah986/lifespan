/**
 * Where everything goes in the cutaway: rooms stacked by floor to a common width, slots spread along each room, and the
 * wallpaper of the year it went up. Pure, so the drawing can be tested without a browser.
 */
import type { FurnitureItem } from '../../systems/homeTypes';
import { FURNITURE, familyThings, type FurnitureModel, type Slot } from '../../systems/furniture';
import { placeOf, roomsOf, type Place, type Room, type RoomType } from '../../systems/homeState';
import { yearOfDay } from '../../engine/calendar';
import type { GameState } from '../../engine/state';

export const ROOM_H = 150;
/** Where the kitchen sink stands, as a share of the room. */
export const SINK = 0.47;
const WIDTH: Record<RoomType, number> = { living: 330, kitchen: 250, dining: 250, bed: 235, bath: 140, study: 240, bedsit: 470, garden: 250, cell: 300, bunks: 460, dorm: 460 };

/** Where each kind of thing stands along the room, as a share of its width. */
const AT: Record<string, Partial<Record<Slot, number>>> = {
  living: { light: 0.05, seat: 0.27, wall: 0.27, table: 0.45, rug: 0.4, heat: 0.585, screen: 0.72, desk: 0.84, storage: 0.855, music: 0.94, plant: 0.14 },
  bedsit: { bed: 0.13, wall: 0.13, light: 0.26, seat: 0.345, rug: 0.42, heat: 0.445, screen: 0.52, music: 0.585, desk: 0.66, storage: 0.66, table: 0.79, cooker: 0.905, fridge: 0.97, plant: 0.3 },
  bed: { bed: 0.25, wall: 0.25, light: 0.49, rug: 0.52, storage: 0.66, desk: 0.8, music: 0.9, screen: 0.92, seat: 0.58, play: 0.62, heat: 0.56, plant: 0.955 },
  kitchen: { fridge: 0.075, cooker: 0.21, washer: 0.34, table: 0.72, wall: 0.72, storage: 0.93, screen: 0.93, music: 0.6 },
  dining: { light: 0.06, table: 0.5, wall: 0.24, rug: 0.5, storage: 0.9, music: 0.15, plant: 0.96 },
  study: { light: 0.08, seat: 0.24, wall: 0.24, desk: 0.52, storage: 0.76, music: 0.9, plant: 0.96, heat: 0.38, rug: 0.4, screen: 0.88, play: 0.36 },
  bath: { rug: 0.42, fittings: 0.88 },
  garden: { outside: 0.24, cooker: 0.5, play: 0.76 },
};
/** Half the width a piece is drawn at, so that neighbours along a wall can make room for each other. */
const HALF: Partial<Record<Slot, number>> = { bed: 50, seat: 46, light: 15, storage: 22, desk: 25, screen: 20, music: 20, heat: 18, plant: 15, cooker: 20, fridge: 16, washer: 17, outside: 31, fittings: 11 };
const ART_HALF: Partial<Record<FurnitureModel['art'], number>> = { armchair: 21, beanbag: 21, corner_sofa: 56, flat_tv: 35, colour_tv: 24, piano: 37, radiogram: 33, barbecue: 15 };
const half = (m: FurnitureModel): number => ART_HALF[m.art] ?? HALF[m.slot] ?? 16;

/** Slide things apart along the wall, keeping their order; what is left over overlaps evenly rather than leaving the room. */
function spread(items: { x: number; half: number; fixed?: boolean }[], w: number): void {
  items.sort((a, b) => a.x - b.x);
  const total = items.reduce((t, i) => t + i.half * 2, 0);
  const squeeze = Math.min(1, (w - 12 - (items[0]?.half ?? 0) * 0.4) / Math.max(1, total));
  // The end pieces keep their full width inside the walls, whatever the middle has to put up with.
  const ends = [items[0], items.at(-1)].map((i) => (i ? 6 + i.half * (1 - squeeze) : 6));
  let edge = ends[0]!;
  for (const i of items) { if (!i.fixed) i.x = Math.max(i.x, edge + i.half * squeeze); edge = i.x + i.half * squeeze; }
  edge = w - ends[1]!;
  for (const i of [...items].reverse()) { if (!i.fixed) i.x = Math.min(i.x, edge - i.half * squeeze); edge = i.x - i.half * squeeze; }
}

/** In front of the rest: drawn last and a little lower. */
const FRONT: ReadonlySet<Slot> = new Set<Slot>(['table', 'play']);

export interface Piece { key: string; model: FurnitureModel; x: number; y: number; condition: number; yours: boolean; wall: boolean }
export interface RoomBox { room: Room; x: number; y: number; w: number; h: number; pieces: Piece[] }
export interface Cutaway { width: number; height: number; roofH: number; bodyW: number; boxes: RoomBox[]; house: boolean; paper: Paper; }

export interface Paper { id: 'distemper' | 'floral' | 'atomic' | 'loud' | 'border' | 'magnolia' | 'plain' | 'institution'; year: number; cloth: string }
const PAPERS: [number, Paper['id'], string][] = [[1954, 'floral', '#7a4f57'], [1966, 'atomic', '#4f7a80'], [1981, 'loud', '#b0642c'], [1997, 'border', '#8a6f9c'], [2012, 'magnolia', '#6f7f6a'], [9999, 'plain', '#8f9ea8']];

/** The paper on the walls: whatever was in fashion when somebody last put any up. */
export function paperOf(s: GameState, place: Place): Paper {
  const d = place.dwelling;
  if (place.status === 'cell' || place.status === 'barracks') return { id: 'institution', year: 1950, cloth: '#5b6470' };
  const lived = s.home?.dwelling?.id === d.id && s.home.since !== undefined ? yearOfDay(s.home.since) - 9 : place.status === 'family' ? yearOfDay(s.player.birthDay) - 2 : yearOfDay(s.day) - 12;
  const year = d.papered ?? Math.max(d.builtYear, lived);
  const [, id, cloth] = PAPERS.find(([to]) => year < to)!;
  return { id, year, cloth };
}

export function cutawayOf(s: GameState): Cutaway {
  const place = placeOf(s);
  const rooms = roomsOf(place, s);
  const indoors = rooms.filter((r) => r.type !== 'garden');
  const garden = rooms.find((r) => r.type === 'garden');
  const floors = [...new Set(indoors.map((r) => r.floor))].sort((a, b) => b - a);
  const natural = (f: number) => indoors.filter((r) => r.floor === f).reduce((t, r) => t + WIDTH[r.type], 0);
  const attic = floors.includes(2);
  const bodyW = Math.max(...floors.filter((f) => f < 2).map(natural));
  const house = floors.length > 1;
  const roofH = !house ? 26 : attic ? ROOM_H + 26 : 78;
  const boxes: RoomBox[] = [];
  const have = (s.home?.furniture ?? []) as FurnitureItem[];
  const put = (room: Room, x: number, y: number, w: number) => {
    const at = AT[room.type] ?? {};
    const mine = have.filter((f) => f.room === room.id && FURNITURE[f.model]).map((f) => ({ key: f.id, model: FURNITURE[f.model]!, condition: f.condition, yours: true }));
    const taken = new Set(mine.map((p) => p.model.slot));
    const theirs = familyThings(s, room).filter((m) => !taken.has(m.slot)).map((m) => ({ key: `${room.id}-${m.id}`, model: m, condition: 60, yours: false }));
    const pieces = [...theirs, ...mine].map((p) => {
      const wall = p.model.slot === 'wall';
      return { ...p, wall, x: (at[p.model.slot] ?? 0.5) * w, y: wall ? ROOM_H * 0.33 : ROOM_H - (p.model.slot === 'rug' ? 5 : FRONT.has(p.model.slot) ? 6 : 15) };
    }).sort((a, b) => rank(a) - rank(b));
    const standing = pieces.filter((p) => !p.wall && p.model.slot !== 'rug' && !FRONT.has(p.model.slot)).map((p) => ({ p, x: p.x, half: half(p.model), fixed: false }));
    // The sink is plumbed in where it is.
    const along: { x: number; half: number; fixed?: boolean }[] = [...standing, ...(room.type === 'kitchen' ? [{ x: SINK * w, half: 25, fixed: true }] : [])];
    spread(along, w);
    for (const i of standing) i.p.x = i.x;
    boxes.push({ room, x, y, w, h: ROOM_H, pieces });
  };
  let y = roofH - (attic ? ROOM_H : 0);
  for (const f of floors) {
    const list = indoors.filter((r) => r.floor === f);
    const width = f === 2 ? bodyW * 0.44 : bodyW;
    const scale = width / natural(f);
    let x = (bodyW - width) / 2;
    for (const r of list) { const w = WIDTH[r.type] * scale; put(r, x, y, w); x += w; }
    y += ROOM_H;
  }
  if (garden) put(garden, bodyW, y - ROOM_H, WIDTH.garden);
  return { width: bodyW + (garden ? WIDTH.garden : 0), height: y, roofH, bodyW, boxes, house, paper: paperOf(s, place) };
}
const rank = (p: { model: FurnitureModel }): number => (p.model.slot === 'rug' ? 0 : p.model.slot === 'wall' ? 1 : p.model.slot === 'play' ? 4 : p.model.slot === 'table' ? 3 : 2);
