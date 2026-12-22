/** Bridges the older single-startup state into the canonical company ledger once. */
import { money, multiply, zero } from '../engine/money';
import type { BusinessCompany } from '../engine/state';
import type { Sim } from '../engine/sim';

export function migrateLegacyVentureToBusiness(sim: Sim): BusinessCompany | undefined {
  const venture = sim.state.venture;
  if (!venture?.active || venture.status === 'exited' || venture.stage === 'idea' || venture.stage === 'mvp') return undefined;
  sim.state.business ??= { companies: [], positions: [], marketAssets: [], deals: [] };
  const ledger = sim.state.business;
  ledger.deals ??= [];
  if (venture.businessCompanyId) {
    const existing = ledger.companies.find((item) => item.id === venture.businessCompanyId);
    if (existing) return existing;
  }

  const weekly = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  const reserveWeeks = Math.max(1, venture.raisedWeeks);
  const capital = multiply(weekly, reserveWeeks);
  const value = multiply(weekly, Math.max(4, venture.valuationWeeks, venture.mrrWeeks * 12));
  const company: BusinessCompany = {
    id: venture.businessCompanyId ?? `venture_${sim.state.nextId++}`,
    name: venture.name,
    sector: 'tech', businessType: 'startup', city: sim.state.city,
    neighbourhood: sim.state.player.neighbourhood, founded: sim.state.day,
    treasury: capital, debt: zero(capital.currency), units: 1, staff: 0,
    weeklyWage: zero(capital.currency), valuation: value, public: venture.stage === 'scale',
    equityPct: venture.equityPct, auditHeat: venture.regulatoryHeat, clout: 0,
    marginBp: 2800, marketingBp: 500, staffMorale: 60, reputation: 60,
    status: 'operating', playerManaged: venture.boardControl >= 50, executives: [],
    supplierStrategy: 'local', staffAgreement: 'standard',
    quarterlyRevenue: zero(capital.currency), quarterlyCosts: zero(capital.currency),
    quarterToDateRevenue: zero(capital.currency), quarterToDateCosts: zero(capital.currency),
    operatingMonths: 0, sharePrice: money(capital.currency, value.units / 1000n || 1n),
    dividendYield: 0, publicFloatPct: venture.stage === 'scale' ? Math.max(0, 100 - venture.equityPct) : 0,
    scaleTier: venture.stage === 'scale' ? 'national' : venture.stage === 'growth' ? 'city' : 'neighbourhood',
  };
  ledger.companies.push(company);
  venture.businessCompanyId = company.id;
  return company;
}
