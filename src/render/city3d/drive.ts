/**
 * How a car behaves: an engine that turns, a clutch that slips, gears, and four tyres with only so much hold on the road.
 * Numbers in, numbers out, no drawing. Angles grow to the right; x is east and z is south, as in the scene.
 */
import type { DriveSpec } from '../../data/cars';

export type Gearbox = 'automatic' | 'manual' | 'clutch';
export interface Pedals {
  /** 0–1 each, except the wheel: -1 left … 1 right. */
  gas: number; brake: number; wheel: number;
  handbrake: boolean;
  /** Clutch pedal down. Only asked for with the full manual box. */
  clutch: boolean;
}
export interface Ground { /** 1 is a dry road. */ hold: number; /** Off the road: slow, soft going. */ rough: boolean }

export interface Car {
  x: number; z: number; angle: number;
  /** Metres a second forward, and sideways to the right. */
  v: number; slide: number; spin: number;
  steer: number;
  /** Engine speed as a share of the red line. */
  revs: number;
  /** -1 reverse, 0 neutral, 1 and up. */
  gear: number;
  /** 0 pedal down … 1 biting fully. */
  bite: number;
  /** Seconds of a gear change still to go. */
  shifting: number;
  stalled: boolean;
  /** Longitudinal and sideways pull, in g, for leaning the body. */
  push: number; pull: number;
  /** How far past their hold the back tyres are, 0–1. */
  skid: number;
}

const G = 9.81;
const IDLE = 0.13;
const clamp = (n: number, a: number, b: number): number => Math.max(a, Math.min(b, n));

export const newCar = (at: { x: number; z: number; angle: number }): Car => ({ ...at, v: 0, slide: 0, spin: 0, steer: 0, revs: IDLE, gear: 1, bite: 0, shifting: 0, stalled: false, push: 0, pull: 0, skid: 0 });

/** Metres a second at the red line in a gear. */
export function gearTop(d: DriveSpec, gear: number): number {
  const first = d.gears === 1 ? d.top : 6 + d.top * 0.14;
  if (gear < 0) return Math.min(first, 9);
  return d.gears === 1 ? d.top * 1.02 : first * (d.top * 1.04 / first) ** ((Math.max(1, gear) - 1) / (d.gears - 1));
}
/** Pull of the engine across its range, 1 at its best. */
function torque(d: DriveSpec, revs: number): number {
  if (revs > 1.01) return 0;
  if (d.electric) return revs < 0.35 ? 1 : 0.35 / revs;
  return clamp((0.6 + revs - 0.85 * revs * revs) / 0.894, 0, 1);
}
/** Newtons at the road for full pull in this gear. */
const force = (d: DriveSpec, gear: number): number => (d.power * 1000 * 0.88) / ((d.electric ? 0.35 : 0.84) * gearTop(d, gear));

/** Ask for another gear. With the clutch box the pedal has to be down, or it will not go in. */
export function shift(c: Car, d: DriveSpec, box: Gearbox, to: number, clutch: boolean): 'in' | 'crunch' | 'no' {
  const gear = clamp(Math.round(to), -1, d.gears);
  if (gear === c.gear || (gear === -1 && c.v > 2) || (gear > 0 && c.v < -2)) return 'no';
  if (box === 'clutch' && !clutch && gear !== 0 && !c.stalled) return 'crunch';
  c.gear = gear;
  if (box !== 'clutch') { c.shifting = d.electric ? 0 : 0.22; c.bite = 0; }
  return 'in';
}

function choose(c: Car, d: DriveSpec, gas: number): void {
  if (c.gear < 1 || c.shifting > 0) return;
  const revs = Math.abs(c.v) / gearTop(d, c.gear);
  if (c.gear < d.gears && revs > 0.48 + 0.47 * gas && c.skid < 0.6) shift(c, d, 'automatic', c.gear + 1, true);
  else if (c.gear > 1 && Math.abs(c.v) / gearTop(d, c.gear - 1) < 0.28 + 0.5 * gas) shift(c, d, 'automatic', c.gear - 1, true);
}

const STEP = 1 / 240;
export function drive(c: Car, d: DriveSpec, box: Gearbox, p: Pedals, on: Ground, dt: number): void {
  const n = Math.max(1, Math.round(dt / STEP));
  for (let i = 0; i < n; i++) tick(c, d, box, p, on, dt / n);
}

function tick(c: Car, d: DriveSpec, box: Gearbox, p: Pedals, on: Ground, dt: number): void {
  let { gas, brake } = p;
  if (box === 'automatic') {
    // One pedal goes, the other stops; held at a standstill, the second one reverses.
    if (c.gear === -1) { [gas, brake] = [brake, gas]; if (brake > 0 && c.v > -0.4) { c.gear = 1; [gas, brake] = [brake, gas]; } }
    else if (brake > 0.1 && gas < 0.1 && c.v < 0.4 && c.v > -1) { c.gear = -1; [gas, brake] = [brake, gas]; }
    choose(c, d, gas);
  }
  c.shifting = Math.max(0, c.shifting - dt);
  if (c.shifting > 0) gas = 0;

  // ---- Engine and clutch
  const way = c.gear < 0 ? -1 : 1;
  const top = gearTop(d, c.gear);
  const wheels = (c.v * way) / top;
  const down = box === 'clutch' ? p.clutch : false;
  let bite: number;
  if (c.gear === 0 || down || c.shifting > 0) bite = 0;
  else if (box === 'clutch') bite = 1;
  else if (d.electric) bite = 1;
  // A clutch that looks after itself: let in as the engine picks up, out before it can stall.
  else bite = wheels > IDLE * 1.15 ? 1 : gas > 0.02 ? clamp((c.revs - IDLE * 0.9) / 0.26, 0, 1) : 0;
  c.bite += clamp(bite - c.bite, -14 * dt, (box === 'clutch' ? 2.6 : 9) * dt);

  let pull = 0;
  if (d.electric) {
    c.revs = Math.abs(wheels);
    if (c.gear !== 0) pull = gas > 0.01 ? torque(d, c.revs) * gas : -0.16 * clamp(wheels * 12, -1, 1);
  } else {
    if (c.stalled) { if ((down || c.gear === 0 || box !== 'clutch') && gas > 0.2) { c.stalled = false; c.revs = IDLE; } }
    const open = c.stalled ? 0 : gas;
    let turn = c.stalled ? -0.6 * clamp(c.revs * 20, 0, 1) : torque(d, c.revs) * open - (1 - open) * (0.1 + 0.2 * c.revs);
    if (!c.stalled && c.revs < IDLE) turn += clamp((IDLE - c.revs) * 14, 0, 0.55);
    // What the clutch can pass, one way or the other.
    const most = 1.5 * c.bite;
    pull = clamp((c.revs - wheels) * 60, -most, most);
    c.revs = clamp(c.revs + ((turn - pull) / 0.75) * dt, 0, 1.12);
    if (!c.stalled && c.revs < 0.055 && c.gear !== 0) c.stalled = true;
  }

  // ---- What the tyres will take
  const g = d.grip * on.hold * (on.rough ? 0.62 : 1);
  const weight = d.mass * G;
  const ease = clamp(Math.abs(c.v) / 1.2, 0, 1) * Math.sign(c.v);
  // Two wheels put nearly all of it on the back one.
  const share = d.drive === 'all' ? 1 : d.mass < 330 ? 0.95 : d.drive === 'front' ? clamp(0.6 - c.push * 0.2, 0.4, 0.8) : clamp(0.52 + c.push * 0.22, 0.4, 0.85);
  const holdOn = g * weight * share;
  const wanted = c.gear === 0 ? 0 : pull * force(d, c.gear) * way;
  // An automatic looks after its own wheelspin. The others leave that to you.
  const drivenBy = clamp(wanted, -holdOn * (box === 'automatic' ? 0.86 : 1), holdOn * (box === 'automatic' ? 0.86 : 1));
  const spun = clamp(Math.abs(wanted) / holdOn - 0.95, 0, 1);
  const stop = brake * g * weight * 0.97 * ease;
  const locked = p.handbrake ? 0.36 * g * weight * ease : 0;
  const air = ((d.power * 1000 * 0.88) / d.top / 1.05 - 0.013 * weight) / d.top ** 2;
  const drag = (0.013 + (on.rough ? 0.11 : 0)) * weight * ease + Math.max(0.1, air) * c.v * Math.abs(c.v);
  let along = drivenBy - stop - locked - drag;
  if (Math.abs(stop + locked) > 0 && Math.abs(c.v) > 0.05) along = clamp(along, -g * weight * 1.02, g * weight * 1.02);

  // ---- Steering: less lock the faster you go, and a hand that catches a slide
  const speed = Math.abs(c.v);
  const half = clamp(1.05 + d.mass / 5600, 0.7, 2.3);
  const lock = Math.min(0.6, Math.atan((2 * half * g * G) / Math.max(4, speed * speed)) + 0.07);
  const drift = speed > 4 && c.v > 0 ? Math.atan2(c.slide, speed) : 0;
  const aim = clamp(p.wheel * lock + drift * 0.75, -0.65, 0.65);
  c.steer += clamp(aim - c.steer, -(2.6 - speed * 0.02) * dt, (2.6 - speed * 0.02) * dt);

  // ---- Sideways hold, front and back
  const run = Math.max(speed, 2.5);
  const front = Math.atan2(c.slide + half * c.spin, run) - c.steer * Math.sign(c.v || 1);
  const back = Math.atan2(c.slide - half * c.spin, run);
  const grab = (a: number): number => -Math.sin(1.45 * Math.atan(9 * a));
  const used = (x: number, by: number): number => Math.sqrt(Math.max(0.12, 1 - clamp(Math.abs(x) / by, 0, 1) ** 2));
  const axle = 0.5 * weight * g;
  const frontHold = axle * (1 - c.push * 0.12) * used((d.drive === 'front' ? drivenBy : d.drive === 'all' ? drivenBy * 0.5 : 0) - stop * 0.55, axle * 1.3);
  const backHold = axle * (d.mass < 330 ? 1.3 : 1.06) * (1 + c.push * 0.12) * used((d.drive === 'rear' ? drivenBy : d.drive === 'all' ? drivenBy * 0.5 : 0) - stop * 0.4, axle * 1.35) * (p.handbrake && speed > 2 ? 0.34 : 1) * (d.drive === 'rear' && box !== 'automatic' ? 1 - spun * 0.45 : 1);
  const fy = grab(front) * frontHold;
  const by = grab(back) * backHold;
  const inertia = d.mass * half * half * 1.15;

  c.v += (along / d.mass + c.slide * c.spin) * dt;
  // Rolling without slipping at a crawl; real tyres above it.
  const real = clamp((speed - 2) / 3.5, 0, 1);
  const spin = c.spin + (((fy - by) * half) / inertia) * dt;
  const slide = c.slide + ((fy + by) / d.mass - c.v * c.spin) * dt;
  const neat = (c.v * Math.tan(c.steer)) / (2 * half);
  c.spin = real * spin + (1 - real) * neat;
  c.slide = real * slide + (1 - real) * neat * half;
  if (speed < 0.12 && !drivenBy && (brake > 0 || p.handbrake || gas === 0)) c.v = 0;

  c.push += (along / weight - c.push) * Math.min(1, dt * 7);
  c.pull += ((fy + by) / weight - c.pull) * Math.min(1, dt * 7);
  c.skid = speed < 1.5 && spun < 0.1 ? 0 : clamp(Math.max(Math.abs(back) * 3.4 - 0.45, p.handbrake && speed > 3 ? 0.7 : 0, box === 'automatic' ? 0 : spun), 0, 1);

  c.angle += c.spin * dt;
  const [fx, fz] = [Math.cos(c.angle), Math.sin(c.angle)];
  c.x += (fx * c.v - fz * c.slide) * dt;
  c.z += (fz * c.v + fx * c.slide) * dt;
}

/** Hit something that does not move. `nx, nz` points away from it. Returns how hard, in metres a second. */
export function knock(c: Car, nx: number, nz: number): number {
  const [fx, fz] = [Math.cos(c.angle), Math.sin(c.angle)];
  let [vx, vz] = [fx * c.v - fz * c.slide, fz * c.v + fx * c.slide];
  const into = -(vx * nx + vz * nz);
  if (into <= 0) return 0;
  // Most of it goes into the bodywork, a little comes back, and what is left scrapes along.
  vx += nx * into * 1.18; vz += nz * into * 1.18;
  const rub = Math.max(0, 1 - into * 0.03);
  vx *= rub; vz *= rub;
  c.v = vx * fx + vz * fz;
  c.slide = -vx * fz + vz * fx;
  c.spin = c.spin * 0.4 + clamp((-nx * fz + nz * fx) * into * 0.12, -1.6, 1.6);
  return into;
}
