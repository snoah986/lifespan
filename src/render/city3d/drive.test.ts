import { describe, expect, it } from 'vitest';
import { CARS, WORKING, carModel, zeroToSixty, type DriveSpec } from '../../data/cars';
import { drive, gearTop, knock, newCar, shift, type Car, type Gearbox, type Pedals } from './drive';

const DRY = { hold: 1, rough: false };
const feet = (p: Partial<Pedals> = {}): Pedals => ({ gas: 0, brake: 0, wheel: 0, handbrake: false, clutch: false, ...p });
const go = (c: Car, d: DriveSpec, s: number, p: Partial<Pedals>, box: Gearbox = 'automatic', on = DRY): Car => { for (let t = 0; t < s; t += 1 / 60) drive(c, d, box, feet(p), on, 1 / 60); return c; };
const fresh = (): Car => newCar({ x: 0, z: 0, angle: 0 });

describe('driving', () => {
  it('every model gets near the speed on its window sticker, and never past it', () => {
    for (const d of [...CARS, ...Object.values(WORKING)]) {
      const c = go(fresh(), d, 150, { gas: 1 });
      expect(c.v / d.top, JSON.stringify(d)).toBeGreaterThan(0.86);
      expect(c.v / d.top).toBeLessThan(1.06);
    }
  });
  it('gets to sixty in about the time it says', () => {
    for (const d of CARS) {
      const said = zeroToSixty(d);
      if (!said) continue;
      const c = fresh(); let t = 0;
      while (c.v < 26.8 && t < 90) { drive(c, d, 'automatic', feet({ gas: 1 }), DRY, 1 / 60); t += 1 / 60; }
      expect(t / said, `${d.id} ${t.toFixed(1)} against ${said}`).toBeGreaterThan(0.72);
      expect(t / said, `${d.id} ${t.toFixed(1)} against ${said}`).toBeLessThan(1.4);
    }
  });
  it('stops in a real distance, and a longer one in the wet', () => {
    const far = (hold: number): number => { const c = { ...fresh(), v: 13.4 }; go(c, carModel('family'), 6, { brake: 1 }, 'manual', { hold, rough: false }); expect(c.v).toBeCloseTo(0, 1); return c.x; };
    expect(far(1)).toBeGreaterThan(7); expect(far(1)).toBeLessThan(14);
    expect(far(0.7)).toBeGreaterThan(far(1) * 1.25);
  });
  it('goes round a corner without falling over itself, both ways the same', () => {
    for (const d of CARS) for (const v of [5, 12, 20]) {
      if (v > d.top * 0.9) continue;
      const [r, l] = [1, -1].map((wheel) => go({ ...fresh(), v, gear: 2 > d.gears ? 1 : 2 }, d, 1.2, { gas: 0.2, wheel }));
      expect(r!.angle, `${d.id} at ${v}`).toBeGreaterThan(0.25);
      expect(l!.angle).toBeCloseTo(-r!.angle, 3);
      expect(Math.abs(Math.atan2(r!.slide, r!.v)), `${d.id} at ${v} spins`).toBeLessThan(0.45);
    }
  });
  it('the handbrake brings the back round', () => {
    const turn = (handbrake: boolean): Car => go({ ...fresh(), v: 14, gear: 2 }, carModel('sports'), 0.9, { wheel: 1, handbrake }, 'manual');
    expect(turn(true).angle).toBeGreaterThan(turn(false).angle * 1.25);
    expect(turn(true).skid).toBeGreaterThan(0.5);
  });
  it('dropping the clutch with no gas stalls it, and it starts again with the clutch down', () => {
    const d = carModel('family'); const c = fresh();
    go(c, d, 0.5, { clutch: true }, 'clutch');
    expect(c.stalled).toBe(false);
    go(c, d, 1.5, { brake: 0.4 }, 'clutch');
    expect(c.stalled).toBe(true);
    go(c, d, 0.4, { clutch: true, gas: 0.6 }, 'clutch');
    expect(c.stalled).toBe(false);
    go(c, d, 3, { gas: 0.8 }, 'clutch');
    expect(c.stalled).toBe(false);
    expect(c.v).toBeGreaterThan(5);
  });
  it('will not change gear without the clutch, when you have asked to use one', () => {
    const d = carModel('family'); const c = { ...fresh(), v: 8 };
    expect(shift(c, d, 'clutch', 2, false)).toBe('crunch'); expect(c.gear).toBe(1);
    expect(shift(c, d, 'clutch', 2, true)).toBe('in'); expect(c.gear).toBe(2);
    expect(shift(c, d, 'manual', 3, false)).toBe('in');
    expect(shift(c, d, 'manual', -1, false)).toBe('no');
    for (let g = 1; g < d.gears; g++) expect(gearTop(d, g + 1)).toBeGreaterThan(gearTop(d, g));
  });
  it('stays in first if you never change up', () => {
    const d = carModel('family');
    expect(go(fresh(), d, 20, { gas: 1 }, 'manual').v).toBeLessThan(gearTop(d, 1) * 1.05);
  });
  it('reverses in an automatic when you hold the brake', () => {
    const c = go(fresh(), carModel('pip'), 2, { brake: 1 });
    expect(c.v).toBeLessThan(-1);
    go(c, carModel('pip'), 4, { gas: 1 });
    expect(c.v).toBeGreaterThan(3);
  });
  it('a wall takes the speed away and never gives it back', () => {
    const c = { ...fresh(), v: 12 };
    expect(knock(c, -1, 0)).toBeCloseTo(12); expect(c.v).toBeLessThan(0); expect(c.v).toBeGreaterThan(-3);
    expect(knock({ ...fresh(), v: 12 }, 1, 0)).toBe(0);
  });
});
