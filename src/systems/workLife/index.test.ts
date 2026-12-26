import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { startJob, monthlyWork } from '../career';
import { doOrdinary } from '../ordinary';
import { NOTICE_DAYS, noticeView, workHistory, workLifecycleAction } from './index';

const content = loadContentDir('content');

function employed(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  game.state.day = game.state.player.birthDay + Math.round(30 * 365.25);
  game.state.player.education = { ...game.state.player.education, stage: 'finished', level: 2 };
  startJob(game.sim, 'shop_assistant');
  game.state.queue = [];
  return game;
}

describe('ordinary work in the shared action flow', () => {
  it('routes a union choice into the action record and keeps the existing strike system', () => {
    const game = employed('work-union');
    const result = doOrdinary(game.sim, 'work:join:');
    expect(result).toMatch(/sign in a canteen/i);
    expect(game.state.ordinary?.work.union).toBe(true);
    expect(game.state.actions?.history.at(-1)).toMatchObject({ system: 'life', kind: 'ordinary_choice', origin: 'player_choice', ok: true });
    expect(game.state.actions?.inbox.at(-1)?.title).toBe('Life choice');
  });

  it('logs the monthly work resolution without changing the routine month contract', () => {
    const game = employed('monthly-work-flow');
    const before = game.state.player.job!.mastery;
    monthlyWork(game.sim);
    expect(game.state.player.job!.mastery).toBeGreaterThan(before);
    expect(game.state.actions?.history.at(-1)).toMatchObject({ system: 'life', kind: 'monthly_work', origin: 'monthly_tick', ok: true });
  });
});

describe('notice and references', () => {
  it('keeps pay and work through notice, then closes the job on the monthly boundary', () => {
    const game = employed('notice');
    expect(workHistory(game.sim)).toHaveLength(1);
    expect(workLifecycleAction(game.sim, 'give_notice')).toMatch(/four weeks/i);
    expect(noticeView(game.sim)?.remainingDays).toBe(NOTICE_DAYS);
    expect(game.state.player.job).toBeDefined();
    game.state.day += NOTICE_DAYS;
    expect(monthlyWork(game.sim)).toEqual([]);
    expect(game.state.player.job).toBeUndefined();
    expect(workHistory(game.sim)[0]).toMatchObject({ exitReason: 'resigned' });
    expect(game.state.inbox.some((item) => item.subject === 'Final pay')).toBe(true);
  });

  it('stores a reference from the former supervisor and prevents duplicate requests', () => {
    const game = employed('reference');
    const first = workHistory(game.sim)[0]!;
    game.state.player.job!.performance = 0.9;
    game.state.player.job = undefined;
    first.endedDay = game.state.day;
    first.lastPerformance = 0.9;
    const text = workLifecycleAction(game.sim, 'request_reference', first.startedDay);
    expect(text).toMatch(/reference/i);
    expect(first.reference?.grade).toBe('strong');
    expect(workLifecycleAction(game.sim, 'request_reference', first.startedDay)).toMatch(/already on file/i);
  });
});

describe('old work saves', () => {
  it('does not require the optional employment record', () => {
    const game = employed('old-work-save');
    delete game.state.workLife;
    expect(workHistory(game.sim)).toEqual([]);
    expect(game.state.player.job).toBeDefined();
  });
});
