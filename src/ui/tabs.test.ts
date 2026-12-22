import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLIC_LIFE_TABS } from './PublicLifePanel';

describe('Fame tab navigation', () => {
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
});
