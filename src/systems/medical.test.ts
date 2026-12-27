import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { beginShift, monthlyWork, startJob } from './career';
import { joinFootball, tickFootball } from './football';
import { activeMedicalEpisodes, disablingInjuryDays, recordInjury, seekInjuryCare, tickMedical } from './medical';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2005, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - 30 * 365;
  game.state.player.money = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 100);
  game.state.queue = [];
  return game;
}

describe('shared medical episodes', () => {
  it('records a severe injury as an admission and keeps it through save/load', () => {
    const game = adult('medical-admission');
    const episode = recordInjury(game.sim, game.state.player.id, 'A serious fall', 3, 90, 'case_1');
    expect(episode.status).toBe('admitted');
    expect(episode.sourceCaseId).toBe('case_1');
    expect(game.state.inbox.some((message) => message.subject === 'A stay in hospital')).toBe(true);

    const loaded = Game.load(game.save(), content);
    expect(activeMedicalEpisodes(loaded.sim)[0]).toMatchObject({ id: episode.id, status: 'admitted', sourceCaseId: 'case_1' });
    loaded.state.day = episode.dischargeDay!;
    tickMedical(loaded.sim);
    expect(activeMedicalEpisodes(loaded.sim)[0]?.status).toBe('recovering');
  });

  it('blocks serious injuries from work and lets local or private treatment shorten recovery', () => {
    const game = adult('medical-care-choice');
    const episode = recordInjury(game.sim, game.state.player.id, 'A broken wrist', 2, 80);
    const injury = game.state.vice!.injuries[0]!;
    expect(disablingInjuryDays(game.sim)).toBe(80);

    const result = seekInjuryCare(game.sim, injury.id, 'private');
    expect(result.ok).toBe(true);
    expect(episode.care).toBe('private');
    expect(injury.untilDay - game.state.day).toBeLessThan(80);
    expect(disablingInjuryDays(game.sim)).toBeGreaterThan(0);
  });

  it('keeps a serious injury out of work shifts and football fixtures until recovery', () => {
    const game = adult('medical-work-sport');
    game.state.player.birthDay = game.state.day - 20 * 365;
    const careerId = 'shop_assistant';
    startJob(game.sim, careerId);
    joinFootball(game.sim);
    const beforeApps = game.state.player.football?.apps ?? 0;
    const episode = recordInjury(game.sim, game.state.player.id, 'A sprained ankle', 2, 60);

    expect(beginShift(game.sim)).toBeUndefined();
    const performance = game.state.player.job!.performance;
    monthlyWork(game.sim);
    expect(game.state.player.job!.performance).toBe(performance);
    tickFootball(game.sim, 30);
    expect(game.state.player.football?.apps).toBe(beforeApps);
    expect(game.state.player.football?.outDays).toBeGreaterThan(0);

    game.state.day = episode.untilDay;
    tickMedical(game.sim);
    expect(disablingInjuryDays(game.sim)).toBe(0);
  });

  it('keeps victim care on the same case record and resolves after recovery', () => {
    const game = adult('medical-victim');
    const npc = Object.values(game.state.npcs).find((person) => person.deathDay === undefined)!;
    const episode = recordInjury(game.sim, npc.id, 'Hurt in an assault', 2, 60, 'case_victim');
    expect(episode.personId).toBe(npc.id);
    expect(activeMedicalEpisodes(game.sim, npc.id)).toHaveLength(1);
    game.state.day = episode.untilDay;
    tickMedical(game.sim);
    expect(episode.status).toBe('resolved');
  });
});
