/** Who the forces would take, by country and year, and what each branch calls its ranks. Pure lookups. */
import { yearOfDay, type Day } from '../engine/calendar';
import type { Region } from '../world/countries';

export type UniformBranch = 'army' | 'navy' | 'air_force';
type Track = 'enlisted' | 'officer';

export function branchLabel(branch: UniformBranch, region: Region, day: Day): string {
  if (branch === 'army') return region === 'us' ? 'US Army' : region === 'de' ? 'Heer (army)' : 'British Army';
  if (branch === 'navy') return region === 'us' ? 'US Navy' : region === 'de' ? 'Marine (navy)' : 'Royal Navy';
  // The US Air Force became a service of its own in September 1947.
  if (region === 'us') return yearOfDay(day) < 1948 ? 'Army Air Forces' : 'US Air Force';
  return region === 'de' ? 'Luftwaffe (air force)' : 'Royal Air Force';
}

/** Women served in separate corps, and away from the fighting, until the branches were merged. */
export function womensCorps(sex: string, region: Region, branch: UniformBranch, day: Day): string | undefined {
  if (sex !== 'female') return undefined;
  const year = yearOfDay(day);
  if (region === 'uk') {
    if (branch === 'army') return year < 1949 ? 'Auxiliary Territorial Service' : year < 1992 ? "Women's Royal Army Corps" : undefined;
    if (branch === 'navy') return year < 1993 ? "Women's Royal Naval Service" : undefined;
    return year < 1949 ? "Women's Auxiliary Air Force" : year < 1994 ? "Women's Royal Air Force" : undefined;
  }
  if (region === 'us') {
    if (branch === 'army') return year < 1978 ? "Women's Army Corps" : undefined;
    if (branch === 'navy') return year < 1973 ? 'WAVES' : undefined;
    return year < 1976 ? 'Women in the Air Force' : undefined;
  }
  return year < 2001 ? 'Bundeswehr medical service' : undefined;
}

/** Why the forces will not have you because of the year rather than because of you. */
export function serviceEraBlocker(sex: string, region: Region, day: Day, track?: Track): string | undefined {
  if (region !== 'de') return undefined;
  const year = yearOfDay(day);
  if (year < 1956) return 'There are no West German armed forces to join until 1956.';
  if (sex !== 'female') return undefined;
  if (year < 1975) return 'The Bundeswehr takes no women until 1975, and then only as doctors.';
  if (year < 1991 && track !== 'officer') return 'The Bundeswehr takes women only as medical officers.';
  return undefined;
}

export const NAVY_RANKS: Record<Region, Record<Track, readonly string[]>> = {
  uk: {
    enlisted: ['Ordinary Seaman', 'Able Seaman', 'Leading Seaman', 'Petty Officer', 'Chief Petty Officer', 'Warrant Officer'],
    officer: ['Sub-Lieutenant', 'Lieutenant', 'Lieutenant Commander', 'Commander', 'Captain', 'Commodore'],
  },
  us: {
    enlisted: ['Seaman Recruit', 'Seaman', 'Petty Officer Third Class', 'Petty Officer First Class', 'Chief Petty Officer', 'Master Chief Petty Officer'],
    officer: ['Ensign', 'Lieutenant Junior Grade', 'Lieutenant', 'Lieutenant Commander', 'Commander', 'Captain'],
  },
  de: {
    enlisted: ['Matrose', 'Gefreiter', 'Obergefreiter', 'Maat', 'Bootsmann', 'Hauptbootsmann'],
    officer: ['Leutnant zur See', 'Oberleutnant zur See', 'Kapitänleutnant', 'Korvettenkapitän', 'Fregattenkapitän', 'Kapitän zur See'],
  },
};

export const AIR_RANKS: Record<Region, Record<Track, readonly string[]>> = {
  uk: {
    enlisted: ['Aircraftman', 'Leading Aircraftman', 'Corporal', 'Sergeant', 'Flight Sergeant', 'Warrant Officer'],
    officer: ['Pilot Officer', 'Flying Officer', 'Flight Lieutenant', 'Squadron Leader', 'Wing Commander', 'Group Captain'],
  },
  us: {
    enlisted: ['Airman Basic', 'Airman', 'Senior Airman', 'Staff Sergeant', 'Technical Sergeant', 'Chief Master Sergeant'],
    officer: ['Second Lieutenant', 'First Lieutenant', 'Captain', 'Major', 'Lieutenant Colonel', 'Colonel'],
  },
  de: {
    enlisted: ['Flieger', 'Gefreiter', 'Obergefreiter', 'Unteroffizier', 'Feldwebel', 'Hauptfeldwebel'],
    officer: ['Leutnant', 'Oberleutnant', 'Hauptmann', 'Major', 'Oberstleutnant', 'Oberst'],
  },
};
