/**
 * The Run — how a vehicle moves, and how a good driver would drive it.
 *
 * Arcade handling with weight in it: the nose turns first and the body follows. The handbrake lets the back go; holding
 * a clean slide through a corner and letting go gives a short push out of it. The police use exactly the same car.
 */
import { along, type City, type PathLine, project, wrap } from './city';

export type VehicleId = 'bus' | 'cab' | 'van' | 'ambulance' | 'lorry' | 'team_bus' | 'tour_van' | 'car' | 'dark_van' | 'police';
export interface VehicleSpec {
  readonly len: number; readonly wid: number; readonly z: number;
  readonly max: number; readonly accel: number; readonly brake: number; readonly turn: number; readonly grip: number;
  readonly trailer?: number;
}
export const SPECS: Readonly<Record<VehicleId, VehicleSpec>> = {
  bus: { len: 116, wid: 40, z: 54, max: 430, accel: 330, brake: 560, turn: 2.3, grip: 10 },
  cab: { len: 68, wid: 30, z: 20, max: 540, accel: 470, brake: 780, turn: 3.05, grip: 7.6 },
  van: { len: 76, wid: 34, z: 30, max: 510, accel: 430, brake: 720, turn: 2.9, grip: 7.6 },
  ambulance: { len: 82, wid: 35, z: 32, max: 560, accel: 470, brake: 740, turn: 2.9, grip: 8 },
  lorry: { len: 60, wid: 37, z: 32, max: 440, accel: 340, brake: 600, turn: 2.6, grip: 9, trailer: 108 },
  team_bus: { len: 94, wid: 37, z: 34, max: 470, accel: 380, brake: 640, turn: 2.6, grip: 9 },
  tour_van: { len: 78, wid: 35, z: 31, max: 510, accel: 430, brake: 720, turn: 2.9, grip: 7.4 },
  car: { len: 70, wid: 31, z: 17, max: 640, accel: 560, brake: 860, turn: 3.2, grip: 7 },
  dark_van: { len: 78, wid: 35, z: 31, max: 500, accel: 400, brake: 720, turn: 2.9, grip: 8 },
  police: { len: 70, wid: 31, z: 18, max: 600, accel: 500, brake: 800, turn: 3, grip: 8 },
};

export interface Controls { throttle: number; brake: number; steer: number; hand: boolean }
export interface Vehicle {
  readonly id: VehicleId; readonly spec: VehicleSpec;
  x: number; y: number; h: number; vx: number; vy: number;
  steer: number; brakeP: number;
  /** Seconds the back has been out this slide, and which way; 0 when it is not. */
  slide: number; slip: number; boost: number;
  /** Trailer heading, when there is one. */
  th: number; tx: number; ty: number;
  /** Forward speed, and what the people inside are feeling: along and across, in units a second a second. */
  v: number; ax: number; ay: number;
  revving: number;
}
export function makeVehicle(id: VehicleId, x: number, y: number, h: number): Vehicle {
  const spec = SPECS[id];
  return { id, spec, x, y, h, vx: 0, vy: 0, steer: 0, brakeP: 0, slide: 0, slip: 0, boost: 0, th: h, tx: x - Math.cos(h) * spec.len * 0.5, ty: y - Math.sin(h) * spec.len * 0.5, v: 0, ax: 0, ay: 0, revving: 0 };
}

export interface Handling { readonly grip: number; readonly steerRate: number; readonly maxFactor: number; readonly soft: number }

/** One fixed step. Returns true on the step a clean slide pays out. */
export function drive(c: Vehicle, k: Controls, h: Handling, dt: number): boolean {
  const s = c.spec;
  const f = Math.cos(c.h); const g = Math.sin(c.h);
  const v0 = c.vx * f + c.vy * g;
  // Steering eases in, and lets go faster than it takes hold.
  const rate = (k.steer === 0 || k.steer * c.steer < 0 ? 11 : 6.5) * h.steerRate * dt;
  c.steer += Math.min(rate, Math.max(-rate, k.steer - c.steer));
  const fast = Math.min(1, Math.abs(v0) / s.max);
  const bite = Math.min(1, Math.abs(v0) / 120) * (1 - 0.42 * fast);
  const loose = k.hand && Math.abs(v0) > 110;
  const w = c.steer * s.turn * bite * (loose ? 1.6 : 1) * (v0 < -4 ? -1 : 1);
  c.h = wrap(c.h + w * dt);
  const cf = Math.cos(c.h); const cg = Math.sin(c.h);
  let vf = c.vx * cf + c.vy * cg; let vl = -c.vx * cg + c.vy * cf;
  const grip = (loose ? 1.9 : c.slide > 0 ? s.grip * 0.62 : s.grip) * h.grip;
  const keep = Math.exp(-grip * dt); const lost = Math.abs(vl) * (1 - keep);
  vl *= keep;
  // Tyres turn sideways motion back into forward motion, which is what makes a corner feel good.
  vf += lost * (loose ? 0.72 : 0.5) * Math.sign(vf || 1);
  const max = s.max * h.maxFactor * (c.boost > 0 ? 1.16 : 1);
  if (k.brake > 0) {
    c.brakeP = Math.min(1, c.brakeP + dt / 0.3);
    if (vf > 4) vf = Math.max(0, vf - s.brake * (0.35 + 0.65 * c.brakeP) * k.brake * dt);
    else vf = Math.max(-130, vf - s.accel * 0.55 * dt);
  } else c.brakeP = Math.max(0, c.brakeP - dt / 0.15);
  if (k.throttle > 0 && k.brake <= 0) {
    if (vf < 0) vf = Math.min(0, vf + s.brake * dt);
    else if (vf < max) vf = Math.min(max, vf + s.accel * k.throttle * (1.06 - 0.62 * (vf / max)) * dt * (loose ? 0.55 : 1));
  } else if (k.brake <= 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (40 + Math.abs(vf) * 0.32) * dt);
  if (vf > max) vf -= (vf - max) * Math.min(1, 2.2 * dt);
  c.vx = vf * cf - vl * cg; c.vy = vf * cg + vl * cf;
  c.slip = Math.atan2(vl, Math.max(40, Math.abs(vf)));

  let paid = false;
  if (loose && Math.abs(c.slip) > 0.14) c.slide = Math.min(1.6, c.slide + dt);
  else if (!loose && c.slide > 0) {
    if (c.slide > 0.13 && c.boost <= 0 && vf > 140) {
      c.boost = 0.5 + Math.min(0.35, c.slide * 0.4); paid = true;
      const push = Math.min(130, 70 + c.slide * 110);
      c.vx += cf * push; c.vy += cg * push;
    }
    c.slide = 0;
  }
  c.boost = Math.max(0, c.boost - dt);
  c.x += c.vx * dt; c.y += c.vy * dt;
  const vNow = c.vx * cf + c.vy * cg;
  const a = 1 - Math.exp(-dt / 0.06);
  c.ax += ((vNow - v0) / dt - c.ax) * a; c.ay += (w * vNow - c.ay) * a;
  c.v = vNow; c.revving += ((k.throttle > 0 ? 1 : 0.2) - c.revving) * Math.min(1, dt * 6);
  tow(c);
  return paid;
}
export function tow(c: Vehicle): void {
  const L = c.spec.trailer; const hx = c.x - Math.cos(c.h) * c.spec.len * 0.42; const hy = c.y - Math.sin(c.h) * c.spec.len * 0.42;
  if (!L) { c.th = c.h; return; }
  // The tail follows the hitch, wherever the hitch goes.
  let th = Math.atan2(hy - c.ty, hx - c.tx);
  const bend = wrap(th - c.h); if (Math.abs(bend) > 1.35) th = c.h + Math.sign(bend) * 1.35;
  c.th = wrap(th); c.tx = hx - Math.cos(th) * L; c.ty = hy - Math.sin(th) * L;
}

/** Circles standing in for the bodywork: front, middle, back (and the trailer's). */
export function hull(c: Vehicle, out: { x: number; y: number; r: number; tail: boolean }[] = []): { x: number; y: number; r: number; tail: boolean }[] {
  out.length = 0;
  const r = c.spec.wid / 2; const reach = c.spec.len / 2 - r; const f = Math.cos(c.h); const g = Math.sin(c.h);
  const n = c.spec.len > 90 ? 4 : 3;
  for (let i = 0; i < n; i++) { const d = reach * (1 - (2 * i) / (n - 1)); out.push({ x: c.x + f * d, y: c.y + g * d, r, tail: false }); }
  if (c.spec.trailer) for (let i = 0; i < 3; i++) { const t = 0.18 + i * 0.4; out.push({ x: c.tx + Math.cos(c.th) * c.spec.trailer * (1 - t), y: c.ty + Math.sin(c.th) * c.spec.trailer * (1 - t), r, tail: true }); }
  return out;
}

export interface Wish { steer: -1 | 0 | 1; throttle: boolean; brake: boolean; /** How far along the line we are, and how far off it. */ s: number; d: number; /** Distance to the next real corner, and its angle. */ corner: number; bend: number }

/** What a sensible driver would hold right now to follow a line. */
export function follow(c: Vehicle, line: PathLine, from: number, o: { readonly top: number; readonly stopAt: number | null; readonly was: -1 | 0 | 1; readonly sliding?: boolean; readonly city?: City; readonly gap?: number }): Wish {
  const p = project(line, c.x, c.y, from);
  const v = Math.max(0, c.v);
  const ahead = along(line, p.s + 58 + v * 0.3);
  const aim = Math.atan2(ahead.y - c.y, ahead.x - c.x);
  let e = wrap(aim - c.h);
  // Off to the side of where it should be and nearly there: aim along, not at.
  const near = along(line, p.s + 20 + v * 0.1);
  if (line.length - p.s < 60) e = wrap(near.h - c.h) * 0.8 + e * 0.2;
  const lead = c.steer * c.spec.turn * 0.09;
  const err = e - lead;
  const hold = o.was !== 0 && Math.sign(err) === o.was ? 0.035 : 0.085;
  let steer: -1 | 0 | 1 = Math.abs(err) > hold ? (err > 0 ? 1 : -1) : 0;
  // Slow enough for the next bend.
  let limit = o.top; let corner = Infinity; let bend = 0;
  for (let i = 1; i + 1 < line.pts.length; i++) {
    const b = Math.abs(line.bend[i]!); const d = line.at[i]! - p.s;
    if (d < -30 || b < 0.5) continue;
    if (corner === Infinity) { corner = d; bend = line.bend[i]!; }
    const tight = c.spec.turn * (o.sliding ? 90 : 80) * (b > 2 ? 0.55 : 1);
    limit = Math.min(limit, Math.sqrt(tight * tight + 2 * c.spec.brake * 0.55 * Math.max(0, d - 78)));
    if (d > 600) break;
  }
  // Still swinging out of the last one: gather it up before putting the foot down.
  if (p.d > 30 || Math.abs(e) > 0.35) limit = Math.min(limit, c.spec.turn * 105);
  if (Math.abs(e) > 0.9) limit = Math.min(limit, 150);
  if (o.stopAt !== null) limit = Math.min(limit, Math.sqrt(2 * c.spec.brake * 0.5 * Math.max(0, o.stopAt - p.s - 4)));
  if (o.gap !== undefined) limit = Math.min(limit, Math.sqrt(2 * c.spec.brake * 0.5 * Math.max(0, o.gap)));
  // Pointing at a wall and stuck: back off it.
  if (c.v < -4 && Math.abs(e) > 0.5) steer = steer === 0 ? 0 : (-steer as -1 | 1);
  return { steer, throttle: v < limit * 0.96 && limit > 12, brake: v > limit * 1.06 + 8, s: p.s, d: p.d, corner, bend };
}

