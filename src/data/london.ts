/** London data for Milestone 1: real neighbourhood names by social class, and parents' occupations by era/class. */
import type { RandomStream } from '../engine/rng';

export type SocialClass = 'working' | 'middle' | 'upper';
export const SOCIAL_CLASSES: readonly SocialClass[] = ['working', 'middle', 'upper'];

/** Outer London-region towns offered alongside London homes. Estimates are game tuning, not fare quotations. */
export interface LondonRegionTown {
  name: string;
  county: 'Kent' | 'Essex' | 'Hertfordshire' | 'Bedfordshire';
  /** Typical one-way rail time into central London; broad estimate, not a timetable. */
  centralMinutes: number;
  /** Weekly return fare as a share of the year's UK average weekly earnings. Modelled. */
  weeklyFareShareBp: number;
  /** Rent and purchase-price discount against an otherwise similar London home. Modelled. */
  housingDiscountBp: number;
  localWork: readonly string[];
}

export const LONDON_REGION_TOWNS: readonly LondonRegionTown[] = [
  { name: 'Dartford', county: 'Kent', centralMinutes: 42, weeklyFareShareBp: 760, housingDiscountBp: 2_700, localWork: ['rail and freight', 'warehousing', 'retail'] },
  { name: 'Basildon', county: 'Essex', centralMinutes: 49, weeklyFareShareBp: 820, housingDiscountBp: 3_100, localWork: ['light manufacturing', 'retail', 'warehousing'] },
  { name: 'Watford', county: 'Hertfordshire', centralMinutes: 31, weeklyFareShareBp: 690, housingDiscountBp: 2_100, localWork: ['retail', 'health and care', 'office work'] },
  { name: 'Luton', county: 'Bedfordshire', centralMinutes: 47, weeklyFareShareBp: 850, housingDiscountBp: 3_400, localWork: ['vehicle and engineering work', 'airport services', 'warehousing'] },
];

export const londonRegionTown = (name: string): LondonRegionTown | undefined => LONDON_REGION_TOWNS.find((town) => town.name === name);

export const LONDON_NEIGHBOURHOODS: Record<SocialClass, readonly string[]> = {
  working: ['Bermondsey', 'Bethnal Green', 'Deptford', 'Walworth', 'Hackney', 'Stepney', 'Peckham', 'Battersea', 'Brixton', 'Poplar', 'Camberwell', 'Tottenham'],
  middle: ['Lewisham', 'Walthamstow', 'Ealing', 'Croydon', 'Wood Green', 'Streatham', 'Finchley', 'Catford', 'Eltham', 'Wembley'],
  upper: ['Hampstead', 'Chelsea', 'Kensington', 'Dulwich', 'Richmond', 'Highgate', 'Blackheath', 'Barnes'],
};

const OCCUPATIONS: Record<SocialClass, { male: string[]; female: string[] }> = {
  working: {
    male: ['docker', 'bus conductor', 'labourer', 'porter', 'factory hand', 'lorry driver', 'bricklayer', 'postman', 'printer', 'electrician'],
    female: ['machinist', 'cleaner', 'shop assistant', 'factory hand', 'barmaid', 'school dinner lady', 'packer', 'office cleaner'],
  },
  middle: {
    male: ['clerk', 'civil servant', 'shopkeeper', 'draughtsman', 'insurance agent', 'schoolteacher', 'engineer', 'police sergeant'],
    female: ['typist', 'nurse', 'schoolteacher', 'secretary', 'bookkeeper', 'telephonist'],
  },
  upper: {
    male: ['solicitor', 'doctor', 'company director', 'barrister', 'stockbroker', 'architect', 'surgeon'],
    female: ['doctor', 'solicitor', 'magazine editor', 'barrister', 'charity trustee'],
  },
};

/** Before the 1970s, most mothers in the game's London were not in paid work. */
export function parentOccupation(cls: SocialClass, sex: 'female' | 'male', year: number, rng: RandomStream): string {
  if (sex === 'female') {
    const housewifeChance = year < 1960 ? 0.6 : year < 1975 ? 0.45 : year < 1990 ? 0.25 : 0.12;
    if (rng.chance(housewifeChance)) return year < 1990 ? 'housewife' : 'full-time parent';
  }
  return rng.pick(OCCUPATIONS[cls][sex]);
}
