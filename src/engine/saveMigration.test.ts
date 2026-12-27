import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { money } from './money';
import { tickMedical } from '../systems/medical';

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
    delete (game.state as Partial<typeof game.state>).medical;
    game.state.vice = { addiction: 0, paranoia: 0, injuries: [{ id: 'old-injury', label: 'A bad ankle', untilDay: game.state.day + 40, severity: 2 }], failedTests: 0, rehabLeaks: 0 };

    const loadedGame = Game.load(game.save(), content);
    tickMedical(loadedGame.sim);
    const loaded = loadedGame.state;

    expect(loaded.player.paths.fame).toMatchObject({ active: true, rank: 2, standing: 48, fanbase: 0, clout: 0 });
    expect(loaded.business?.companies[0]).toMatchObject({ ticker: 'LEGA', publicFloatPct: 20, dividendYield: 0.02 });
    expect(loaded.business?.positions[0]).toMatchObject({ assetId: 'legacy_company', shares: 1, currentValue: money('GBP', 10_000n) });
    expect(loaded.justiceLedger).toEqual([]);
    expect(loaded.medical?.episodes).toMatchObject([{ id: expect.any(String), personId: loaded.player.id, label: 'A bad ankle', status: 'recovering' }]);
    expect(loaded.politics).toEqual({ bills: [] });
  });
});
