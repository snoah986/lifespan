/** Writes what a scene is told. The scene reads this and nothing else. */
import type { CityPlace, PlaceKind, SceneBrief, SceneNeighbour, Spot, TravelMode } from '../../contracts/city';
import { seasonOf, yearOfDay } from '../../engine/calendar';
import { ageOf, clamp, fullName, isAlive, type Sim } from '../../engine/sim';
import type { GameState, Npc } from '../../engine/state';
import { areaNow } from '../../world/areas';
import { chanceOf, districtPlan, placeIn } from '../../world/places';
import { neighboursOf } from '../homeLife';
import { rideReason } from '../vehicles';
import { goodIn, threatHere } from './causes';
import { isRegular } from './haunts';
import { cityView } from './state';

export type Sky = SceneBrief['weather'];

/** How cared-for the streets look: hardship makes them shabby, and people who bother put it right. */
export function wearOf(sim: Sim, district: string): number {
  const area = areaNow(sim, district);
  return clamp(((area?.deprivationBp ?? 3_500) + (area?.violenceBp ?? 2_200) * 0.6) / 10_000 - 0.12 - goodIn(sim.state, district) / 90, 0, 1);
}

export function briefBase(sim: Sim, district: string, weather: Sky, mode: TravelMode): Pick<SceneBrief, 'plan' | 'year' | 'weather' | 'season' | 'wear' | 'shut' | 'mode' | 'marks' | 'me' | 'ride'> {
  const s = sim.state;
  return {
    plan: districtPlan(s.city, district), year: yearOfDay(s.day), weather, season: seasonOf(s.day), wear: wearOf(sim, district),
    shut: Object.fromEntries(Object.entries(cityView(s).shut).map(([id, v]) => [id, v.now])), mode, marks: s.player.assets?.vehicle?.marks ?? 0, me: { age: ageOf(s.player, s.day), longHair: s.player.sex === 'female' },
    ...(s.player.assets?.vehicle ? { ride: { model: s.player.assets.vehicle.kind, ...(s.player.assets.vehicle.paint ? { paint: s.player.assets.vehicle.paint } : {}) } } : {}),
  };
}

const beside = (p: CityPlace, n: number): Spot => ({ x: p.door.x + (n % 2 ? -1 : 1) * (2.4 + Math.floor(n / 2) * 1.7), z: p.door.z });

function lineOf(s: GameState, n: Npc, where: PlaceKind): string {
  const say = (list: string[]): string => list[Math.floor(chanceOf(`${n.id}:${s.day}`) * list.length)]!;
  const threat = threatHere(s);
  if (n.relationship <= -30) return say([`${n.firstName} looks at you, then at the road, then crosses it.`, `${n.firstName} says your name as if reading it off a parcel for somebody else.`, `${n.firstName} is suddenly very interested in a hedge.`]);
  if (threat && chanceOf(`${n.id}:t:${s.day}`) < 0.5) return say([`“They’re shutting ${threat.name}. Did you know? I didn’t know.”`, `“If ${threat.name} goes, I don’t know what they expect people to do.”`, `“Somebody should say something about ${threat.name}. I’d sign it.”`]);
  if (where === 'home') return n.relationship >= 35 ? say([`“I took your parcel in. It rattles.”`, `“Come round Thursday. I’ve made too much of something.”`, `“You’re looking better than you were.”`, `“I’ve been meaning to give you your ladder back. I’ve been meaning to for a year.”`]) : say(['“All right?” It is not a question here.', '“Bins are tomorrow. They changed it.”', '“Going to rain.” It is an offer of friendship, more or less.', '“Was that you, last night? No? Must have been the other side.”']);
  return say([`“Saved you a seat.”`, `“You missed a good one last week. Well. You missed one.”`, `“I was only just talking about you. Nothing bad. Nothing very bad.”`, `“You again,” says ${n.firstName}, moving a coat off the chair.`]);
}

/** People from this life who would really be on this street: next door, and the ones who know your face. */
function around(sim: Sim, district: string): SceneNeighbour[] {
  const s = sim.state;
  if (district !== s.player.neighbourhood) return [];
  const plan = districtPlan(s.city, district);
  const out: SceneNeighbour[] = [];
  const put = (n: Npc, kind: PlaceKind, i: number): void => {
    if (!isAlive(n) || out.some((o) => o.npcId === n.id)) return;
    out.push({ npcId: n.id, name: fullName(n), at: beside(placeIn(plan, kind), i), age: ageOf(n, s.day), longHair: n.sex === 'female', line: lineOf(s, n, kind) });
  };
  neighboursOf(s).slice(0, 3).forEach((n, i) => put(n.npc, 'home', i));
  for (const h of cityView(s).haunts.filter((x) => x.placeId.startsWith(`${s.city}:${district}:`) && (isRegular(x) || x.people.length))) h.people.slice(0, 2).forEach((id, i) => { const n = s.npcs[id]; if (n) put(n, h.kind, i); });
  return out;
}

const HOURS = [10, 13, 17.6, 21];

/** Out of the front door, with nowhere to be. */
export function strollBrief(sim: Sim, weather: Sky): SceneBrief {
  const s = sim.state;
  const here = s.player.neighbourhood;
  const base = briefBase(sim, here, weather, 'walk');
  const car = s.player.assets?.vehicle;
  const locked = car && rideReason(sim);
  return { ...base, ...(car ? { car: { marks: car.marks ?? 0, ...(locked ? { locked } : {}) } } : {}), id: `stroll:${s.day}`, kind: 'stroll', hour: HOURS[Math.floor(chanceOf(`${s.seed}:hour:${s.day}`) * HOURS.length)]!, traffic: 0.4, crowds: 0.6, from: placeIn(base.plan, 'home').door, neighbours: around(sim, here) };
}

/** Something urgent. Whoever asks for this says where, how, and how long there is. */
export function dashBrief(sim: Sim, weather: Sky, ask: { id: string; to: PlaceKind; mode: TravelMode; seconds: number; hour?: number; name?: string }): SceneBrief {
  const base = briefBase(sim, sim.state.player.neighbourhood, weather, ask.mode);
  const to = placeIn(base.plan, ask.to);
  return { ...base, id: ask.id, kind: 'dash', hour: ask.hour ?? 21, traffic: 0.35, crowds: 0.2, from: placeIn(base.plan, 'home').door, to: { spot: to.door, name: ask.name ?? to.name }, seconds: ask.seconds, neighbours: [] };
}

/** Round the block in something that is not yours yet. */
export function testDriveBrief(sim: Sim, weather: Sky, model: string, paint?: string): SceneBrief {
  const base = briefBase(sim, sim.state.player.neighbourhood, weather, 'car');
  return { ...base, marks: 0, ride: { model, ...(paint ? { paint } : {}) }, id: `test:${model}:${sim.state.day}`, kind: 'stroll', hour: 13, traffic: 0.35, crowds: 0.4, from: placeIn(base.plan, 'garage').door, neighbours: [] };
}
