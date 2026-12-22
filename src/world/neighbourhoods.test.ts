import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { historicalArea } from './areas';
import { neighbourhoodProfile as profile } from './neighbourhoods';
import type { City } from './historyTypes';

const content = loadContentDir('content');
/** A district on its own sourced figures, as the game calls it. */
const neighbourhoodProfile = (city: City, name: string, year: number, laws: string[] = []) =>
  profile(city, name, year, laws, undefined, historicalArea(content, city, name, year));

describe('historical neighborhood modifiers', () => {
  it('models discriminatory housing access and later fair-housing protections', () => {
    const preAct = neighbourhoodProfile('new_york', 'East Harlem', 1955);
    const postAct = neighbourhoodProfile('new_york', 'East Harlem', 1970, ['us_fair_housing_act_1968']);
    expect(preAct.housingAccessBp).toBeLessThan(0);
    expect(postAct.housingAccessBp).toBeGreaterThan(0);
  });

  it('makes transit corridors accessible and gentrification raise local rent pressure over time', () => {
    const early = neighbourhoodProfile('london', 'Hackney', 1980);
    const later = neighbourhoodProfile('london', 'Hackney', 2020);
    expect(later.transitBp).toBeGreaterThan(0);
    expect(later.rentBp).toBeGreaterThan(early.rentBp);
    expect(later.opportunityBp).toBeGreaterThanOrEqual(early.opportunityBp);
  });
});
