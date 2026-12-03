import { describe, expect, it } from 'vitest';
import type { StreetViewProps } from '../../contracts/render';
import { createRng } from '../../engine/rng';
import { buildingRect, cameraFor, focusNext, hitTest, isVisible } from './focus';
import { computeSceneLayout } from './layout';
import { createStreetPlan, findBuilding, placeStreetPlan } from './plan';

function props(): StreetViewProps {
  return {
    era: '1960s',
    season: 'summer',
    weather: 'clear',
    year: 1966,
    neighbourhood: { name: "Shepherd's Bush", wealth: 0.5, decay: 0.2, city: 'london' },
    home: { locationId: 'home', condition: 0.7 },
    neighbours: [{ locationId: 'neighbour_a', curtains: 'open', waving: true }],
    locations: [
      { id: 'park', kind: 'park', name: 'The rec', position: 0.06 },
      { id: 'shop', kind: 'shop', name: 'Shop', position: 0.24 },
      { id: 'home', kind: 'home', name: 'No. 14', position: 0.42 },
      { id: 'neighbour_a', kind: 'neighbour', name: 'No. 12', position: 0.55 },
      { id: 'bus_stop', kind: 'bus_stop', name: 'Bus stop', position: 0.8 },
      { id: 'school', kind: 'school', name: 'School', position: 0.93 },
    ],
  };
}

const layout = computeSceneLayout(1920, 1080);
const plan = createStreetPlan(props(), createRng('focus-test', 'world'));
const street = placeStreetPlan(plan, layout);
const home = findBuilding(street, 'home');
const last = street.buildings[street.buildings.length - 1];
const first = street.buildings[0];

if (!home || !last || !first) throw new Error('street plan is missing buildings');

describe('camera', () => {
  it('centres a building, clamped to the street', () => {
    const maxCameraX = Math.max(0, street.worldWidth - layout.width);
    const expected = Math.min(maxCameraX, Math.max(0, home.x + home.width / 2 - layout.width / 2));
    expect(cameraFor(home, street, layout)).toBeCloseTo(expected, 6);
  });

  it('can never scroll past either end', () => {
    expect(cameraFor(first, street, layout)).toBeGreaterThanOrEqual(0);
    expect(cameraFor(last, street, layout)).toBeLessThanOrEqual(
      Math.max(0, street.worldWidth - layout.width),
    );
  });
});

describe('focus cycling', () => {
  it('starts at the first location going forward and the last going back', () => {
    expect(focusNext(street, null, 'next')?.id).toBe(street.focusOrder[0]);
    expect(focusNext(street, null, 'prev')?.id).toBe(street.focusOrder[street.focusOrder.length - 1]);
  });

  it('moves through the street in order and wraps both ways', () => {
    const firstId = street.focusOrder[0];
    const secondId = street.focusOrder[1];
    const lastId = street.focusOrder[street.focusOrder.length - 1];

    expect(focusNext(street, firstId ?? null, 'next')?.id).toBe(secondId);
    expect(focusNext(street, lastId ?? null, 'next')?.id).toBe(firstId);
    expect(focusNext(street, firstId ?? null, 'prev')?.id).toBe(lastId);
  });

  it('treats an unknown focus as the start of the cycle', () => {
    expect(focusNext(street, 'nowhere', 'next')?.id).toBe(street.focusOrder[0]);
    expect(focusNext(street, 'nowhere', 'prev')?.id).toBe(
      street.focusOrder[street.focusOrder.length - 1],
    );
  });

  it('visits every location exactly once in a full loop', () => {
    const seen: string[] = [];
    let current: string | null = null;
    for (let i = 0; i < street.focusOrder.length; i += 1) {
      const next = focusNext(street, current, 'next');
      if (!next) throw new Error('cycle broke');
      seen.push(next.id);
      current = next.id;
    }
    expect(seen).toEqual(street.focusOrder);
  });
});

describe('hit testing', () => {
  it('finds the building under the pointer, accounting for the camera', () => {
    const cameraX = cameraFor(home, street, layout);
    const pointerX = home.x + home.width / 2 - cameraX;
    const pointerY = layout.buildingBaseY - home.height / 2;

    expect(hitTest(street, layout, cameraX, pointerX, pointerY)?.id).toBe('home');
  });

  it('returns null in the sky and past the ends', () => {
    expect(hitTest(street, layout, 0, 40, 10)).toBeNull();
    expect(hitTest(street, layout, 0, -200, layout.buildingBaseY - 20)).toBeNull();
    expect(hitTest(street, layout, 0, street.worldWidth + 400, layout.buildingBaseY - 20)).toBeNull();
  });

  it('covers the facade and the pavement in front of it', () => {
    const rect = buildingRect(home, layout);
    expect(rect.y).toBeCloseTo(layout.buildingBaseY - home.height, 6);
    expect(rect.y + rect.height).toBeCloseTo(layout.roadY, 6);
    expect(rect.width).toBeCloseTo(home.width, 6);
  });
});

describe('visibility', () => {
  it('hides buildings scrolled well out of view', () => {
    const cameraAtHome = cameraFor(home, street, layout);
    expect(isVisible(home, layout, cameraAtHome)).toBe(true);
    expect(isVisible(home, layout, street.worldWidth)).toBe(false);
  });
});
