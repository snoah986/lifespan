import { describe, expect, it } from 'vitest';
import { cameraForWorldX, clampCamera, computeSceneLayout } from './layout';

const RESOLUTIONS: Array<[number, number]> = [
  [1920, 1080],
  [2560, 1440],
  [2560, 1600],
  [3840, 2160],
];

describe('scene layout', () => {
  it.each(RESOLUTIONS)('stacks the layers correctly at %ix%i', (width, height) => {
    const layout = computeSceneLayout(width, height);

    expect(layout.width).toBe(width);
    expect(layout.height).toBe(height);
    expect(layout.scale).toBeGreaterThan(0);
    expect(layout.horizonY).toBeLessThan(layout.buildingBaseY);
    expect(layout.buildingBaseY).toBeLessThan(layout.pavementY);
    expect(layout.pavementY).toBeLessThan(layout.roadY);
    expect(layout.roadY).toBeLessThan(height);
    expect(layout.slotWidth).toBeGreaterThan(0);
    expect(layout.minBuildingHeight).toBeGreaterThan(0);
    expect(layout.minBuildingHeight).toBeLessThan(layout.maxBuildingHeight);
    expect(layout.maxBuildingHeight).toBeLessThan(layout.buildingBaseY);
    expect(layout.sidewalkHeight).toBeGreaterThan(0);
    // Buildings must clear the horizon and leave room for the pavement and road.
    expect(layout.buildingBaseY - layout.maxBuildingHeight).toBeGreaterThan(0);
    expect(layout.roadY).toBeGreaterThan(layout.pavementY);
  });

  it('scales up with the display and keeps the street wide enough to pan', () => {
    const hd = computeSceneLayout(1920, 1080);
    const qhd = computeSceneLayout(2560, 1440);
    const tall = computeSceneLayout(2560, 1600);

    expect(qhd.scale).toBeGreaterThan(hd.scale);
    expect(tall.scale).toBeGreaterThan(hd.scale);
    // Seven default slots must be wider than the viewport, or there is nothing to scroll.
    expect(hd.slotWidth * 7).toBeGreaterThan(hd.width);
    expect(qhd.slotWidth * 7).toBeGreaterThan(qhd.width);
    expect(tall.slotWidth * 7).toBeGreaterThan(tall.width);
  });

  it('survives degenerate host sizes', () => {
    const layout = computeSceneLayout(0, 0);
    expect(layout.width).toBeGreaterThanOrEqual(320);
    expect(layout.height).toBeGreaterThanOrEqual(240);
    expect(Number.isFinite(layout.slotWidth)).toBe(true);
    expect(computeSceneLayout(Number.NaN, Number.NaN).width).toBe(1920);
  });
});

describe('camera', () => {
  it('clamps to the street bounds', () => {
    expect(clampCamera(-500, 4000, 1920)).toBe(0);
    expect(clampCamera(99999, 4000, 1920)).toBe(2080);
    expect(clampCamera(1200, 4000, 1920)).toBe(1200);
    expect(clampCamera(500, 1000, 1920)).toBe(0);
    expect(clampCamera(Number.NaN, 4000, 1920)).toBe(0);
  });

  it('centres a world position, clamped at the ends', () => {
    expect(cameraForWorldX(2000, 4000, 1920)).toBe(1040);
    expect(cameraForWorldX(100, 4000, 1920)).toBe(0);
    expect(cameraForWorldX(3900, 4000, 1920)).toBe(2080);
  });
});
