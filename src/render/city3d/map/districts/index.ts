/**
 * The single registry of district visual profiles. Every London district has its own data file; the renderer looks a
 * profile up by the district name it is already given, so the same district always gets the same look.
 */
import type { DistrictProfile } from './types';
import wembley from './wembley';
import ealing from './ealing';
import finchley from './finchley';
import hampstead from './hampstead';
import highgate from './highgate';
import wood_green from './wood-green';
import tottenham from './tottenham';
import walthamstow from './walthamstow';
import hackney from './hackney';
import bethnal_green from './bethnal-green';
import stepney from './stepney';
import poplar from './poplar';
import kensington from './kensington';
import chelsea from './chelsea';
import battersea from './battersea';
import brixton from './brixton';
import walworth from './walworth';
import camberwell from './camberwell';
import peckham from './peckham';
import bermondsey from './bermondsey';
import deptford from './deptford';
import barnes from './barnes';
import richmond from './richmond';
import streatham from './streatham';
import dulwich from './dulwich';
import croydon from './croydon';
import catford from './catford';
import lewisham from './lewisham';
import blackheath from './blackheath';
import eltham from './eltham';

/** Every London district profile, keyed by the district name used by the map and the game. */
export const DISTRICT_PROFILES: Readonly<Record<string, DistrictProfile>> = Object.freeze({
  "Wembley": wembley,
  "Ealing": ealing,
  "Finchley": finchley,
  "Hampstead": hampstead,
  "Highgate": highgate,
  "Wood Green": wood_green,
  "Tottenham": tottenham,
  "Walthamstow": walthamstow,
  "Hackney": hackney,
  "Bethnal Green": bethnal_green,
  "Stepney": stepney,
  "Poplar": poplar,
  "Kensington": kensington,
  "Chelsea": chelsea,
  "Battersea": battersea,
  "Brixton": brixton,
  "Walworth": walworth,
  "Camberwell": camberwell,
  "Peckham": peckham,
  "Bermondsey": bermondsey,
  "Deptford": deptford,
  "Barnes": barnes,
  "Richmond": richmond,
  "Streatham": streatham,
  "Dulwich": dulwich,
  "Croydon": croydon,
  "Catford": catford,
  "Lewisham": lewisham,
  "Blackheath": blackheath,
  "Eltham": eltham,
});

/** All profiles in a fixed order. */
export const DISTRICT_PROFILE_LIST: readonly DistrictProfile[] = Object.freeze(Object.values(DISTRICT_PROFILES));

/** The profile for a district, or nothing outside London or in an unmapped district. */
export function profileForDistrict(district: string | undefined): DistrictProfile | undefined {
  return district ? DISTRICT_PROFILES[district] : undefined;
}

export type { DistrictProfile } from './types';
