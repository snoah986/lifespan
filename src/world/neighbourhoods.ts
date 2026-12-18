import type { City } from './historyTypes';
import { BERLIN_GENTRIFYING, BERLIN_NEIGHBOURHOODS } from '../data/berlin';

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

const BERLIN_WORKING = new Set(BERLIN_NEIGHBOURHOODS.working);
const BERLIN_CROSSTOWN = ['Schöneberg', 'Charlottenburg', 'Moabit', 'Wedding', 'Steglitz'];

/**
 * Berlin: the same pressures, on Berlin's own dates. Gentrification starts with reunification (1990), as the
 * sources date it for Kreuzberg, Friedrichshain and Prenzlauer Berg. Magnitudes are modelled, as for the other cities.
 */
function berlinProfile(name: string, year: number, activeLaws: readonly string[]): NeighbourhoodProfile {
  const working = BERLIN_WORKING.has(name);
  const wave = BERLIN_GENTRIFYING.has(name) && year >= 1990 ? Math.min(6500, (year - 1990) * 180) : 0;
  const rentRules = activeLaws.some((id) => id.includes('rent_brake') || id.includes('rent_cap'));
  const crosstown = BERLIN_CROSSTOWN.includes(name);
  return {
    rentBp: (working ? -900 : 0) + (rentRules ? Math.round(wave * 0.7) : wave),
    transitBp: crosstown ? 1600 : working ? 500 : 900,
    opportunityBp: (crosstown ? 1200 : 0) + (wave > 0 ? 500 : 0),
    crimeExposureBp: (working ? 800 : 0) - (year >= 1995 ? 300 : 0),
    housingAccessBp: (rentRules ? 600 : 0) - Math.round(wave / 4),
  };
}

export function neighbourhoodProfile(city: City, name: string, year: number, activeLaws: readonly string[] = []): NeighbourhoodProfile {
  if (city === 'berlin') return berlinProfile(name, year, activeLaws);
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
