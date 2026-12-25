import { describe, expect, it } from 'vitest';
import { mid, solid, within } from './plan';
import { VENUES } from './skins';
import { Nav } from './space';

const plans = Object.values(VENUES).flatMap((v) => (v.plan ? [v.plan] : []));
describe('the buildings', () => {
  it.each(plans.map((p) => [p.id, p] as const))('%s can be walked', (_id, p) => {
    const nav = new Nav(p.w, p.h, [...p.walls, ...p.props.filter(solid)]);
    const m = mid(p.exit); const far = (x: number, y: number): number => nav.walk(m.x, m.y, x, y); const wrong: string[] = [];
    if (!within(p.exit, p.start.x, p.start.y, 4) && p.id !== 'prison') wrong.push('start is not at the way out');
    for (const l of p.loot) { const b = nav.beside(l.x, l.y); if (far(l.x, l.y) > 9000) wrong.push(`${l.kind} ${l.x},${l.y} cannot be reached`); else if (Math.hypot(b.x - l.x, b.y - l.y) > 60) wrong.push(`${l.kind} ${l.x},${l.y} is ${Math.round(Math.hypot(b.x - l.x, b.y - l.y))} out of reach`); }
    for (const c of p.cast) if (c.kind !== 'light' && c.kind !== 'camera') for (const [i, s] of c.route.entries()) if (!(c.asleep && i === 0)) { const b = nav.beside(s.x, s.y); if (far(s.x, s.y) > 9000 || Math.hypot(b.x - s.x, b.y - s.y) > 26) wrong.push(`${c.kind} ${c.seed} cannot stand at ${s.x},${s.y}`); }
    for (const d of p.doors) { const c = mid(d); if (Math.hypot(nav.beside(c.x, c.y).x - c.x, nav.beside(c.x, c.y).y - c.y) > 26) wrong.push(`door ${d.x},${d.y} is blocked`); }
    if (wrong.length) throw new Error(wrong.join('; '));
    expect(p.loot.filter((l) => l.trophy)).toHaveLength(1);
  });
});
