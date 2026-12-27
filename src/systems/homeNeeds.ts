/**
 * What a home gives the people in it (docs/HOME_REDESIGN.md, round 2): standing levels for sleep, food, hygiene,
 * warmth, privacy, fun and room to breathe, each 0–100 with the plain reasons behind it. They come from the rooms and
 * fittings on the plan, what stands in them and where, the state of the place and how many share it. The old single
 * comfort score is worked out from these. Pure: nothing here rolls a die.
 */
import { yearOfDay } from '../engine/calendar';
import { ageOf, isAlive } from '../engine/sim';
import type { GameState } from '../engine/state';
import { FURNITURE, familyThings, itemWorks, type FurnitureModel, type Slot } from './furniture';
import type { FloorPlan, PlanRoom } from './floorPlan';
import { bedroomsNeeded, bedroomsOf, household, placeOf, roomsOf, type Place, type Room } from './homeState';
import { placedIn, planOfPlace, type Placed } from './placement';

export type NeedId = 'sleep' | 'food' | 'hygiene' | 'warmth' | 'privacy' | 'fun' | 'space';
export const NEED_IDS: readonly NeedId[] = ['sleep', 'food', 'hygiene', 'warmth', 'privacy', 'fun', 'space'];
export const NEED_WORD: Record<NeedId, string> = { sleep: 'Sleep', food: 'Food', hygiene: 'Washing', warmth: 'Warmth', privacy: 'Privacy', fun: 'Fun', space: 'Room to breathe' };
/** How much each counts towards how it feels to live there. */
const WEIGHT: Record<NeedId, number> = { sleep: 1.3, food: 1, hygiene: 1, warmth: 1.1, privacy: 0.8, fun: 0.8, space: 0.8 };

export interface Reason { text: string; good: boolean }
export interface Need { id: NeedId; level: number; reasons: Reason[] }
export interface HomeNeeds { needs: Record<NeedId, Need>; /** Weighted 0–100. */ overall: number; company: number; mood: number }

/** One thing in a room: the player's own, with its spot, or the family's or the landlord's, without one. */
interface Thing { model: FurnitureModel; room: Room; placed?: Placed; condition: number }

const clamp = (n: number): number => Math.round(Math.max(0, Math.min(100, n)));

function thingsOf(s: GameState, place: Place, plan: FloorPlan, rooms: readonly Room[]): Thing[] {
  const out: Thing[] = [];
  const placed = placedIn(plan, s.home?.furniture ?? []);
  const ids = new Set(rooms.map((r) => r.id));
  for (const f of s.home?.furniture ?? []) {
    const model = FURNITURE[f.model];
    const room = f.room && ids.has(f.room) ? rooms.find((r) => r.id === f.room) : undefined;
    if (!model || !room || !itemWorks(f)) continue;
    const at = placed.find((p) => p.id === f.id);
    out.push({ model, room, condition: f.condition, ...(at ? { placed: at } : {}) });
  }
  for (const room of rooms) for (const model of familyThings(s, room)) out.push({ model, room, condition: 60 });
  return out;
}

const best = (things: Thing[], slot: Slot, rooms?: (r: Room) => boolean): Thing | undefined =>
  things.filter((t) => t.model.slot === slot && (!rooms || rooms(t.room))).sort((a, b) => b.model.comfort - a.model.comfort)[0];

/** The room the player sleeps in. */
function bedroomOf(place: Place, rooms: readonly Room[]): Room | undefined {
  return rooms.find((r) => r.mine) ?? rooms.find((r) => r.id === 'bed_main') ?? rooms.find((r) => r.type === 'bedsit' || r.type === 'dorm' || r.type === 'cell' || r.type === 'bunks') ?? (place.status === 'room' ? rooms[0] : undefined);
}

/** A seat in the same room with its front towards the screen, close enough to see it. */
function watchable(screen: Placed, things: Thing[]): boolean {
  const cx = screen.rect.x + screen.rect.w / 2;
  const cy = screen.rect.y + screen.rect.d / 2;
  return things.some((t) => {
    if (!t.placed || t.model.slot !== 'seat' || t.placed.room.id !== screen.room.id) return false;
    const r = t.placed.rect;
    const sx = r.x + r.w / 2;
    const sy = r.y + r.d / 2;
    const [fx, fy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][t.placed.spot.rot]!;
    const dx = cx - sx;
    const dy = cy - sy;
    const dist = Math.hypot(dx, dy);
    return dist <= 9 && (dx * fx! + dy * fy!) / Math.max(0.1, dist) > 0.5;
  });
}

const NOISY: Partial<Record<string, string>> = {
  railway: 'Trains go past the bedroom window.', pub: 'The bar downstairs keeps you up.', main_road: 'The traffic never quite stops.', thin_walls: 'You can hear next door turn over.',
};

export function needsOf(s: GameState): HomeNeeds {
  const place = placeOf(s);
  const d = place.dwelling;
  const plan = planOfPlace(place, s);
  const rooms = roomsOf(place, s);
  const things = thingsOf(s, place, plan, rooms);
  const year = yearOfDay(s.day);
  const age = ageOf(s.player, s.day);
  const people = 1 + household(s).length;
  const child = place.status === 'family' || place.status === 'relative';
  const n = (id: NeedId, level: number, reasons: Reason[]): Need => ({ id, level: clamp(level), reasons });
  let company = 0;
  let mood = 0;
  for (const t of things) if (t.placed || t.room.mine || !child) { company += t.model.company; mood += t.model.mood; }

  // Institutions are what they are: you cannot furnish your way out of a cell.
  if (place.status === 'cell' || place.status === 'barracks' || place.status === 'care') {
    const fixed: Record<NeedId, number> = place.status === 'cell' ? { sleep: 25, food: 30, hygiene: 25, warmth: 40, privacy: 5, fun: 5, space: 10 } : place.status === 'barracks' ? { sleep: 40, food: 55, hygiene: 45, warmth: 55, privacy: 10, fun: 25, space: 25 } : { sleep: 45, food: 55, hygiene: 50, warmth: 55, privacy: 15, fun: 30, space: 30 };
    const line = place.status === 'cell' ? 'It is a cell.' : place.status === 'barracks' ? 'It is a barracks.' : 'It is a children’s home.';
    const needs = Object.fromEntries(NEED_IDS.map((id) => [id, n(id, fixed[id], [{ text: line, good: false }])])) as Record<NeedId, Need>;
    return { needs, overall: overallOf(needs), company, mood };
  }

  // Sleep: a bed, how good it is, and what keeps you awake.
  const bedroom = bedroomOf(place, rooms);
  const bed = best(things, 'bed', (r) => r.id === bedroom?.id);
  const sleepR: Reason[] = [];
  let sleep = 30;
  if (bed) {
    sleep += bed.model.comfort * 5 * (0.6 + 0.4 * (bed.condition / 100));
    if (bed.model.comfort >= 7) sleepR.push({ text: `The ${bed.model.name.toLowerCase()} is a good bed.`, good: true });
    if (bed.condition < 35) { sleep -= 8; sleepR.push({ text: 'The bed is worn out.', good: false }); }
    if (bed.placed && bed.placed.room.kind !== 'bedsit' && footAgainstWall(bed.placed)) sleep += 3;
  } else {
    sleep = 12;
    sleepR.push({ text: 'There is no bed. You sleep on whatever is there.', good: false });
  }
  const noise = NOISY[d.catch];
  if (noise && !d.works.includes('glazing')) { sleep -= 10; sleepR.push({ text: noise, good: false }); }
  const noisyNext = (s.home?.neighbours?.dwellingId === d.id ? s.home.neighbours.people : []).find((p) => p.noisy && s.npcs[p.npcId] && isAlive(s.npcs[p.npcId]!) && s.npcs[p.npcId]!.relationship < 30);
  if (noisyNext) { sleep -= 6; sleepR.push({ text: `${s.npcs[noisyNext.npcId]!.firstName} next door ${noisyNext.habit}.`, good: false }); }

  // Food: running water, something to cook on, somewhere cold, somewhere to sit and eat.
  const foodR: Reason[] = [];
  let food = 15;
  const cookRoom = (r: Room) => r.type === 'kitchen' || r.type === 'bedsit';
  if (plan.fixtures.some((f) => f.kind === 'sink')) food += 12;
  const cooker = best(things, 'cooker', cookRoom);
  if (cooker) { food += 18 + cooker.model.comfort * 2; } else foodR.push({ text: 'There is nothing to cook on.', good: false });
  const cold = best(things, 'fridge', cookRoom);
  if (cold) { food += cold.model.comfort * 3; if (cold.model.id !== 'meat_safe') foodR.push({ text: 'There is a fridge.', good: true }); } else if (year >= 1965) foodR.push({ text: 'There is no fridge.', good: false });
  const table = best(things, 'table', (r) => r.type === 'kitchen' || r.type === 'dining' || r.type === 'bedsit' || r.type === 'living');
  if (table) food += 8; else foodR.push({ text: 'There is nowhere to sit down and eat.', good: false });
  if (child && age < 18) { food = Math.max(food, 62); foodR.splice(0, foodR.length, { text: 'Meals are made for you.', good: true }); }

  // Washing: a bathroom, and clean clothes.
  const washR: Reason[] = [];
  let hygiene = 15;
  if (rooms.some((r) => r.type === 'bath')) {
    hygiene += 45;
    if (d.works.includes('bathroom')) { hygiene += 10; washR.push({ text: 'The bathroom is new.', good: true }); }
    if (things.some((t) => t.model.slot === 'fittings')) hygiene += 5;
    if (things.some((t) => t.room.type === 'bath' && t.model.slot === 'rug')) hygiene += 2;
    if (people > 4) { hygiene -= 8; washR.push({ text: 'There is a queue for the bathroom.', good: false }); }
  } else washR.push({ text: place.status === 'room' ? 'The bathroom is shared with the house.' : 'There is no bathroom.', good: false });
  if (place.status === 'room') hygiene += 20;
  const washer = best(things, 'washer');
  if (washer) hygiene += washer.model.comfort * 2.5; else if (year >= 1970) washR.push({ text: 'The washing goes to the launderette.', good: false });
  if (s.home?.lodger) hygiene -= 5;

  // Warmth: heating, fires, glass, repair.
  const warmR: Reason[] = [];
  let warmth = 30;
  if (d.works.includes('heating')) { warmth += 35; warmR.push({ text: 'There is heating in every room.', good: true }); }
  const fire = best(things, 'heat');
  if (fire) warmth += fire.model.comfort * 4;
  if (things.some((t) => t.model.id === 'range')) warmth += 5;
  if (d.works.includes('glazing')) warmth += 8;
  if (d.catch === 'cold' && !d.works.includes('heating')) { warmth -= 20; warmR.push({ text: 'It is cold from October to May.', good: false }); }
  if (d.catch === 'steam_heat') { warmth += 15; warmR.push({ text: 'The steam heat is either off or tropical.', good: false }); }
  if (d.catch === 'damp' && !d.works.includes('damp')) { warmth -= 8; warmR.push({ text: 'The back wall is damp.', good: false }); }
  if (d.condition < 35) { warmth -= 10; warmR.push({ text: 'The windows rattle and the doors do not shut.', good: false }); }
  if (d.catch === 'meter') { warmth -= 6; warmR.push({ text: 'The gas runs on coins.', good: false }); }

  // Privacy: a door that shuts on you.
  const privR: Reason[] = [];
  let privacy = place.status === 'room' ? 35 : 65;
  if (!child) {
    const short = bedroomsNeeded(s) - bedroomsOf(d);
    if (short > 0) { privacy -= short * 15; privR.push({ text: 'There are not enough bedrooms to go round.', good: false }); }
  } else if (rooms.some((r) => r.mine)) { privacy += 5; privR.push({ text: 'You have a room of your own.', good: true }); }
  if (s.home?.lodger) { privacy -= 10; privR.push({ text: 'A lodger shares the house.', good: false }); }
  if (d.catch === 'thin_walls') { privacy -= 8; privR.push({ text: 'The walls are thin.', good: false }); }
  if (d.kind === 'bedsit' && people > 1) { privacy -= 20; privR.push({ text: 'Everyone lives in the one room.', good: false }); }

  // Fun: things to do, with diminishing returns, and a television you can watch from a chair.
  const funR: Reason[] = [];
  const values: number[] = [];
  for (const t of things) {
    if (child && !t.room.mine && !['screen', 'music'].includes(t.model.slot)) continue;
    let v = t.model.mood + t.model.company / 2;
    if (t.model.slot === 'screen' && t.placed && t.room.type !== 'bed' && t.room.type !== 'kitchen') {
      if (watchable(t.placed, things)) { v += 2; funR.push({ text: `You can watch the ${t.model.name.toLowerCase()} from a chair.`, good: true }); } else { v *= 0.5; funR.push({ text: 'Nothing faces the television.', good: false }); }
    }
    if (v > 0) values.push(v);
  }
  values.sort((a, b) => b - a);
  let fun = 15 + values.reduce((t, v, i) => t + v * 4 * 0.65 ** i, 0);
  if (d.garden) { fun += 6; if (things.some((t) => t.room.type === 'garden')) fun += 4; }
  if (!values.length) funR.push({ text: 'There is nothing to do at home.', good: false });

  // Room to breathe: square metres each, and how much floor the furniture eats.
  const spaceR: Reason[] = [];
  const each = d.sqm / people;
  let space = each < 10 ? 15 : each < 15 ? 30 : each < 25 ? 50 : each < 40 ? 68 : 82;
  if (each < 12) spaceR.push({ text: 'You are on top of each other.', good: false });
  if (each >= 40) spaceR.push({ text: 'There is room for everybody.', good: true });
  const indoor = plan.rooms.filter((r) => r.furnishable && !r.outdoor);
  const floor = indoor.reduce((t, r) => t + r.w * r.d, 0);
  const covered = things.filter((t) => t.placed?.layer === 'solid').reduce((t, x) => t + x.placed!.rect.w * x.placed!.rect.d, 0) + plan.fixtures.reduce((t, f) => t + f.w * f.d, 0);
  if (floor > 0 && covered / floor > 0.45) { space -= 15; spaceR.push({ text: 'The furniture leaves no floor.', good: false }); }
  if (!child && !things.some((t) => t.model.slot === 'storage')) { space -= 8; spaceR.push({ text: 'There is nowhere to put anything away.', good: false }); }

  const needs: Record<NeedId, Need> = {
    sleep: n('sleep', sleep, sleepR), food: n('food', food, foodR), hygiene: n('hygiene', hygiene, washR), warmth: n('warmth', warmth, warmR),
    privacy: n('privacy', privacy, privR), fun: n('fun', fun, funR), space: n('space', space, spaceR),
  };
  return { needs, overall: overallOf(needs), company, mood };
}

function overallOf(needs: Record<NeedId, Need>): number {
  const total = NEED_IDS.reduce((t, id) => t + WEIGHT[id], 0);
  return clamp(NEED_IDS.reduce((t, id) => t + needs[id].level * WEIGHT[id], 0) / total);
}

/** The head of the bed is against a wall. */
function footAgainstWall(p: Placed): boolean {
  const r = p.rect;
  const room: PlanRoom = p.room;
  switch (p.spot.rot) {
    case 0: return r.y === room.y;
    case 1: return r.x + r.w === room.x + room.w;
    case 2: return r.y + r.d === room.y + room.d;
    case 3: return r.x === room.x;
  }
}

