import type { City } from './historyTypes';
import type { CityEconomy } from '../contracts/economy';
import { ECONOMY_SECTORS } from '../contracts/economy';
import type { AreaFigures } from '../contracts/crime';

/** Time-aware neighborhood pressures used by rent, housing access, and promotion systems. */
export interface NeighbourhoodProfile {
  rentBp: number;
  transitBp: number;
  opportunityBp: number;
  crimeExposureBp: number;
  housingAccessBp: number;
}

const BERLIN_CROSSTOWN = ['Schöneberg', 'Charlottenburg', 'Moabit', 'Wedding', 'Steglitz'];
const NYC_CROSSTOWN = ['Flushing', 'Forest Hills', 'Jackson Heights', 'Astoria', 'Upper West Side'];
const LONDON_CROSSTOWN = ['Ealing', 'Walthamstow', 'Finchley', 'Wembley', 'Croydon'];

/**
 * How a district's own figures (world/areas.ts) read as street safety: 0 is an ordinary street in an ordinary year.
 * Violence counts most; hardship adds worry even where little happens.
 */
export function exposureOf(area: AreaFigures): number {
  return Math.round((area.violenceBp - 2_200) * 0.4 + (area.deprivationBp - 3_500) * 0.12);
}

/**
 * The city rent series already carries part of what dear districts cost (they are in its average), so only a share of a
 * district's premium is added on top. Set so a city's average rent stays where the series puts it. Modelled.
 */
const DEAR_AREA_SHARE: Record<City, number> = { london: 0.6, new_york: 0.95, berlin: 0.75 };

/** A caller with no packs to hand still gets a district that is neither rich nor poor. */
const PLAIN_AREA: AreaFigures = {
  deprivationBp: 3_500, rentBp: 0, youthServicesBp: 5_000, policingBp: 5_000, estateShareBp: 2_500, gentrificationBp: 0, violenceBp: 2_200,
  drugMarket: { product: 'none', demandBp: 0 },
};

/**
 * Transport, work and housing-access character per named district (modelled baselines; no pack covers these yet). Rent
 * and safety come from the `crime_areas` packs.
 */
const DISTRICT_CHARACTER: Readonly<Record<string, Partial<NeighbourhoodProfile>>> = {
  Kensington: { transitBp: 1500, opportunityBp: 2500, housingAccessBp: 1500 },
  Chelsea: { transitBp: 1500, opportunityBp: 2200, housingAccessBp: 1300 },
  Richmond: { transitBp: 900, opportunityBp: 1000, housingAccessBp: 1200 },
  Barnes: { transitBp: 500, opportunityBp: 600, housingAccessBp: 1200 },
  Blackheath: { transitBp: 700, opportunityBp: 800, housingAccessBp: 900 },
  Battersea: { transitBp: 1700, opportunityBp: 1000, housingAccessBp: 700 },
  Croydon: { transitBp: 800, opportunityBp: 300, housingAccessBp: 400 },
  Ealing: { transitBp: 1200, opportunityBp: 500, housingAccessBp: 300 },
  'Upper East Side': { transitBp: 1400, opportunityBp: 2500, housingAccessBp: 1400 },
  'Upper West Side': { transitBp: 1800, opportunityBp: 2200, housingAccessBp: 1200 },
  'Park Slope': { transitBp: 1600, opportunityBp: 1500, housingAccessBp: 1100 },
  Astoria: { transitBp: 1800, opportunityBp: 900, housingAccessBp: 600 },
  Flushing: { transitBp: 1800, opportunityBp: 700, housingAccessBp: 500 },
  'Forest Hills': { transitBp: 1800, opportunityBp: 800, housingAccessBp: 700 },
};

/** Stable small offset so even unnamed districts differ from each other on every measure. */
function nameOffset(name: string, slot: number): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  return (((hash >>> 0) >>> (slot * 4)) % 401) - 200;
}

function districtExtra(name: string): Partial<NeighbourhoodProfile> {
  return DISTRICT_CHARACTER[name] ?? {
    transitBp: nameOffset(name, 1), opportunityBp: nameOffset(name, 2),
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

/**
 * What living or trading in a district means this year. `area` is the district's own economy (`areaNow` in a life,
 * `historicalArea` for a date); without it the district is treated as an ordinary one.
 */
export function neighbourhoodProfile(
  city: City, name: string, year: number, activeLaws: readonly string[] = [], economy?: CityEconomy, area: AreaFigures = PLAIN_AREA,
): NeighbourhoodProfile {
  const berlin = city === 'berlin';
  const nyc = city === 'new_york';
  const poor = area.deprivationBp >= 4_250;
  const crosstown = (berlin ? BERLIN_CROSSTOWN : nyc ? NYC_CROSSTOWN : LONDON_CROSSTOWN).includes(name);
  const rentRules = berlin && activeLaws.some((id) => id.includes('rent_brake') || id.includes('rent_cap'));
  const fairHousing = !berlin && activeLaws.some((id) => id.includes('fair_housing') || id.includes('civil_rights') || id.includes('housing_act'));
  // Lenders refused whole districts before the 1968 Act: the poorer the district, the harder the refusal.
  const peakRedlining = nyc && poor && year < 1968;
  const wave = Math.round(area.gentrificationBp * 0.7);
  const base: NeighbourhoodProfile = {
    rentBp: Math.round(area.rentBp > 0 ? area.rentBp * DEAR_AREA_SHARE[city] : area.rentBp) - (rentRules ? Math.round(wave * 0.3) : 0),
    transitBp: crosstown ? (berlin ? 1600 : 1800) : poor ? (berlin ? 500 : 300) : 900,
    opportunityBp: (crosstown ? 1300 : 0) + (berlin && wave > 0 ? 500 : 0) + (fairHousing ? 600 : 0) - (peakRedlining ? 2200 : 0),
    crimeExposureBp: exposureOf(area) + (peakRedlining ? 400 : 0),
    housingAccessBp: (fairHousing ? 1800 : 0) + (rentRules ? 600 : 0) - (peakRedlining ? 2500 : 0) - (berlin ? Math.round(wave / 4) : 0),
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
