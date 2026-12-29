/** People on the real pavements: along one side of the road, round the corner or over it, each at their own speed. */
import { walkable, type Ground, type Pt } from './ground';
import type { LiveMap } from './live';

export interface Walker { x: number; z: number; angle: number; swing: number; height: number; /** Stepping off a kerb. */ crossing: boolean }
interface Mind { a: Pt; b: Pt; node: number; from: number; side: 1 | -1; w: number; v: number; out: number }
/** Somebody on a wide walk: how far along its line, which way, and how far off the middle. */
interface Stroll { line: Pt[]; long: number; d: number; way: 1 | -1; off: number; v: number }
const keyOf = (p: Pt): string => `${Math.round(p.x)}_${Math.round(p.z)}`;

export class Walkers {
  readonly people: Walker[] = [];
  private readonly minds = new Map<Walker, Mind>(); private readonly strolls = new Map<Walker, Stroll>();
  private seen: Ground | undefined;
  private at = new Map<string, number>();
  private starts: { a: number; b: number; m: Pt; len: number }[] = [];
  constructor(private readonly live: LiveMap, private readonly roll: () => number, count: number, here: Pt) {
    this.learn(here);
    for (let i = 0; i < count; i++) { const w: Walker = { x: 0, z: 0, angle: 0, swing: roll() * 6, height: 0.9 + roll() * 0.18, crossing: false }; if (this.send(w, here, 8, 95)) this.people.push(w); }
  }
  private spot(i: number): Pt { const n = this.live.ground.net.nodes[i]!; return { x: n.x - this.live.center.x, z: n.z - this.live.center.z }; }
  private learn(here: Pt): void {
    const g = this.live.ground; if (g === this.seen) return; this.seen = g; this.at = new Map();
    this.starts = g.links.flatMap((l, a) => { this.at.set(keyOf(this.spot(a)), a); return l.filter((e) => walkable(e.edge)).map((e) => { const [p, q] = [this.spot(a), this.spot(e.to)]; return { a, b: e.to, m: { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, len: e.edge.len }; }); });
    for (const w of this.people) { const m = this.minds.get(w); if (!m) continue; const n = this.at.get(keyOf(m.b)); if (n === undefined) this.send(w, here, 60, 110); else { m.node = n; m.from = this.at.get(keyOf(m.a)) ?? -1; } }
  }
  /** Where they are and which way they face, from how far along the walk they have got. */
  private put(w: Walker, s: Stroll): void {
    let left = s.d; for (let i = 0; i + 1 < s.line.length; i++) { const [a, b] = [s.line[i]!, s.line[i + 1]!]; const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; if (left > l && i + 2 < s.line.length) { left -= l; continue; } const [ux, uz] = [(b.x - a.x) / l, (b.z - a.z) / l]; w.x = a.x + ux * left - uz * s.off; w.z = a.z + uz * left + ux * s.off; w.angle = Math.atan2(uz * s.way, ux * s.way); return; }
  }
  private stroll(w: Walker, here: Pt, near: number, far: number): boolean {
    const c = this.live.center;
    for (const k of this.live.ground.walks) {
      const line = k.points.map((p) => ({ x: p.x - c.x, z: p.z - c.z })); const long = line.reduce((n, p, i) => (i ? n + Math.hypot(p.x - line[i - 1]!.x, p.z - line[i - 1]!.z) : 0), 0);
      if (long < 20) continue;
      for (let n = 0; n < 4; n++) {
        const s: Stroll = { line, long, d: this.roll() * long, way: this.roll() < 0.5 ? 1 : -1, off: (this.roll() - 0.5) * k.width * 0.54, v: 1 + this.roll() * 0.6 }; const was = { x: w.x, z: w.z }; this.put(w, s); const r = Math.hypot(w.x - here.x, w.z - here.z);
        if (r > near && r < far && !this.live.inWall(w.x, w.z, 0.4)) { this.strolls.set(w, s); this.minds.delete(w); return true; }
        w.x = was.x; w.z = was.z;
      }
    }
    return false;
  }
  private send(w: Walker, here: Pt, near: number, far: number): boolean {
    // Where there is a wide walk close by, most people are on it.
    this.strolls.delete(w); this.minds.delete(w); if (this.roll() < 0.7 && this.live.ground.walks.length && this.stroll(w, here, near, far)) return true;
    const list = this.starts.filter((s) => { const r = Math.hypot(s.m.x - here.x, s.m.z - here.z); return r > near && r < far; });
    for (let k = 0; k < 10 && list.length; k++) {
      const s = list[Math.floor(this.roll() * list.length)]!; if (this.roll() > s.len / 25) continue;
      const m: Mind = { a: this.spot(s.a), b: this.spot(s.b), node: s.b, from: s.a, side: this.roll() < 0.5 ? 1 : -1, w: this.wide(s.a, s.b), v: 1 + this.roll() * 0.6, out: 0 };
      const t = this.roll(); const o = this.off(m); const [x, z] = [m.a.x + (m.b.x - m.a.x) * t + o.x, m.a.z + (m.b.z - m.a.z) * t + o.z]; if (this.live.inWall(x, z, 0.3)) continue;
      this.minds.set(w, m); w.x = x; w.z = z; w.angle = Math.atan2(m.b.z - m.a.z, m.b.x - m.a.x); return true;
    }
    return false;
  }
  private wide(a: number, b: number): number { return this.live.ground.links[a]!.find((l) => l.to === b)!.edge.w / 2 + 1.1 + this.roll() * 1; }
  private off(m: Mind): Pt { const l = Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z) || 1; return { x: (-(m.b.z - m.a.z) / l) * m.side * m.w, z: ((m.b.x - m.a.x) / l) * m.side * m.w }; }
  step(dt: number, here: Pt & { vx: number; vz: number; car: boolean }): void {
    this.learn(here);
    for (const w of this.people) {
      if (Math.hypot(w.x - here.x, w.z - here.z) > 125) { this.send(w, here, 65, 115); if (!this.minds.has(w) && !this.strolls.has(w)) continue; }
      const s = this.strolls.get(w);
      if (s) {
        s.d += s.v * s.way * dt; w.swing += s.v * dt * 3.2;
        // The map cuts a long walk into pieces: carry on along the next one, or turn round at the end.
        if (s.d < 0 || s.d > s.long) { const end = s.way > 0 ? s.line.at(-1)! : s.line[0]!; const c = this.live.center; const next = this.live.ground.walks.map((k) => k.points.map((p) => ({ x: p.x - c.x, z: p.z - c.z }))).find((l) => Math.hypot(l[0]!.x - s.line[0]!.x, l[0]!.z - s.line[0]!.z) > 0.5 && [l[0]!, l.at(-1)!].some((p) => Math.hypot(p.x - end.x, p.z - end.z) < 2));
          if (next) { const first = Math.hypot(next[0]!.x - end.x, next[0]!.z - end.z) < 2; if (first !== s.way > 0) s.off = -s.off; s.line = next; s.long = next.reduce((n, p, i) => (i ? n + Math.hypot(p.x - next[i - 1]!.x, p.z - next[i - 1]!.z) : 0), 0); s.way = first ? 1 : -1; s.d = first ? 0 : s.long; } else { s.way = s.way > 0 ? -1 : 1; s.d = Math.max(0, Math.min(s.long, s.d)); } }
        this.put(w, s); const wall = this.live.out(w.x, w.z, 0.3); if (wall) { w.x = wall.x; w.z = wall.z; } w.crossing = this.live.isOnRoad(w.x, w.z); continue;
      }
      const m = this.minds.get(w); if (!m) continue;
      const o = this.off(m); const [tx, tz] = [m.b.x + o.x, m.b.z + o.z]; const left = Math.hypot(tx - w.x, tz - w.z);
      const l = Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z) || 1; const [ux, uz] = [(m.b.x - m.a.x) / l, (m.b.z - m.a.z) / l];
      if (left < 0.6 || (tx - w.x) * ux + (tz - w.z) * uz < 0.2) {
        const outs = this.live.ground.links[m.node]!.filter((e) => walkable(e.edge) && e.to !== m.from); const back = outs.length === 0;
        const to = back ? m.from : outs[Math.floor(this.roll() * outs.length)]!.to; if (to < 0 || !this.live.ground.links[m.node]!.some((e) => e.to === to)) { this.send(w, here, 65, 115); continue; }
        m.from = m.node; m.a = this.spot(m.node); m.b = this.spot(to); m.node = to; m.w = this.wide(m.from, to); if (back) m.side = m.side === 1 ? -1 : 1; continue;
      }
      // They look where a car is going, not just where it is, and get out of its way: nobody is ever hit.
      let near = 99; if (here.car && Math.hypot(w.x - here.x, w.z - here.z) < 26) for (const t of [0, 0.4, 0.8, 1.2]) near = Math.min(near, Math.hypot(w.x - here.x - here.vx * t, w.z - here.z - here.vz * t));
      const flee = near < 2.8; const [dx, dz] = [w.x - here.x, w.z - here.z]; const r = Math.hypot(dx, dz) || 1;
      const cross = -(tx - w.x) * uz + (tz - w.z) * ux; // back to their own line, a little at a time
      let [gx, gz] = [ux * 3 - uz * cross, uz * 3 + ux * cross]; const g = Math.hypot(gx, gz) || 1; gx /= g; gz /= g;
      if (flee) { gx = gx * 0.4 + dx / r; gz = gz * 0.4 + dz / r; }
      const pace = m.v * (flee ? 3.4 : 1); const [nx, nz] = [w.x + gx * pace * dt, w.z + gz * pace * dt];
      const wall = this.live.out(nx, nz, 0.3); w.x = wall ? wall.x : nx; w.z = wall ? wall.z : nz;
      w.angle += Math.atan2(Math.sin(Math.atan2(gz, gx) - w.angle), Math.cos(Math.atan2(gz, gx) - w.angle)) * Math.min(1, dt * 7); w.swing += pace * dt * 3.2; w.crossing = this.live.isOnRoad(w.x, w.z);
    }
  }
}
