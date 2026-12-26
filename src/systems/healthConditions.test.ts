import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { startJob } from './career';
import { healthCareWaitDays, healthConditionCard, healthConditionRecoveryDays, healthConditionRows, healthConditionStopsSport, healthConditionStopsWork, healthEpisodes, healthTreatmentCost, resolveHealthConditionChoice, startHealthCondition, tickHealthConditions } from './healthConditions';

const content = loadContentDir('content');
function game(seed: string, year = 2022, city: 'london' | 'new_york' | 'berlin' = 'london'): Game {
  const game = Game.start(createLifeState(seed, { year, city }, content), content);
  game.state.queue = [];
  game.state.player.birthDay = game.state.day - 25 * 365;
  return game;
}

describe('health conditions in play', () => {
  it('saves a serious injury, blocks work and sport, then preserves the record after recovery', () => {
    const sim = game('health-broken-leg');
    const episode = startHealthCondition(sim.sim, 'broken_leg')!;
    expect(healthConditionStopsWork(sim.sim)).toBe(true);
    expect(healthConditionStopsSport(sim.sim)).toBe(true);
    expect(healthConditionRecoveryDays(sim.sim)).toBe(168);
    const loaded = Game.load(sim.save(), content);
    expect(healthEpisodes(loaded.sim)).toEqual(healthEpisodes(sim.sim));
    loaded.state.day += 190;
    tickHealthConditions(loaded.sim);
    expect(healthConditionStopsWork(loaded.sim)).toBe(false);
    expect(healthEpisodes(loaded.sim).find((item) => item.id === episode.id)?.resolvedDay).toBeDefined();
  });

  it('routes rest or care through the shared action flow and files a result in the Inbox', () => {
    const sim = game('health-care-action');
    const episode = startHealthCondition(sim.sim, 'broken_leg')!;
    const card = healthConditionCard(sim.sim, episode)!;
    expect(card.choices.map((choice) => choice.id)).toEqual(['rest', 'clinic', 'hospital']);
    expect(resolveHealthConditionChoice(sim.sim, card, 'hospital')).toContain('hospital makes a plan');
    expect(sim.state.actions?.history.at(-1)).toMatchObject({ system: 'life', kind: 'health_condition_choice', outcome: 'hospital_care_started' });
    expect(sim.state.actions?.inbox.at(-1)?.title).toBe('Hospital care arranged');
    expect(healthEpisodes(sim.sim)[0]?.treatment).toBe('hospital');
    expect(healthConditionRows(sim.sim)[0]).toMatchObject({ name: 'Broken lower leg', status: 'recovering', workRestricted: true, sportRestricted: true });
  });

  it('uses a keyed health roll that cannot advance the ordinary shared health stream', () => {
    const quiet = game('health-deterministic');
    const checked = game('health-deterministic');
    tickHealthConditions(checked.sim);
    expect(quiet.sim.rng.health.int(0, 1_000_000)).toBe(checked.sim.rng.health.int(0, 1_000_000));
  });

  it('keeps a condition unavailable before its recorded first year', () => {
    const beforeCovid = game('health-before-covid', 2018);
    const afterCovid = game('health-after-covid', 2020);
    expect(startHealthCondition(beforeCovid.sim, 'covid_19')).toBeUndefined();
    expect(startHealthCondition(afterCovid.sim, 'covid_19')).toBeDefined();
  });

  it('changes care cost and wait by country, year and cover', () => {
    const ukBeforeService = game('health-uk-before-service', 1947);
    const ukNow = game('health-uk-now', 2022);
    const uninsuredUs = game('health-us-uninsured', 2022, 'new_york');
    const insuredUs = game('health-us-insured', 2022, 'new_york');
    startJob(insuredUs.sim, 'factory_worker', 0);
    expect(healthTreatmentCost(ukBeforeService.sim, 'clinic').units).toBeGreaterThan(healthTreatmentCost(ukNow.sim, 'clinic').units);
    expect(healthCareWaitDays(ukBeforeService.sim)).toBeLessThan(healthCareWaitDays(ukNow.sim));
    expect(healthTreatmentCost(insuredUs.sim, 'clinic').units).toBeLessThan(healthTreatmentCost(uninsuredUs.sim, 'clinic').units);
  });

  it('keeps old saves without the new optional health model loadable', () => {
    const old = game('health-legacy-save');
    delete old.state.healthModel;
    expect(Game.load(old.save(), content).state.healthModel).toBeUndefined();
  });
});
