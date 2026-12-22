/** Who the forces would take, by country and year, and what each branch calls its ranks. Pure lookups. */
import { yearOfDay, type Day } from '../engine/calendar';
import { byRegion, type Region } from '../world/countries';

export type UniformBranch = 'army' | 'navy' | 'air_force';
type Track = 'enlisted' | 'officer';

export function branchLabel(branch: UniformBranch, region: Region, day: Day): string {
  // The US Air Force became a service of its own in September 1947.
  const usAir = yearOfDay(day) < 1948 ? 'Army Air Forces' : 'US Air Force';
  return byRegion(region, {
    uk: { army: 'British Army', navy: 'Royal Navy', air_force: 'Royal Air Force' },
    us: { army: 'US Army', navy: 'US Navy', air_force: usAir },
    de: { army: 'Heer (army)', navy: 'Marine (navy)', air_force: 'Luftwaffe (air force)' },
  })[branch];
}

/** Separate women's corps and the first year each no longer applied, in order. */
const CORPS: Record<Region, Record<UniformBranch, readonly [string, number][]>> = {
  uk: {
    army: [['Auxiliary Territorial Service', 1949], ["Women's Royal Army Corps", 1992]],
    navy: [["Women's Royal Naval Service", 1993]],
    air_force: [["Women's Auxiliary Air Force", 1949], ["Women's Royal Air Force", 1994]],
  },
  us: {
    army: [["Women's Army Corps", 1978]],
    navy: [['WAVES', 1973]],
    air_force: [['Women in the Air Force', 1976]],
  },
  de: {
    army: [['Bundeswehr medical service', 2001]],
    navy: [['Bundeswehr medical service', 2001]],
    air_force: [['Bundeswehr medical service', 2001]],
  },
};

/** Women served in separate corps, and away from the fighting, until the branches were merged. */
export function womensCorps(sex: string, region: Region, branch: UniformBranch, day: Day): string | undefined {
  if (sex !== 'female') return undefined;
  const year = yearOfDay(day);
  return byRegion(region, CORPS)[branch].find(([, until]) => year < until)?.[0];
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
