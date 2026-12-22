import { describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import type { StreetViewProps } from '../../contracts/render';
import { createRng } from '../../engine/rng';
import {
  drawBuilding,
  drawFarSkyline,
  drawHydrant,
  drawPhoneBox,
  drawRoad,
  drawSky,
  drawWeather,
  drawWheelieBin,
  createDrawContext,
} from './art';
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

/** Like recorder(), but also keeps the arguments so palette, era and city changes are visible. */
function tracer(): { g: Graphics; log: string[] } {
  const log: string[] = [];
  const proxy: unknown = new Proxy(
    {},
    {
      get(_target, property) {
        return (...args: unknown[]) => {
          log.push(`${String(property)}(${args.map((a) => JSON.stringify(a)).join(',')})`);
          return proxy;
        };
      },
    },
  );
  return { g: proxy as Graphics, log };
}

function streetFor(
  city: StreetViewProps['neighbourhood']['city'],
  era: StreetViewProps['era'] = '2020s',
  weather: StreetViewProps['weather'] = 'clear',
) {
  const base = props();
  const next: StreetViewProps = {
    ...base,
    era,
    season: 'autumn',
    weather,
    year: era === '1950s' ? 1955 : era === '1990s' ? 1995 : era === 'future' ? 2035 : 2024,
    neighbourhood: { ...base.neighbourhood, city },
  };
  const sceneLayout = computeSceneLayout(1920, 1080);
  const ctx = createDrawContext(resolvePalette(era, 'autumn', weather, city), sceneLayout, next);
  const plan = createStreetPlan(next, createRng('art-city-test', 'world'));
  const street = placeStreetPlan(plan, sceneLayout);
  return { ctx, plan, street, layout: sceneLayout };
}

describe('street art variety by city and era', () => {
  const skyline = (
    city: StreetViewProps['neighbourhood']['city'],
    era: StreetViewProps['era'],
  ): string[] => {
    const { ctx, plan, street } = streetFor(city, era);
    const { g, log } = tracer();
    drawFarSkyline(g, ctx, street, plan.skylineSeed);
    return log;
  };

  it('draws a different far skyline for every city and key era', () => {
    const london = skyline('london', '1950s');
    const newYork = skyline('new_york', '1950s');
    const berlin = skyline('berlin', '1950s');
    expect(new Set([london.join('|'), newYork.join('|'), berlin.join('|')]).size).toBe(3);
    const old = skyline('london', '1950s');
    const modern = skyline('london', '2020s');
    const future = skyline('london', 'future');
    expect(old).not.toEqual(modern);
    expect(modern).not.toEqual(future);
    expect(skyline('london', '1950s')).toEqual(old);
  });

  it('paves roads differently by city and era', () => {
    const road = (city: StreetViewProps['neighbourhood']['city'], era: StreetViewProps['era']) => {
      const { ctx } = streetFor(city, era);
      const { g, log } = tracer();
      drawRoad(g, ctx, 1920);
      return log;
    };
    const london = road('london', '1970s');
    expect(london).not.toEqual(road('new_york', '1970s'));
    expect(london).not.toEqual(road('berlin', '1970s'));
    expect(road('berlin', '2020s')).not.toEqual(road('berlin', 'future'));
    expect(road('london', '1970s')).toEqual(london);
  });

  it('draws New York stoops and fire escapes, Berlin balconies and London terraced fronts', () => {
    const facade = (city: StreetViewProps['neighbourhood']['city']): string[] => {
      const { ctx, street, layout: sceneLayout } = streetFor(city, '2020s');
      const terrace = street.buildings.find((building) => building.style === 'terrace');
      if (!terrace) throw new Error('no terrace');
      const { g, log } = tracer();
      drawBuilding(g, ctx, terrace);
      expect(log.length).toBeGreaterThan(20);
      expect(sceneLayout.width).toBe(1920);
      return log;
    };
    const london = facade('london');
    expect(london).not.toEqual(facade('new_york'));
    expect(london).not.toEqual(facade('berlin'));
    expect(facade('new_york')).not.toEqual(facade('berlin'));
    expect(facade('london')).toEqual(london);
  });

  it('draws city street furniture and varies it by city', () => {
    const furniture = (city: StreetViewProps['neighbourhood']['city']): string => {
      const { ctx } = streetFor(city);
      const phone = tracer();
      drawPhoneBox(phone.g, ctx, 220);
      const bin = tracer();
      drawWheelieBin(bin.g, ctx, 260, 1);
      const hydrant = tracer();
      drawHydrant(hydrant.g, ctx, 300);
      expect(phone.log.length).toBeGreaterThan(8);
      expect(bin.log.length).toBeGreaterThan(4);
      expect(hydrant.log.length).toBeGreaterThan(4);
      return [...phone.log, ...bin.log, ...hydrant.log].join('|');
    };
    const london = furniture('london');
    expect(london).not.toEqual(furniture('new_york'));
    expect(london).not.toEqual(furniture('berlin'));
    expect(furniture('london')).toEqual(london);
  });
});
