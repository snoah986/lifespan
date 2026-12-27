import { describe, expect, it } from 'vitest';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import { pounds } from '../engine/money';
import { loadContentDir } from '../content/loader';
import { createNpc } from '../engine/sim';
import { publicLife } from './fameLayer';
import { plantRumour, pressMonthly } from './pressLayer';
import { runPhoneShopAction } from './phoneSocialShop';
import { sideRng } from './fameLayer';

const content = loadContentDir('content');
function adult(seed: string) {
  const state = createLifeState(seed, { year: 2020 }, content);
  state.day = dayFromYmd(2020, 6, 1);
  state.player.birthDay = dayFromYmd(1990, 6, 1);
  state.player.money = pounds(20_000);
  state.fameLayer = { reach: { street: 50, city: 100, national: 100, international: 20 }, opinion: { general: 0, young: 0, older: 0, press: 0, industry: 0, street: 0, online: 0, fans: 0 }, love: 0, heat: 20, lastFedDay: state.day, overlayOn: true };
  return Game.start(state, content);
}

describe('planted press rumours', () => {
  it('records a paid, unsupported story through the shared action flow and applies a cooldown', () => {
    const game = adult('press-rumour-start');
    const target = createNpc(game.sim, sideRng(game.sim, 'target'), { birthDay: dayFromYmd(1980, 2, 1) });
    const before = game.state.player.money.units;
    const result = runPhoneShopAction(game.sim, 'plant_rumour', { target: target.id, angle: 'work' });
    expect(result.outcome).toMatchObject({ ok: true, outcome: 'planted' });
    expect(game.state.player.money.units).toBeLessThan(before);
    expect(game.state.publicLife?.rumourPlots?.[0]).toMatchObject({ targetNpcId: target.id, angle: 'work', status: 'pending' });
    expect(game.state.actions?.history.at(-1)?.kind).toBe('plant_rumour');
    expect(runPhoneShopAction(game.sim, 'plant_rumour', { target: target.id, angle: 'work' }).outcome).toMatchObject({ ok: false, outcome: 'cooldown' });
  });

  it('settles the plot from a seeded roll and labels the result as unsupported', () => {
    let game = adult('press-rumour-result-0');
    let attempts = 0;
    while (!sideRng(game.sim, 'planted-rumour:rumour_test').chance(0.7) && attempts < 100) {
      attempts++;
      game = adult(`press-rumour-result-${attempts}`);
    }
    expect(attempts).toBeLessThan(100);
    const target = createNpc(game.sim, sideRng(game.sim, 'target'), { birthDay: dayFromYmd(1980, 2, 1) });
    const life = publicLife(game.sim);
    life.rumourPlots = [{ id: 'rumour_test', targetNpcId: target.id, startedDay: game.state.day - 30, resolvesDay: game.state.day, angle: 'money', status: 'pending' }];
    pressMonthly(game.sim);
    expect(life.rumourPlots[0]?.status).toMatch(/published|traced/);
    const story = life.stories.find((item) => item.about === 'rumour:rumour_test');
    expect(story?.detail).toContain('unsupported story');
    expect(story?.detail).not.toMatch(/was true|was real/);
  });

  it('does not allow planting a rumour about a child or a stranger without public reach', () => {
    const game = adult('press-rumour-gates');
    const child = createNpc(game.sim, sideRng(game.sim, 'child'), { birthDay: dayFromYmd(2013, 2, 1) });
    expect(plantRumour(game.sim, child.id, 'private_life').outcome).toBe('no_target');
    game.state.fameLayer!.reach.city = 0;
    game.state.fameLayer!.reach.national = 0;
    const adultNpc = createNpc(game.sim, sideRng(game.sim, 'adult'), { birthDay: dayFromYmd(1980, 2, 1) });
    expect(plantRumour(game.sim, adultNpc.id, 'money').outcome).toBe('unknown');
  });
});
