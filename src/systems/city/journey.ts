/**
 * Getting there. Real distances, real times, what it costs, and what happens to somebody who keeps arriving late.
 * Speeds, fares and the odds of being late are modelled, not sourced.
 */
import type { SceneBrief, SceneResult, Spot, TravelMode } from '../../contracts/city';
import { ymdFromDay } from '../../engine/calendar';
import { registerActionHandler, resolveAction } from '../../engine/actions';
import { log, systemCard } from '../../engine/events';
import { formatMoney, multiply, neg, type Money } from '../../engine/money';
import { addMoney, clamp, playerAge, weeklyWage, type Sim } from '../../engine/sim';
import type { Card, GameState } from '../../engine/state';
import { byRegion, neighbourhoodsOf } from '../../world/countries';
import { chanceOf, kilometresBetween, placeIn, seedOf } from '../../world/places';
import { careerById } from '../../data/careers';
import { inPrison } from '../../paths/paths';
import { workBoss } from '../career';
import { isTwoWheeled } from '../../data/cars';
import { burnVehicleFuel, driveFuelReason, rideReason } from '../vehicles';
import { weeks } from '../ordinary/kit';
import { briefBase, type Sky } from './brief';
import { cityOf, cityView, dice } from './state';

export interface JourneyOption { mode: TravelMode; label: string; minutes: number; fare: Money; /** How likely a bad morning is, in words. */ risk: string; tiring: boolean; reason?: string }

export const MODE_LABEL: Record<TravelMode, string> = { walk: 'Walk', bicycle: 'Cycle', bus: 'Bus', train: 'Train', moped: 'Moped', car: 'Drive' };
const SPEED: Record<TravelMode, { kmh: number; wait: number; fare: number; perKm: number; slip: number }> = {
  walk: { kmh: 4.8, wait: 0, fare: 0, perKm: 0, slip: 0.01 },
  bicycle: { kmh: 14, wait: 2, fare: 0, perKm: 0, slip: 0.02 },
  bus: { kmh: 13, wait: 9, fare: 0.003, perKm: 0, slip: 0.07 },
  train: { kmh: 30, wait: 15, fare: 0.005, perKm: 0.0001, slip: 0.05 },
  moped: { kmh: 24, wait: 3, fare: 0, perKm: 0.0001, slip: 0.03 },
  car: { kmh: 21, wait: 4, fare: 0, perKm: 0.0003, slip: 0.05 },
};
const MODES: TravelMode[] = ['walk', 'bicycle', 'bus', 'train', 'car'];

/** Where the job is. Most work is in the middle of a city, so nearer districts to the centre are likelier. */
export function workDistrict(s: GameState): string | undefined {
  const job = s.player.job;
  if (!job) return undefined;
  const all = Object.values(neighbourhoodsOf(s.city, ymdFromDay(job.startDay).year)).flat();
  if (!all.length) return s.player.neighbourhood;
  const key = `${s.city}:${job.careerId}:${job.startDay}`;
  return all[seedOf(key) % all.length];
}

export const jobKey = (s: GameState): string | undefined => (s.player.job ? `${s.player.id}:${s.player.job.careerId}:${s.player.job.startDay}` : undefined);

/** How late this person has been in the job they hold. Codex's job screens read this. */
export function latenessOf(s: GameState): { count: number; warned: boolean; suspended: boolean } {
  const l = cityView(s).late;
  return l && l.job === jobKey(s) ? { count: l.count, warned: l.warned === true, suspended: l.suspended === true } : { count: 0, warned: false, suspended: false };
}

const roadKm = (sim: Sim, a: string, b: string): number => (a === b ? 0.9 : kilometresBetween(sim.state.city, a, b) * 1.3);

function slipOf(mode: TravelMode, minutes: number): number {
  return clamp(SPEED[mode].slip + Math.max(0, minutes - 30) * 0.0025, 0.01, 0.4);
}
const riskWord = (p: number): string => (p < 0.03 ? 'You would nearly always be on time.' : p < 0.08 ? 'A bad morning now and then.' : p < 0.15 ? 'You would be late more often than anybody likes.' : 'You would be late a lot.');

export function journeyTo(sim: Sim, district: string): JourneyOption[] {
  const s = sim.state;
  const km = roadKm(sim, s.player.neighbourhood, district);
  const car = s.player.assets?.vehicle;
  return MODES.filter((m) => m !== 'train' || km >= 3).filter((m) => m !== 'walk' || km <= 7).filter((m) => m !== 'bicycle' || km <= 16).map((mode) => {
    const v = SPEED[mode];
    const minutes = Math.max(4, Math.round(v.wait + (km / v.kmh) * 60));
    const reason = mode !== 'car' ? undefined : !car ? 'You do not have a car.' : rideReason(sim) ?? driveFuelReason(sim, km * 2);
    return { mode, label: mode === 'car' && car && isTwoWheeled(car.kind) ? 'Ride' : MODE_LABEL[mode], minutes, fare: weeks(sim, v.fare + v.perKm * km), risk: riskWord(slipOf(mode, minutes)), tiring: minutes > 50 || (mode === 'walk' && km > 4), ...(reason ? { reason } : {}) };
  });
}

/** The way this person goes to work: what they chose while it is still possible, or else the quickest. */
export function wayToWork(sim: Sim): JourneyOption | undefined {
  const where = workDistrict(sim.state);
  if (!where) return undefined;
  const open = journeyTo(sim, where).filter((o) => !o.reason);
  return open.find((o) => o.mode === cityView(sim.state).way) ?? [...open].sort((a, b) => a.minutes - b.minutes)[0];
}

export function chooseWay(sim: Sim, mode: TravelMode): string {
  const where = workDistrict(sim.state);
  const o = where ? journeyTo(sim, where).find((x) => x.mode === mode) : undefined;
  if (!o) return 'You have nowhere to be in the mornings.';
  if (o.reason) return o.reason;
  cityOf(sim).way = mode;
  return `${o.label === 'Drive' ? 'You will drive' : o.label === 'Ride' ? 'You will ride' : o.label === 'Walk' ? 'You will walk' : o.label === 'Cycle' ? 'You will cycle' : `You will take the ${o.label.toLowerCase()}`}: about ${o.minutes} minutes each way.`;
}

/** Has a car they may drive, and goes to work some other way. */
export function canDriveIn(sim: Sim): boolean {
  const where = workDistrict(sim.state);
  return Boolean(where) && wayToWork(sim)?.mode !== 'car' && journeyTo(sim, where!).some((o) => o.mode === 'car' && !o.reason);
}

const monthOf = (s: GameState): number => { const { year, month } = ymdFromDay(s.day); return year * 12 + month; };
export const playedThisMonth = (s: GameState): boolean => cityView(s).played?.month === monthOf(s);

const far = (a: Spot, b: Spot): number => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
/** Metres a second in a scene, at an ordinary pace. */
export const SCENE_SPEED: Record<TravelMode, number> = { walk: 4.2, bicycle: 7.5, bus: 4.2, train: 4.2, moped: 9, car: 8.5 };

/**
 * The morning run. Driving and cycling, you play the last stretch, in the district you work in. By bus, train or on
 * foot you play the first: out of your own door and to the stop before it goes.
 */
export function journeyBrief(sim: Sim, weather: Sky): SceneBrief | undefined {
  const s = sim.state;
  const o = wayToWork(sim);
  const where = workDistrict(s);
  if (!o || !where) return undefined;
  const drives = o.mode === 'car' || o.mode === 'bicycle' || o.mode === 'walk';
  const base = briefBase(sim, drives ? where : s.player.neighbourhood, weather, drives ? o.mode : 'walk');
  const plan = base.plan;
  const target = placeIn(plan, drives ? 'work' : 'station');
  const home = placeIn(plan, 'home').door;
  const corners = plan.roads.filter((r) => r.along === 'z').map((r) => ({ x: r.x, z: r.z - r.length / 2 + 12 }));
  const from = drives && where !== s.player.neighbourhood ? [...corners].sort((a, b) => far(b, target.door) - far(a, target.door))[0]! : home;
  const traffic = clamp(0.35 + chanceOf(`${s.seed}:traffic:${monthOf(s)}`) * 0.55, 0, 1);
  const metres = Math.max(60, far(from, target.door));
  return {
    ...base, id: `journey:${s.day}`, kind: 'journey', hour: 8, traffic, crowds: 0.5,
    from, to: { spot: target.door, name: target.name },
    seconds: Math.round(metres / SCENE_SPEED[o.mode] * (o.mode === 'car' ? 2 : 1.55) + 9),
    neighbours: [],
  };
}

const cash = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day });

/** One more late morning, and what the job does about it. */
function arriveLate(sim: Sim): { text: string; card?: Card | undefined } {
  const s = sim.state;
  const key = jobKey(s)!;
  const c = cityOf(sim);
  if (c.late?.job !== key) c.late = { job: key, count: 0, clean: 0 };
  const l = c.late;
  l.count++;
  l.clean = 0;
  const job = s.player.job!;
  job.performance = clamp(job.performance - 0.03, 0, 1);
  const boss = workBoss(sim);
  const who = boss ? boss.firstName : 'The manager';
  if (boss) boss.relationship = clamp(boss.relationship - 3, -100, 100);
  if (l.count >= 7 && l.suspended) {
    const title = careerById(job.careerId)?.titles[job.level].toLowerCase() ?? 'worker';
    s.player.job = undefined;
    c.late = undefined;
    s.player.happiness = clamp(s.player.happiness - 10, 0, 100);
    s.player.stress = clamp(s.player.stress + 12, 0, 100);
    const text = `${who} has the times written down, all of them. You are not a ${title} any more. You carry a mug home on the ${byRegion(s.region, { uk: 'bus', us: 'subway', de: 'tram' })}.`;
    return { text, card: systemCard(sim, 'dismissed_late', { title: 'Let go for lateness', body: text, category: 'work', interrupt: 'money', significance: 4 }) };
  }
  if (l.count >= 5 && !l.suspended) {
    l.suspended = true;
    const lost = weeklyWage(sim);
    addMoney(sim, neg(lost));
    const text = `${who} sends you home for a week without pay. That is ${cash(sim, lost)}. If it goes on, you will not be asked back.`;
    log(sim, { kind: 'milestone', title: 'Suspended for lateness', text, significance: 3, ...(boss ? { npcIds: [boss.id] } : {}) });
    return { text };
  }
  if (l.count >= 3 && !l.warned) {
    l.warned = true;
    const text = `${who} asks for a word, and shuts the door for it. You have been late too often. It is on paper now.`;
    log(sim, { kind: 'milestone', title: 'A warning about the time', text, significance: 2, ...(boss ? { npcIds: [boss.id] } : {}) });
    return { text };
  }
  return { text: l.count === 1 ? 'You walk in late. Somebody looks at the clock so that you will see them do it.' : 'Late again. Nobody says anything, which is worse.' };
}

function arriveOnTime(sim: Sim): void {
  const l = cityOf(sim).late;
  if (!l || l.job !== jobKey(sim.state)) return;
  if (++l.clean >= 4) { l.clean = 0; l.count = Math.max(0, l.count - 1); if (l.count < 3) l.warned = l.suspended = false; }
}

/** Knocks in traffic: the car keeps the dent, and somebody pays. */
export function knocks(sim: Sim, bumps: number): string {
  const car = sim.state.player.assets?.vehicle;
  if (!car || bumps < 1) return '';
  const bad = Math.min(8, bumps);
  const bill = multiply(car.value, 0.006 * bad);
  addMoney(sim, neg(bill));
  car.value = multiply(car.value, 1 - 0.008 * bad);
  car.marks = Math.min(20, (car.marks ?? 0) + bad);
  if (bad >= 4) { sim.state.player.stress = clamp(sim.state.player.stress + 4, 0, 100); return ` The car has a new shape down one side. Putting it nearly right costs ${cash(sim, bill)}.`; }
  return ` You have caught something on the way. The garage wants ${cash(sim, bill)}.`;
}

const DRIVE = 'street_drive';
registerActionHandler('life', DRIVE, (sim, request) => {
  const text = knocks(sim, Number(request.inputs.bumps ?? 0)).trim();
  return { ok: true, outcome: text ? 'knocked' : 'clean', text: text || 'You put it back where you found it, more or less.' };
});
/** Back from driving about for its own sake. Whatever was hit still has to be paid for. */
export function finishDrive(sim: Sim, bumps: number): string {
  if (bumps < 1 || !sim.state.player.assets?.vehicle) return '';
  return resolveAction(sim, { system: 'life', kind: DRIVE, actor: { type: 'player' }, origin: 'player_choice', stream: 'world', inputs: { bumps } }).outcome?.text ?? '';
}

const RESULT = 'journey_result';
registerActionHandler('life', RESULT, (sim, request) => {
  const s = sim.state;
  const o = wayToWork(sim);
  if (!s.player.job || !o) return { ok: false, outcome: 'nowhere_to_be', text: 'You have nowhere to be this morning.' };
  if (playedThisMonth(s)) return { ok: false, outcome: 'already', text: 'You have made that journey this month.' };
  const { arrived, seconds, limit, bumps, skipped } = request.inputs as { arrived: boolean; seconds: number; limit: number; bumps: number; skipped: boolean };
  let fuelText = '';
  if (o.mode === 'car') {
    const district = workDistrict(s);
    const distance = district ? roadKm(sim, s.player.neighbourhood, district) * 2 : 0;
    const burned = burnVehicleFuel(sim, distance);
    addMoney(sim, neg(burned.cost));
    if (burned.ranDry) fuelText = ' The tank runs short on the way back; the return trip is by bus.';
  }
  // Skipped: the same chance of a bad morning as any month nobody plays, no better and no worse.
  const onTime = skipped ? !dice(sim, 'commute').chance(slipOf(o.mode, o.minutes)) : arrived && seconds <= limit;
  cityOf(sim).played = { month: monthOf(s), onTime };
  const hit = o.mode === 'car' && !skipped ? knocks(sim, bumps) : '';
  if (onTime) {
    arriveOnTime(sim);
    s.player.job.performance = clamp(s.player.job.performance + 0.015, 0, 1);
    return { ok: true, outcome: 'on_time', text: `${skipped ? 'An ordinary morning. You are at your place with minutes to spare.' : 'You make it, with the door still swinging.'}${hit}${fuelText}` };
  }
  const late = arriveLate(sim);
  if (late.card) s.queue.push(late.card);
  return { ok: true, outcome: 'late', text: `${late.text}${hit}${fuelText}` };
});

export function finishJourney(sim: Sim, brief: SceneBrief, r: SceneResult): string {
  return resolveAction(sim, {
    system: 'life', kind: RESULT, actor: { type: 'player' }, origin: 'player_choice', stream: 'world',
    inputs: { arrived: r.arrived, seconds: Math.round(r.seconds), limit: brief.seconds ?? 9999, bumps: r.bumps, skipped: r.skipped },
  }).outcome?.text ?? '';
}

/** The mornings nobody plays. */
export function commuteMonthly(sim: Sim): Card[] {
  const s = sim.state;
  let o = wayToWork(sim);
  if (!s.player.job || !o || playerAge(sim) < 16 || inPrison(sim)) return [];
  if (cityView(s).played?.month === monthOf(s)) return [];
  let fuelText = '';
  let fare = o.fare;
  if (o.mode === 'car') {
    const district = workDistrict(s);
    const roundTripKm = district ? roadKm(sim, s.player.neighbourhood, district) * 2 : 0;
    const burned = burnVehicleFuel(sim, roundTripKm * 40);
    addMoney(sim, neg(burned.cost));
    if (burned.ranDry) {
      cityOf(sim).way = 'bus';
      o = journeyTo(sim, district ?? s.player.neighbourhood).find((choice) => choice.mode === 'bus') ?? o;
      fare = o.fare;
      fuelText = ' The tank ran low, so the rest of the month was by bus.';
      log(sim, { kind: 'milestone', title: 'The car ran out of fuel', text: 'The tank did not cover the month’s journeys. The rest were by bus.', significance: 1, eventId: 'vehicle_fuel_empty' });
    }
  }
  // Living costs already hold an ordinary bus fare; the way they really go costs more than that, or saves it.
  const bus = weeks(sim, SPEED.bus.fare);
  addMoney(sim, multiply({ currency: bus.currency, units: bus.units - fare.units }, 40));
  if (o.tiring) s.player.stress = clamp(s.player.stress + 0.5, 0, 100);
  if (!dice(sim, 'commute').chance(slipOf(o.mode, o.minutes))) { arriveOnTime(sim); return fuelText ? [systemCard(sim, 'fuel_monthly_bus', { title: 'A month by bus', body: fuelText.trim(), category: 'work', significance: 1 })] : []; }
  const card = arriveLate(sim).card;
  return card ? [card] : fuelText ? [systemCard(sim, 'fuel_monthly_bus', { title: 'A month by bus', body: fuelText.trim(), category: 'work', significance: 1 })] : [];
}
