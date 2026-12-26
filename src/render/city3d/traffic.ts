/**
 * Everybody else on the road. They keep their distance, stop for red lights, wait their turn at a junction, slow for a
 * corner, see the player coming and leave room, go round something that will not move, and pull over for a siren.
 * No drawing here: it only says where each of them is and what their lamps are doing.
 */
export type Way = [number, number];
export interface Driver {
  x: number; z: number; angle: number; v: number;
  /** Where they are going: points in the road, and which one is next. `line` is the last point before the junction. */
  pts: Way[]; at: number; dir: Way; from: Way; node: Way; next: Way;
  /** How they drive: the speed they like, the gap they leave in seconds, and how long before they lose patience. */
  pace: number; gap: number; patience: number;
  waiting: number;
  /** Metres to the side of their own line: out to pass, or in to the kerb. */
  over: number; wantOver: number; passing: number;
  braking: boolean; signal: -1 | 0 | 1;
  /** Half the length of what they drive. */
  half: number;
  /** Seconds they stand still after being hit. */
  shaken: number;
}
/** Something in the road that is not one of the drivers. */
export interface Thing { x: number; z: number; vx: number; vz: number; r: number; /** Nobody drives round a person. */ person?: boolean }
export type Light = 'green' | 'amber' | 'red';

const WAYS: Way[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const clamp = (n: number, a: number, b: number): number => Math.max(a, Math.min(b, n));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const same = (a: Way, b: Way): boolean => a[0] === b[0] && a[1] === b[1];
const GREEN = 9; const AMBER = 2.2; const CLEAR = 1.6; const HALF = GREEN + AMBER + CLEAR;

export interface TrafficAsk { xs: number[]; zs: number[]; roadWidth: number; /** 1 keeps right, -1 keeps left. */ keep: 1 | -1; roll: () => number; count: number; lights: boolean; clear: { x: number; z: number }[] }

export class Traffic {
  readonly drivers: Driver[] = [];
  private clock = 0;
  /** Who is inside each junction. */
  private readonly inside = new Map<string, Set<Driver>>();
  constructor(private readonly ask: TrafficAsk) {
    const { xs, zs, roll } = ask;
    for (let i = 0; i < ask.count; i++) {
      const node: Way = [Math.floor(roll() * xs.length), Math.floor(roll() * zs.length)];
      const ways = WAYS.filter((w) => this.real([node[0] + w[0], node[1] + w[1]]));
      const d: Driver = { x: 0, z: 0, angle: 0, v: 6, pts: [], at: 1, dir: ways[Math.floor(roll() * ways.length)]!, from: node, node, next: node, pace: 8.5 + roll() * 4.2, gap: 0.9 + roll() * 0.9, patience: 2.5 + roll() * 4, waiting: 0, over: 0, wantOver: 0, passing: 0, braking: false, signal: 0, half: 2.1, shaken: 0 };
      this.plan(d);
      const along = 0.1 + roll() * 0.6;
      d.x = d.pts[0]![0] + (d.pts[1]![0] - d.pts[0]![0]) * along;
      d.z = d.pts[0]![1] + (d.pts[1]![1] - d.pts[0]![1]) * along;
      if (ask.clear.some((c) => Math.hypot(d.x - c.x, d.z - c.z) < 16) || this.drivers.some((o) => Math.hypot(o.x - d.x, o.z - d.z) < 9)) continue;
      d.angle = Math.atan2(d.pts[1]![1] - d.z, d.pts[1]![0] - d.x);
      this.drivers.push(d);
    }
  }
  private real([i, j]: Way): boolean { return i >= 0 && j >= 0 && i < this.ask.xs.length && j < this.ask.zs.length; }
  lane(dir: Way): Way { const o = this.ask.keep * (this.ask.roadWidth / 4); return [-dir[1] * o, dir[0] * o]; }
  /** Lights only where four roads meet, and only where the year has them. */
  lit([i, j]: Way): boolean { return this.ask.lights && i > 0 && j > 0 && i < this.ask.xs.length - 1 && j < this.ask.zs.length - 1; }
  light(node: Way, dir: Way): Light {
    const t = (this.clock + ((node[0] * 7 + node[1] * 11) % 5) * 5.1) % (HALF * 2);
    const mine = dir[0] ? t : (t + HALF) % (HALF * 2);
    return mine < GREEN ? 'green' : mine < GREEN + AMBER ? 'amber' : 'red';
  }
  /** Along this road to the next junction, and round the corner into the one after. */
  private plan(d: Driver): void {
    const { xs, zs, roadWidth: rw, roll } = this.ask;
    d.from = d.node;
    const next: Way = [d.node[0] + d.dir[0], d.node[1] + d.dir[1]];
    const b: Way = [xs[next[0]]!, zs[next[1]]!];
    const a: Way = [xs[d.node[0]]!, zs[d.node[1]]!];
    const o = this.lane(d.dir);
    const ways = WAYS.filter((w) => (w[0] !== -d.dir[0] || w[1] !== -d.dir[1]) && this.real([next[0] + w[0], next[1] + w[1]]));
    const turn = ways[Math.floor(roll() * ways.length)]!;
    const n = this.lane(turn);
    const back = rw / 2 + 1.8;
    const p0: Way = [b[0] - d.dir[0] * back + o[0], b[1] - d.dir[1] * back + o[1]];
    const p2: Way = [b[0] + turn[0] * back + n[0], b[1] + turn[1] * back + n[1]];
    const pc: Way = same(turn, d.dir) ? [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2] : [d.dir[0] ? p2[0] : p0[0], d.dir[0] ? p0[1] : p2[1]];
    const start: Way = d.pts.length ? d.pts.at(-1)! : [a[0] + d.dir[0] * back + o[0], a[1] + d.dir[1] * back + o[1]];
    const curve = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((t): Way => [(1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * pc[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * pc[1] + t * t * p2[1]]);
    d.pts = [start, p0, ...curve];
    d.at = 1;
    d.node = next;
    d.next = turn;
  }
  private turnOf(d: Driver): -1 | 0 | 1 { return Math.sign(d.dir[0] * d.next[1] - d.dir[1] * d.next[0]) as -1 | 0 | 1; }
  /** May this one go into the junction with whoever is in it already? */
  private clash(d: Driver, o: Driver): boolean {
    if (same(o.dir, d.dir)) return false;
    const across = (q: Driver): boolean => this.turnOf(q) === -this.ask.keep;
    return !(o.dir[0] === -d.dir[0] && o.dir[1] === -d.dir[1] && !across(d) && !across(o));
  }
  /** Metres to the nearest thing on their own line, and how fast it is going their way. */
  private ahead(d: Driver, things: readonly Thing[], reach: number): { gap: number; v: number; what?: Thing | Driver; person?: boolean } {
    let best: { gap: number; v: number; what?: Thing | Driver; person?: boolean } = { gap: Infinity, v: 0 };
    let [px, pz] = [d.x, d.z];
    let gone = 0;
    for (let i = d.at; i < d.pts.length && gone < reach; i++) {
      const [qx, qz] = d.pts[i]!;
      // The part of their line they are off it by, passing something, counts too.
      const len = Math.hypot(qx - px, qz - pz);
      if (len < 0.05) continue;
      const [ux, uz] = [(qx - px) / len, (qz - pz) / len];
      const see = (x: number, z: number, r: number, vx: number, vz: number, what: Thing | Driver, half: number, person?: boolean): void => {
        const f = (x - px) * ux + (z - pz) * uz;
        const w = Math.abs(-(x - px) * uz + (z - pz) * ux - (i === d.at ? 0 : d.wantOver));
        if (f < (i === d.at ? 0.4 : 0) || f > len + 1.5 || w > r) return;
        const gap = gone + f - d.half - half;
        if (gap < best.gap) best = { gap, v: Math.max(0, vx * ux + vz * uz), what, ...(person ? { person } : {}) };
      };
      for (const o of this.drivers) {
        if (o === d) continue;
        const [ox, oz] = [Math.cos(o.angle), Math.sin(o.angle)];
        // Coming the other way in their own lane is not in the way.
        if (ox * ux + oz * uz < -0.7 && Math.abs(-(o.x - px) * uz + (o.z - pz) * ux) > 1.7) continue;
        see(o.x, o.z, 1.7, ox * o.v, oz * o.v, o, o.half);
      }
      for (const t of things) {
        see(t.x, t.z, t.r + 0.95, t.vx, t.vz, t, t.person ? 0.3 : 2, t.person);
        // And where it will be in a moment, if it is cutting across.
        if (Math.hypot(t.vx, t.vz) > 1) see(t.x + t.vx * 0.7, t.z + t.vz * 0.7, t.r + 0.8, 0, 0, t, t.person ? 0.3 : 2, t.person);
      }
      gone += len;
      [px, pz] = [qx, qz];
    }
    return best;
  }
  step(dt: number, things: readonly Thing[], siren?: { x: number; z: number; vx: number; vz: number }): void {
    this.clock += dt;
    for (const d of this.drivers) {
      const [fx, fz] = [Math.cos(d.angle), Math.sin(d.angle)];
      const aim = d.pts[d.at]!;
      const line = d.pts[1]!;
      const toLine = d.at === 1 ? (line[0] - d.x) * d.dir[0] + (line[1] - d.z) * d.dir[1] : -1;
      const key = `${d.node[0]},${d.node[1]}`;
      const turn = this.turnOf(d);
      d.signal = d.at > 1 || toLine < 28 ? turn : 0;

      // How fast they would like to go: slower into a corner, and in time for it.
      let want = d.pace;
      const corner = turn ? 4.6 : d.pace;
      want = Math.min(want, d.at > 1 ? corner : Math.sqrt(corner ** 2 + 2 * 2.2 * Math.max(0, toLine)));

      // ---- What is in front
      const seen = this.ahead(d, things, 9 + d.v * 2.6);
      let gap = seen.gap;
      let lead = seen.v;

      // ---- The junction: the light, then whoever is in it already
      const holders = this.inside.get(key) ?? new Set<Driver>();
      if (!this.inside.has(key)) this.inside.set(key, holders);
      if (d.at === 1 && !holders.has(d)) {
        const light = this.lit(d.node) ? this.light(d.node, d.dir) : 'green';
        const canStop = toLine > (d.v * d.v) / 9;
        const wait = light === 'red' || (light === 'amber' && canStop);
        const busy = [...holders].some((o) => this.clash(d, o));
        // Turning across the oncoming lane waits for a gap in it.
        const across = turn === -this.ask.keep && this.drivers.some((o) => o !== d && same(o.node, d.node) && o.at === 1 && o.dir[0] === -d.dir[0] && o.dir[1] === -d.dir[1] && this.turnOf(o) !== turn && o.v > 1.5 && Math.hypot(o.x - line[0], o.z - line[1]) < 24);
        // Nobody drives into a junction they cannot get out of.
        const out = d.pts.at(-1)!;
        const full = this.drivers.some((o) => o !== d && !holders.has(o) && Math.hypot(o.x - out[0], o.z - out[1]) < 4.2 && o.v < 1);
        const stop = wait || ((busy || across || full) && d.waiting < 14);
        if (stop && toLine > -0.6) { if (toLine - 0.4 < gap) { gap = Math.max(0.01, toLine - 0.4); lead = 0; } }
        else if (toLine < 3 + d.v * 0.7) holders.add(d);
      }

      // ---- A siren: over to the kerb, and slowly
      const near = siren ? Math.hypot(siren.x - d.x, siren.z - d.z) : Infinity;
      const pulled = near < 38 && (siren!.vx * (d.x - siren!.x) + siren!.vz * (d.z - siren!.z) > 0 || near < 9) && d.at === 1 && toLine > 6;
      if (pulled) want = Math.min(want, 2.2);

      // ---- Stuck behind something that is not going anywhere: round it, once the other side is clear
      const [rx, rz] = [-d.dir[1], d.dir[0]];
      const stuckOn = seen.what && !seen.person && seen.v < 0.4 && seen.gap < 9 && !('pts' in seen.what && (seen.what.waiting < 6 || seen.what.at > 1 || seen.what.shaken <= 0)) ? seen.what : undefined;
      if (d.passing > 0) d.passing -= dt * Math.max(1, d.v / 5);
      else if (stuckOn && d.waiting > d.patience && d.at === 1 && toLine > 16) {
        const free = !this.drivers.some((o) => o !== d && o !== stuckOn && ((o.x - d.x) * d.dir[0] + (o.z - d.z) * d.dir[1]) > -4 && ((o.x - d.x) * d.dir[0] + (o.z - d.z) * d.dir[1]) < 34 && Math.abs((o.x - d.x) * rx + (o.z - d.z) * rz) < 6 && o.dir[0] * d.dir[0] + o.dir[1] * d.dir[1] < 0.5);
        if (free) d.passing = 3.4;
      }
      d.wantOver = d.passing > 0 && d.at === 1 ? -this.ask.keep * 3.3 : pulled ? this.ask.keep * 0.75 : 0;
      d.over += clamp(d.wantOver - d.over, -2.4 * dt, 2.4 * dt) * clamp(d.v / 2, 0.25, 1);
      if (d.passing > 0 && stuckOn) { gap = Infinity; want = Math.min(want, 4.5); }

      // ---- Foot on one pedal or the other (the intelligent driver model)
      if (d.shaken > 0) { d.shaken -= dt; want = 0; }
      // Room to pull out, behind something that has been left there.
      const room = seen.what && !('pts' in seen.what) && !seen.person && seen.v < 0.4 && toLine > 16 ? 4.6 : 1.8;
      const keepOff = room + d.v * d.gap + (d.v * (d.v - lead)) / (2 * Math.sqrt(1.9 * 3));
      let push = want < 0.1 ? -6 : 1.9 * (1 - (d.v / Math.max(0.5, want)) ** 4 - (gap === Infinity ? 0 : (Math.max(1.2, keepOff) / Math.max(0.3, gap)) ** 2));
      push = clamp(push, gap < 3 || seen.person ? -9.5 : -6, 2.2);
      d.v = Math.max(0, d.v + push * dt);
      d.braking = push < -0.9 || d.v < 0.15;
      d.waiting = d.v < 0.4 ? d.waiting + dt : Math.max(0, d.waiting - dt * 3);

      // ---- Along the line
      const gx = aim[0] + (d.at === 1 ? rx * d.over : 0);
      const gz = aim[1] + (d.at === 1 ? rz * d.over : 0);
      const [dx, dz] = [gx - d.x, gz - d.z];
      const left = Math.hypot(dx, dz);
      if (left < Math.max(0.8, d.v * dt * 1.5) || (d.at === 1 && toLine < 0.3)) {
        if (++d.at >= d.pts.length) { holders.delete(d); d.dir = d.next; this.plan(d); }
        continue;
      }
      // Look a little way down the lane, so moving over is a smooth line and not a jump sideways.
      const reach = Math.min(left, 4 + d.v * 0.5);
      const [tx, tz] = d.at === 1 && left > 6
        ? [d.x + d.dir[0] * reach + rx * ((line[0] - d.x) * rx + (line[1] - d.z) * rz + d.over), d.z + d.dir[1] * reach + rz * ((line[0] - d.x) * rx + (line[1] - d.z) * rz + d.over)]
        : [gx, gz];
      d.angle += wrap(Math.atan2(tz - d.z, tx - d.x) - d.angle) * Math.min(1, dt * (d.at > 1 ? 9 : 6) * clamp(d.v / 3, 0, 1));
      if (d.at > 1) { d.x += (dx / left) * d.v * dt; d.z += (dz / left) * d.v * dt; }
      else { d.x += fx * d.v * dt; d.z += fz * d.v * dt; }
    }
  }
  /** Somebody drove into one of them. */
  hit(d: Driver, by: number): void { d.v = 0; d.shaken = Math.max(d.shaken, clamp(by * 0.5, 1, 5)); }
}
