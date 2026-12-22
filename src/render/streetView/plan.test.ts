import { describe, expect, it } from 'vitest';
import type { StreetViewProps } from '../../contracts/render';
import { createRng } from '../../engine/rng';
import { computeSceneLayout } from './layout';
import { DEFAULT_LOCATIONS, createStreetPlan, placeStreetPlan } from './plan';

function props(overrides: Partial<StreetViewProps> = {}): StreetViewProps {
  return {
    era: '1950s',
    season: 'autumn',
    weather: 'overcast',
    year: 1958,
    neighbourhood: { name: "Shepherd's Bush", wealth: 0.45, decay: 0.3, city: 'london' },
    home: { locationId: 'home', condition: 0.62 },
    neighbours: [
      { locationId: 'neighbour_a', curtains: 'closed', waving: true },
      { locationId: 'neighbour_b', curtains: 'open', waving: false },
    ],
    locations: DEFAULT_LOCATIONS,
    ...overrides,
  };
}

function stream(seed = 'street-plan-test') {
  return createRng(seed, 'world');
}

describe('street planning', () => {
  it('keeps the seven default locations, ordered by position', () => {
    const plan = createStreetPlan(props(), stream());
    const expected = [...DEFAULT_LOCATIONS]
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((location) => location.id);

    expect(plan.buildings).toHaveLength(7);
    expect(plan.buildings.map((building) => building.location.id)).toEqual(expected);
    expect(plan.focusOrder).toEqual(expected);
  });

  it('orders supplied locations by position and breaks ties by id', () => {
    const plan = createStreetPlan(
      props({
        locations: [
          { id: 'school', kind: 'school', name: 'School', position: 0.9 },
          { id: 'b', kind: 'shop', name: 'B', position: 0.2 },
          { id: 'a', kind: 'home', name: 'A', position: 0.2 },
          { id: 'park', kind: 'park', name: 'Park', position: 0.4 },
        ],
      }),
      stream(),
    );

    expect(plan.buildings.map((building) => building.location.id)).toEqual([
      'a',
      'b',
      'park',
      'school',
    ]);
  });

  it('never overlaps buildings', () => {
    const plan = createStreetPlan(props(), stream());
    for (let i = 1; i < plan.buildings.length; i += 1) {
      const previous = plan.buildings[i - 1];
      const current = plan.buildings[i];
      if (!previous || !current) throw new Error('missing building');
      expect(previous.slotX + previous.slotWidth).toBeLessThanOrEqual(current.slotX);
    }
  });

  it('is wider than the viewport at every target resolution', () => {
    const plan = createStreetPlan(props(), stream());
    for (const [width, height] of [
      [1920, 1080],
      [2560, 1440],
      [2560, 1600],
    ]) {
      const layout = computeSceneLayout(width ?? 1920, height ?? 1080);
      const street = placeStreetPlan(plan, layout);
      expect(street.worldWidth).toBeGreaterThan(layout.width);
    }
  });

  it('places onto pixels without consuming randomness', () => {
    const plan = createStreetPlan(props(), stream());
    const hd = placeStreetPlan(plan, computeSceneLayout(1920, 1080));
    const qhd = placeStreetPlan(plan, computeSceneLayout(2560, 1440));

    expect(hd.buildings.map((building) => building.slotX)).toEqual(
      qhd.buildings.map((building) => building.slotX),
    );
    const firstHd = hd.buildings[0];
    const firstQhd = qhd.buildings[0];
    if (!firstHd || !firstQhd) throw new Error('missing building');
    expect(firstHd.width).toBeCloseTo((firstHd.slotWidth ?? 0) * computeSceneLayout(1920, 1080).slotWidth, 6);
    expect(qhd.worldWidth).toBeGreaterThan(hd.worldWidth);
    expect(firstQhd.height).toBeGreaterThan(firstHd.height);
  });

  it('is deterministic for a given stream state', () => {
    expect(createStreetPlan(props(), stream())).toEqual(createStreetPlan(props(), stream()));
  });

  it('changes detail when the stream seed changes', () => {
    const a = createStreetPlan(props(), stream('seed-a'));
    const b = createStreetPlan(props(), stream('seed-b'));
    expect(a.buildings.map((building) => building.seed)).not.toEqual(
      b.buildings.map((building) => building.seed),
    );
    expect(a.skylineSeed).not.toBe(b.skylineSeed);
  });

  it('reflects home condition and neighbourhood decay', () => {
    const pristine = createStreetPlan(
      props({ home: { locationId: 'home', condition: 1 }, neighbourhood: { name: 'X', wealth: 1, decay: 0, city: 'london' } }),
      stream(),
    );
    const runDown = createStreetPlan(
      props({ home: { locationId: 'home', condition: 0.1 }, neighbourhood: { name: 'X', wealth: 0, decay: 1, city: 'london' } }),
      stream(),
    );

    const homePristine = pristine.buildings.find((building) => building.location.kind === 'home');
    const homeRunDown = runDown.buildings.find((building) => building.location.kind === 'home');
    const neighbourPristine = pristine.buildings.find((building) => building.location.kind === 'neighbour');
    const neighbourRunDown = runDown.buildings.find((building) => building.location.kind === 'neighbour');

    expect(homePristine?.condition).toBe(1);
    expect(homeRunDown?.condition).toBeCloseTo(0.1, 5);
    expect(neighbourRunDown?.condition ?? 1).toBeLessThan(neighbourPristine?.condition ?? 0);
  });

  it('wires neighbour cues only to their own house', () => {
    const plan = createStreetPlan(props(), stream());
    const a = plan.buildings.find((building) => building.location.id === 'neighbour_a');
    const b = plan.buildings.find((building) => building.location.id === 'neighbour_b');

    expect(a?.neighbour).toEqual({ curtains: 'closed', waving: true });
    expect(b?.neighbour).toEqual({ curtains: 'open', waving: false });
    expect(plan.buildings.find((building) => building.location.id === 'home')?.neighbour).toBeNull();
  });
});

describe('city and era plan cues', () => {
  const cityProps = (
    city: StreetViewProps['neighbourhood']['city'],
    era: StreetViewProps['era'] = '2020s',
  ): StreetViewProps =>
    props({
      era,
      year: era === '1950s' ? 1955 : 2024,
      neighbourhood: { name: 'X', wealth: 0.5, decay: 0.2, city },
    });

  const terraces = (plan: ReturnType<typeof createStreetPlan>) =>
    plan.buildings.filter((building) => building.style === 'terrace');

  it('builds stoops and fire escapes in New York, balconies in Berlin, plain terraces in London', () => {
    const london = createStreetPlan(cityProps('london'), stream());
    const newYork = createStreetPlan(cityProps('new_york'), stream());
    const berlin = createStreetPlan(cityProps('berlin'), stream());

    expect(terraces(london).length).toBeGreaterThan(0);
    expect(terraces(london).every((b) => !b.hasStoop && !b.hasBalcony && !b.hasFireEscape)).toBe(true);
    expect(terraces(newYork).every((b) => b.hasStoop && !b.hasBalcony)).toBe(true);
    expect(terraces(newYork).some((b) => b.hasFireEscape)).toBe(true);
    expect(terraces(berlin).every((b) => b.hasBalcony && !b.hasStoop)).toBe(true);
    expect(new Set(terraces(london).map((b) => b.heightFactor))).not.toEqual(
      new Set(terraces(newYork).map((b) => b.heightFactor)),
    );
  });

  it('is deterministic per city and stream, and changes with the city', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) {
      expect(createStreetPlan(cityProps(city), stream())).toEqual(
        createStreetPlan(cityProps(city), stream()),
      );
    }
    const a = createStreetPlan(cityProps('london'), stream());
    const b = createStreetPlan(cityProps('berlin'), stream());
    expect(a).not.toEqual(b);
    expect(a.buildings.some((building) => building.hasBalcony)).toBe(false);
    expect(b.buildings.some((building) => building.hasBalcony)).toBe(true);
    expect(a.buildings.map((building) => building.heightFactor)).not.toEqual(
      b.buildings.map((building) => building.heightFactor),
    );
  });

  it('shows shop neon only in later eras', () => {
    const oldShop = createStreetPlan(cityProps('london', '1950s'), stream()).buildings.find(
      (building) => building.style === 'shop',
    );
    const newShop = createStreetPlan(cityProps('london', '2020s'), stream()).buildings.find(
      (building) => building.style === 'shop',
    );
    expect(oldShop?.hasNeon).toBe(false);
    expect(newShop?.hasNeon).toBe(true);
  });
});
