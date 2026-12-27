/**
 * Everybody else on the real roads. They keep left in their own lane, follow at a distance, slow for bends, give way
 * where a small road meets a bigger one, take turns where two equals meet, stop for people, wait behind or go round what
 * will not move, and pull over for a siren. Anybody left far behind comes back somewhere ahead. No drawing here.
 */
import type { Edge } from '../../../world/map/net';
import type { Driver, Thing } from '../traffic';
import { type Ground, type Pt } from './ground';
import { laneOf, type LiveMap } from './live';

export type RoadDriver = Pick<Driver, 'x' | 'z' | 'angle' | 'v' | 'braking' | 'signal' | 'half' | 'shaken'>;
interface Point extends Pt { /** The corner of the net this came from, and how many roads meet there. */ node: Pt; meets: number; edge: Edge; ux: number; uz: number; turn: -1 | 0 | 1; bend: number }
interface Mind { pts: Point[]; at: number; last: number; from: number; pace: number; gap: number; waiting: number; over: number; passing: number; patience: number }

const clamp = (n: number, a: number, b: number): number => Math.max(a, Math.min(b, n));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const RANK = { trunk: 4, main: 3, street: 2, lane: 1, path: 0 } as const;
const PACE = { trunk: 15, main: 11.5, street: 8, lane: 4.5, path: 1 } as const;
const keyOf = (p: Pt): string => `${Math.round(p.x)}_${Math.round(p.z)}`;
const goes = (e: Edge): boolean => e.c === 'trunk' || e.c === 'main' || e.c === 'street';

export class RoadTraffic {
  readonly drivers: RoadDriver[] = [];
  private readonly minds = new Map<RoadDriver, Mind>();
  private readonly inside = new Map<string, Set<RoadDriver>>();
  private seen: Ground | undefined;
  private at = new Map<string, number>();
  private starts: { a: number; e: Edge; m: Pt }[] = [];

  constructor(private readonly live: LiveMap, private readonly roll: () => number, count: number, here: Pt) {
    this.learn(here);
    for (let i = 0; i < count; i++) {
      const d: RoadDriver = { x: 0, z: 0, angle: 0, v: 0, braking: false, signal: 0, half: 2.1, shaken: 0 };
      this.minds.set(d, { pts: [], at: 1, last: 0, from: -1, pace: 0.82 + roll() * 0.34, gap: 0.9 + roll() * 0.9, waiting: 0, over: 0, passing: 0, patience: 3 + roll() * 4 });
      if (this.send(d, here, 24, 170)) this.drivers.push(d); else this.minds.delete(d);
    }
  }

  private spot(i: number): Pt { const n = this.live.ground.net.nodes[i]!; return { x: n.x - this.live.center.x, z: n.z - this.live.center.z }; }
  /** New streets have been swapped in: the corners have new numbers, so everybody finds theirs again. */
  private learn(here: Pt): void {
    const g = this.live.ground; if (g === this.seen) return; this.seen = g;
    this.at = new Map(); g.net.nodes.forEach((n, i) => this.at.set(keyOf({ x: n.x - this.live.center.x, z: n.z - this.live.center.z }), i));
    this.starts = g.net.nodes.flatMap((n, a) => n.out.filter((e) => goes(e) && e.len > 9).map((e) => { const [p, q] = [this.spot(a), this.spot(e.to)]; return { a, e, m: { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 } }; }));
    for (const d of this.drivers) { const m = this.minds.get(d)!; const p = m.pts.at(-1); const [n, f] = [p && this.at.get(keyOf(p.node)), m.pts.at(-2) && this.at.get(keyOf(m.pts.at(-2)!.node))]; if (n === undefined) this.send(d, here, 110, 210); else { m.last = n; m.from = f ?? -1; } }
  }
  /** Puts one of them down on a road some way off. */
  private send(d: RoadDriver, here: Pt, near: number, far: number): boolean {
    const m = this.minds.get(d)!; this.leave(d);
    const list = this.starts.filter((s) => { const r = Math.hypot(s.m.x - here.x, s.m.z - here.z); return r > near && r < far; });
    for (let k = 0; k < 14 && list.length; k++) {
      // Longer, bigger roads carry more of them.
      const s = list[Math.floor(this.roll() * list.length)]!; if (this.roll() > (s.e.c === 'street' ? 0.45 : 1) * Math.min(1, s.e.len / 30)) continue;
      const [p, q] = [this.spot(s.a), this.spot(s.e.to)]; const u = { x: (q.x - p.x) / s.e.len, z: (q.z - p.z) / s.e.len }; const o = this.lane(s.e);
      const x = s.m.x - u.z * o; const z = s.m.z + u.x * o;
      if (this.drivers.some((e) => e !== d && Math.hypot(e.x - x, e.z - z) < 11)) continue;
      Object.assign(d, { x, z, angle: Math.atan2(u.z, u.x), v: 5, braking: false, signal: 0, shaken: 0 });
      Object.assign(m, { pts: [this.point(s.a, s.e, s.e, 0)], at: 1, last: s.a, from: -1, waiting: 0, over: 0, passing: 0 });
      this.extend(m, s.e); return true;
    }
    return false;
  }
  private lane(e: Edge): number { return e.one ? (e.w > 6 ? -e.w / 4 : 0) : -laneOf(e.w); }
  private dir(a: number, e: Edge): Pt { const [p, q] = [this.spot(a), this.spot(e.to)]; const l = e.len || 1; return { x: (q.x - p.x) / l, z: (q.z - p.z) / l }; }
  /** Their own line through one corner, coming in by one road and leaving by another. */
  private point(node: number, into: Edge, out: Edge, bend: number, inDir?: Pt): Point {
    const p = this.spot(node); const v = this.dir(node, out); const u = inDir ?? v; const [oi, oo] = [this.lane(into), this.lane(out)];
    let [nx, nz] = [-u.z * oi - v.z * oo, u.x * oi + v.x * oo]; const cos = clamp((u.x * v.x + u.z * v.z + 1) / 2, 0.35, 1); nx /= 2 * cos; nz /= 2 * cos;
    const meets = this.live.ground.links[node]!.filter((l) => goes(l.edge)).length;
    return { x: p.x + nx, z: p.z + nz, node: p, meets, edge: into, ux: u.x, uz: u.z, turn: Math.abs(bend) < 0.5 ? 0 : bend > 0 ? 1 : -1, bend: Math.abs(bend) };
  }
  /** Keeps a good stretch of road planned ahead: mostly straight on, mostly by the bigger road. */
  private extend(m: Mind, first?: Edge): void {
    const nodes = this.live.ground.net.nodes; let ahead = 0; for (let i = m.at; i < m.pts.length; i++) ahead += Math.hypot(m.pts[i]!.x - m.pts[i - 1]!.x, m.pts[i]!.z - m.pts[i - 1]!.z);
    let into = first;
    for (let n = 0; n < 24 && ahead < 90; n++) {
      if (!into) {
        const outs = nodes[m.last]!.out.filter((e) => goes(e) && e.to !== m.from); if (!outs.length) return;
        const prev = m.pts.at(-1)!; let best = outs[0]!; let score = -Infinity;
        for (const e of outs) { const v = this.dir(m.last, e); const s = (prev.ux * v.x + prev.uz * v.z) * 1.1 + RANK[e.c] * 0.5 + (e.name && e.name === prev.edge.name ? 0.5 : 0) + this.roll() * 2.2; if (s > score) { score = s; best = e; } }
        // The corner itself, now it is known which way they leave it.
        const v = this.dir(m.last, best); m.pts[m.pts.length - 1] = this.point(m.last, prev.edge, best, wrap(Math.atan2(v.z, v.x) - Math.atan2(prev.uz, prev.ux)), { x: prev.ux, z: prev.uz });
        into = best;
      }
      const u = this.dir(m.last, into); m.from = m.last; m.last = into.to; ahead += into.len;
      m.pts.push(this.point(m.last, into, into, 0, u)); const p = m.pts.at(-1)!; const o = this.lane(into); p.x = p.node.x - u.z * o; p.z = p.node.z + u.x * o; into = undefined;
    }
    while (m.at > 3) { m.pts.shift(); m.at--; }
  }
  private leave(d: RoadDriver): void { for (const [k, s] of this.inside) if (s.delete(d) && !s.size) this.inside.delete(k); }

  step(dt: number, things: readonly Thing[], here: Pt, siren?: Thing): void {
    this.learn(here);
    for (const d of this.drivers) {
      const m = this.minds.get(d)!; const away = Math.hypot(d.x - here.x, d.z - here.z);
      if (away > 240 || (m.waiting > 25 && away > 90)) { this.send(d, here, 120, 215); continue; }
      let aim = m.pts[m.at];
      if (!aim) { if (away > 60) this.send(d, here, 120, 215); else { d.v = 0; d.braking = true; m.waiting += dt; if (m.waiting > 6) this.send(d, here, 120, 215); } continue; }
      const [fx, fz] = [Math.cos(d.angle), Math.sin(d.angle)];
      let want = PACE[aim.edge.c] * m.pace; let gap = Infinity; let lead = 0; let stuck: Thing | undefined; let person = false; d.signal = 0;

      // ---- Down their own line: bends, corners and whatever is in the way
      let gone = 0; let [px, pz] = [d.x, d.z]; const reach = 10 + d.v * 2.6;
      for (let i = m.at; i < m.pts.length && gone < Math.max(reach, 30); i++) {
        const q = m.pts[i]!; const len = Math.hypot(q.x - px, q.z - pz);
        if (len > 0.05 && gone < reach) {
          const [ux, uz] = [(q.x - px) / len, (q.z - pz) / len];
          const see = (x: number, z: number, r: number, vx: number, vz: number, half: number, what?: Thing): void => {
            const f = (x - px) * ux + (z - pz) * uz; const w = Math.abs(-(x - px) * uz + (z - pz) * ux - (i === m.at ? 0 : m.over)); if (f < (i === m.at ? 0.4 : 0) || f > len + 1.2 || w > r) return;
            const g = gone + f - d.half - half; if (g < gap) { gap = g; lead = Math.max(0, vx * ux + vz * uz); stuck = what; person = what?.person === true; }
          };
          for (const o of this.drivers) { if (o === d || Math.abs(o.x - px) > 45 || Math.abs(o.z - pz) > 45) continue; const [ox, oz] = [Math.cos(o.angle), Math.sin(o.angle)]; const c = ox * ux + oz * uz; if (c < -0.6) continue; see(o.x, o.z, 1.45, ox * o.v, oz * o.v, o.half); }
          for (const t of things) { see(t.x, t.z, t.r + 0.95, t.vx, t.vz, t.person ? 0.3 : 2, t); if (Math.hypot(t.vx, t.vz) > 1) see(t.x + t.vx * 0.7, t.z + t.vz * 0.7, t.r + 0.8, 0, 0, t.person ? 0.3 : 2, t); }
        }
        gone += len; [px, pz] = [q.x, q.z];
        const slow = clamp(9.5 - q.bend * 4.6, 3.2, 40); if (q.bend > 0.25) want = Math.min(want, Math.sqrt(slow ** 2 + 4.4 * Math.max(0, gone - 3)));
        if (q.meets > 2) {
          if (q.turn && gone < 26 && !d.signal) d.signal = q.turn;
          // ---- Who goes first
          const key = keyOf(q.node); const held = this.inside.get(key); if (held?.has(d)) continue;
          const line = gone - 4 - q.edge.w * 0.35; if (line > reach) continue;
          const mine = RANK[q.edge.c]; let stop = false;
          for (const o of held ?? []) { const oa = o.angle - d.angle; if (Math.cos(oa) < 0.85 && !(Math.cos(oa) < -0.85 && !q.turn)) stop = true; }
          if (!stop) for (const o of this.drivers) {
            if (o === d) continue; const [dx, dz] = [q.node.x - o.x, q.node.z - o.z]; const r = Math.hypot(dx, dz); if (r > 26 || o.v < 1) continue;
            const oc = (dx * Math.cos(o.angle) + dz * Math.sin(o.angle)) / (r || 1); if (oc < 0.8) continue; const os = Math.cos(o.angle - d.angle); if (os > 0.8) continue;
            const theirs = RANK[this.minds.get(o)!.pts[this.minds.get(o)!.at]?.edge.c ?? 'lane'];
            if (theirs > mine || (os < -0.8 && q.turn === 1 && theirs >= mine)) stop = true;
          }
          if (stop && m.waiting < 9 && line > -1.5) { if (line < gap) { gap = Math.max(0.01, line); lead = 0; stuck = undefined; person = false; } }
          else if (line < 2 + d.v * 0.6) { if (held) held.add(d); else this.inside.set(key, new Set([d])); }
        }
      }
      if (this.inside.size && m.at > 1) { const p = m.pts[m.at - 1]!; if (Math.hypot(d.x - p.x, d.z - p.z) > 5 + p.edge.w * 0.3) { const k = keyOf(p.node); const s = this.inside.get(k); if (s?.delete(d) && !s.size) this.inside.delete(k); } }

      // ---- A siren, and things that will never move
      const siren_ = siren && Math.hypot(siren.x - d.x, siren.z - d.z) < 38; if (siren_) want = Math.min(want, 2.2);
      if (m.passing > 0) m.passing -= dt; else if (stuck && !person && lead < 0.4 && gap < 8 && m.waiting > m.patience && aim.bend < 0.3) { const [rx, rz] = [-fz, fx]; if (!this.drivers.some((o) => { const f = (o.x - d.x) * fx + (o.z - d.z) * fz; return o !== d && f > 0 && f < 32 && Math.abs((o.x - d.x) * rx + (o.z - d.z) * rz) < 5; })) m.passing = 4; }
      const wide = m.passing > 0 ? 3 : siren_ ? -0.8 : 0; m.over += clamp(wide - m.over, -2.2 * dt, 2.2 * dt) * clamp(d.v / 2, 0.3, 1);
      if (m.passing > 0) { if (stuck && !person) gap = Infinity; want = Math.min(want, 4.5); }

      // ---- One pedal or the other
      if (d.shaken > 0) { d.shaken -= dt; want = 0; }
      const room = (stuck && !person ? 4.4 : 1.8) + d.v * m.gap + (d.v * (d.v - lead)) / (2 * Math.sqrt(1.9 * 3));
      let push = want < 0.1 ? -6 : 1.9 * (1 - (d.v / Math.max(0.5, want)) ** 4 - (gap === Infinity ? 0 : (Math.max(1.2, room) / Math.max(0.3, gap)) ** 2)); push = clamp(push, gap < 3 || person ? -9.5 : -6, 2.2);
      d.v = Math.max(0, d.v + push * dt); d.braking = push < -0.9 || d.v < 0.15; m.waiting = d.v < 0.4 ? m.waiting + dt : Math.max(0, m.waiting - dt * 3);

      // ---- Along it, looking a few metres down the lane so that turns are curves
      while (aim && (aim.x - d.x) * fx + (aim.z - d.z) * fz < 0.4 && Math.hypot(aim.x - d.x, aim.z - d.z) < 9) { m.at++; aim = m.pts[m.at]; }
      this.extend(m); aim = m.pts[m.at]; if (!aim) continue;
      const a = m.pts[m.at - 1]!; const l = Math.hypot(aim.x - a.x, aim.z - a.z) || 1; const [ux, uz] = [(aim.x - a.x) / l, (aim.z - a.z) / l];
      let look = clamp((d.x - a.x) * ux + (d.z - a.z) * uz, 0, l) + 3 + d.v * 0.35; let k = m.at; let [bx, bz] = [a.x, a.z]; let [tx, tz] = [aim.x, aim.z]; let [wx, wz] = [ux, uz];
      for (; k < m.pts.length; k++) { const q = m.pts[k]!; const s = Math.hypot(q.x - bx, q.z - bz) || 0.01; [wx, wz] = [(q.x - bx) / s, (q.z - bz) / s]; if (look <= s) { tx = bx + wx * look; tz = bz + wz * look; break; } look -= s; [bx, bz] = [q.x, q.z]; [tx, tz] = [q.x, q.z]; }
      tx -= wz * m.over; tz += wx * m.over;
      d.angle += wrap(Math.atan2(tz - d.z, tx - d.x) - d.angle) * Math.min(1, dt * 7 * clamp(d.v / 3, 0, 1));
      d.x += Math.cos(d.angle) * d.v * dt; d.z += Math.sin(d.angle) * d.v * dt;
      // Lost: off the line altogether. Back to somewhere sensible, out of sight if possible.
      if (Math.hypot(tx - d.x, tz - d.z) > 22) this.send(d, here, 110, 210);
    }
  }
  hit(d: RoadDriver, by: number): void { d.v = 0; d.shaken = Math.max(d.shaken, clamp(by * 0.5, 1, 5)); }
}
