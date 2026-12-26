import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { ensureStreets } from '../world/streets';
import {
  injuryFollowUpCard,
  lastingStreetInjuries,
  resolveCaughtLacking,
  resolveStreetInjuryChoice,
  streetInjuryStopsSport,
  streetInjuryStopsWork,
  streetRecoveryDays,
} from './injuries';
import { newYorkWeaponRiskBp } from '../paths/knife';

const content = loadContentDir('content');

function gameAt(city: 'london' | 'new_york' = 'london'): Game {
  const game = Game.start(createLifeState(`lasting-injury-${city}`, { year: 2022, city }, content), content);
  game.state.queue = [];
  ensureStreets(game.sim);
  return game;
}

describe('lasting street injuries', () => {
  it('keeps a clear outcome clear and records a short injury without a long-term flag', () => {
    const game = gameAt();
    const health = game.state.player.health;
    expect(resolveCaughtLacking(game.sim, 'clear')).toContain('get clear');
    expect(game.state.player.health).toBe(health);
    expect(resolveCaughtLacking(game.sim, 'hurt')).toContain('sore and shaken');
    expect(game.state.player.health).toBe(health - 12);
    expect(lastingStreetInjuries(game.sim)).toHaveLength(0);
  });

  it('records serious harm, blocks work and sport during recovery, and survives a save', () => {
    const game = gameAt();
    expect(resolveCaughtLacking(game.sim, 'badly_hurt')).toContain('hospital');
    const injury = lastingStreetInjuries(game.sim)[0]!;
    expect(injury.recoveryUntilDay).toBe(game.state.day + 84);
    expect(streetInjuryStopsWork(game.sim)).toBe(true);
    expect(streetInjuryStopsSport(game.sim)).toBe(true);
    expect(streetRecoveryDays(game.sim)).toBe(84);
    const loaded = Game.load(game.save(), content);
    expect(loaded.state.streets?.lastingInjuries).toEqual(game.state.streets?.lastingInjuries);
    loaded.state.day = injury.recoveryUntilDay;
    expect(streetInjuryStopsWork(loaded.sim)).toBe(false);
  });

  it('lets the player keep or delay follow-up through the shared action flow', () => {
    const game = gameAt();
    resolveCaughtLacking(game.sim, 'badly_hurt');
    const injury = lastingStreetInjuries(game.sim)[0]!;
    const card = injuryFollowUpCard(game.sim, injury);
    expect(resolveStreetInjuryChoice(game.sim, card, 'attend')).toContain('sensible plan');
    expect(injury.followUp).toBe('kept');
    const second = { ...card, eventId: `path_street_injury_${injury.id}` };
    expect(resolveStreetInjuryChoice(game.sim, second, 'delay')).toContain('already been dealt with');

    const other = gameAt();
    resolveCaughtLacking(other.sim, 'badly_hurt');
    const overdue = lastingStreetInjuries(other.sim)[0]!;
    expect(resolveStreetInjuryChoice(other.sim, injuryFollowUpCard(other.sim, overdue), 'delay')).toContain('put it off');
    expect(overdue.followUp).toBe('missed');
    expect(overdue.recoveryUntilDay).toBe(other.state.day + 112);
  });

  it('uses a private seeded roll without shifting the shared event stream', () => {
    const baseline = gameAt();
    const acted = gameAt();
    resolveCaughtLacking(acted.sim, 'badly_hurt');
    expect(acted.sim.rng.events.int(0, 1_000_000)).toBe(baseline.sim.rng.events.int(0, 1_000_000));
  });

  it('models New York firearms as danger from others, with a sourced historical shape rather than a claimed rate', () => {
    expect(newYorkWeaponRiskBp(1993)).toBeGreaterThan(newYorkWeaponRiskBp(2019));
    expect(newYorkWeaponRiskBp(2021)).toBeGreaterThan(newYorkWeaponRiskBp(2019));
    expect(newYorkWeaponRiskBp(2026)).toBeLessThan(newYorkWeaponRiskBp(2021));
  });

  it('loads a legacy street save that has no lasting-injury list', () => {
    const game = gameAt();
    if (game.state.streets) delete game.state.streets.lastingInjuries;
    expect(Game.load(game.save(), content).state.streets?.lastingInjuries).toBeUndefined();
  });
});
