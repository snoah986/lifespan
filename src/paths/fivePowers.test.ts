import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { deserialiseState, serialiseState } from '../engine/state';
import { startCampaign, bankrollCampaign, bribeOfficial, fundCoup, politicsContext } from './politics';
import { adjustFraudSplit, recruitFraudPartner, startFraud, tickFraud } from './fraud';
import { hireLieutenant, secureSupplyRoute, startSyndicate, tickSyndicate } from './syndicate';
import { foundBusiness } from '../world/business';

const content = loadContentDir('content');
function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2000, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(40 * 365.25);
  game.state.player.money = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 1000);
  game.state.queue = [];
  return game;
}

describe('syndicate and partnered fraud systems', () => {
  it('uses bankroll to scale lieutenants and routes, then creates monthly dirty proceeds', () => {
    const game = adult('syndicate-ledger');
    const c = game.state.player.paths.crime;
    c.active = true; c.rank = 2; c.standing = 65;
    const before = game.state.player.money.units;
    startSyndicate(game.sim, 80);
    hireLieutenant(game.sim, 'finance');
    secureSupplyRoute(game.sim);
    tickSyndicate(game.sim);
    expect(game.state.syndicate?.bankroll.units).toBeGreaterThan(0n);
    expect(game.state.syndicate?.lieutenants).toHaveLength(1);
    expect(game.state.syndicate?.routes).toBe(1);
    expect(c.stash?.units).toBeGreaterThan(0n);
    expect(game.state.player.money.units).toBeLessThan(before);
  });

  it('ties a recruited scheme partner to an investigating case when they turn', () => {
    const game = adult('fraud-partner-case');
    const partner = recruitFraudPartner(game.sim);
    startFraud(game.sim, 'shell_invoices', [partner.id]);
    game.state.npcs[partner.id]!.relationship = 0;
    vi.spyOn(game.sim.rng.legal, 'chance').mockReturnValue(true);
    tickFraud(game.sim);
    expect(game.state.fraud?.caseId).toBeDefined();
    expect(game.state.justiceLedger?.some((record) => record.status === 'investigating' && record.crimeType.includes('fraud partner leak'))).toBe(true);
  });

  it('round-trips syndicate bankroll and fraud partner/case state through saves', () => {
    const game = adult('power-save-roundtrip');
    const crime = game.state.player.paths.crime;
    crime.active = true; crime.rank = 2; crime.standing = 65;
    startSyndicate(game.sim, 80);
    const insider = recruitFraudPartner(game.sim);
    startFraud(game.sim, 'crypto_fund', [insider.id]);
    adjustFraudSplit(game.sim, 0, 50);
    expect(game.state.fraud?.partnerCuts[0]).toBe(50);
    game.state.fraud!.caseId = 'case_save_test';
    const restored = deserialiseState(serialiseState(game.state));
    expect(restored.syndicate?.bankroll.units).toBe(game.state.syndicate?.bankroll.units);
    expect(restored.fraud?.partnerIds).toEqual([insider.id]);
    expect(restored.fraud?.caseId).toBe('case_save_test');
  });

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
    game.state.syndicate = { active: true, bankroll: { currency: 'GBP', units: 0n }, tier: 3, lieutenants: [], routes: 0, turf: 40, heat: 0, informants: 0, fronts: [] };
    const leverage = politicsContext(game.sim);
    expect(leverage.weeks).toBeGreaterThan(before);
    expect(leverage.media).toBe(80);
    expect(leverage.crimeStanding).toBeGreaterThan(20);
  });
});
