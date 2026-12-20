/** Runtime helpers for the city × sector economy contract. Business activity is one source of dated shocks. */
import { ECONOMY_SECTORS, type CityEconomy, type EconomySector, type EconomyShock } from '../contracts/economy';
import { dayFromIso, ymdFromDay, yearOfDay, type Day } from '../engine/calendar';
import type { BusinessCompany } from '../engine/state';
import type { Sim } from '../engine/sim';
import { countryOfCity } from './countries';

const BUSINESS_ECONOMY_SECTOR: Record<BusinessCompany['sector'], EconomySector> = {
  hospitality: 'hospitality', retail: 'retail', franchise: 'retail', media: 'media', tech: 'tech',
  logistics: 'transport', finance: 'finance', property: 'property',
};

export const economySectorForBusiness = (sector: BusinessCompany['sector']): EconomySector => BUSINESS_ECONOMY_SECTOR[sector];

/** Seed neutral output/jobs, source the wage index from the dated earnings series, and use a modelled labour baseline. */
export function ensureCityEconomy(sim: Sim, city: BusinessCompany['city']): CityEconomy {
  const state = (sim.state.worldEconomy ??= { cities: [], shocks: [] });
  let economy = state.cities.find((entry) => entry.city === city);
  if (economy) return economy;

  const country = countryOfCity(city);
  const wagePack = sim.content.economics.find((pack) => pack.country === country && pack.metric === 'average_weekly_earnings');
  const baseYear = wagePack?.points[0]?.year ?? yearOfDay(sim.state.day);
  const currentWages = sim.economy.averageWeeklyEarnings(country, sim.state.day);
  const baseWages = sim.economy.averageWeeklyEarnings(country, dayFromIso(`${baseYear}-07-01`));
  const wageBp = Math.max(100, Math.round(Number(currentWages.units) / Math.max(1, Number(baseWages.units)) * 10_000));
  const rentPack = sim.content.economics.find((pack) => pack.country === country && pack.city === city && pack.metric === 'weekly_rent');
  const housePack = sim.content.economics.find((pack) => pack.country === country && pack.city === city && pack.metric === 'average_house_price');
  const seededFrom = [...new Set([wagePack?.id, rentPack?.id, housePack?.id].filter((id): id is string => Boolean(id)))];

  // Sector output/jobs and the missing unemployment series use a neutral modelled starting point, not claimed history.
  economy = {
    city,
    year: yearOfDay(sim.state.day),
    sectors: Object.fromEntries(ECONOMY_SECTORS.map((sector) => [sector, { outputBp: 10_000, jobsBp: 10_000, wageBp, confidence: 0 }])) as CityEconomy['sectors'],
    unemploymentBp: sim.economy.rateBp(country, 'unemployment_rate', sim.state.day) ?? 600,
    seededFrom,
  };
  state.cities.push(economy);
  return economy;
}

export interface BusinessEconomyShock {
  city: BusinessCompany['city'];
  sector: BusinessCompany['sector'];
  outputBp?: number;
  jobsBp?: number;
  wageBp?: number;
  confidence?: number;
  months?: number;
}

export function recordBusinessEconomyShock(sim: Sim, actionId: string, source: BusinessEconomyShock): EconomyShock {
  ensureCityEconomy(sim, source.city);
  const world = sim.state.worldEconomy!;
  const shock: EconomyShock = {
    id: `econ_${sim.state.nextId++}`,
    actionId,
    scope: source.city,
    sector: economySectorForBusiness(source.sector),
    outputBp: Math.round(source.outputBp ?? 0),
    jobsBp: Math.round(source.jobsBp ?? 0),
    wageBp: Math.round(source.wageBp ?? 0),
    confidence: Math.round(source.confidence ?? 0),
    months: Math.max(1, Math.min(240, Math.floor(source.months ?? 6))),
    startDay: sim.state.day,
  };
  world.shocks.push(shock);
  return shock;
}

/** Apply each shock's incremental share once per simulated month; legacy saves naturally start at zero progress. */
export function tickCityEconomy(sim: Sim, atMonth: number): void {
  const world = sim.state.worldEconomy;
  if (!world) return;
  const progress = (sim.state.worldEconomyShockProgress ??= {});
  for (const city of world.cities) city.year = yearOfDay(sim.state.day);
  for (const shock of world.shocks) {
    const elapsed = Math.max(0, atMonth - monthOrdinal(shock.startDay));
    const target = Math.min(shock.months, elapsed);
    let applied = Math.max(0, Math.min(shock.months, progress[shock.id] ?? 0));
    if (target <= applied) continue;
    const city = world.cities.find((entry) => entry.city === shock.scope);
    const sector = city?.sectors[shock.sector];
    if (!city || !sector) continue;
    for (let month = applied + 1; month <= target; month++) {
      const before = month - 1;
      const portion = (total: number) => Math.round(total * month / shock.months) - Math.round(total * before / shock.months);
      sector.outputBp = Math.max(0, sector.outputBp + portion(shock.outputBp));
      sector.jobsBp = Math.max(0, sector.jobsBp + portion(shock.jobsBp));
      sector.wageBp = Math.max(0, sector.wageBp + portion(shock.wageBp));
      sector.confidence = Math.max(-100, Math.min(100, sector.confidence + portion(shock.confidence)));
      city.unemploymentBp = Math.max(0, Math.min(10_000, city.unemploymentBp - portion(shock.jobsBp) * 2));
    }
    progress[shock.id] = target;
  }
  sim.state.worldEconomyTickMonth = Math.max(sim.state.worldEconomyTickMonth ?? atMonth, atMonth);
}

export function citySectorEconomy(sim: Sim, city: BusinessCompany['city'], sector: EconomySector): CityEconomy['sectors'][EconomySector] | undefined {
  return sim.state.worldEconomy?.cities.find((entry) => entry.city === city)?.sectors[sector];
}

export function currentMonthForEconomy(day: Day): number { return monthOrdinal(day); }

function monthOrdinal(day: Day): number {
  const { year, month } = ymdFromDay(day);
  return year * 12 + month - 1;
}
