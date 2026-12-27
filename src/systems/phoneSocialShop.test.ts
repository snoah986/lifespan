import { describe, expect, it } from 'vitest';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import { pounds } from '../engine/money';
import { loadContentDir } from '../content/loader';
import { goodsMonthly } from './goods';
import { resolvePath } from '../engine/sim';
import { availablePlatforms, availableShopItems, phoneState, pendingComments, runPhoneShopAction, socialAccount, shopState } from './phoneSocialShop';

const content = loadContentDir('content');
function adult(year: number) {
  const state = createLifeState(`phone-shop-${year}`, { year: 2020 }, content);
  state.day = dayFromYmd(year, 6, 1);
  state.player.birthDay = dayFromYmd(year - 20, 6, 1);
  state.player.money = pounds(5000);
  return Game.start(state, content);
}

describe('the phone everybody has', () => {
  const months = (game: Game, n: number) => { for (let i = 0; i < n; i++) { goodsMonthly(game.sim); game.state.day += 30; } };
  it('is in every adult pocket once a cheap one with apps is on sale, for nothing', () => {
    const game = adult(2016);
    const before = game.state.player.money.units;
    months(game, 1);
    expect(phoneState(game.sim)).toMatchObject({ deviceId: 'budget_smartphone', everyday: true });
    expect(game.state.player.money.units).toBe(before);
    expect(resolvePath(game.sim, {}, 'player.phone.smart')).toBe(true);
  });
  it('is not there before its time, for a child, or in a cell', () => {
    const old = adult(2005); months(old, 1);
    expect(phoneState(old.sim)).toBeUndefined();
    const child = adult(2016); child.state.player.birthDay = dayFromYmd(2002, 6, 1); months(child, 1);
    expect(phoneState(child.sim)).toBeUndefined();
    const inside = adult(2016); inside.state.player.paths.crime.busy = 'prison'; months(inside, 1);
    expect(phoneState(inside.sim)).toBeUndefined();
  });
  it('leaves a bought phone alone, and comes back a while after one is lost', () => {
    const game = adult(2016);
    runPhoneShopAction(game.sim, 'buy_phone', { model: 'smartphone' });
    months(game, 1);
    expect(phoneState(game.sim)).toMatchObject({ deviceId: 'smartphone' });
    game.state.phone!.condition = 0.1;
    goodsMonthly(game.sim);
    expect(phoneState(game.sim)).toBeUndefined();
    game.state.day += 30; goodsMonthly(game.sim);
    expect(phoneState(game.sim)).toBeUndefined();
    game.state.day += 40; goodsMonthly(game.sim);
    expect(phoneState(game.sim)?.everyday).toBe(true);
  });
});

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
