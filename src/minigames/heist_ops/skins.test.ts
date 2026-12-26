import { describe, expect, it } from 'vitest';
import { HEIST_SKINS, VENUES, VENUE_IDS, resolveHeistSkin, resolveVenue } from './skins';
import { ACTIONS, occasion } from './testFixtures';

const named = (id: string, jobId = 'path_crime'): { skin: { id: string; jobId: string; label: string; palette: string } } => ({ skin: { id, jobId, label: '', palette: '' } });
describe('which job it is', () => {
  it.each(VENUE_IDS.map((v) => [v] as const))('the engine’s own words lead to %s', (v) => { expect(resolveVenue(occasion(v)).id).toBe(v); expect(ACTIONS[v][2]).toBeGreaterThanOrEqual(60); });
  it('knows the six catalogue skins', () => {
    for (const s of Object.values(HEIST_SKINS)) { expect(resolveHeistSkin(named(`${s.id}_1980s`)).id).toBe(s.id); expect(VENUES[s.venue]).toBeDefined(); }
  });
  it('has all six ways to play, and two jobs that need no floor plan to break into', () => {
    expect(new Set(VENUE_IDS.map((v) => VENUES[v].mode)).size).toBe(6);
    for (const v of VENUE_IDS) expect(VENUES[v].plan === null).toBe(['tail', 'holdup'].includes(VENUES[v].mode));
  });
  it('gives every sneaking job a building of its own', () => { const ids = VENUE_IDS.flatMap((v) => VENUES[v].plan?.id ?? []); expect(new Set(ids).size).toBe(ids.length); });
  it('says what the job is in a few plain words', () => { for (const v of VENUE_IDS) for (const line of [VENUES[v].hint, VENUES[v].twist]) { expect(line.split(' ').length).toBeLessThanOrEqual(9); expect(line).not.toMatch(/[A-Z]{3,}|[_#]/); } });
});
