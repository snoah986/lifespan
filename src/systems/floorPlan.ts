/**
 * Floor plans (docs/HOME_REDESIGN.md, round 2): every home laid out on a grid of half-metre tiles, from the building type
 * of its city and year. A Victorian terrace runs front room, back room, kitchen down one side of a narrow hall; a New York
 * railroad flat is a file of rooms, one opening into the next; a Berlin Altbau flat has its tall rooms on the street and
 * kitchen and bath across a hall at the back. The rooms are the ones `roomsOf` lists, with the same ids, so the
 * furniture already in them stays put; halls, landings and a shop downstairs are added only to the plan.
 *
 * Pure and deterministic: the same home always gets the same plan, from a stream keyed by the home's own id, so drawing
 * it can never move a gameplay roll.
 */
import { createRng, type RandomStream } from '../engine/rng';
import type { City } from '../world/historyTypes';
import type { Dwelling } from './homeTypes';
import type { Room, RoomType } from './homeState';

/** Metres per tile. */
export const TILE_M = 0.5;

export type PlanKind = RoomType | 'hall' | 'shop';
export type PlanStyle = 'terrace' | 'villa' | 'tower_flat' | 'mansion_flat' | 'railroad' | 'altbau' | 'neubau' | 'studio' | 'single' | 'shop_house';

export interface Rect { x: number; y: number; w: number; d: number }

export interface PlanRoom extends Rect {
  /** The `roomsOf` id; halls are `hall_<floor>`, the shop `shop`. */
  id: string;
  kind: PlanKind;
  label: string;
  floor: number;
  /** Rooms the household can furnish. Halls and a let shop are not. */
  furnishable: boolean;
  outdoor?: boolean;
}

/** A door sits on the tile edge west of (x, y) when `along` is 'y', or north of it when `along` is 'x'. */
export interface Edge { floor: number; x: number; y: number; along: 'x' | 'y' }
export interface PlanDoor extends Edge { between: [string, string]; front?: boolean }
export interface PlanWindow extends Edge { room: string }

/** Which way a thing faces: 0 towards the back of the house (+y), 1 west (-x), 2 the street (-y), 3 east (+x). */
export type Rot = 0 | 1 | 2 | 3;
/** A spot on the grid: the top-left tile of the footprint, and the way it faces. */
export interface Spot { x: number; y: number; rot: Rot }

export type FixtureKind = 'sink' | 'worktop' | 'bath' | 'wc' | 'basin';
/** What is plumbed in and comes with the walls: sinks, worktops, the bath. It takes floor and does not move. */
export interface PlanFixture extends Spot { kind: FixtureKind; room: string; floor: number; w: number; d: number }

export interface FloorPlan {
  dwellingId: string;
  style: PlanStyle;
  /** Tiles across the street front and from front to back (garden excluded). */
  width: number;
  depth: number;
  floors: number[];
  /** Ceiling height in metres: Altbau rooms are tall. */
  ceilingM: number;
  /** Party walls on the sides take no windows. */
  partyWalls: boolean;
  rooms: PlanRoom[];
  doors: PlanDoor[];
  windows: PlanWindow[];
  fixtures: PlanFixture[];
  /** The flight of stairs, the same footprint on every floor it joins. */
  stairs?: Rect;
}

// ---------------------------------------------------------------------------------------------------------------------
// The building type

/** Square metres each kind of room wants before the whole is fitted to the home's size. */
const WANT: Record<PlanKind, number> = { living: 16, kitchen: 9, dining: 12, bed: 10, bath: 4.5, study: 8, bedsit: 20, garden: 40, cell: 7, bunks: 18, dorm: 22, hall: 0, shop: 0 };

/** Each city's own flats: the old type, the post-war block and what came after. */
const FLAT_STYLE: Record<City, { oldUntil: number; old: PlanStyle; postwar: PlanStyle; later: PlanStyle }> = {
  london: { oldUntil: 1919, old: 'mansion_flat', postwar: 'tower_flat', later: 'mansion_flat' },
  new_york: { oldUntil: 1930, old: 'railroad', postwar: 'tower_flat', later: 'tower_flat' },
  berlin: { oldUntil: 1919, old: 'altbau', postwar: 'neubau', later: 'neubau' },
};
/** Old ceilings by city, in metres. */
const OLD_CEILING: Record<City, number> = { london: 2.9, new_york: 3.0, berlin: 3.2 };

export function styleOf(d: Pick<Dwelling, 'kind' | 'city' | 'builtYear'>): PlanStyle {
  const old = d.builtYear < 1919;
  switch (d.kind) {
    case 'room': return 'single';
    case 'bedsit': return 'studio';
    case 'shop_flat': return 'shop_house';
    case 'house': case 'shared_house': return 'terrace';
    case 'big_house': return 'villa';
    case 'one_bed': case 'two_bed': {
      const flat = FLAT_STYLE[d.city];
      return d.builtYear < flat.oldUntil ? flat.old : d.builtYear >= 1950 && d.builtYear < 1980 ? flat.postwar : flat.later;
    }
  }
}

function ceilingOf(style: PlanStyle, city: City, built: number): number {
  if (style === 'altbau') return 3.4;
  if (built < 1919) return OLD_CEILING[city];
  if (built < 1945) return 2.6;
  if (built < 1980) return 2.5;
  return 2.4;
}

/** Tiles across the front for the main block. */
function widthOf(style: PlanStyle, d: Pick<Dwelling, 'sqm' | 'kind'>, rng: RandomStream): number {
  switch (style) {
    case 'terrace': return rng.int(10, 12);
    case 'villa': return rng.int(18, 22);
    case 'railroad': return rng.int(6, 7);
    case 'single': return Math.max(6, Math.round(Math.sqrt(d.sqm / (TILE_M * TILE_M)) - rng.int(0, 1)));
    case 'studio': return rng.int(9, 11);
    case 'shop_house': return rng.int(11, 13);
    default: return Math.round(Math.sqrt((d.sqm / (TILE_M * TILE_M)) * 1.3)) + rng.int(-1, 1);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Laying rooms in a block

interface Want { id: string; kind: PlanKind; label: string; floor: number; area: number; furnishable: boolean }

/** Split a block into rows of rooms front to back, each row's rooms side by side, sizes in proportion to what they want. */
function fillBlock(zone: Rect, wants: Want[], perRow: number): PlanRoom[] {
  if (!wants.length) return [];
  const rows: Want[][] = [];
  for (const w of wants) {
    const last = rows.at(-1);
    // A bathroom tucks in beside a neighbour rather than taking a whole row.
    if (last && (last.length < perRow || (w.kind === 'bath' && last.length < perRow + 1 && zone.w >= 12))) last.push(w);
    else rows.push([w]);
  }
  const depths = apportion(zone.d, rows.map((row) => row.reduce((t, w) => t + w.area, 0)), 5);
  const out: PlanRoom[] = [];
  let y = zone.y;
  rows.forEach((row, i) => {
    const d = depths[i]!;
    const widths = apportion(zone.w, row.map((w) => w.area), 4);
    let x = zone.x;
    row.forEach((w, j) => {
      out.push({ id: w.id, kind: w.kind, label: w.label, floor: w.floor, furnishable: w.furnishable, x, y, w: widths[j]!, d });
      x += widths[j]!;
    });
    y += d;
  });
  return out;
}

/** Share `total` tiles in proportion to the weights, each part at least `min` where that can be done. */
export function apportion(total: number, weights: readonly number[], min: number): number[] {
  const n = weights.length;
  const floor = Math.min(min, Math.floor(total / Math.max(1, n)));
  const spare = total - floor * n;
  const sum = weights.reduce((t, w) => t + Math.max(0, w), 0) || n;
  const raw = weights.map((w) => (spare * (sum === n && !weights.some((v) => v > 0) ? 1 : Math.max(0, w))) / sum);
  const parts = raw.map((r) => floor + Math.floor(r));
  let left = total - parts.reduce((t, p) => t + p, 0);
  const order = raw.map((r, i) => ({ i, rest: r - Math.floor(r) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) parts[order[k]!.i]! += 1;
  return parts;
}

const tilesOf = (m2: number): number => m2 / (TILE_M * TILE_M);

/** Which way the rooms on one floor are laid against the hall. */
interface FloorLayout { hall: 'side' | 'middle' | 'cross' | 'none'; perRow: number }

function layoutFor(style: PlanStyle, width: number): FloorLayout {
  switch (style) {
    case 'terrace': return { hall: 'side', perRow: 1 };
    case 'shop_house': return { hall: 'side', perRow: width >= 13 ? 2 : 1 };
    case 'villa': return { hall: 'middle', perRow: 1 };
    case 'tower_flat': case 'neubau': case 'mansion_flat': return { hall: 'middle', perRow: 1 };
    case 'altbau': return { hall: 'cross', perRow: 2 };
    case 'railroad': return { hall: 'none', perRow: 1 };
    case 'studio': case 'single': return { hall: 'none', perRow: 2 };
  }
}

/** The order rooms run from the street to the back. */
const ORDER: Record<PlanKind, number> = { shop: 0, living: 1, bedsit: 1, dorm: 2, bed: 3, study: 4, dining: 5, kitchen: 6, bath: 7, cell: 1, bunks: 1, garden: 9, hall: 0 };
/** A railroad flat is a file of rooms from the front parlour back to the kitchen, with the bath off the kitchen. */
const RAILROAD: Record<PlanKind, number> = { ...ORDER, living: 1, bed: 2, kitchen: 3, dining: 3, bath: 4 };

function frontToBack(style: PlanStyle, wants: Want[]): Want[] {
  const order = style === 'railroad' ? RAILROAD : ORDER;
  return [...wants].sort((a, b) => order[a.kind] - order[b.kind] || (a.id === 'bed_main' ? -1 : b.id === 'bed_main' ? 1 : a.id.localeCompare(b.id)));
}

// ---------------------------------------------------------------------------------------------------------------------
// The plan

/** Lay out the given rooms of a home. `rooms` are what `roomsOf` gives for it. */
export function planFor(d: Dwelling, rooms: readonly Room[]): FloorPlan {
  const rng = createRng('plan', d.id);
  const style = styleOf(d);
  const width = widthOf(style, d, rng);
  const ceilingM = ceilingOf(style, d.city, d.builtYear);
  const layout = layoutFor(style, width);
  // A flat over a shop starts upstairs; everything else keeps the floors `roomsOf` gave.
  const lift = style === 'shop_house' ? 1 : 0;
  const indoor = rooms.filter((r) => r.type !== 'garden');
  const scale = style === 'altbau' ? 1.15 : 1;
  const wants: Want[] = indoor.map((r) => ({
    id: r.id, kind: r.type, label: r.label, floor: r.floor + lift, furnishable: true,
    area: tilesOf((r.id === 'bed_3' ? 6.5 : r.id === 'bed_main' ? 12 : WANT[r.type]) * scale),
  }));
  // A one-room home is the room, with the bath wherever it fits.
  if ((style === 'single' || style === 'studio') && wants[0]) wants[0].area = Math.max(wants[0].area, tilesOf(d.sqm) - (wants[1]?.area ?? 0));
  const floors = [...new Set(wants.map((w) => w.floor))].sort((a, b) => a - b);
  if (lift) floors.unshift(0);
  const multi = floors.length > 1;
  const hallW = layout.hall === 'none' ? 0 : layout.hall === 'middle' ? 3 : 2;
  // Every storey is as deep as the largest one needs, so the walls stack.
  const need = (f: number): number => wants.filter((w) => w.floor === f).reduce((t, w) => t + w.area, 0);
  const sized = Math.max(...floors.map((f) => (f === 0 && lift ? 0 : need(f))), 1);
  const fit = Math.max(tilesOf(d.sqm) / Math.max(1, floors.length - (floors.includes(2) ? 0.5 : 0) - (lift ? 1 : 0)), sized);
  const depth = Math.max(8, Math.round(fit / Math.max(1, width - (layout.hall === 'cross' ? 0 : hallW))) + (layout.hall === 'cross' ? hallW : 0));
  const out: PlanRoom[] = [];
  let stairs: Rect | undefined;
  for (const floor of floors) {
    const here = frontToBack(style, wants.filter((w) => w.floor === floor));
    if (lift && floor === 0) {
      out.push({ id: 'shop', kind: 'shop', label: 'The shop', floor, furnishable: false, x: hallW, y: 0, w: width - hallW, d: depth });
      out.push({ id: `hall_${floor}`, kind: 'hall', label: 'Hall', floor, furnishable: false, x: 0, y: 0, w: hallW, d: depth });
      continue;
    }
    // The attic has the study and the head of the stairs, nothing more.
    if (layout.hall === 'side' || (layout.hall === 'middle' && style === 'villa' && floor === 2)) {
      const hx = 0;
      out.push({ id: `hall_${floor}`, kind: 'hall', label: floor === 0 ? 'Hall' : 'Landing', floor, furnishable: false, x: hx, y: 0, w: hallW, d: depth });
      out.push(...fillBlock({ x: hallW, y: 0, w: width - hallW, d: depth }, here, layout.perRow));
    } else if (layout.hall === 'middle') {
      const hx = Math.floor((width - hallW) / 2);
      out.push({ id: `hall_${floor}`, kind: 'hall', label: floor === 0 ? 'Hall' : 'Landing', floor, furnishable: false, x: hx, y: 0, w: hallW, d: depth });
      // Living rooms and bedrooms on one side, kitchen and bath on the other, as flats and villas are planned.
      const day = here.filter((w) => w.kind === 'living' || w.kind === 'dining' || w.kind === 'kitchen' || w.kind === 'study');
      const night = here.filter((w) => !day.includes(w));
      const [left, right] = night.length && day.length ? [day, night] : [here.slice(0, Math.ceil(here.length / 2)), here.slice(Math.ceil(here.length / 2))];
      out.push(...fillBlock({ x: 0, y: 0, w: hx, d: depth }, left, 1));
      out.push(...fillBlock({ x: hx + hallW, y: 0, w: width - hx - hallW, d: depth }, right, 1));
    } else if (layout.hall === 'cross') {
      // Altbau: the good rooms on the street, a long hall, and the kitchen, bath and maid's room behind it.
      const front = here.filter((w) => w.kind === 'living' || w.id === 'bed_main' || w.kind === 'dining');
      const back = here.filter((w) => !front.includes(w));
      const frontD = Math.round((depth - hallW) * 0.58);
      out.push(...fillBlock({ x: 0, y: 0, w: width, d: frontD }, front.length ? front : back.splice(0, 1), Math.max(1, front.length)));
      out.push({ id: `hall_${floor}`, kind: 'hall', label: 'Hall', floor, furnishable: false, x: 0, y: frontD, w: width, d: hallW });
      out.push(...fillBlock({ x: 0, y: frontD + hallW, w: width, d: depth - frontD - hallW }, back, Math.max(1, back.length)));
    } else {
      out.push(...fillBlock({ x: 0, y: 0, w: width, d: depth }, here, style === 'railroad' ? 1 : layout.perRow));
    }
    if (multi && hallW && !stairs) stairs = { x: 0, y: 2, w: hallW, d: Math.min(7, depth - 3) };
  }
  if (rooms.some((r) => r.type === 'garden')) {
    const g = rooms.find((r) => r.type === 'garden')!;
    out.push({ id: g.id, kind: 'garden', label: g.label, floor: 0, furnishable: true, outdoor: true, x: 0, y: depth, w: width, d: style === 'villa' ? rng.int(20, 30) : rng.int(10, 18) });
  }
  const plan: FloorPlan = { dwellingId: d.id, style, width, depth, floors, ceilingM, partyWalls: style === 'terrace' || style === 'shop_house' || style === 'railroad' || style === 'altbau', rooms: out, doors: [], windows: [], fixtures: [], ...(stairs ? { stairs } : {}) };
  plan.doors = doorsOf(plan);
  plan.windows = windowsOf(plan);
  plan.fixtures = fixturesOf(plan);
  return plan;
}

// ---------------------------------------------------------------------------------------------------------------------
// Doors and windows

/** The tile edges two rooms share, as edges in the plan's convention. */
function shared(a: Rect, b: Rect, floor: number): Edge[] {
  const out: Edge[] = [];
  if (a.x + a.w === b.x || b.x + b.w === a.x) {
    const x = a.x + a.w === b.x ? b.x : a.x;
    for (let y = Math.max(a.y, b.y); y < Math.min(a.y + a.d, b.y + b.d); y++) out.push({ floor, x, y, along: 'y' });
  }
  if (a.y + a.d === b.y || b.y + b.d === a.y) {
    const y = a.y + a.d === b.y ? b.y : a.y;
    for (let x = Math.max(a.x, b.x); x < Math.min(a.x + a.w, b.x + b.w); x++) out.push({ floor, x, y, along: 'x' });
  }
  return out;
}

const middle = (edges: Edge[]): Edge | undefined => edges[Math.floor((edges.length - 1) / 2)];

function doorsOf(plan: FloorPlan): PlanDoor[] {
  const doors: PlanDoor[] = [];
  for (const floor of plan.floors) {
    const rooms = plan.rooms.filter((r) => r.floor === floor && !r.outdoor);
    const hall = rooms.find((r) => r.kind === 'hall');
    const reached = new Set<string>();
    const open = (a: PlanRoom, b: PlanRoom): boolean => {
      const e = middle(shared(a, b, floor));
      if (!e) return false;
      doors.push({ ...e, between: [a.id, b.id] });
      reached.add(a.id).add(b.id);
      return true;
    };
    if (hall) {
      reached.add(hall.id);
      for (const r of rooms) if (r !== hall && r.kind !== 'shop') open(hall, r);
    } else if (rooms[0]) reached.add(rooms[0].id);
    // Anything the hall does not touch opens off a neighbour it can reach: the railroad flat in one long file.
    for (let pass = 0; pass < rooms.length; pass++) {
      for (const r of rooms) {
        if (reached.has(r.id) || r.kind === 'shop') continue;
        const via = rooms.find((o) => reached.has(o.id) && o.kind !== 'shop' && o.kind !== 'bath' && shared(o, r, floor).length >= 2);
        if (via) open(via, r);
      }
    }
    if (floor === 0) {
      // The front door: into the hall, or into the first room off the street.
      const entry = hall ?? rooms.filter((r) => r.kind !== 'shop').sort((a, b) => a.y - b.y || a.x - b.x)[0];
      // A hall that does not reach the street is entered from the stairwell at its end.
      if (entry && entry.y > 0) doors.push({ floor, x: entry.x, y: entry.y + Math.floor((entry.d - 1) / 2), along: 'y', between: [entry.id, 'outside'], front: true });
      else if (entry) doors.push({ floor, x: entry.x + Math.floor((entry.w - 1) / 2), y: 0, along: 'x', between: [entry.id, 'outside'], front: true });
      if (rooms.some((r) => r.kind === 'shop')) {
        const shop = rooms.find((r) => r.kind === 'shop')!;
        doors.push({ floor, x: shop.x + Math.floor(shop.w / 2), y: 0, along: 'x', between: [shop.id, 'outside'] });
      }
      const garden = plan.rooms.find((r) => r.outdoor);
      if (garden) {
        const back = rooms.filter((r) => r.y + r.d === plan.depth && r.kind !== 'shop').sort((a, b) => (a.kind === 'kitchen' ? -1 : b.kind === 'kitchen' ? 1 : a.x - b.x))[0];
        if (back) doors.push({ floor, x: back.x + Math.floor((back.w - 1) / 2), y: plan.depth, along: 'x', between: [back.id, garden.id] });
      }
    }
  }
  return doors;
}

function windowsOf(plan: FloorPlan): PlanWindow[] {
  const out: PlanWindow[] = [];
  const isDoor = (e: Edge) => plan.doors.some((d) => d.floor === e.floor && d.x === e.x && d.y === e.y && d.along === e.along);
  for (const r of plan.rooms) {
    if (r.outdoor || r.kind === 'hall') continue;
    const edges: Edge[] = [];
    const line = (from: number, to: number, at: (i: number) => Edge) => {
      const span = to - from;
      if (span < 3) return;
      const n = r.kind === 'bath' ? 1 : span >= 9 ? 2 : 1;
      for (let k = 1; k <= n; k++) edges.push(at(from + Math.round((span * k) / (n + 1)) - (n === 1 ? 1 : 0)));
    };
    if (r.y === 0) line(r.x, r.x + r.w, (x) => ({ floor: r.floor, x, y: 0, along: 'x' }));
    if (r.y + r.d === plan.depth) line(r.x, r.x + r.w, (x) => ({ floor: r.floor, x, y: plan.depth, along: 'x' }));
    if (!plan.partyWalls) {
      if (r.x === 0) line(r.y, r.y + r.d, (y) => ({ floor: r.floor, x: 0, y, along: 'y' }));
      if (r.x + r.w === plan.width) line(r.y, r.y + r.d, (y) => ({ floor: r.floor, x: plan.width, y, along: 'y' }));
    }
    for (const e of edges) if (!isDoor(e)) out.push({ ...e, room: r.id });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Footprints

/** The tiles a footprint of w by d covers at a spot (w across its front, d from back to front). */
export function footRect(spot: Spot, w: number, d: number): Rect {
  return spot.rot % 2 === 0 ? { x: spot.x, y: spot.y, w, d } : { x: spot.x, y: spot.y, w: d, d: w };
}

/** Is the back of the footprint against the room's wall? */
export function backToWall(r: Rect, room: Rect, rot: Rot): boolean {
  switch (rot) {
    case 0: return r.y === room.y;
    case 1: return r.x + r.w === room.x + room.w;
    case 2: return r.y + r.d === room.y + room.d;
    case 3: return r.x === room.x;
  }
}

export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;
export const inside = (a: Rect, b: Rect): boolean => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.d <= b.y + b.d;

/** The tiles either side of each door on a floor, which must stay clear to walk through. */
export function doorTiles(plan: FloorPlan, floor: number): Rect[] {
  const out: Rect[] = [];
  for (const d of plan.doors) {
    if (d.floor !== floor) continue;
    if (d.along === 'x') out.push({ x: d.x, y: d.y - 1, w: 1, d: 2 });
    else out.push({ x: d.x - 1, y: d.y, w: 2, d: 1 });
  }
  return out;
}

/** Every spot along the walls of a room where a footprint stands with its back to the wall, corners first. */
export function wallSpots(room: Rect, w: number, d: number): Spot[] {
  const out: { spot: Spot; corner: number }[] = [];
  const add = (spot: Spot, along: number, len: number) => out.push({ spot, corner: Math.min(along, len - along) });
  for (let x = room.x; x + w <= room.x + room.w; x++) {
    add({ x, y: room.y, rot: 0 }, x - room.x, room.w - w);
    add({ x, y: room.y + room.d - d, rot: 2 }, x - room.x, room.w - w);
  }
  for (let y = room.y; y + w <= room.y + room.d; y++) {
    add({ x: room.x + room.w - d, y, rot: 1 }, y - room.y, room.d - w);
    add({ x: room.x, y, rot: 3 }, y - room.y, room.d - w);
  }
  return out.sort((a, b) => a.corner - b.corner).map((o) => o.spot);
}

const FIXTURE_SIZE: Record<FixtureKind, [number, number]> = { sink: [2, 2], worktop: [2, 2], bath: [4, 2], wc: [2, 2], basin: [2, 1] };

function fixturesOf(plan: FloorPlan): PlanFixture[] {
  const out: PlanFixture[] = [];
  for (const room of plan.rooms) {
    const kinds: FixtureKind[] = room.kind === 'kitchen' ? ['sink', 'worktop', 'worktop'] : room.kind === 'bath' ? ['bath', 'wc', 'basin'] : room.kind === 'bedsit' ? ['sink'] : room.kind === 'cell' ? ['wc'] : [];
    if (!kinds.length) continue;
    const clear = doorTiles(plan, room.floor);
    let last: PlanFixture | undefined;
    for (const kind of kinds) {
      const [w, d] = FIXTURE_SIZE[kind];
      // Worktops run on from the sink along the same wall; everything else finds the first free wall.
      const spots = wallSpots(room, w, d).sort((a, b) => (last && kind === 'worktop' ? Number(b.rot === last.rot) - Number(a.rot === last.rot) || Math.abs(a.x - last.x) + Math.abs(a.y - last.y) - (Math.abs(b.x - last.x) + Math.abs(b.y - last.y)) : 0));
      const spot = spots.find((sp) => {
        const r = footRect(sp, w, d);
        return !clear.some((c) => overlaps(c, r)) && !out.some((f) => f.floor === room.floor && overlaps(footRect(f, f.w, f.d), r));
      });
      if (!spot) continue;
      last = { ...spot, kind, room: room.id, floor: room.floor, w, d };
      out.push(last);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading a plan

export const roomAt = (plan: FloorPlan, floor: number, x: number, y: number): PlanRoom | undefined =>
  plan.rooms.find((r) => r.floor === floor && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.d);

export const roomRect = (plan: FloorPlan, id: string): PlanRoom | undefined => plan.rooms.find((r) => r.id === id);

export interface WallRun { floor: number; x: number; y: number; along: 'x' | 'y'; length: number; exterior: boolean }

/** Every wall on a floor as straight runs, doors and windows still inside them (the drawing cuts the holes). */
export function wallRuns(plan: FloorPlan, floor: number): WallRun[] {
  const edges = new Map<string, { e: Edge; exterior: boolean }>();
  const key = (e: Edge) => `${e.along}:${e.x}:${e.y}`;
  for (const r of plan.rooms) {
    if (r.floor !== floor || r.outdoor) continue;
    for (let x = r.x; x < r.x + r.w; x++) {
      for (const y of [r.y, r.y + r.d]) {
        const e: Edge = { floor, x, y, along: 'x' };
        const other = roomAt(plan, floor, x, y === r.y ? y - 1 : y);
        edges.set(key(e), { e, exterior: !other || Boolean(other.outdoor) });
      }
    }
    for (let y = r.y; y < r.y + r.d; y++) {
      for (const x of [r.x, r.x + r.w]) {
        const e: Edge = { floor, x, y, along: 'y' };
        const other = roomAt(plan, floor, x === r.x ? x - 1 : x, y);
        edges.set(key(e), { e, exterior: !other || Boolean(other.outdoor) });
      }
    }
  }
  // Join neighbouring unit edges into runs.
  const runs: WallRun[] = [];
  const seen = new Set<string>();
  for (const [k, { e, exterior }] of [...edges].sort(([a], [b]) => a.localeCompare(b))) {
    if (seen.has(k)) continue;
    let start = e;
    while (true) {
      const prev: Edge = e.along === 'x' ? { ...start, x: start.x - 1 } : { ...start, y: start.y - 1 };
      const p = edges.get(key(prev));
      if (!p || p.exterior !== exterior) break;
      start = prev;
    }
    let length = 0;
    let at = start;
    while (true) {
      const here = edges.get(key(at));
      if (!here || here.exterior !== exterior) break;
      seen.add(key(at));
      length++;
      at = e.along === 'x' ? { ...at, x: at.x + 1 } : { ...at, y: at.y + 1 };
    }
    if (length) runs.push({ floor, x: start.x, y: start.y, along: e.along, length, exterior });
  }
  return runs;
}

/** Square metres of floor in a room. */
export const floorArea = (r: Rect): number => r.w * r.d * TILE_M * TILE_M;
