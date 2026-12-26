/**
 * Country and city registry: the one place that knows what each playable country and city *is*.
 *
 * Code asks the registry ("which currency?", "what is this city called?", "which laws apply here?") instead of
 * comparing against 'UK' / 'london'. Adding a country means adding its code to `COUNTRIES` / `CITIES` in
 * `historyTypes.ts` and an entry here: both records are typed `Record<Country | City, …>`, so the compiler lists
 * every field the new country still needs. The depth bar it must then reach is `docs/COUNTRY_DEPTH_BENCHMARK.md`.
 *
 * Pure data and lookups: no RNG, no state.
 */
import type { Currency } from '../engine/money';
import type { HubId } from '../engine/state';
import { LONDON_NEIGHBOURHOODS, type SocialClass } from '../data/london';
import { NEW_YORK_NEIGHBOURHOODS } from '../data/locations';
import { BERLIN_NEIGHBOURHOODS, BERLIN_NEIGHBOURHOODS_FROM } from '../data/berlin';
import type { City, CityCode, Country, CountryCode, JusticePack, Law } from './historyTypes';

/** The language variant used for `{{uk:…|us:…}}` text, dates, names and institution wording. */
export type Region = 'uk' | 'us' | 'de';
export type CountryVariant = Region | 'fr' | 'jp' | 'cn' | 'ca' | 'au' | 'it' | 'es' | 'br' | 'in' | 'ng';

type LawJurisdiction = Law['jurisdiction'];
type JusticeJurisdiction = JusticePack['systems'][number]['jurisdiction'];

export interface CountryProfile {
  readonly code: Country;
  readonly name: string;
  readonly region: Region;
  /** Local rules and vocabulary pack identity. Kept separate from the legacy UK/US/DE shared-copy variants. */
  readonly variant: CountryVariant;
  readonly currency: Currency;
  /** BCP 47 locale for number and currency formatting. */
  readonly locale: string;
  /** The playable city a life in this country starts in (and returns to). */
  readonly homeCity: City;
  /** Law-pack jurisdictions that bind a resident of the home city. */
  readonly lawJurisdictions: readonly LawJurisdiction[];
  /** Justice-pack jurisdiction for criminal records, sentencing and spent convictions. */
  readonly justiceJurisdiction: JusticeJurisdiction;
  /** Who decides visa applications, in formal and short form. */
  readonly immigrationAgency: { readonly formal: string; readonly short: string };
  /** The national leader shown in the world summary: office-holders pack id and how a holder is described. */
  readonly leader: { readonly office: string; readonly title: string };
}

export interface CityProfile {
  readonly id: City;
  readonly name: string;
  readonly country: Country;
  /** Travel hub id for this city. */
  readonly hub: HubId;
  /** Life-event pack `cityHub` tag for this city. */
  readonly eventHub: string;
  readonly neighbourhoods: Readonly<Record<SocialClass, readonly string[]>>;
  /** First year a neighbourhood can be lived in, for places that opened later (East Berlin from 1990). */
  readonly neighbourhoodsFrom?: Readonly<Record<string, number>>;
  /** One line for the city picker in the new-life descent. */
  readonly tagline: string;
  /** The city's own leader, if an office-holders pack covers it. */
  readonly leader?: { readonly office: string; readonly title: string };
  /**
   * Whether a life can start here or move here. A city is switched on once its country meets the depth benchmark
   * (docs/COUNTRY_DEPTH_BENCHMARK.md) — at the least the economics packs the simulation cannot run without.
   */
  readonly playable: boolean;
}

const EMPTY_NEIGHBOURHOODS: Readonly<Record<SocialClass, readonly string[]>> = { working: [], middle: [], upper: [] };

export const COUNTRY_PROFILES: Readonly<Record<Country, CountryProfile>> = {
  UK: {
    code: 'UK',
    name: 'United Kingdom',
    region: 'uk',
    variant: 'uk',
    currency: 'GBP',
    locale: 'en-GB',
    homeCity: 'london',
    // Known gap, kept as it was before the registry: the 9 'england_wales' laws (e.g. the Rehabilitation of Offenders
    // Act 1974) never switch on. Adding 'england_wales' here fixes that but changes gameplay (migration treats any
    // conviction as spent once that Act is active), so it needs its own change with the owner's OK.
    lawJurisdictions: ['uk', 'greater_london'],
    justiceJurisdiction: 'england_wales',
    immigrationAgency: { formal: 'Home Office', short: 'Home Office' },
    leader: { office: 'uk_prime_minister', title: 'Prime Minister' },
  },
  US: {
    code: 'US',
    name: 'United States',
    region: 'us',
    variant: 'us',
    currency: 'USD',
    locale: 'en-US',
    homeCity: 'new_york',
    lawJurisdictions: ['us_federal', 'new_york_state', 'new_york_city'],
    justiceJurisdiction: 'new_york_state',
    immigrationAgency: { formal: 'U.S. immigration services', short: 'Immigration services' },
    leader: { office: 'us_president', title: 'President' },
  },
  DE: {
    code: 'DE',
    name: 'Germany',
    region: 'de',
    variant: 'de',
    currency: 'DEM',
    // English narration with German institutions (owner decision, Dec 2026); British English for {{uk:|us:}} text.
    locale: 'en-GB',
    homeCity: 'berlin',
    lawJurisdictions: ['de_federal', 'berlin'],
    justiceJurisdiction: 'national',
    immigrationAgency: { formal: 'Ausländerbehörde (foreigners’ authority)', short: 'Ausländerbehörde' },
    leader: { office: 'de_chancellor', title: 'Chancellor' },
  },
};

export const CITY_PROFILES: Readonly<Record<City, CityProfile>> = {
  london: { id: 'london', name: 'London', country: 'UK', hub: 'london', eventHub: 'LONDON', neighbourhoods: LONDON_NEIGHBOURHOODS, tagline: 'Terraces, estates and the Thames', playable: true },
  new_york: { id: 'new_york', name: 'New York', country: 'US', hub: 'new_york', eventHub: 'US_METRO', neighbourhoods: NEW_YORK_NEIGHBOURHOODS, tagline: 'Brownstones, walk-ups and five boroughs', leader: { office: 'nyc_mayor', title: 'Mayor of New York City' }, playable: true },
  berlin: { id: 'berlin', name: 'Berlin', country: 'DE', hub: 'berlin', eventHub: 'BERLIN', neighbourhoods: BERLIN_NEIGHBOURHOODS, neighbourhoodsFrom: BERLIN_NEIGHBOURHOODS_FROM, tagline: 'Courtyards, the Wall and the Spree', leader: { office: 'berlin_mayor', title: 'Governing Mayor of Berlin' }, playable: true },
};

export const countryProfile = (country: Country): CountryProfile => COUNTRY_PROFILES[country];
export const cityProfile = (city: City): CityProfile => CITY_PROFILES[city];
export const PLAYABLE_COUNTRIES: readonly Country[] = ['UK', 'US', 'DE'];
export const isPlayableCountryCode = (country: CountryCode): country is Country => Object.hasOwn(COUNTRY_PROFILES, country);
export const isPlayableCityCode = (city: CityCode): city is City => Object.hasOwn(CITY_PROFILES, city);

export const countryOfCity = (city: City): Country => CITY_PROFILES[city].country;
export const cityName = (city: City): string => CITY_PROFILES[city].name;
export const homeCityOf = (country: Country): City => COUNTRY_PROFILES[country].homeCity;
export const homeHubOf = (country: Country): HubId => CITY_PROFILES[homeCityOf(country)].hub;
/** Every playable city, in registry order. */
export const PLAYABLE_CITIES: readonly City[] = (Object.values(CITY_PROFILES) as CityProfile[]).filter((c) => c.playable).map((c) => c.id);
/** Text variant for `{{uk:…|us:…}}` wording: German lives are narrated in British English. */
export const textVariantOf = (region: Region): 'uk' | 'us' => (region === 'us' ? 'us' : 'uk');
const CURRENCY_BY_COUNTRY: Readonly<Record<CountryCode, Currency>> = {
  UK: 'GBP', US: 'USD', DE: 'DEM', FR: 'FRF', JP: 'JPY', CN: 'CNY', CA: 'CAD', AU: 'AUD',
  IT: 'ITL', ES: 'ESP', BR: 'BRL', IN: 'INR', NG: 'NGN',
};
export const currencyOfCountry = (country: CountryCode): Currency => CURRENCY_BY_COUNTRY[country];
/** The country whose money a currency is (first in registry order). */
export const countryOfCurrency = (currency: Currency): Country => {
  const profile = Object.values(COUNTRY_PROFILES).find((c) => c.currency === currency);
  if (!profile) throw new Error(`No playable country profile is loaded for ${currency}`);
  return profile.code;
};
export const currencyOfCity = (city: City): Currency => currencyOfCountry(countryOfCity(city));
export const regionOfCountry = (country: Country): Region => {
  const profile = COUNTRY_PROFILES[country];
  if (!CITY_PROFILES[profile.homeCity].playable) throw new Error(`Country ${country} is not ready for play`);
  return profile.region;
};
export const regionOfCity = (city: City): Region => regionOfCountry(countryOfCity(city));
export const localeOfRegion = (region: Region): string => (Object.values(COUNTRY_PROFILES).find((c) => c.region === region) ?? COUNTRY_PROFILES.UK).locale;
/** The city's neighbourhoods by class; with a year, only those open that year (East Berlin only from 1990). */
export function neighbourhoodsOf(city: City, year?: number): Readonly<Record<SocialClass, readonly string[]>> {
  const { neighbourhoods, neighbourhoodsFrom } = CITY_PROFILES[city];
  if (year === undefined || !neighbourhoodsFrom) return neighbourhoods;
  const open = (name: string) => (neighbourhoodsFrom[name] ?? 0) <= year;
  return { working: neighbourhoods.working.filter(open), middle: neighbourhoods.middle.filter(open), upper: neighbourhoods.upper.filter(open) };
}
export const lawAppliesIn = (country: Country, law: { country: CountryCode; jurisdiction: LawJurisdiction }): boolean =>
  law.country === country && COUNTRY_PROFILES[country].lawJurisdictions.includes(law.jurisdiction);
export const justiceJurisdictionOf = (country: Country): JusticeJurisdiction => COUNTRY_PROFILES[country].justiceJurisdiction;

/** The city behind a travel hub, if the hub is a playable city (Dubai, Marbella and safe havens are not). */
export const cityOfHub = (hub: HubId): City | undefined => (Object.values(CITY_PROFILES).find((c) => c.hub === hub)?.id);
/** Life-event `cityHub` tag → currency, for packs priced in a city's money. */
export const currencyOfEventHub = (eventHub: string): Currency | undefined => {
  const city = Object.values(CITY_PROFILES).find((c) => c.eventHub === eventHub);
  return city ? currencyOfCity(city.id) : undefined;
};

/** Is this office-holders id a country's head of government (PM, President, Chancellor…)? */
export const isNationalLeaderOffice = (office: string): boolean => Object.values(COUNTRY_PROFILES).some((c) => c.leader.office === office);

/**
 * Pick wording or data by language variant. Every call site lists one value per region, so adding a region to
 * `Region` makes the compiler point at each place that still needs that country's wording.
 */
export const byRegion = <T>(region: Region, values: Readonly<Partial<Record<Region, T>>>): T => {
  if (!Object.hasOwn(values, region)) throw new Error(`Missing local wording for region ${region}`);
  return values[region] as T;
};
/** Pick wording or data by country (institutions, offices, laws). Same rule as `byRegion`. */
export const byCountry = <T>(country: Country, values: Readonly<Partial<Record<Country, T>>>): T => {
  if (!Object.hasOwn(values, country)) throw new Error(`Missing local data for country ${country}`);
  return values[country] as T;
};
/** Pick a look or wording by city. Same rule as `byRegion`. */
export const byCity = <T>(city: CityCode, values: Readonly<Partial<Record<CityCode, T>>>): T => {
  if (!Object.hasOwn(values, city)) throw new Error(`Missing city data for ${city}`);
  return values[city] as T;
};
