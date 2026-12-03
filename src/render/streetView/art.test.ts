import { describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import type { StreetViewProps } from '../../contracts/render';
import { createRng } from '../../engine/rng';
import { drawBuilding, drawFarSkyline, drawSky, drawWeather, createDrawContext } from './art';
import { computeSceneLayout } from './layout';
import { resolvePalette } from './palette';
import { createStreetPlan, placeStreetPlan } from './plan';

function props(): StreetViewProps {
  return {
    era: '1950s',
    season: 'autumn',
    weather: 'clear',
    year: 1954,
    neighbourhood: { name: "Shepherd's Bush", wealth: 0.4, decay: 0.35, city: 'london' },
    home: { locationId: 'home', condition: 0.55 },
    neighbours: [
      { locationId: 'neighbour_a', curtains: 'closed', waving: false },
      { locationId: 'neighbour_b', curtains: 'open', waving: true },
    ],
    locations: [
      { id: 'park', kind: 'park', name: 'The rec', position: 0.06 },
      { id: 'shop', kind: 'shop', name: 'Shop', position: 0.24 },
      { id: 'home', kind: 'home', name: 'No. 14', position: 0.42 },
      { id: 'neighbour_a', kind: 'neighbour', name: 'No. 12', position: 0.55 },
      { id: 'neighbour_b', kind: 'neighbour', name: 'No. 16', position: 0.68 },
      { id: 'bus_stop', kind: 'bus_stop', name: 'Bus stop', position: 0.8 },
      { id: 'school', kind: 'school', name: 'School', position: 0.93 },
    ],
  };
}

/** A Graphics stand-in that records every drawing call, so art can be tested headlessly. */
function recorder(): { g: Graphics; calls: string[] } {
  const calls: string[] = [];
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, property) {
      return (..._args: unknown[]) => {
        calls.push(String(property));
        return proxy;
      };
    },
  };
  const proxy = new Proxy({}, handler) as unknown as Graphics;
  return { g: proxy, calls };
}

const layout = computeSceneLayout(1920, 1080);
const context = createDrawContext(resolvePalette('1950s', 'autumn', 'clear'), layout, props());
const plan = createStreetPlan(props(), createRng('art-test', 'world'));
const street = placeStreetPlan(plan, layout);

describe('street art', () => {
  it('draws a sky made of gradient bands', () => {
    const { g, calls } = recorder();
    drawSky(g, context);
    expect(calls.filter((call) => call === 'rect').length).toBeGreaterThanOrEqual(6);
    expect(calls).toContain('fill');
  });

  it('draws every location on the street without throwing', () => {
    for (const building of street.buildings) {
      const { g, calls } = recorder();
      drawBuilding(g, context, building);
      expect(calls.length).toBeGreaterThan(5);
      expect(calls).toContain('fill');
      expect(calls).toContain('stroke');
    }
  });

  it('draws the far skyline deterministically from the plan seed', () => {
    const a = recorder();
    drawFarSkyline(a.g, context, street, plan.skylineSeed);
    const b = recorder();
    drawFarSkyline(b.g, context, street, plan.skylineSeed);
    const c = recorder();
    drawFarSkyline(c.g, context, street, plan.skylineSeed + 17);

    expect(a.calls.length).toBeGreaterThan(0);
    expect(a.calls).toEqual(b.calls);
    expect(c.calls).not.toEqual(a.calls);
  });

  it('draws precipitation only when there are flakes', () => {
    const dry = recorder();
    drawWeather(dry.g, context, [], 0);
    expect(dry.calls).toHaveLength(0);

    const wet = recorder();
    drawWeather(
      wet.g,
      createDrawContext(resolvePalette('1950s', 'autumn', 'rain'), layout, {
        ...props(),
        weather: 'rain',
      }),
      [
        { x: 40, y: 60, speed: 500, drift: -30, size: 1.5 },
        { x: 220, y: 180, speed: 520, drift: -30, size: 1.2 },
      ],
      0.4,
    );
    expect(wet.calls.length).toBeGreaterThan(0);
  });
});
