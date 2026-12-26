import { describe, expect, it } from 'vitest';
import { CAREERS } from '../data/careers';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { loadContentDir } from '../content/loader';
import { startJob } from './career';
import { careersWithRoutineChoices, jobRoutineBlocker, jobRoutineChoices, resolveJobRoutine } from './jobRoutine';

const content = loadContentDir('content');

function employed(seed = 'routine-job'): Game {
  const game = Game.start(createLifeState(seed, { year: 2025 }, content), content);
  game.state.player.birthDay = game.state.day - 25 * 365;
  game.state.queue = [];
  startJob(game.sim, 'factory_worker', 0);
  return game;
}

describe('job-specific routine choices', () => {
  it('gives every ordinary career five distinct, job-specific choices', () => {
    expect(careersWithRoutineChoices()).toEqual([]);
    const game = employed();
    for (const career of CAREERS) {
      startJob(game.sim, career.id, 0);
      const choices = jobRoutineChoices(game.sim);
      expect(choices, career.id).toHaveLength(5);
      expect(new Set(choices.map((choice) => choice.label)).size, career.id).toBe(5);
      expect(choices.every((choice) => choice.label.length > 10 && choice.hint.length > 10), career.id).toBe(true);
    }
  });

  it('routes the choice through the action record and Inbox, then locks further work choices for the month', () => {
    const game = employed('routine-action-flow');
    const before = game.state.player.job!.performance;
    const result = resolveJobRoutine(game.sim, 'focus');
    expect(result).toContain('line');
    expect(game.state.player.job!.performance).toBeGreaterThan(before);
    expect(game.state.actions?.history.at(-1)?.kind).toBe('job_routine');
    expect(game.state.actions?.inbox.at(-1)?.title).toBe('At work');
    expect(jobRoutineBlocker(game.sim)).toContain('one work choice');
    expect(resolveJobRoutine(game.sim, 'learn')).toContain('one work choice');
  });

  it('pays for extra work and shows its time and health cost', () => {
    const game = employed('routine-extra-shift');
    const beforeMoney = game.state.player.money.units;
    const beforeStress = game.state.player.stress;
    const beforeHealth = game.state.player.health;
    const text = resolveJobRoutine(game.sim, 'extra');
    expect(text).toContain('earn a little extra');
    expect(game.state.player.money.units).toBeGreaterThan(beforeMoney);
    expect(game.state.player.stress).toBeGreaterThan(beforeStress);
    expect(game.state.player.health).toBeLessThan(beforeHealth);
  });

  it('uses different plain task names for different jobs', () => {
    const game = employed('routine-role-copy');
    startJob(game.sim, 'nurse', 0);
    const nurse = jobRoutineChoices(game.sim)[0]!.label;
    startJob(game.sim, 'courier', 0);
    const courier = jobRoutineChoices(game.sim)[0]!.label;
    expect(nurse).toBe('Take the busy bay');
    expect(courier).toBe('Finish the hard-to-reach drops');
  });
});
