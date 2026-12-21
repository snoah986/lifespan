import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { money, sub } from './money';
import { purchasePlan, takeMortgage, tickHousing } from '../systems/housing';
import { baseSnitchRisk } from '../systems/npcMemory';

const content = loadContentDir('content');

describe('legacy save migration across authored systems', () => {
  it('fills newer Fame, Business/Portfolio, Justice, and Politics fields without losing existing progress', () => {
    const game = Game.start(createLifeState('legacy-cross-system-save', { year: 2000 }, content), content);
    game.state.player.paths.fame = { active: true, rank: 2, peakRank: 2, standing: 48, heat: 12, operations: 3, successes: 2, setbacks: 1 };
    game.state.business = {
      companies: [{
        id: 'legacy_company', name: 'Legacy Records', sector: 'media', city: 'london', founded: game.state.day,
        treasury: money('GBP', 500_000n), debt: money('GBP', 0n), units: 1, staff: 4, weeklyWage: money('GBP', 800n),
        valuation: money('GBP', 1_000_000n), public: true, equityPct: 70, auditHeat: 0, clout: 4, marginBp: 1200,
        marketingBp: 0, staffMorale: 60, reputation: 60, status: 'operating', playerManaged: true, executives: [],
      } as never],
      positions: [{ id: 'legacy_position', companyId: 'legacy_company', kind: 'public_stock', equityPct: 5, invested: money('GBP', 10_000n) } as never],
    };
    delete (game.state as Partial<typeof game.state>).politics;
    delete (game.state as Partial<typeof game.state>).justiceLedger;

    const loaded = Game.load(game.save(), content).state;

    expect(loaded.player.paths.fame).toMatchObject({ active: true, rank: 2, standing: 48, fanbase: 0, clout: 0 });
    expect(loaded.business?.companies[0]).toMatchObject({ ticker: 'LEGA', publicFloatPct: 20, dividendYield: 0.02 });
    expect(loaded.business?.positions[0]).toMatchObject({ assetId: 'legacy_company', shares: 1, currentValue: money('GBP', 10_000n) });
    expect(loaded.justiceLedger).toEqual([]);
    expect(loaded.politics).toEqual({ bills: [] });
  });

  it('resets inflated stored snitch risk from old saves to the base value', () => {
    const game = Game.start(createLifeState('legacy-snitch-save', { year: 2000 }, content), content);
    const npc = Object.values(game.state.npcs).find((n) => n.relation) ?? Object.values(game.state.npcs)[0]!;
    const expected = baseSnitchRisk(game.sim, npc);
    npc.snitchRisk = 95;
    const raw = JSON.parse(game.save());
    delete raw.snitchRiskMigrated;
    const loaded = Game.load(JSON.stringify(raw), content).state;
    expect(loaded.npcs[npc.id]!.snitchRisk).toBe(expected);
    // A save written by the current version keeps its own stored risk.
    npc.snitchRisk = 70;
    const current = Game.load(game.save(), content).state;
    expect(current.npcs[npc.id]!.snitchRisk).toBe(70);
  });

  it('gives a mortgage from before the housing update a term, a rate and a clean history', () => {
    const game = Game.start(createLifeState('legacy-housing-save', { year: 1990 }, content), content);
    const s = game.state;
    s.player.birthDay = s.day - Math.round(30 * 365.25);
    s.player.education = { ...s.player.education, stage: 'finished' };
    s.player.job = { careerId: 'office_clerk', level: 0, startDay: s.day, levelSince: s.day, performance: 0.5, mastery: 0, intensity: 'standard', monthsPoor: 0 };
    s.player.money = money('GBP', 5_000_000_000n);
    const plan = purchasePlan(game.sim, { termYears: 25 });
    expect(takeMortgage(game.sim, { termYears: 25, rateType: 'variable', depositCash: sub(plan.price, plan.maxLoan) }).ok).toBe(true);
    expect(s.player.assets!.housing.loan).toBeDefined();

    // What a save written before the housing lifecycle looks like: no loan record, no history, no tenancy.
    const old = s.player.assets!.housing as Partial<NonNullable<typeof s.player.assets>['housing']>;
    delete old.loan;
    delete old.history;
    delete old.lastMonth;

    const loaded = Game.load(game.save(), content).state;
    const housing = loaded.player.assets!.housing;
    expect(housing.tenure).toBe('mortgaged');
    expect(housing.loan).toMatchObject({ termMonths: 300, monthsPaid: 0, arrearsMonths: 0 });
    expect(housing.loan!.rateBp).toBeGreaterThan(0);
    expect(housing.history).toEqual({ repossessions: 0, evictions: 0, moves: 0 });
    // The next monthly tick works from the rebuilt record instead of throwing.
    loaded.day += 31;
    expect(() => tickHousing(Game.load(game.save(), content).sim, 31 / 7)).not.toThrow();
  });
});
