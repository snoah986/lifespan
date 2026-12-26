import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { resolveAction } from '../engine/actions';
import { standingAge } from './politics';
import { resolvePathChoice, runPathAction, spyMissionAccess, tickPaths } from './paths';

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

  it('sends a spy to a place, and tells them how a war starts and never how it ends', () => {
    for (const year of [1952, 1975, 2005]) for (let k = 0; k < 8; k++) {
      const game = adult(`spy-place-${year}-${k}`, year);
      Object.assign(game.state.player.paths.intelligence, { active: true, joinedDay: game.state.day });
      const [card] = runPathAction(game.sim, 'intel_assignment');
      expect(game.state.player.paths.intelligence.theatre).not.toMatch(/briefing|office|defector|reports|watch/i);
      expect(card!.body).not.toMatch(/Method:|Briefing:/);
      if (year > 1955) expect(card!.body).not.toContain('divided Vienna');
    }
    const game = adult('vietnam-start', 1965);
    game.state.country = 'US';
    game.state.politics = undefined;
    resolveAction(game.sim, { system: 'war', kind: 'historical_war_start', actor: { type: 'system', name: 'history' }, origin: 'monthly_tick', inputs: { anchorId: 'vietnam_war_1955' }, stream: 'political' });
    const line = game.state.log.find((l) => l.title === 'Historical war: Vietnam War')!;
    expect(line.text).not.toMatch(/Saigon|1975/);
    expect(line.text).toContain('already being fought');
  });

  it('counts basic training as part of a conscript’s time, not extra', () => {
    const game = adult('term', 1998);
    game.state.country = 'DE';
    resolvePathChoice(game.sim, { eventId: 'path_wehrdienst' } as never, 'report');
    const m = game.state.player.paths.military;
    if (m.active) expect(m.serviceUntil! - game.state.day).toBeLessThan(310);
  });

  it('keeps the real ages for standing: 21 for Parliament until 2006, and the Constitution’s own', () => {
    expect(standingAge('uk_mp', 'UK', 1990, 18)).toBe(21);
    expect(standingAge('uk_mp', 'UK', 2010, 18)).toBe(18);
    expect(standingAge('us_president', 'US', 2000, 18)).toBe(35);
  });
});
