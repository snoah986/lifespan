import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { money } from '../engine/money';
import { buyPosition, foundBusiness, ipo, marketResult, scaleBusiness, sweepDividend } from './business';
import { recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { draftBill, planCampaign, whipBill } from '../paths/politics';

const content = loadContentDir('content');
function fresh(seed: string) { const game = Game.start(createLifeState(seed, { year: 1980 }, content), content); game.state.player.money = money(game.state.player.money.currency, 100_000_000n); return game; }

describe('business, campaigns, and justice ledger', () => {
  it('keeps company capital, expansion, dividends, IPO, and portfolio positions in the save ledger', () => {
    const g = fresh('business-ledger'); const capital = money('GBP', 48_000_000n);
    const c = foundBusiness(g.sim, 'Corner Shop', 'retail', capital);
    expect(c.valuation.units).toBeGreaterThan(capital.units);
    scaleBusiness(g.sim, c.id, 1);
    sweepDividend(g.sim, c.id, money('GBP', 100n));
    ipo(g.sim, c.id, 10);
    buyPosition(g.sim, c.id, 'public_stock', money('GBP', 100n), 2);
    const beforeMarket = c.treasury.units;
    marketResult(g.sim, c.id, { score: 0.8, metrics: { returnPct: 10, positionCount: 2, controlStake: 0 } });
    const loaded = Game.load(g.save(), content).state;
    expect(loaded.business?.companies[0]?.public).toBe(true);
    expect(loaded.business?.positions).toHaveLength(1);
    expect(loaded.business?.companies[0]?.treasury.units).toBeGreaterThan(beforeMarket);
  });

  it('records cases and persists investigation, charge, and verdict details', () => {
    const g = fresh('case-ledger'); const c = recordCrimeCase(g.sim, { crimeType: 'burglary', stolenAmount: 500n, perpetratorIds: [g.state.player.id], forensicClues: ['shoe print'] });
    expect(c.city).toBe('london'); expect(c.status).toBe('unsolved');
    setCaseStatus(g.sim, c.caseId, 'investigating'); setCaseStatus(g.sim, c.caseId, 'charged');
    setCaseStatus(g.sim, c.caseId, 'convicted', { sentenceYears: 2, recordIds: [`record_${c.caseId}`] });
    const loaded = Game.load(g.save(), content).state.justiceLedger?.[0];
    expect(loaded?.status).toBe('convicted'); expect(loaded?.recordIds).toEqual([`record_${c.caseId}`]);
  });

  it('stores a campaign plan and resolves a negotiated bill into policy modifiers and a headline', () => {
    const g = fresh('politics-ledger');
    planCampaign(g.sim, { office: 'Mayor', district: 'Manhattan', planks: ['housing'], funding: 'grassroots', groundGame: 80, media: 20 });
    const id = draftBill(g.sim, { title: 'Housing access', clauses: ['housing'], lobby: ['tenants'], discipline: 100 });
    const before = g.state.policyModifiers.housingAccessBp; whipBill(g.sim, id);
    const bill = g.state.politics?.bills[0];
    expect(g.state.politics?.campaign?.district).toBe('Manhattan');
    expect(['passed', 'failed']).toContain(bill?.status);
    if (bill?.status === 'passed') { expect(g.state.policyModifiers.housingAccessBp).toBeGreaterThan(before); expect(g.state.headlines?.some(h => h.title.includes('Housing access'))).toBe(true); }
  });
});
