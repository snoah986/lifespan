/** Geometry for the baker: cutting lines and outlines to a square, and dropping corners nobody would miss. Metres. */
export type P = readonly [number, number];
export interface Box { x0: number; x1: number; z0: number; z1: number }

export function simplify(p: readonly P[], slack: number): P[] {
  if (p.length < 3) return [...p];
  const [a, b] = [p[0]!, p.at(-1)!]; const [dx, dz] = [b[0] - a[0], b[1] - a[1]]; const len = Math.hypot(dx, dz);
  let far = 0; let at = 0;
  for (let i = 1; i < p.length - 1; i++) { const [x, z] = [p[i]![0] - a[0], p[i]![1] - a[1]]; const d = len ? Math.abs(x * dz - z * dx) / len : Math.hypot(x, z); if (d > far) { far = d; at = i; } }
  return far <= slack ? [a, b] : [...simplify(p.slice(0, at + 1), slack).slice(0, -1), ...simplify(p.slice(at), slack)];
}
/** A closed outline, given without its last point repeated. */
export function simplifyRing(p: readonly P[], slack: number): P[] {
  if (p.length < 5) return [...p];
  let half = 1; for (let i = 2; i < p.length; i++) if (Math.hypot(p[i]![0] - p[0]![0], p[i]![1] - p[0]![1]) > Math.hypot(p[half]![0] - p[0]![0], p[half]![1] - p[0]![1])) half = i;
  const out = [...simplify(p.slice(0, half + 1), slack).slice(0, -1), ...simplify([...p.slice(half), p[0]!], slack).slice(0, -1)];
  return out.length >= 3 ? out : [...p];
}
/** Signed area; positive when it runs clockwise as seen on the map (x east, z south). */
export const area = (p: readonly P[]): number => p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]!; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;
export const middle = (p: readonly P[]): P => { const a = area(p) * 6; if (Math.abs(a) < 1e-6) return p[0]!; let [x, z] = [0, 0]; p.forEach((q, i) => { const r = p[(i + 1) % p.length]!; const k = q[0] * r[1] - r[0] * q[1]; x += (q[0] + r[0]) * k; z += (q[1] + r[1]) * k; }); return [x / a, z / a]; };

/** The parts of a line inside a square. */
export function cutLine(p: readonly P[], b: Box): P[][] {
  const out: P[][] = []; let run: P[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [s, e] = [p[i]!, p[i + 1]!]; const [dx, dz] = [e[0] - s[0], e[1] - s[1]]; let [t0, t1] = [0, 1]; let ok = true;
    for (const [d, q] of [[-dx, s[0] - b.x0], [dx, b.x1 - s[0]], [-dz, s[1] - b.z0], [dz, b.z1 - s[1]]] as const) {
      if (d === 0) { if (q < 0) ok = false; } else { const r = q / d; if (d < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); }
    }
    if (!ok || t0 >= t1) { if (run.length > 1) out.push(run); run = []; continue; }
    if (!run.length) run.push([s[0] + dx * t0, s[1] + dz * t0]);
    run.push([s[0] + dx * t1, s[1] + dz * t1]);
    if (t1 < 1) { out.push(run); run = []; }
  }
  if (run.length > 1) out.push(run);
  return out;
}
/** The part of an outline inside a square. */
export function cutRing(p: readonly P[], b: Box): P[] {
  let ring = [...p];
  for (const [axis, at, keep] of [[0, b.x0, 1], [0, b.x1, -1], [1, b.z0, 1], [1, b.z1, -1]] as const) {
    const next: P[] = [];
    ring.forEach((q, i) => { const r = ring[(i + 1) % ring.length]!; const [a, c] = [(q[axis] - at) * keep, (r[axis] - at) * keep]; if (a >= 0) next.push(q); if ((a >= 0) !== (c >= 0)) { const t = a / (a - c); next.push([q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t]); } });
    ring = next;
  }
  return ring;
}
