import { describe, expect, it } from 'vitest';
import { CAREER_PATH_TABS, CAREER_TABS, CRIME_TABS, careerTabLabel, crimeTabForGroup, crimeTabLabel } from './tabs';
import { PUBLIC_LIFE_TABS } from './PublicLifePanel';

describe('career and crime sub-tab navigation', () => {
  it('keeps Public Life in four focused rooms and routes all its action groups', () => {
    expect(PUBLIC_LIFE_TABS.map((t) => t.id)).toEqual(['spotlight', 'deals', 'beefs', 'circle', 'nights']);
    expect(PUBLIC_LIFE_TABS.map((t) => t.label)).toEqual(['Spotlight & PR', 'Deals & Empire', 'Beefs & Scandals', 'Inner Circle', 'Nights out']);
    const groups = PUBLIC_LIFE_TABS.flatMap((t) => t.groups);
    expect(groups).toContain('Beefs and scandals');
    expect(groups).toContain('Inner circle');
    expect(groups).toContain('Deals and empire');
  });

  it('offers the five career sub-tabs in order, with every label filled', () => {
    expect(CAREER_TABS.map((t) => t.id)).toEqual(['overview', 'notable', 'market', 'forces', 'receipts']);
    expect(CAREER_TABS.map((t) => t.label)).toEqual(['Overview', 'Notable careers', 'Job Market', 'Armed Forces & Intelligence', 'Receipts & Reputation']);
    for (const tab of CAREER_TABS) expect(tab.hint.length).toBeGreaterThan(10);
    expect(careerTabLabel('receipts')).toBe('Receipts & Reputation');
  });

  it('keeps the forces tab scoped to the military and the service, not crime or fame', () => {
    expect(CAREER_PATH_TABS.forces).toEqual(['military', 'intelligence']);
    expect(CAREER_PATH_TABS.forces).not.toContain('crime');
    expect(CAREER_PATH_TABS.forces).not.toContain('fame');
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
