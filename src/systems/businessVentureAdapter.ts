/**
 * A start-up is played in systems/venture.ts until it lists. From then on it is a company like any other, so it moves
 * once into the company ledger and the start-up record closes. Nothing is ever held, sold or ticked in both places.
 */
import { multiply, zero } from '../engine/money';
import type { BusinessCompany } from '../engine/state';
import type { Sim } from '../engine/sim';
import { countryOfCity } from '../world/countries';

/** What one operating unit of a tech firm takes in a month, in weeks of average pay (see `operatingFlow`). */
const UNIT_SALES_WEEKS = 2.2;

export function migrateLegacyVentureToBusiness(sim: Sim): BusinessCompany | undefined {
  const venture = sim.state.venture;
  if (!venture?.active || venture.status === 'exited' || venture.stage !== 'scale') return undefined;
  sim.state.business ??= { companies: [], positions: [], marketAssets: [], deals: [] };
  const ledger = sim.state.business;
  ledger.deals ??= [];

  const weekly = sim.economy.averageWeeklyEarnings(countryOfCity(sim.state.city), sim.state.day);
  // The money raised went to the founder at each round, so only a working float moves with the company.
  const capital = multiply(weekly, Math.max(4, venture.mrrWeeks));
  const units = Math.max(1, Math.round(venture.mrrWeeks / UNIT_SALES_WEEKS));
  const value = multiply(weekly, Math.max(4, venture.valuationWeeks, venture.mrrWeeks * 12));
  const company: BusinessCompany = {
    id: `venture_${sim.state.nextId++}`,
    name: venture.name,
    sector: 'tech', businessType: 'startup', city: sim.state.city,
    neighbourhood: sim.state.player.neighbourhood, founded: sim.state.day,
    treasury: capital, debt: zero(capital.currency), units, staff: Math.max(1, Math.round(units / 4)),
    weeklyWage: weekly, valuation: value, public: true,
    equityPct: venture.equityPct, auditHeat: venture.regulatoryHeat, clout: 0,
    marginBp: 2800, marketingBp: 500, staffMorale: 60, reputation: 60,
    status: 'operating', playerManaged: true, executives: [],
    supplierStrategy: 'local', staffAgreement: 'standard',
    quarterlyRevenue: zero(capital.currency), quarterlyCosts: zero(capital.currency),
    quarterToDateRevenue: zero(capital.currency), quarterToDateCosts: zero(capital.currency),
    operatingMonths: 0, sharePrice: { currency: value.currency, units: value.units / 1000n || 1n },
    dividendYield: 0, publicFloatPct: Math.max(0, 100 - venture.equityPct),
    scaleTier: 'national',
    ticker: venture.name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'LIFE',
  };
  ledger.companies.push(company);
  venture.businessCompanyId = company.id;
  venture.active = false;
  return company;
}
