import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { runPathAction, spyMissionAccess, tickPaths } from './paths';

const content = loadContentDir('content');

function adult(seed: string, year = 2000) {
  const game = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(25 * 365.25);
  game.state.player.education = { ...game.state.player.education, stage: 'finished', level: 3 };
  game.state.queue = [];
  return game;
}

describe('historical service and field work', () => {
  it('puts an ordinary recruit through twelve weeks before the first posting', () => {
    const game = adult('ordinary-basic-training');
    const start = game.state.day;
    expect(runPathAction(game.sim, 'military_enlist')).toHaveLength(1);
    expect(game.state.player.paths.military.busyUntil).toBe(start + 84);
    expect(game.state.player.paths.military.busy).toBe('training');
    game.state.day = start + 84;
    const cards = tickPaths(game.sim);
    expect(cards.some((card) => card.title === 'First posting')).toBe(true);
    expect(game.state.player.paths.military.busy).toBeUndefined();
  });

  it('refuses missions to civilians and saves a serving officer’s method and outcome', () => {
    const game = adult('intel-mission-record', 2005);
    expect(spyMissionAccess(game.sim)).toEqual({ allowed: false, reason: 'Only serving intelligence staff can take a mission briefing.' });
    const intel = game.state.player.paths.intelligence;
    intel.active = true;
    intel.joinedDay = game.state.day;
    expect(spyMissionAccess(game.sim).allowed).toBe(true);
    expect(runPathAction(game.sim, 'intel_assignment')).toHaveLength(1);
    const mission = intel.missionLog?.at(-1);
    expect(mission?.method).toBeTruthy();
    expect(mission?.result).toBe('open');
    game.state.day = game.state.day + 91;
    tickPaths(game.sim);
    expect(mission?.result).not.toBe('open');
    expect(mission?.completedDay).toBe(game.state.day);
  });
});
