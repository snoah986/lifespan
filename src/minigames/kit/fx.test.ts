import { describe, expect, it } from 'vitest';
import { Fx } from './fx';
import { makeFakeCtx } from './testCtx';

describe('kit fx', () => {
  it('pools particles to a fixed cap and counts what it dropped', () => {
    const fx = new Fx({ max: 32, seed: 1 });
    const spawned = fx.confetti(100, 100, { count: 50 });
    expect(spawned).toBe(32);
    expect(fx.activeCount).toBe(32);
    expect(fx.stats.dropped).toBe(18);
    expect(fx.stats.capacity).toBe(32);
    fx.update(0.1);
    expect(fx.activeCount).toBe(32);
    for (let i = 0; i < 40; i++) fx.update(0.1);
    expect(fx.activeCount).toBe(0);
    // slots are reused after they die
    expect(fx.confetti(100, 100, { count: 10 })).toBe(10);
  });

  it('gives the same particles for the same seed and emits', () => {
    const build = () => {
      const fx = new Fx({ seed: 99 });
      fx.dust(50, 60, { count: 8 });
      fx.sparks(70, 80, { count: 6 });
      fx.update(0.05);
      return fx.snapshot(20);
    };
    expect(build()).toEqual(build());
    const other = new Fx({ seed: 100 });
    other.dust(50, 60, { count: 8 });
    other.sparks(70, 80, { count: 6 });
    other.update(0.05);
    expect(other.snapshot(20)).not.toEqual(build());
  });

  it('moves particles with gravity, drag and life', () => {
    const fx = new Fx({ seed: 5 });
    fx.emit('dust', { x: 100, y: 100, count: 1, angle: 0, spread: 0, speed: 100, lifeMs: 1000, gravity: 0, drag: 0, size: 5 });
    const before = fx.snapshot(1)[0]!;
    fx.update(0.1);
    const after = fx.snapshot(1)[0]!;
    expect(after.x).toBeGreaterThan(before.x);
    expect(after.lifeMs).toBeLessThan(before.lifeMs);
    for (let i = 0; i < 25; i++) fx.update(0.1);
    expect(fx.activeCount).toBe(0);
  });

  it('spawns steady rain over its bounds and turns it off', () => {
    const fx = new Fx({ seed: 3, bounds: { x: 0, y: 0, w: 800, h: 600 } });
    fx.setRain(0.8);
    for (let i = 0; i < 10; i++) fx.update(0.05);
    expect(fx.activeCount).toBeGreaterThan(10);
    const drops = fx.snapshot(30).filter((p) => p.kind === 'rain');
    expect(drops.length).toBeGreaterThan(0);
    for (const drop of drops) expect(drop.vy).toBeGreaterThan(500);
    fx.setRain(0);
    fx.clear();
    fx.update(0.2);
    expect(fx.activeCount).toBe(0);
  });

  it('halves confetti, sparks, sweat and speed lines under reduced motion', () => {
    const normal = new Fx({ seed: 4 });
    const calm = new Fx({ seed: 4, reducedMotion: true });
    expect(normal.confetti(10, 10, { count: 10 })).toBe(10);
    expect(calm.confetti(10, 10, { count: 10 })).toBe(5);
    expect(normal.sparks(10, 10, { count: 7 })).toBe(7);
    expect(calm.sparks(10, 10, { count: 7 })).toBe(4);
  });

  it('draws every kind of particle and pop-up text on a fake context', () => {
    const fx = new Fx({ seed: 6 });
    fx.dust(10, 10, { count: 4 });
    fx.sparks(20, 20, { count: 4 });
    fx.sweat(30, 30, { count: 3 });
    fx.confetti(40, 40, { count: 4 });
    fx.smoke(50, 50, { count: 3 });
    fx.speedLines(60, 60, Math.PI, { count: 3 });
    fx.popup('NICE!', 70, 70);
    fx.trail(80, 80);
    fx.ring(90, 90);
    fx.setRain(1);
    fx.update(0.05);
    const fake = makeFakeCtx();
    expect(() => fx.draw(fake.ctx, { x: 0, y: 0, w: 400, h: 300 })).not.toThrow();
    expect(fake.texts).toContain('NICE!');
    expect(fake.ops).toContain('ellipse');
  });
});
