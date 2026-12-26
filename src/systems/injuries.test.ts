import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { createNpc } from '../engine/sim';
import { actionInbox } from '../engine/actions';
import { ensureStreets } from '../world/streets';
import { setCarrying, resolveRow, caughtLackingRiskBp, caughtLackingSceneRiskBp } from '../paths/knife';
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

function gameAt(city: 'london' | 'new_york' = 'london', seed = `lasting-injury-${city}`, year = 2022): Game {
  const game = Game.start(createLifeState(seed, { year, city }, content), content);
  game.state.queue = [];
  game.state.player.birthDay = game.state.day - Math.round(20 * 365.25);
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

  it('makes safer choices and carrying affect risk, without treating an injured person as a criminal', () => {
    const game = gameAt('new_york', 'caught-lacking-risk', 2019);
    const runRisk = caughtLackingRiskBp(game.sim, 'run');
    const callRisk = caughtLackingRiskBp(game.sim, 'call');
    expect(callRisk).toBeLessThan(runRisk);
    setCarrying(game.sim, true);
    expect(caughtLackingRiskBp(game.sim, 'run')).toBeGreaterThan(runRisk);

    let witnessedInjury = false;
    for (let i = 0; i < 80 && !witnessedInjury; i++) {
      const attempt = gameAt('new_york', `caught-lacking-${i}`, 2019);
      attempt.state.streets!.ticks = i;
      const heat = attempt.state.player.paths.crime.heat;
      const health = attempt.state.player.health;
      resolveRow(attempt.sim, 'run');
      if (attempt.state.player.health < health) {
        witnessedInjury = true;
        expect(attempt.state.player.paths.crime.heat).toBe(heat);
        expect(attempt.state.incidents?.some((incident) => incident.victimIds.includes(attempt.state.player.id)) ?? false).toBe(true);
        expect(attempt.state.incidents?.some((incident) => incident.offenderIds.includes(attempt.state.player.id)) ?? false).toBe(false);
      }
    }
    expect(witnessedInjury).toBe(true);
  });

  it('uses a played dash result to change risk while a skipped dash keeps the normal fallback', () => {
    const game = gameAt('london', 'caught-lacking-dash', 2022);
    const base = caughtLackingRiskBp(game.sim, 'run');
    const reached = caughtLackingSceneRiskBp(game.sim, 'run', { sceneId: 'dash-1', arrived: true, seconds: 20, bumps: 0, skipped: false });
    const missed = caughtLackingSceneRiskBp(game.sim, 'run', { sceneId: 'dash-2', arrived: false, seconds: 120, bumps: 0, skipped: false });
    const skipped = caughtLackingSceneRiskBp(game.sim, 'run', { sceneId: 'dash-3', arrived: false, seconds: 120, bumps: 0, skipped: true });
    expect(reached).toBeLessThan(base);
    expect(missed).toBeGreaterThan(base);
    expect(skipped).toBe(base);
  });

  it('makes calling for help reach a trusted person and records that person on the action', () => {
    const game = gameAt('london', 'caught-lacking-call', 2022);
    for (const person of Object.values(game.state.npcs)) person.relationship = 0;
    const helper = createNpc(game.sim, game.sim.rng.text, {
      birthDay: game.state.day - Math.round(22 * 365.25),
      sex: 'female', context: 'neighbourhood', bond: 'friend', relationship: 30,
    });
    resolveRow(game.sim, 'call');
    expect(helper.relationship).toBe(32);
    expect(game.state.memory.some((memory) => memory.npcId === helper.id && memory.interaction.includes('answered'))).toBe(true);
    expect(actionInbox(game.sim).at(-1)?.refs.npcIds).toContain(helper.id);
  });

  it('keeps the old “show” choice safe as a save-compatible label, with no player attack', () => {
    const game = gameAt('london', 'old-row-choice');
    setCarrying(game.sim, true);
    resolveRow(game.sim, 'show');
    expect(game.state.streets?.knife?.carrying).toBe(false);
    expect(game.state.streets?.knife?.victims).toEqual([]);
    expect(game.state.incidents?.some((incident) => incident.offenderIds.includes(game.state.player.id)) ?? false).toBe(false);
  });

  it('loads a legacy street save that has no lasting-injury list', () => {
    const game = gameAt();
    if (game.state.streets) delete game.state.streets.lastingInjuries;
    expect(Game.load(game.save(), content).state.streets?.lastingInjuries).toBeUndefined();
  });
});
