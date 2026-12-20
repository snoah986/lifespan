import { describe, expect, it } from 'vitest';
import { neighbourhoodProfile } from './neighbourhoods';

describe('map districts (A-PT-09)', () => {
  it('London districts have their own rent, transport and housing values', () => {
    const names = ['Kensington', 'Blackheath', 'Battersea', 'Barnes'];
    const profiles = names.map((name) => neighbourhoodProfile('london', name, 2000));
    expect(new Set(profiles.map((p) => JSON.stringify(p))).size).toBe(names.length);
    const rent = Object.fromEntries(names.map((n, i) => [n, profiles[i]!.rentBp]));
    expect(rent.Kensington!).toBeGreaterThan(rent.Blackheath!);
    expect(rent.Battersea!).toBeGreaterThan(rent.Blackheath!);
  });

  it('other London districts and New York districts also differ', () => {
    const london = ['Hackney', 'Camden', 'Lambeth', 'Lewisham'].map((n) => neighbourhoodProfile('london', n, 2000));
    expect(new Set(london.map((p) => JSON.stringify(p))).size).toBe(4);
    const nyc = ['Upper East Side', 'Flushing', 'Astoria', 'Park Slope'].map((n) => neighbourhoodProfile('new_york', n, 2000));
    expect(new Set(nyc.map((p) => JSON.stringify(p))).size).toBe(4);
    expect(neighbourhoodProfile('new_york', 'Upper East Side', 2000).rentBp)
      .toBeGreaterThan(neighbourhoodProfile('new_york', 'Flushing', 2000).rentBp);
  });
});
