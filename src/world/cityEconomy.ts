/** Runtime helpers for the city × sector economy contract. Business activity is one source of dated shocks. */
import { type CityEconomy, type EconomySector, type EconomyShock } from '../contracts/economy';
import { ymdFromDay, yearOfDay, type Day } from '../engine/calendar';
import type { BusinessCompany } from '../engine/state';
import type { Sim } from '../engine/sim';
import { cityEconomyOf } from '../systems/economy';

const BUSINESS_ECONOMY_SECTOR: Record<BusinessCompany['sector'], EconomySector> = {
  hospitality: 'hospitality', retail: 'retail', franchise: 'retail', media: 'media', tech: 'tech',
  logistics: 'transport', finance: 'finance', property: 'property',
};

export const economySectorForBusiness = (sector: BusinessCompany['sector']): EconomySector => BUSINESS_ECONOMY_SECTOR[sector];

/** The city's economy, seeded by the economy system (systems/economy.ts owns seeding and the monthly tick). */
export function ensureCityEconomy(sim: Sim, city: BusinessCompany['city']): CityEconomy {
  return cityEconomyOf(sim, city);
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
  // Business shocks are applied here by tickCityEconomy; the progress entry tells the economy tick to leave them alone.
  (sim.state.worldEconomyShockProgress ??= {})[shock.id] = 0;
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
