import { describe, expect, it } from 'vitest';
import { VENUES, resolveInterrogationSkin } from './skins';
import { OCCASIONS, occasion } from './testFixtures';

describe('which conversation this is', () => {
  it.each(VENUES)('%s has a way in', (venue) => { expect(resolveInterrogationSkin(occasion(venue)).venue).toBe(venue); });
  it('plays four different ways', () => { expect(new Set(VENUES.map((v) => resolveInterrogationSkin(occasion(v)).mode))).toEqual(new Set(['room', 'press', 'doorstep', 'corridor'])); });
  it('lets the action that led here decide first', () => {
    const at = (params: Record<string, unknown>) => resolveInterrogationSkin({ ...occasion('police'), params } as never).venue;
    expect(at({ pathAction: 'fame_interview' })).toBe('junket'); expect(at({ card: 'path_paparazzi' })).toBe('doorstep'); expect(at({ pathAction: 'military_commission' })).toBe('board');
  });
  it('seats a solicitor beside a client, and a suspect alone', () => {
    expect(resolveInterrogationSkin(occasion('police')).beside).toBe(true);
    expect(resolveInterrogationSkin(occasion('police', { skin: { id: OCCASIONS.police[0], jobId: 'docker', label: 'x', palette: '1950s' } })).beside).toBe(false);
  });
});
