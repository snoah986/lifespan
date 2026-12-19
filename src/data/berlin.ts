/**
 * Berlin localities by social class, for a West Berlin start (1945–1990) that carries on into the reunited city.
 * Only West Berlin localities, so every name is valid in every era; East Berlin districts need dated lists first.
 *
 * Classes follow each locality's English Wikipedia description (Dec 2026): "one of the poorest areas of West Berlin"
 * (Kreuzberg), "working-class" (Wedding, Moabit), immigrant and industrial north (Neukölln), large social housing
 * estate (Märkisches Viertel), "Arbeiterbezirk" of tenements (Gesundbrunnen, de.wikipedia), "shaped by the working class and
 * gastarbeiters" (Rixdorf), the Siemens works' own district (Siemensstadt); "affluent", "villa" or "prestigious" (Dahlem, Grunewald, Zehlendorf, Frohnau, Westend,
 * Wannsee, Charlottenburg, Wilmersdorf). The middle band is an editorial judgement (confidence low): residential
 * localities the sources describe neither as poor nor as affluent. Kreuzberg's later gentrification is not modelled.
 */
import type { SocialClass } from './london';
import type { RandomStream } from '../engine/rng';

export const BERLIN_NEIGHBOURHOODS: Record<SocialClass, readonly string[]> = {
  working: ['Kreuzberg', 'Wedding', 'Moabit', 'Neukölln', 'Märkisches Viertel', 'Gesundbrunnen', 'Rixdorf', 'Siemensstadt', 'Prenzlauer Berg', 'Friedrichshain'],
  middle: ['Schöneberg', 'Steglitz', 'Tempelhof', 'Mariendorf', 'Friedenau', 'Lichterfelde', 'Spandau', 'Reinickendorf'],
  upper: ['Dahlem', 'Grunewald', 'Zehlendorf', 'Frohnau', 'Westend', 'Wannsee', 'Charlottenburg', 'Wilmersdorf'],
};

/**
 * East Berlin localities, open to a West Berlin life only from 1990 (the Wall fell in November 1989; the city
 * reunited in October 1990). Both are described by English Wikipedia (Dec 2026) as historically working-class
 * districts that gentrified after reunification. More East Berlin districts need sourced class descriptions first.
 */
export const BERLIN_NEIGHBOURHOODS_FROM: Readonly<Record<string, number>> = {
  'Prenzlauer Berg': 1990,
  Friedrichshain: 1990,
};

/**
 * Localities with a sourced gentrification story: Kreuzberg ("one of the poorest areas of West Berlin … since
 * reunification in 1990 it has undergone significant gentrification"), Friedrichshain and Prenzlauer Berg (after the
 * fall of the Wall), Neukölln's Reuterkiez (de.wikipedia "Gentrifizierung"; no start year given, so it shares 1990).
 */
export const BERLIN_GENTRIFYING: ReadonlySet<string> = new Set(['Kreuzberg', 'Friedrichshain', 'Prenzlauer Berg', 'Neukölln']);


/**
 * Parents' jobs in West Berlin, in English. The Siemens works gave Siemensstadt its name, and the BVG ran the
 * trams and U-Bahn. Lists are by class and sex, like London's (an editorial selection, confidence low).
 */
const BERLIN_OCCUPATIONS: Record<SocialClass, { male: string[]; female: string[] }> = {
  working: {
    male: ['Siemens fitter', 'tram driver', 'labourer', 'bricklayer', 'lathe operator', 'postman', 'brewery hand', 'lorry driver', 'electrician', 'printer'],
    female: ['seamstress', 'cleaner', 'shop assistant', 'assembly-line worker', 'waitress', 'packer', 'laundry worker'],
  },
  middle: {
    male: ['clerk', 'civil servant (Beamter)', 'shopkeeper', 'draughtsman', 'insurance agent', 'schoolteacher', 'engineer', 'police sergeant'],
    female: ['typist', 'nurse', 'schoolteacher', 'secretary', 'bookkeeper', 'telephonist'],
  },
  upper: {
    male: ['lawyer', 'doctor', 'company director', 'judge', 'architect', 'professor', 'surgeon'],
    female: ['doctor', 'lawyer', 'magazine editor', 'pharmacist', 'architect'],
  },
};

/**
 * In 1945–46 the Allies ordered women aged 15 to 50 into the postwar clean-up (en.wikipedia "Trümmerfrau", photographs
 * from Berlin 1946–47), so a working-class mother then is often a rubble woman. Until the 1977 marriage reform
 * (content/laws, de_marriage_reform_1977) a wife could work only if it was compatible with her family duties, so the
 * housewife share stays high until then. The shares themselves are modelled.
 */
export function berlinParentOccupation(cls: SocialClass, sex: 'female' | 'male', year: number, rng: RandomStream): string {
  if (sex === 'female') {
    if (year <= 1946 && cls === 'working' && rng.chance(0.5)) return 'rubble woman (Trümmerfrau)';
    const housewifeChance = year < 1960 ? 0.6 : year < 1977 ? 0.5 : year < 1990 ? 0.3 : 0.12;
    if (rng.chance(housewifeChance)) return year < 1990 ? 'housewife' : 'full-time parent';
  }
  return rng.pick(BERLIN_OCCUPATIONS[cls][sex]);
}
