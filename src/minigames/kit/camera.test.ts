import { describe, expect, it } from 'vitest';
import { Camera, prefersReducedMotion } from './camera';
import { makeFakeCtx } from './testCtx';

describe('kit camera', () => {
  it('converts between world and screen coordinates', () => {
    const camera = new Camera({ x: 100, y: 50, zoom: 2, width: 800, height: 600 });
    const screen = camera.worldToScreen(150, 80);
    expect(screen.x).toBeCloseTo(500, 6);
    expect(screen.y).toBeCloseTo(360, 6);
    const world = camera.screenToWorld(screen.x, screen.y);
    expect(world.x).toBeCloseTo(150, 6);
    expect(world.y).toBeCloseTo(80, 6);
  });

  it('follows with look-ahead and eases, or snaps when immediate', () => {
    const camera = new Camera({ x: 0, y: 0, width: 1000, height: 500, smoothPerSec: 10, lookAheadSec: 0.2 });
    camera.follow(100, 0, 0.1, { vx: 100 });
    expect(camera.x).toBeGreaterThan(60);
    expect(camera.x).toBeLessThan(100);
    expect(camera.y).toBeCloseTo(0, 6);

    const snap = new Camera({ x: 0, y: 0 });
    snap.follow(100, 20, 0.1, { vx: 100, immediate: true });
    expect(snap.x).toBeCloseTo(118, 6);
    expect(snap.y).toBeCloseTo(20, 6);
  });

  it('zooms towards a target and clamps zoom', () => {
    const camera = new Camera({ width: 1000, height: 500 });
    camera.setZoom(2);
    camera.follow(500, 250, 0.1, { immediate: true });
    expect(camera.zoom).toBeGreaterThan(1);
    expect(camera.zoom).toBeLessThanOrEqual(2);
    camera.setZoom(99);
    expect(camera.targetZoom).toBe(4);
    camera.setZoom(0.001);
    expect(camera.targetZoom).toBe(0.25);
  });

  it('shakes deterministically and stops under reduced motion', () => {
    const a = new Camera({ reducedMotion: false });
    const b = new Camera({ reducedMotion: false });
    a.shake(12, 200);
    b.shake(12, 200);
    a.update(0.05);
    b.update(0.05);
    const pa = a.shakeOffset(false);
    const pb = b.shakeOffset(false);
    expect(pa).toEqual(pb);
    expect(Math.abs(pa.x) + Math.abs(pa.y)).toBeGreaterThan(0);

    expect(a.shakeOffset(true)).toEqual({ x: 0, y: 0 });
    const calm = new Camera({ reducedMotion: true });
    calm.shake(20, 300);
    calm.update(0.05);
    expect(calm.shakeOffset()).toEqual({ x: 0, y: 0 });

    a.update(0.3);
    expect(a.shakeOffset(false)).toEqual({ x: 0, y: 0 });
  });

  it('runs slow motion and freeze frames as a loop time source', () => {
    const camera = new Camera();
    expect(camera.timeScale).toBe(1);
    camera.slowMo(0.3, 0.25);
    expect(camera.timeScale).toBe(0.3);
    camera.update(0.1);
    expect(camera.timeScale).toBe(0.3);
    camera.update(0.2);
    expect(camera.timeScale).toBe(1);

    camera.freeze(80);
    expect(camera.frozenMs).toBe(80);
    expect(camera.consumeFreeze(50)).toBe(0);
    expect(camera.frozenMs).toBe(30);
    expect(camera.consumeFreeze(50)).toBeCloseTo(20, 6);
    expect(camera.frozenMs).toBe(0);
    expect(camera.consumeFreeze(50)).toBe(50);

    camera.freeze(100000);
    expect(camera.frozenMs).toBe(600);
  });

  it('applies its transform and recentres on resize', () => {
    const camera = new Camera({ width: 1000, height: 500, x: 500, y: 250, zoom: 2 });
    const fake = makeFakeCtx();
    camera.applyTransform(fake.ctx, true);
    const names = fake.calls.map((call) => call.name);
    expect(names).toContain('translate');
    expect(names).toContain('scale');

    camera.resize(1280, 720);
    expect(camera.x).toBe(640);
    expect(camera.y).toBe(360);
    expect(prefersReducedMotion()).toBe(false);
  });
});
