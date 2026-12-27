/** People on the real pavements: along one side of the road, round the corner or over it, each at their own speed. */
import { walkable, type Ground, type Pt } from './ground';
import type { LiveMap } from './live';

export interface Walker { x: number; z: number; angle: number; swing: number; height: number; /** Stepping off a kerb. */ crossing: boolean }
interface Mind { a: Pt; b: Pt; node: number; from: number; side: 1 | -1; w: number; v: number; out: number }
const keyOf = (p: Pt): string => `${Math.round(p.x)}_${Math.round(p.z)}`;

export class Walkers {
  readonly people: Walker[] = [];
  private readonly minds = new Map<Walker, Mind>();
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
    for (const w of this.people) { const m = this.minds.get(w)!; const n = this.at.get(keyOf(m.b)); if (n === undefined) this.send(w, here, 60, 110); else { m.node = n; m.from = this.at.get(keyOf(m.a)) ?? -1; } }
  }
  private send(w: Walker, here: Pt, near: number, far: number): boolean {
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
      const m = this.minds.get(w)!; if (Math.hypot(w.x - here.x, w.z - here.z) > 125) { this.send(w, here, 65, 115); continue; }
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
