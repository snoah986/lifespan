import { beforeAll, describe, expect, it } from 'vitest';
import { wornIn, type PortraitInput } from '../portrait';
import { loadBody, mould, type Body } from './body';
import { BONES, count } from './cloth';
import { dress } from './garments';
import { growHair } from './hair';
import { relit } from './skin';
import { specOf, statureOf } from './spec';

const who = (id: string, sex: 'female' | 'male', age: number, year = 2020): PortraitInput => ({ id, firstName: 'A', surname: id, sex, age, year, familyKey: id });
const some: PortraitInput[] = [];
for (const year of [1950, 1974, 1986, 2022]) for (const sex of ['female', 'male'] as const) for (const age of [4, 15, 34, 81]) some.push(who(`${year}${sex}${age}`, sex, age, year));
let body: Body;
beforeAll(async () => { body = await loadBody(); });

describe('people drawn in full', () => {
  it('gives the same person every time, and different people to different names', () => {
    expect(specOf(who('x', 'male', 30))).toEqual(specOf(who('x', 'male', 30)));
    expect(specOf(who('x', 'male', 30)).mix).not.toEqual(specOf(who('y', 'male', 30)).mix);
  });
  it('wears what the portrait wears', () => {
    for (const p of some) { const [s, w] = [specOf(p), wornIn(p)]; expect(s.beard).toBe(w.beard); expect(s.glasses).toEqual(w.glasses); expect(s.earrings).toBe(Boolean(w.earrings)); }
  });
  it('only asks for shapes that the body has', () => {
    for (const p of some) for (const n of Object.keys(specOf(p).mix)) expect(body.shapes.has(n), n).toBe(true);
  });
  it('grows children, stops, and keeps adults to heights people are', () => {
    for (const sex of ['female', 'male'] as const) {
      let last = 0; for (let a = 0; a <= 18; a++) { const h = statureOf(sex, a, 0.5); expect(h).toBeGreaterThanOrEqual(last); last = h; }
      for (const t of [0, 1]) for (const a of [18, 40, 90]) { const h = statureOf(sex, a, t); expect(h).toBeGreaterThan(1.4); expect(h).toBeLessThan(2); }
    }
  });
  it('dresses everybody, top to bottom, in every decade, with nothing broken', () => {
    for (const p of some) {
      const s = specOf(p); const shape = mould(body, s.mix); const d = dress(body, shape, s, 0.3);
      let [low, high] = [99, -99];
      for (const { sheet } of d.pieces) {
        const n = count(sheet); expect(sheet.w.length).toBe(n * BONES);
        expect(sheet.p.every(Number.isFinite)).toBe(true);
        expect(sheet.t.every((t) => t < n)).toBe(true);
        for (let i = 1; i < sheet.p.length; i += 3) { low = Math.min(low, sheet.p[i]!); high = Math.max(high, sheet.p[i]!); }
      }
      let top = -99; for (let i = 1; i < shape.length; i += 3) top = Math.max(top, shape[i]!);
      let feet = 99; for (let i = 1; i < shape.length; i += 3) feet = Math.min(feet, shape[i]!);
      const tall = top - feet;
      expect(low - feet, `${p.id} has something on their feet`).toBeLessThan(tall * 0.05);
      expect((high - feet) / tall, `${p.id} is covered to the shoulders`).toBeGreaterThan(0.75);
    }
  }, 60_000);
  it('grows hair with no broken strands', () => {
    for (const p of some.filter((x) => x.age > 10)) { const s = specOf(p); const h = growHair(body, mould(body, s.mix), s, 0.2); expect(h.p.every(Number.isFinite)).toBe(true); expect(h.t.every((t) => t < h.p.length / 3)).toBe(true); }
  }, 60_000);
  it('still finds its place in the way three.js adds up light', () => { expect(relit('/*ours*/', true)).toContain('/*ours*/'); });
});
