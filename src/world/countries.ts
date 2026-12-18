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
import type { City, Country, JusticePack, Law } from './historyTypes';

/** The language variant used for `{{uk:…|us:…}}` text, dates, names and institution wording. */
export type Region = 'uk' | 'us';

type LawJurisdiction = Law['jurisdiction'];
type JusticeJurisdiction = JusticePack['systems'][number]['jurisdiction'];

export interface CountryProfile {
  readonly code: Country;
  readonly name: string;
  readonly region: Region;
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
  /** One line for the city picker in the new-life descent. */
  readonly tagline: string;
}

export const COUNTRY_PROFILES: Readonly<Record<Country, CountryProfile>> = {
  UK: {
    code: 'UK',
    name: 'United Kingdom',
    region: 'uk',
    currency: 'GBP',
    locale: 'en-GB',
    homeCity: 'london',
    // Known gap, kept as it was before the registry: the 9 'england_wales' laws (e.g. the Rehabilitation of Offenders
    // Act 1974) never switch on. Adding 'england_wales' here fixes that but changes gameplay (migration treats any
    // conviction as spent once that Act is active), so it needs its own change with the owner's OK.
    lawJurisdictions: ['uk', 'greater_london'],
    justiceJurisdiction: 'england_wales',
    immigrationAgency: { formal: 'Home Office', short: 'Home Office' },
  },
  US: {
    code: 'US',
    name: 'United States',
    region: 'us',
    currency: 'USD',
    locale: 'en-US',
    homeCity: 'new_york',
    lawJurisdictions: ['us_federal', 'new_york_state', 'new_york_city'],
    justiceJurisdiction: 'new_york_state',
    immigrationAgency: { formal: 'U.S. immigration services', short: 'Immigration services' },
  },
};

export const CITY_PROFILES: Readonly<Record<City, CityProfile>> = {
  london: { id: 'london', name: 'London', country: 'UK', hub: 'london', eventHub: 'LONDON', neighbourhoods: LONDON_NEIGHBOURHOODS, tagline: 'Terraces, estates and the Thames' },
  new_york: { id: 'new_york', name: 'New York', country: 'US', hub: 'new_york', eventHub: 'US_METRO', neighbourhoods: NEW_YORK_NEIGHBOURHOODS, tagline: 'Brownstones, walk-ups and five boroughs' },
};

export const countryProfile = (country: Country): CountryProfile => COUNTRY_PROFILES[country];
export const cityProfile = (city: City): CityProfile => CITY_PROFILES[city];

export const countryOfCity = (city: City): Country => CITY_PROFILES[city].country;
export const cityName = (city: City): string => CITY_PROFILES[city].name;
export const homeCityOf = (country: Country): City => COUNTRY_PROFILES[country].homeCity;
export const homeHubOf = (country: Country): HubId => CITY_PROFILES[homeCityOf(country)].hub;
/** Every playable city, in registry order. */
export const PLAYABLE_CITIES: readonly City[] = Object.keys(CITY_PROFILES) as City[];
export const currencyOfCountry = (country: Country): Currency => COUNTRY_PROFILES[country].currency;
export const currencyOfCity = (city: City): Currency => currencyOfCountry(countryOfCity(city));
export const regionOfCountry = (country: Country): Region => COUNTRY_PROFILES[country].region;
export const regionOfCity = (city: City): Region => regionOfCountry(countryOfCity(city));
export const localeOfRegion = (region: Region): string => (Object.values(COUNTRY_PROFILES).find((c) => c.region === region) ?? COUNTRY_PROFILES.UK).locale;
export const neighbourhoodsOf = (city: City): Readonly<Record<SocialClass, readonly string[]>> => CITY_PROFILES[city].neighbourhoods;
export const lawAppliesIn = (country: Country, law: { country: Country; jurisdiction: LawJurisdiction }): boolean =>
  law.country === country && COUNTRY_PROFILES[country].lawJurisdictions.includes(law.jurisdiction);
export const justiceJurisdictionOf = (country: Country): JusticeJurisdiction => COUNTRY_PROFILES[country].justiceJurisdiction;

/** The city behind a travel hub, if the hub is a playable city (Dubai, Marbella and safe havens are not). */
export const cityOfHub = (hub: HubId): City | undefined => (Object.values(CITY_PROFILES).find((c) => c.hub === hub)?.id);
/** Life-event `cityHub` tag → currency, for packs priced in a city's money. */
export const currencyOfEventHub = (eventHub: string): Currency | undefined => {
  const city = Object.values(CITY_PROFILES).find((c) => c.eventHub === eventHub);
  return city ? currencyOfCity(city.id) : undefined;
};
