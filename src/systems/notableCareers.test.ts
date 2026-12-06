import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { runPathAction } from '../paths/paths';
import { NOTABLE_CAREERS, approachOdds, careerProgress, prepareNotableCareer, resolveNotableEntry, trainNotableCareer, trainingCeiling } from './notableCareers';

const content = loadContentDir('content');
function fresh(seed: string) {
  return Game.start(createLifeState(seed, { year: 2026, city: 'london' }, content), content);
}

describe('notable career scenes and preparation', () => {
  it('has a distinct entry room and three approaches for all nine notable careers', () => {
    expect(NOTABLE_CAREERS).toHaveLength(9);
    for (const career of NOTABLE_CAREERS) {
      expect(career.scene.length).toBeGreaterThan(8);
      expect(career.approaches).toHaveLength(3);
      expect(new Set(career.approaches.map((entry) => entry.edge)).size).toBeGreaterThan(1);
    }
  });

  it('makes training less effective as readiness rises and load builds', () => {
    const game = fresh('career-training');
    game.state.player.attributes.fitness = 19;
    const first = trainNotableCareer(game.sim, 'football');
    expect(first.ok).toBe(true);
    game.state.day += 7;
    const second = trainNotableCareer(game.sim, 'football');
    expect(second.ok).toBe(true);
    expect(second.readiness - first.readiness).toBeLessThan(first.readiness);
    expect(second.load).toBeGreaterThan(first.load);
    expect(trainingCeiling(game.sim, 'football')).toBe(55);
  });

  it('respects the one-week recovery lock and the current coach ceiling', () => {
    const game = fresh('career-training-lock');
    const first = trainNotableCareer(game.sim, 'law');
    expect(first.ok).toBe(true);
    const repeat = trainNotableCareer(game.sim, 'law');
    expect(repeat.ok).toBe(false);
    const progress = game.state.careerDevelopment!.careers.law!;
    progress.readiness = 55;
    game.state.day += 7;
    expect(trainNotableCareer(game.sim, 'law').text).toContain('current coach and facilities');
  });

  it('uses the prepared edge in the entry odds and clears it after one matching path move', () => {
    const game = fresh('career-tactical-edge');
    game.state.day += 18 * 365;
    const approach = NOTABLE_CAREERS.find((career) => career.id === 'military')!.approaches.find((item) => item.edge === 'command')!;
    const base = approachOdds(game.sim, 'military', approach);
    expect(prepareNotableCareer(game.sim, 'military', 'command').ok).toBe(true);
    expect(approachOdds(game.sim, 'military', approach)).toBeGreaterThan(base);
    runPathAction(game.sim, 'military_enlist');
    game.state.day += 28;
    runPathAction(game.sim, 'military_course');
    expect(careerProgress(game.sim, 'military').tacticalEdge).toBeUndefined();
  });

  it('stores rejection cooldowns and success tiers in save-compatible state', () => {
    const game = fresh('career-entry-save');
    game.state.day += 17 * 365;
    const def = NOTABLE_CAREERS.find((career) => career.id === 'syndicate')!;
    const approach = def.approaches[0];
    let outcome = resolveNotableEntry(game.sim, 'syndicate', approach);
    for (let attempt = 0; attempt < 12 && outcome.ok; attempt++) {
      game.state.day += 120;
      outcome = resolveNotableEntry(game.sim, 'syndicate', approach);
    }
    if (!outcome.ok && game.state.careerDevelopment!.careers.syndicate!.lastAttemptDay !== undefined) {
      expect(game.state.careerDevelopment!.careers.syndicate!.rejectedUntil).toBeGreaterThan(game.state.day);
    }
    const restored = Game.load(game.save(), content);
    expect(restored.state.careerDevelopment).toEqual(game.state.careerDevelopment);
  });
});
