import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { MARKET_SKINS, assetById, resolveMarketSkin } from './skins';
import { sampleInput } from './testFixtures';

function skin(id: string, jobId = 'trader'): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1980s' } });
}

describe('market terminal skins', () => {
  it('provides three distinct asset books with complete data', () => {
    expect(Object.keys(MARKET_SKINS)).toEqual(['equities', 'venture_equity', 'memecoin']);
    expect(new Set(Object.values(MARKET_SKINS).map((skin) => skin.id)).size).toBe(3);
    expect(new Set(Object.values(MARKET_SKINS).map((skin) => skin.venue)).size).toBe(3);
    expect(new Set(Object.values(MARKET_SKINS).map((skin) => skin.palette.accent)).size).toBe(3);

    for (const skin of Object.values(MARKET_SKINS)) {
      expect(skin.assets.length).toBeGreaterThanOrEqual(3);
      expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
      expect(skin.startingCash).toBeGreaterThan(0);
      expect(skin.news.length).toBeGreaterThan(2);
      for (const asset of skin.assets) {
        expect(asset.basePrice).toBeGreaterThan(0);
        expect(asset.spreadBps).toBeGreaterThan(0);
        expect(asset.feeBps).toBeGreaterThan(0);
        expect(asset.liquidity).toBeGreaterThan(0);
        expect(asset.volatility).toBeGreaterThan(0);
        expect(asset.quality).toBeGreaterThanOrEqual(0);
        expect(asset.quality).toBeLessThanOrEqual(1);
        expect(assetById(skin, asset.id)).toBe(asset);
      }
    }
  });

  it('keeps equities income-producing and venture stakes short-free', () => {
    const equities = MARKET_SKINS.equities;
    expect(equities.canShort).toBe(true);
    expect(equities.assets.some((asset) => asset.dividendYield > 0)).toBe(true);
    expect(MARKET_SKINS.venture_equity.canShort).toBe(false);
    expect(MARKET_SKINS.venture_equity.assets.every((asset) => asset.canShort === false)).toBe(true);
    expect(MARKET_SKINS.venture_equity.assets.every((asset) => asset.venture !== undefined)).toBe(true);
    expect(MARKET_SKINS.venture_equity.assets.every((asset) => (asset.venture?.revenue ?? 0) > 0)).toBe(true);
    expect(MARKET_SKINS.venture_equity.assets.every((asset) => (asset.venture?.debt ?? 0) > 0)).toBe(true);
    expect(MARKET_SKINS.memecoin.assets.every((asset) => asset.volatility > 0.1)).toBe(true);
    expect(MARKET_SKINS.memecoin.assets.every((asset) => asset.memecoin !== undefined)).toBe(true);
    expect(MARKET_SKINS.memecoin.assets.every((asset) => (asset.memecoin?.poolLiquidity ?? 0) > 0)).toBe(true);
  });

  it('resolves skin ids and job ids to the right book', () => {
    expect(resolveMarketSkin(skin('equities_desk_1980s', 'equity_trader')).id).toBe('equities');
    expect(resolveMarketSkin(skin('index_fund_2000s', 'fund_manager')).id).toBe('equities');
    expect(resolveMarketSkin(skin('venture_deal_2010s', 'private_equity_scout')).id).toBe('venture_equity');
    expect(resolveMarketSkin(skin('soho_hospitality_1960s', 'owner')).id).toBe('venture_equity');
    expect(resolveMarketSkin(skin('memecoin_desk_2020s', 'degen_trader')).id).toBe('memecoin');
    expect(resolveMarketSkin(skin('crypto_token_2020s', 'speculator')).id).toBe('memecoin');
    expect(resolveMarketSkin(skin('unknown_skin', 'unknown_job')).id).toBe('equities');
  });
});
