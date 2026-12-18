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

export const BERLIN_NEIGHBOURHOODS: Record<SocialClass, readonly string[]> = {
  working: ['Kreuzberg', 'Wedding', 'Moabit', 'Neukölln', 'Märkisches Viertel', 'Gesundbrunnen', 'Rixdorf', 'Siemensstadt'],
  middle: ['Schöneberg', 'Steglitz', 'Tempelhof', 'Mariendorf', 'Friedenau', 'Lichterfelde', 'Spandau', 'Reinickendorf'],
  upper: ['Dahlem', 'Grunewald', 'Zehlendorf', 'Frohnau', 'Westend', 'Wannsee', 'Charlottenburg', 'Wilmersdorf'],
};
