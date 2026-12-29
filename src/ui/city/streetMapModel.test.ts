import { describe, expect, it } from 'vitest';
import type { CityPlace } from '../../contracts/city';
import { accessFor, categoryOf, coverageInView, directoryFor, filterDirectory, PLACE_CATEGORIES, sortDirectory, tileSummary, viewCentre } from './streetMapModel';

const place = (district: string, kind: CityPlace['kind'], name: string): CityPlace => ({ id: `london:${district.toLowerCase()}:${kind}:${name}`, kind, name, district, door: { x: 0, z: 0 } });
const entries = [
  { district: 'Wembley', place: place('Wembley', 'home', 'Home') },
  { district: 'Wembley', place: place('Wembley', 'pub', 'The Swan') },
  { district: 'Brixton', place: place('Brixton', 'shop', 'The Corner Shop') },
  { district: 'Poplar', place: place('Poplar', 'hospital', 'St Andrew’s') },
];

describe('the full street map model', () => {
  it('categorises every place kind into one filter', () => {
    for (const kind of ['home', 'work', 'school', 'shop', 'cafe', 'pub', 'park', 'library', 'youth_club', 'allotment', 'pitch', 'hospital', 'police', 'station', 'garage'] as const) {
      expect(PLACE_CATEGORIES.some((c) => c.id === categoryOf(kind)), kind).toBe(true);
    }
    expect(categoryOf('hospital')).toBe('services'); expect(categoryOf('pub')).toBe('leisure'); expect(categoryOf('school')).toBe('work');
  });

  it('finds any known place by search or filter, even when it is in another district', () => {
    expect(filterDirectory(entries, 'corner', 'all').map((e) => e.district)).toEqual(['Brixton']);
    expect(filterDirectory(entries, 'poplar', 'all')).toHaveLength(1);
    expect(filterDirectory(entries, '', 'leisure').map((e) => e.place.name)).toEqual(['The Swan']);
    expect(filterDirectory(entries, 'hospital', 'services')).toHaveLength(1);
    expect(filterDirectory(entries, 'nowhere', 'all')).toEqual([]);
    expect(sortDirectory(entries, 'Brixton')[0]!.district).toBe('Brixton');
  });

  it('only calls a place walkable when its real door is on the current street', () => {
    const doors = new Set([entries[0]!.place.id, entries[1]!.place.id]);
    expect(accessFor(entries[0]!, 'Wembley', doors, {})).toEqual({ walkable: true, label: 'Walkable on this street' });
    expect(accessFor(entries[1]!, 'Wembley', doors, { [entries[1]!.place.id]: 'closed until 9' })).toEqual({ walkable: false, label: 'Closed: closed until 9' });
    expect(accessFor(entries[2]!, 'Wembley', doors, {}).walkable).toBe(false);
    expect(accessFor(entries[2]!, 'Wembley', doors, {}).label).toContain('no travel from this map yet');
    expect(accessFor(entries[1]!, 'Wembley', new Set(), {})).toEqual({ walkable: false, label: 'This place is not mapped yet' });
  });

  it('shows only tiles that are really baked as mapped, hatches the rest, and follows the player past the frame', () => {
    const blank = coverageInView('Wembley', new Set(), { x: 0, z: 0 }, 400);
    expect(blank.length).toBeGreaterThan(4);
    expect(tileSummary(blank)).toEqual({ mapped: 0, total: blank.length });
    const centre = blank.find((t) => Math.abs(t.x) < 125 && Math.abs(t.z) < 125)!;
    const one = coverageInView('Wembley', new Set([centre.key]), { x: 0, z: 0 }, 400);
    expect(tileSummary(one)).toEqual({ mapped: 1, total: blank.length });
    expect(one.find((t) => t.key === centre.key)!.mapped).toBe(true);
    expect(coverageInView('Not a district', new Set())).toEqual([]);
    // Near the middle the frame stays on the district centre; far away it moves just enough to keep the player in view.
    expect(viewCentre(0, 0)).toEqual({ x: 0, z: 0 });
    expect(viewCentre(650, -100)).toEqual({ x: 0, z: 0 });
    expect(viewCentre(700, -100)).toEqual({ x: 20, z: 0 });
    expect(viewCentre(900, -100)).toEqual({ x: 220, z: 0 });
    expect(viewCentre(-900, -1000)).toEqual({ x: -220, z: -320 });
    const moved = coverageInView('Wembley', new Set(), viewCentre(1500, 0), 400);
    expect(moved.some((t) => Math.abs(t.x - 820) < 400 && Math.abs(t.z) < 400)).toBe(true);
  });

  it('builds the known-place directory from the real district plans', () => {
    const all = directoryFor();
    expect(all.length).toBeGreaterThan(100);
    expect(all.some((e) => e.district === 'Wembley' && e.place.kind === 'home')).toBe(true);
    expect(new Set(all.map((e) => e.district)).size).toBe(30);
  });
});
