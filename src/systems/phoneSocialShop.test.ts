import { describe, expect, it } from 'vitest';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import { pounds } from '../engine/money';
import { loadContentDir } from '../content/loader';
import { availablePlatforms, availableShopItems, phoneState, pendingComments, runPhoneShopAction, socialAccount, shopState } from './phoneSocialShop';

const content = loadContentDir('content');
function adult(year: number) {
  const state = createLifeState(`phone-shop-${year}`, { year: 2020 }, content);
  state.day = dayFromYmd(year, 6, 1);
  state.player.birthDay = dayFromYmd(year - 20, 6, 1);
  state.player.money = pounds(5000);
  return Game.start(state, content);
}

describe('phone, social and shop', () => {
  it('offers only devices and social platforms that exist in the life era', () => {
    const old = adult(1990);
    const now = adult(2020);
    expect(availablePlatforms(old.sim).map((p) => p.id)).toContain('message_board');
    expect(availablePlatforms(old.sim).map((p) => p.id)).not.toContain('loop');
    expect(availablePlatforms(now.sim).map((p) => p.id)).toContain('loop');
    expect(availableShopItems(old.sim).map((i) => i.id)).not.toContain('tablet');
  });

  it('routes phone purchase, account setup and posts through saved actions', () => {
    const game = adult(2020);
    expect(runPhoneShopAction(game.sim, 'buy_phone', { model: 'smartphone' }).outcome?.ok).toBe(true);
    expect(phoneState(game.sim)?.deviceId).toBe('smartphone');
    expect(runPhoneShopAction(game.sim, 'join_social', { platform: 'loop' }).outcome?.ok).toBe(true);
    expect(socialAccount(game.sim)?.platformId).toBe('loop');
    expect(runPhoneShopAction(game.sim, 'post_social', { tone: 'kind' }).outcome?.ok).toBe(true);
    expect(socialAccount(game.sim)?.posts).toHaveLength(1);
    expect(pendingComments(socialAccount(game.sim)!)).toHaveLength(1);
    expect(runPhoneShopAction(game.sim, 'reply_social', { style: 'friendly' }).outcome?.ok).toBe(true);
    expect(pendingComments(socialAccount(game.sim)!)).toHaveLength(0);
    expect(game.state.actions?.history.map((record) => record.kind)).toEqual(['buy_phone', 'join_social', 'post_social', 'reply_social']);
    expect(game.state.actions?.inbox.length).toBe(4);
    expect(Game.load(game.save(), content).state.social?.accounts[0]?.posts).toHaveLength(1);
  });

  it('charges for shop items and applies their game effect once', () => {
    const game = adult(2020);
    const before = game.state.player.happiness;
    const cash = game.state.player.money.units;
    expect(runPhoneShopAction(game.sim, 'buy_item', { item: 'game_console' }).outcome?.ok).toBe(true);
    expect(shopState(game.sim).owned).toContain('game_console');
    expect(game.state.player.happiness).toBe(before + 2);
    expect(game.state.player.money.units).toBeLessThan(cash);
    expect(runPhoneShopAction(game.sim, 'buy_item', { item: 'game_console' }).outcome?.ok).toBe(false);
  });
});
