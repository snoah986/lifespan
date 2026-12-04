import type { City } from './historyTypes';

/** Time-aware neighborhood pressures used by rent, housing access, and promotion systems. */
export interface NeighbourhoodProfile {
  rentBp: number;
  transitBp: number;
  opportunityBp: number;
  crimeExposureBp: number;
  housingAccessBp: number;
}

const NYC_WORKING = new Set(['East Harlem', 'Brownsville', 'Bedford-Stuyvesant', 'South Bronx', 'Red Hook']);
const NYC_GENTRIFYING = new Set(['Lower East Side', 'Bedford-Stuyvesant', 'Crown Heights', 'Red Hook', 'Sunset Park', 'Astoria', 'Park Slope', 'Jackson Heights', 'Bushwick']);
const LONDON_WORKING = new Set(['Bermondsey', 'Bethnal Green', 'Deptford', 'Walworth', 'Hackney', 'Stepney', 'Peckham', 'Poplar', 'Camberwell', 'Tottenham']);
const LONDON_GENTRIFYING = new Set(['Hackney', 'Peckham', 'Brixton', 'Bethnal Green', 'Deptford', 'Bermondsey', 'Dalston', 'Shoreditch']);

export function neighbourhoodProfile(city: City, name: string, year: number, activeLaws: readonly string[] = []): NeighbourhoodProfile {
  const nyc = city === 'new_york';
  const working = (nyc ? NYC_WORKING : LONDON_WORKING).has(name);
  const gentrifies = (nyc ? NYC_GENTRIFYING : LONDON_GENTRIFYING).has(name);
  const peakRedlining = nyc && working && year < 1968;
  const fairHousing = activeLaws.some((id) => id.includes('fair_housing') || id.includes('civil_rights') || id.includes('housing_act'));
  const crosstownTransit = (nyc && ['Flushing', 'Forest Hills', 'Jackson Heights', 'Astoria', 'Upper West Side'].includes(name))
    || (!nyc && ['Ealing', 'Walthamstow', 'Finchley', 'Wembley', 'Croydon'].includes(name));
  const gentrificationWave = gentrifies && year >= (nyc ? 1980 : 1990) ? Math.min(6500, (year - (nyc ? 1980 : 1990)) * 150) : 0;
  return {
    rentBp: (working ? -900 : 0) + gentrificationWave,
    transitBp: crosstownTransit ? 1800 : working ? 300 : 900,
    opportunityBp: (crosstownTransit ? 1400 : 0) + (fairHousing ? 600 : 0) - (peakRedlining ? 2200 : 0),
    crimeExposureBp: (working ? 900 : 0) + (peakRedlining ? 900 : 0) - (year >= 1995 ? 350 : 0),
    housingAccessBp: (fairHousing ? 1800 : 0) - (peakRedlining ? 2500 : 0),
  };
}
