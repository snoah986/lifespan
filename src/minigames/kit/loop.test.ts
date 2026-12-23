import { describe, expect, it } from 'vitest';
import { Camera } from './camera';
import { FIXED_STEP_MS, FIXED_STEP_SEC, FixedLoop, createHeadlessLoop, fitCanvas, measureHost, pixelRatio } from './loop';

describe('kit loop', () => {
  it('runs 120 fixed steps per simulated second and draws with alpha', () => {
    const steps: number[] = [];
    const draws: Array<[number, number]> = [];
    const loop = createHeadlessLoop({
      onStep: (dt) => steps.push(dt),
      onDraw: (alpha, dt) => draws.push([alpha, dt]),
    });
    const ran = loop.advance(1000);
    expect(ran).toBe(120);
    expect(steps).toHaveLength(120);
    expect(steps[0]).toBeCloseTo(FIXED_STEP_SEC, 12);
    expect(loop.elapsedMs).toBeCloseTo(1000, 6);
    expect(loop.stepCount).toBe(120);
    expect(draws[0]![0]).toBeCloseTo(0, 6);
    expect(draws[0]![1]).toBeCloseTo(1, 6);

    loop.advance(FIXED_STEP_MS * 0.5);
    expect(loop.stepCount).toBe(120);
    expect(draws[draws.length - 1]![0]).toBeCloseTo(0.5, 5);
    loop.advance(FIXED_STEP_MS * 0.5);
    expect(loop.stepCount).toBe(121);
  });

  it('is deterministic for the same sequence of slices', () => {
    const trace = (): number[] => {
      const out: number[] = [];
      const loop = createHeadlessLoop({
        onStep: () => out.push(out.length),
        onDraw: (alpha) => out.push(Math.round(alpha * 1000)),
      });
      for (let i = 0; i < 30; i++) loop.advance(i % 3 === 0 ? 33.3 : 16.7);
      return out;
    };
    expect(trace()).toEqual(trace());
  });

  it('pause stops stepping and notifies once per change', () => {
    const events: boolean[] = [];
    let steps = 0;
    const loop = new FixedLoop({
      onStep: () => {
        steps += 1;
      },
      onDraw: () => undefined,
      onPauseChange: (paused) => events.push(paused),
    });
    loop.setPaused(true);
    loop.setPaused(true);
    loop.advance(500);
    expect(steps).toBe(0);
    expect(loop.elapsedMs).toBe(0);
    expect(events).toEqual([true]);

    loop.setPaused(false);
    loop.advance(500);
    expect(steps).toBe(60);
    expect(events).toEqual([true, false]);
  });

  it('applies camera freeze frames and slow motion through its time source', () => {
    const camera = new Camera();
    let steps = 0;
    const loop = createHeadlessLoop({
      onStep: () => {
        steps += 1;
      },
      onDraw: () => undefined,
      time: camera,
    });
    camera.freeze(50);
    loop.advance(50);
    expect(steps).toBe(0);
    loop.advance(100);
    expect(steps).toBe(12);

    steps = 0;
    camera.slowMo(0.5, 0.5);
    loop.advance(100);
    expect(steps).toBe(6);
    expect(camera.timeScale).toBe(0.5);
  });

  it('clamps huge real-time slices in frame()', () => {
    const loop = createHeadlessLoop({ onStep: () => undefined, onDraw: () => undefined, maxFrameSec: 0.1 });
    loop.start();
    const t0 = performance.now();
    loop.frame(t0 + 10);
    loop.frame(t0 + 210);
    // the second slice is clamped to 100 ms → about 12 steps
    expect(loop.stepCount).toBeGreaterThanOrEqual(12);
    expect(loop.stepCount).toBeLessThanOrEqual(14);
    loop.stop();
    const afterStop = loop.stepCount;
    loop.frame(t0 + 400);
    expect(loop.stepCount).toBe(afterStop);
  });

  it('does not touch requestAnimationFrame when started headless', () => {
    const loop = createHeadlessLoop({ onStep: () => undefined, onDraw: () => undefined });
    expect(() => {
      loop.start();
      loop.stop();
      loop.destroy();
    }).not.toThrow();
  });

  it('caps the device pixel ratio and sizes canvases for 1080p to 4K', () => {
    expect(pixelRatio(1)).toBe(1);
    expect(pixelRatio(3)).toBe(2);
    expect(pixelRatio(1.5)).toBe(1.5);
    const canvas = { style: {}, width: 0, height: 0 } as unknown as HTMLCanvasElement;
    const hd = fitCanvas(canvas, 1920, 1080, 2);
    expect(hd.pixelWidth).toBe(3840);
    expect(hd.pixelHeight).toBe(2160);
    const uhd = fitCanvas(canvas, 3840, 2160, 1);
    expect(uhd.pixelWidth).toBe(3840);
    expect(uhd.pixelHeight).toBe(2160);
    const ten = fitCanvas(canvas, 2560, 1600, 1);
    expect(ten.cssWidth).toBe(2560);
    expect(ten.cssHeight).toBe(1600);
  });

  it('measures hosts with fallbacks', () => {
    expect(measureHost({ clientWidth: 800, clientHeight: 600 })).toEqual({ width: 800, height: 600 });
    expect(measureHost({})).toEqual({ width: 1280, height: 720 });
    expect(measureHost({ getBoundingClientRect: () => ({ width: 1024, height: 640 }) })).toEqual({ width: 1024, height: 640 });
  });
});
