import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { startCampaign, bankrollCampaign, bribeOfficial, fundCoup, politicsContext } from './politics';
import { foundBusiness } from '../world/business';

const content = loadContentDir('content');
function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2000, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(40 * 365.25);
  game.state.player.money = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 1000);
  game.state.queue = [];
  return game;
}

// Syndicates and schemes themselves are covered in ventures.test.ts.
describe('money and leverage in politics', () => {
  it('lets wealth fund campaigns and makes failed bribes a real case', () => {
    const game = adult('political-money');
    const campaign = startCampaign(game.sim, { officeId: 'uk_councillor', groundGame: 60, media: 30 });
    const support = campaign.support;
    bankrollCampaign(game.sim, 20);
    expect(game.state.politics?.campaign?.support).toBeGreaterThan(support);
    game.state.politics!.campaign = undefined;
    game.state.politics!.office = { officeId: 'uk_defence', party: 'Labour', from: game.state.day, portfolio: 'defence' };
    const cashBeforeFunding = game.state.player.money.units;
    fundCoup(game.sim, 40);
    expect(game.state.politics?.forces?.loyalty).toBeGreaterThan(40);
    expect(game.state.player.money.units).toBeLessThan(cashBeforeFunding);
    vi.spyOn(game.sim.rng.political, 'chance').mockReturnValue(false);
    const result = bribeOfficial(game.sim, 'judge');
    expect(result.ok).toBe(false);
    expect(game.state.justiceLedger?.some((record) => record.crimeType.includes('political bribe') && record.status === 'investigating')).toBe(true);
  });

  it('counts company wealth, media clout and cartel reach as political leverage', () => {
    const game = adult('political-leverage-sources');
    const before = politicsContext(game.sim).weeks;
    const company = foundBusiness(game.sim, 'Local Broadcast', 'media', multiply(game.sim.economy.averageWeeklyEarnings('UK', game.state.day), 40));
    company.clout = 90;
    game.state.lifestyle = { items: [], stash: { buried: { currency: 'GBP', units: 0n }, crypto: { currency: 'GBP', units: 0n }, offshore: { currency: 'GBP', units: 0n } }, blackmail: 0, clout: 80, parties: [] };
    game.state.player.paths.crime.standing = 20;
    game.state.syndicate = { name: 'the Estuary Syndicate', founded: game.state.day, invested: { currency: 'GBP', units: 0n }, lieutenants: [{ npcId: 'n1', loyalty: 60, role: 'underboss' }, { npcId: 'n2', loyalty: 60, role: 'lieutenant' }, { npcId: 'n3', loyalty: 60, role: 'lieutenant' }], routes: { city: 50 }, turf: 40, customsHeat: 0, informants: 0, pipeline: 0 };
    const leverage = politicsContext(game.sim);
    expect(leverage.weeks).toBeGreaterThan(before);
    expect(leverage.media).toBe(80);
    expect(leverage.crimeStanding).toBeGreaterThan(20);
  });
});
