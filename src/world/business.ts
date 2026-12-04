/** Persistent enterprise, treasury, and portfolio operations. */
import { add, multiply, money, type Money } from '../engine/money';
import { log } from '../engine/events';
import type { Sim } from '../engine/sim';
import type { BusinessCompany, PortfolioPosition } from '../engine/state';

const zero = (sim: Sim): Money => money(sim.state.country === 'US' ? 'USD' : 'GBP', 0n);
const ledger = (sim: Sim) => (sim.state.business ??= { companies: [], positions: [] });
export function foundBusiness(sim: Sim, name: string, sector: BusinessCompany['sector'], capital: Money): BusinessCompany {
  const p = sim.state.player;
  if (capital.currency !== p.money.currency || p.money.units < capital.units) throw new Error('Insufficient personal capital.');
  p.money = money(p.money.currency, p.money.units - capital.units);
  const c: BusinessCompany = { id: `co_${sim.state.nextId++}`, name: name.trim() || 'New venture', sector, city: sim.state.city, founded: sim.state.day, treasury: capital, debt: zero(sim), units: 1, staff: 0, weeklyWage: zero(sim), valuation: multiply(capital, 1.2), public: false, equityPct: 100, auditHeat: 0, clout: 0, marginBp: 2800, marketingBp: 500, staffMorale: 60 };
  ledger(sim).companies.push(c); log(sim, { kind: 'milestone', title: `${c.name} opens`, text: `A ${sector} business begins in ${c.city === 'london' ? 'London' : 'New York'}.`, significance: 3, eventId: 'business_founded' }); return c;
}
export function injectCapital(sim: Sim, companyId: string, amount: Money): void { const c = company(sim, companyId); if (sim.state.player.money.units < amount.units) throw new Error('Insufficient personal capital.'); sim.state.player.money = money(amount.currency, sim.state.player.money.units - amount.units); c.treasury = add(c.treasury, amount); c.valuation = add(c.valuation, multiply(amount, 0.8)); }
export function issueDebt(sim: Sim, companyId: string, amount: Money): void { const c = company(sim, companyId); c.treasury = add(c.treasury, amount); c.debt = add(c.debt, amount); c.valuation = add(c.valuation, multiply(amount, 0.35)); }
export function tuneOperations(sim: Sim, companyId: string, changes: { marginBp?: number; marketingBp?: number; staff?: number }): void { const c = company(sim, companyId); if (changes.marginBp !== undefined) c.marginBp = Math.max(500, Math.min(8000, changes.marginBp)); if (changes.marketingBp !== undefined) c.marketingBp = Math.max(0, Math.min(3000, changes.marketingBp)); if (changes.staff !== undefined) { const next = Math.max(0, Math.min(5000, Math.floor(changes.staff))); c.staffMorale = Math.max(0, Math.min(100, c.staffMorale + (next > c.staff ? -2 : 2))); c.staff = next; c.weeklyWage = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 0.65); } }
export function scaleBusiness(sim: Sim, companyId: string, units: number): void { const c = company(sim, companyId); const addUnits = Math.max(1, Math.floor(units)); const cost = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), addUnits * 52); if (c.treasury.units < cost.units) throw new Error('The company treasury cannot fund that expansion.'); c.treasury = money(cost.currency, c.treasury.units - cost.units); c.units += addUnits; c.valuation = add(c.valuation, multiply(cost, 1.15)); }
export function sweepDividend(sim: Sim, companyId: string, amount: Money): void { const c = company(sim, companyId); if (c.treasury.units < amount.units) throw new Error('Insufficient company cash.'); const personal = multiply(amount, c.equityPct / 100); c.treasury = money(amount.currency, c.treasury.units - amount.units); sim.state.player.money = add(sim.state.player.money, personal); }
export function buyPosition(sim: Sim, companyId: string, kind: PortfolioPosition['kind'], amount: Money, equityPct = 0): PortfolioPosition { if (sim.state.player.money.units < amount.units) throw new Error('Insufficient personal capital.'); sim.state.player.money = money(amount.currency, sim.state.player.money.units - amount.units); const pos = { id: `pos_${sim.state.nextId++}`, companyId, kind, equityPct: Math.max(0, Math.min(100, equityPct)), invested: amount }; ledger(sim).positions.push(pos); return pos; }
export function marketResult(sim: Sim, companyId: string, result: { score: number; metrics: Record<string, number> }): void { const c = company(sim, companyId); const netReturn = (result.metrics.returnPct ?? 0) / 100; const exposure = multiply(c.treasury, Math.min(0.25, 0.05 + (result.metrics.positionCount ?? 0) * 0.02)); const pnl = multiply(exposure, Math.max(-0.5, Math.min(0.5, netReturn))); const dividends = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), Math.max(0, result.metrics.dividends ?? 0) / 1000); c.treasury = money(c.treasury.currency, c.treasury.units + pnl.units + dividends.units < 0n ? 0n : c.treasury.units + pnl.units + dividends.units); if (result.metrics.controlStake) c.equityPct = Math.min(100, c.equityPct + 5); c.valuation = multiply(c.valuation, Math.max(0.5, 1 + Math.max(-0.3, Math.min(0.3, netReturn)) + (result.metrics.controlStake ? 0.08 : 0))); c.clout = Math.max(0, Math.min(100, c.clout + (result.score - 0.5) * 20)); }
export function ipo(sim: Sim, companyId: string, soldPct = 20): void { const c = company(sim, companyId); const pct = Math.max(1, Math.min(c.equityPct, soldPct)); c.public = true; c.equityPct -= pct; sim.state.player.money = add(sim.state.player.money, multiply(c.valuation, pct / 100)); }
export function company(sim: Sim, id: string): BusinessCompany { const c = ledger(sim).companies.find((x) => x.id === id); if (!c) throw new Error('Company not found.'); return c; }

/** Monthly operating cash flow, with distinct sector exposure and payroll pressure. */
export function tickBusinesses(sim: Sim): void {
  const weekly = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  const sectorYield: Record<BusinessCompany['sector'], number> = { hospitality: 0.85, retail: 0.75, franchise: 0.9, media: 0.5, tech: 0.55, logistics: 0.8, finance: 0.65, property: 0.7 };
  for (const c of ledger(sim).companies) {
    const cloutFactor = c.sector === 'media' || c.sector === 'tech' ? 1 + c.clout / 300 : 1;
    const regime = c.sector === 'logistics' || c.sector === 'finance' ? 1 - sim.state.policyModifiers.incomeTaxBp / 50000 : 1;
    const revenue = multiply(weekly, 4 * c.units * sectorYield[c.sector] * (c.marginBp / 2800) * (1 + c.marketingBp / 25000) * (0.85 + c.staffMorale / 400) * cloutFactor * Math.max(0.4, regime));
    const wageCost = multiply(c.weeklyWage, c.staff * 4);
    const interest = multiply(c.debt, 0.005);
    const flow = revenue.units - wageCost.units - interest.units;
    c.treasury = money(c.treasury.currency, c.treasury.units + flow < 0n ? 0n : c.treasury.units + flow);
    c.auditHeat = Math.max(0, Math.min(100, c.auditHeat + (c.sector === 'finance' && c.debt.units > c.valuation.units ? 2 : -0.5)));
    c.valuation = add(c.valuation, multiply(revenue, c.sector === 'tech' || c.sector === 'media' ? 2.5 : 1.1));
    if (c.auditHeat > 70) c.valuation = multiply(c.valuation, 0.98);
  }
}
