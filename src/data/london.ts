/** London data for Milestone 1: real neighbourhood names by social class, and parents' occupations by era/class. */
import type { RandomStream } from '../engine/rng';

export type SocialClass = 'working' | 'middle' | 'upper';
export const SOCIAL_CLASSES: readonly SocialClass[] = ['working', 'middle', 'upper'];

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

/**
 * Local authority for each neighbourhood, for letters (education, council). London's boroughs date from 1 April 1965;
 * before that, inner London was the London County Council and the outer districts belonged to the home counties.
 */
interface Authority {
  /** London borough from 1965. */
  borough: string;
  /** Inner London (the LCC, then the Inner London Education Authority 1965–1990) or outer. */
  inner: boolean;
  /** Pre-1965 education authority for outer districts. */
  county?: string;
}

const AUTHORITIES: Record<string, Authority> = {
  Bermondsey: { borough: 'Southwark', inner: true },
  'Bethnal Green': { borough: 'Tower Hamlets', inner: true },
  Deptford: { borough: 'Lewisham', inner: true },
  Walworth: { borough: 'Southwark', inner: true },
  Hackney: { borough: 'Hackney', inner: true },
  Stepney: { borough: 'Tower Hamlets', inner: true },
  Peckham: { borough: 'Southwark', inner: true },
  Battersea: { borough: 'Wandsworth', inner: true },
  Brixton: { borough: 'Lambeth', inner: true },
  Poplar: { borough: 'Tower Hamlets', inner: true },
  Camberwell: { borough: 'Southwark', inner: true },
  Tottenham: { borough: 'Haringey', inner: false, county: 'Middlesex County Council' },
  Lewisham: { borough: 'Lewisham', inner: true },
  Walthamstow: { borough: 'Waltham Forest', inner: false, county: 'Essex County Council' },
  Ealing: { borough: 'Ealing', inner: false, county: 'Middlesex County Council' },
  Croydon: { borough: 'Croydon', inner: false, county: 'County Borough of Croydon' },
  'Wood Green': { borough: 'Haringey', inner: false, county: 'Middlesex County Council' },
  Streatham: { borough: 'Lambeth', inner: true },
  Finchley: { borough: 'Barnet', inner: false, county: 'Middlesex County Council' },
  Catford: { borough: 'Lewisham', inner: true },
  Eltham: { borough: 'Greenwich', inner: true },
  Wembley: { borough: 'Brent', inner: false, county: 'Middlesex County Council' },
  Hampstead: { borough: 'Camden', inner: true },
  Chelsea: { borough: 'Kensington and Chelsea', inner: true },
  Kensington: { borough: 'Kensington and Chelsea', inner: true },
  Dulwich: { borough: 'Southwark', inner: true },
  Richmond: { borough: 'Richmond upon Thames', inner: false, county: 'Surrey County Council' },
  Highgate: { borough: 'Camden', inner: true },
  Blackheath: { borough: 'Greenwich', inner: true },
  Barnes: { borough: 'Richmond upon Thames', inner: false, county: 'Surrey County Council' },
};

/** The education authority for a neighbourhood in a given year. */
export function educationAuthority(neighbourhood: string, year: number): string {
  const a = AUTHORITIES[neighbourhood] ?? { borough: neighbourhood, inner: true };
  if (year < 1965) return a.inner ? 'London County Council, Education Department' : `${a.county ?? 'Middlesex County Council'}, Education Committee`;
  if (a.inner && year < 1990) return 'Inner London Education Authority';
  return `London Borough of ${a.borough}, Education Department`;
}
