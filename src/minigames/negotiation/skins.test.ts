import { describe, expect, it } from 'vitest';
import { PLACE_IDS, resolveNegotiationSkin } from './skins';
import { BACK, CLASS, HOUSE, SHOW, linesFor } from './words';
import { CHARACTER_IDS } from './core';
import { OCCASIONS, occasion } from './testFixtures';

describe('which bargain this is', () => {
  it.each(PLACE_IDS)('finds its way to %s', (place) => expect(resolveNegotiationSkin(occasion(place)).id).toBe(place));
  it('uses all five games', () => expect(new Set(Object.keys(OCCASIONS).map((p) => resolveNegotiationSkin(occasion(p as (typeof PLACE_IDS)[number])).mode)).size).toBe(5));
  it('goes by the job when a career sends a skin that says nothing', () => { const at = (id: string, jobId: string): string => resolveNegotiationSkin({ skin: { id, jobId, label: '', palette: '' }, params: {} }).id; expect(at('office_ledgers_1980s', 'estate_agent')).toBe('house'); expect(at('law_chambers_1990s', 'lawyer')).toBe('settlement'); expect(at('something_1990s', 'nobody')).toBe('office'); });
});
describe('what is said', () => {
  const flat = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : []);
  it('is never more than twelve words, and never a code or a figure', () => { const all = [...flat([HOUSE, CLASS, SHOW, BACK]), ...PLACE_IDS.flatMap((p) => CHARACTER_IDS.flatMap((c) => flat(linesFor(p, c))))]; expect(all.length).toBeGreaterThan(200); for (const l of all) { expect(l.split(/\s+/).length, l).toBeLessThanOrEqual(12); expect(l).not.toMatch(/[_{}<>£$€\d]/); } });
});
