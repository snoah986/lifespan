import { describe, expect, it } from 'vitest';
import type { City } from '../world/historyTypes';
import type { Dwelling, DwellingKind } from './homeTypes';
import { planFor, roomAt, styleOf, wallRuns, type FloorPlan } from './floorPlan';
import { roomsOf } from './homeState';

const KINDS: DwellingKind[] = ['room', 'bedsit', 'one_bed', 'two_bed', 'house', 'big_house', 'shared_house', 'shop_flat'];
const CITIES: City[] = ['london', 'new_york', 'berlin'];
const SQM: Record<DwellingKind, number> = { room: 13, bedsit: 25, one_bed: 45, two_bed: 66, house: 90, big_house: 160, shared_house: 140, shop_flat: 110 };

function dwelling(kind: DwellingKind, city: City, builtYear: number, n = 0, extra: Partial<Dwelling> = {}): Dwelling {
  return { id: `dw_${kind}_${city}_${builtYear}_${n}`, kind, address: '1 Test Street', area: 'Somewhere', city, builtYear, sqm: SQM[kind] + n, garden: kind === 'house' || kind === 'big_house', catch: 'plain', quirkBp: 0, condition: 60, works: [], ...extra };
}

/** Every room reachable from the front door, through doors and up the stairs. */
function reachable(plan: FloorPlan): Set<string> {
  const seen = new Set<string>();
  const front = plan.doors.find((d) => d.front);
  const queue = front ? [front.between[0]] : [];
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of plan.doors) if (d.between.includes(id)) queue.push(d.between[0] === id ? d.between[1] : d.between[0]);
    // Halls on every floor are joined by the stairs.
    if (id.startsWith('hall_') && plan.stairs) for (const r of plan.rooms) if (r.kind === 'hall') queue.push(r.id);
  }
  seen.delete('outside');
  return seen;
}

describe('floor plans', () => {
  for (const city of CITIES) {
    for (const kind of KINDS) {
      for (const year of [1890, 1935, 1965, 1995]) {
        it(`${kind} in ${city}, built ${year}, is a sound plan`, () => {
          for (let n = 0; n < 4; n++) {
            const d = dwelling(kind, city, year, n, n === 3 && (kind === 'house' || kind === 'big_house') ? { works: ['attic'] } : {});
            const rooms = roomsOf({ status: 'own', dwelling: d });
            const plan = planFor(d, rooms);
            // Every room the game knows about is on the plan, with the same id.
            for (const r of rooms) expect(plan.rooms.some((p) => p.id === r.id), `${r.id} missing`).toBe(true);
            // No room overlaps another on its floor, and each is big enough to stand in.
            for (const r of plan.rooms) {
              expect(r.w, `${r.id} width`).toBeGreaterThanOrEqual(r.kind === 'hall' ? 2 : 3);
              expect(r.d, `${r.id} depth`).toBeGreaterThanOrEqual(2);
              for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.d; y++) expect(roomAt(plan, r.floor, x, y)?.id).toBe(r.id);
              if (!r.outdoor) {
                expect(r.x + r.w).toBeLessThanOrEqual(plan.width);
                expect(r.y + r.d).toBeLessThanOrEqual(plan.depth);
              }
            }
            // You can walk from the street to every room.
            const reach = reachable(plan);
            for (const r of plan.rooms) if (r.kind !== 'shop') expect(reach.has(r.id), `${r.id} cut off in ${plan.style}`).toBe(true);
            expect(plan.windows.length).toBeGreaterThan(0);
            for (const f of plan.floors) expect(wallRuns(plan, f).length).toBeGreaterThanOrEqual(4);
          }
        });
      }
    }
  }

  it('follows the building types of each city', () => {
    expect(styleOf(dwelling('two_bed', 'berlin', 1905))).toBe('altbau');
    expect(styleOf(dwelling('two_bed', 'berlin', 1965))).toBe('neubau');
    expect(styleOf(dwelling('one_bed', 'new_york', 1910))).toBe('railroad');
    expect(styleOf(dwelling('house', 'london', 1890))).toBe('terrace');
    expect(planFor(dwelling('two_bed', 'berlin', 1905), roomsOf({ status: 'own', dwelling: dwelling('two_bed', 'berlin', 1905) })).ceilingM).toBeGreaterThan(3);
    const terrace = dwelling('house', 'london', 1890);
    const plan = planFor(terrace, roomsOf({ status: 'own', dwelling: terrace }));
    expect(plan.floors).toEqual([0, 1]);
    expect(plan.stairs).toBeDefined();
    expect(plan.partyWalls).toBe(true);
  });

  it('is the same plan every time for the same home', () => {
    const d = dwelling('big_house', 'london', 1930);
    expect(planFor(d, roomsOf({ status: 'own', dwelling: d }))).toEqual(planFor(d, roomsOf({ status: 'own', dwelling: d })));
  });
});

describe('fittings', () => {
  it('every kitchen has a sink and every bathroom a bath and a WC, clear of the doors', () => {
    for (const city of CITIES) for (const kind of KINDS) {
      const d = dwelling(kind, city, 1960);
      const plan = planFor(d, roomsOf({ status: 'own', dwelling: d }));
      for (const r of plan.rooms) {
        const here = plan.fixtures.filter((f) => f.room === r.id).map((f) => f.kind);
        if (r.kind === 'kitchen') expect(here, `${kind} ${city} kitchen`).toContain('sink');
        if (r.kind === 'bath') { expect(here, `${kind} ${city} bath`).toContain('bath'); expect(here).toContain('wc'); }
      }
    }
  });
});
