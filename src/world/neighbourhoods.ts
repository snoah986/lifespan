import type { City } from './historyTypes';
import type { CityEconomy } from '../contracts/economy';
import { ECONOMY_SECTORS } from '../contracts/economy';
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

/** Hand-set character per named district (modelled baselines; source pack comes from C-PT-05). */
const DISTRICT_CHARACTER: Readonly<Record<string, Partial<NeighbourhoodProfile>>> = {
  Kensington: { rentBp: 3500, transitBp: 1500, opportunityBp: 2500, crimeExposureBp: -800, housingAccessBp: 1500 },
  Chelsea: { rentBp: 3200, transitBp: 1500, opportunityBp: 2200, crimeExposureBp: -600, housingAccessBp: 1300 },
  Richmond: { rentBp: 2300, transitBp: 900, opportunityBp: 1000, crimeExposureBp: -900, housingAccessBp: 1200 },
  Barnes: { rentBp: 2200, transitBp: 500, opportunityBp: 600, crimeExposureBp: -800, housingAccessBp: 1200 },
  Blackheath: { rentBp: 1200, transitBp: 700, opportunityBp: 800, crimeExposureBp: -600, housingAccessBp: 900 },
  Battersea: { rentBp: 1600, transitBp: 1700, opportunityBp: 1000, crimeExposureBp: -300, housingAccessBp: 700 },
  Croydon: { rentBp: -500, transitBp: 800, opportunityBp: 300, crimeExposureBp: 200, housingAccessBp: 400 },
  Ealing: { rentBp: 300, transitBp: 1200, opportunityBp: 500, crimeExposureBp: -100, housingAccessBp: 300 },
  'Upper East Side': { rentBp: 3800, transitBp: 1400, opportunityBp: 2500, crimeExposureBp: -900, housingAccessBp: 1400 },
  'Upper West Side': { rentBp: 3000, transitBp: 1800, opportunityBp: 2200, crimeExposureBp: -800, housingAccessBp: 1200 },
  'Park Slope': { rentBp: 2400, transitBp: 1600, opportunityBp: 1500, crimeExposureBp: -700, housingAccessBp: 1100 },
  Astoria: { rentBp: 900, transitBp: 1800, opportunityBp: 900, crimeExposureBp: -200, housingAccessBp: 600 },
  Flushing: { rentBp: 400, transitBp: 1800, opportunityBp: 700, crimeExposureBp: -100, housingAccessBp: 500 },
  'Forest Hills': { rentBp: 700, transitBp: 1800, opportunityBp: 800, crimeExposureBp: -500, housingAccessBp: 700 },
};

/** Stable small offset so even unnamed districts differ from each other on every measure. */
function nameOffset(name: string, slot: number): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  return (((hash >>> 0) >>> (slot * 4)) % 401) - 200;
}

function districtExtra(name: string): Partial<NeighbourhoodProfile> {
  return DISTRICT_CHARACTER[name] ?? {
    rentBp: nameOffset(name, 0), transitBp: nameOffset(name, 1), opportunityBp: nameOffset(name, 2),
    crimeExposureBp: nameOffset(name, 3), housingAccessBp: 0,
  };
}

/** City × sector economy feeding the neighbourhood: local jobs, confidence and property move opportunity, rent and crime exposure. */
function clampBp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(value)));
}

export function neighbourhoodEconomyEffects(economy?: CityEconomy): NeighbourhoodProfile {
  if (!economy) return { rentBp: 0, transitBp: 0, opportunityBp: 0, crimeExposureBp: 0, housingAccessBp: 0 };
  const sectors = economy.sectors;
  const jobSectors = ['manufacturing', 'retail', 'hospitality', 'construction', 'transport', 'health', 'public', 'informal'] as const;
  const jobsAvg = jobSectors.reduce((sum, sector) => sum + (sectors[sector]?.jobsBp ?? 10_000), 0) / jobSectors.length;
  const confidenceAvg = ECONOMY_SECTORS.reduce((sum, sector) => sum + (sectors[sector]?.confidence ?? 0), 0) / ECONOMY_SECTORS.length;
  const propertyOutput = sectors.property?.outputBp ?? 10_000;
  const financeOutput = sectors.finance?.outputBp ?? 10_000;
  const jobsShift = clampBp((jobsAvg - 10_000) / 10, -1500, 1500);
  const unemploymentShift = clampBp((450 - economy.unemploymentBp) / 2, -1200, 1200);
  const rentShift = clampBp((propertyOutput - 10_000) / 16, -1200, 2500);
  const confidenceShift = clampBp((50 - confidenceAvg) * 8, -1000, 1000);
  return {
    rentBp: rentShift,
    transitBp: 0,
    opportunityBp: clampBp(jobsShift + unemploymentShift + (financeOutput - 10_000) / 40, -1800, 1800),
    crimeExposureBp: clampBp(confidenceShift - unemploymentShift / 2, -1200, 1200),
    housingAccessBp: 0,
  };
}

function applyEconomy(base: NeighbourhoodProfile, economy?: CityEconomy): NeighbourhoodProfile {
  if (!economy) return base;
  const shift = neighbourhoodEconomyEffects(economy);
  return {
    rentBp: base.rentBp + shift.rentBp,
    transitBp: base.transitBp + shift.transitBp,
    opportunityBp: base.opportunityBp + shift.opportunityBp,
    crimeExposureBp: base.crimeExposureBp + shift.crimeExposureBp,
    housingAccessBp: base.housingAccessBp + shift.housingAccessBp,
  };
}

export function neighbourhoodProfile(city: City, name: string, year: number, activeLaws: readonly string[] = [], economy?: CityEconomy): NeighbourhoodProfile {
  if (city === 'berlin') return applyEconomy(apply(berlinProfile(name, year, activeLaws), districtExtra(name)), economy);
  const nyc = city === 'new_york';
  const working = (nyc ? NYC_WORKING : LONDON_WORKING).has(name);
  const gentrifies = (nyc ? NYC_GENTRIFYING : LONDON_GENTRIFYING).has(name);
  const peakRedlining = nyc && working && year < 1968;
  const fairHousing = activeLaws.some((id) => id.includes('fair_housing') || id.includes('civil_rights') || id.includes('housing_act'));
  const crosstownTransit = (nyc && ['Flushing', 'Forest Hills', 'Jackson Heights', 'Astoria', 'Upper West Side'].includes(name))
    || (!nyc && ['Ealing', 'Walthamstow', 'Finchley', 'Wembley', 'Croydon'].includes(name));
  const gentrificationWave = gentrifies && year >= (nyc ? 1980 : 1990) ? Math.min(6500, (year - (nyc ? 1980 : 1990)) * 150) : 0;
  const base: NeighbourhoodProfile = {
    rentBp: (working ? -900 : 0) + gentrificationWave,
    transitBp: crosstownTransit ? 1800 : working ? 300 : 900,
    opportunityBp: (crosstownTransit ? 1400 : 0) + (fairHousing ? 600 : 0) - (peakRedlining ? 2200 : 0),
    crimeExposureBp: (working ? 900 : 0) + (peakRedlining ? 900 : 0) - (year >= 1995 ? 350 : 0),
    housingAccessBp: (fairHousing ? 1800 : 0) - (peakRedlining ? 2500 : 0),
  };
  return applyEconomy(apply(base, districtExtra(name)), economy);
}

function apply(base: NeighbourhoodProfile, extra: Partial<NeighbourhoodProfile>): NeighbourhoodProfile {
  return {
    rentBp: base.rentBp + (extra.rentBp ?? 0),
    transitBp: base.transitBp + (extra.transitBp ?? 0),
    opportunityBp: base.opportunityBp + (extra.opportunityBp ?? 0),
    crimeExposureBp: base.crimeExposureBp + (extra.crimeExposureBp ?? 0),
    housingAccessBp: base.housingAccessBp + (extra.housingAccessBp ?? 0),
  };
}
