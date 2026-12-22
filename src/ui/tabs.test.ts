import { describe, expect, it } from 'vitest';
import { CAREER_PATH_TABS, CAREER_TABS, careerTabLabel } from './tabs';
import { PUBLIC_LIFE_TABS } from './PublicLifePanel';

describe('career sub-tab navigation', () => {
  it('keeps Public Life in four focused rooms and routes all its action groups', () => {
    expect(PUBLIC_LIFE_TABS.map((t) => t.id)).toEqual(['spotlight', 'deals', 'beefs', 'circle', 'nights']);
    expect(PUBLIC_LIFE_TABS.map((t) => t.label)).toEqual(['Spotlight & PR', 'Deals & Empire', 'Beefs & Scandals', 'Inner Circle', 'Nights out']);
    const groups = PUBLIC_LIFE_TABS.flatMap((t) => t.groups);
    expect(groups).toContain('Beefs and scandals');
    expect(groups).toContain('Inner circle');
    expect(groups).toContain('Deals and empire');
  });

  it('keeps Career to three focused tabs (the job market has its own page)', () => {
    expect(CAREER_TABS.map((t) => t.id)).toEqual(['overview', 'forces', 'receipts']);
    expect(CAREER_TABS.map((t) => t.label)).toEqual(['Overview', 'Armed Forces & Intelligence', 'Receipts & Reputation']);
    for (const tab of CAREER_TABS) expect(tab.hint.length).toBeGreaterThan(10);
    expect(careerTabLabel('receipts')).toBe('Receipts & Reputation');
  });

  it('keeps the forces tab scoped to the military and the service, not crime or fame', () => {
    expect(CAREER_PATH_TABS.forces).toEqual(['military', 'intelligence']);
    expect(CAREER_PATH_TABS.forces).not.toContain('crime');
    expect(CAREER_PATH_TABS.forces).not.toContain('fame');
  });
});
