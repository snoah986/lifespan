import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CRIME_TABS, crimeTabForGroup, crimeTabLabel } from './tabs';
import { PUBLIC_LIFE_TABS } from './PublicLifePanel';

describe('career and crime sub-tab navigation', () => {
  it('keeps Fame to three tabs and still routes every fame action group', () => {
    expect(PUBLIC_LIFE_TABS.map((t) => t.id)).toEqual(['press', 'fans', 'deals']);
    expect(PUBLIC_LIFE_TABS.map((t) => t.label)).toEqual(['Press and scandals', 'Fans and critics', 'Deals and money']);
    const groups = PUBLIC_LIFE_TABS.flatMap((t) => t.groups);
    // Every group the fame path really uses has a home in exactly one tab.
    const source = readFileSync(join(__dirname, '../paths/fame.ts'), 'utf8');
    for (const [, group] of source.matchAll(/group: '([^']+)'/g)) expect(groups.filter((g) => g === group), group).toHaveLength(1);
    expect(groups).toContain('Beefs and scandals');
    expect(groups).toContain('Inner circle');
    expect(groups).toContain('Deals and empire');
  });

  it('routes every crime action group into one of the four crime sub-tabs', () => {
    expect(CRIME_TABS.map((t) => t.id)).toEqual(['scores', 'crew', 'supply', 'heat', 'laundry']);
    expect(crimeTabForGroup(undefined)).toBe('scores');
    expect(crimeTabForGroup('Jobs')).toBe('scores');
    expect(crimeTabForGroup('Scores and ops')).toBe('scores');
    expect(crimeTabForGroup('Crew and contacts')).toBe('crew');
    expect(crimeTabForGroup('Crew and turf')).toBe('crew');
    expect(crimeTabForGroup('Supply and opsec')).toBe('supply');
    expect(crimeTabForGroup('Money')).toBe('heat');
    expect(crimeTabForGroup('Heat and stash')).toBe('heat');
    expect(crimeTabForGroup('Legal & escape routes')).toBe('heat');
    for (const group of ['Jobs', 'Crew and turf', 'Supply and opsec', 'Money']) {
      expect(CRIME_TABS.map((t) => t.id)).toContain(crimeTabForGroup(group));
    }
    expect(crimeTabLabel('heat')).toBe('Heat & Stash');
  });
});
