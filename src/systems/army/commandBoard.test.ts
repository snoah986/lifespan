import { describe, expect, it } from 'vitest';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { MAX_RANK } from '../../paths/types';
import { startWarCampaign, WAR_COUNTRIES, commandResult } from '../war';
import { ensureUniform, uniformMonthly } from '../uniform';
import { resolveServiceDecision, serviceDecisions, serviceUnitReadout } from './commandBoard';
import { loadContentDir } from '../../content/loader';

const content = loadContentDir('content');

function serving(track: 'enlisted' | 'officer' = 'enlisted', rank = 0, seed = `army-${track}-${rank}`): Game {
  const game = Game.start(createLifeState(seed, { year: 2020, city: 'london' }, content), content);
  const state = game.state;
  state.day += 25 * 365;
  state.player.birthDay = state.day - 25 * 365;
  state.player.job = undefined;
  state.queue = [];
  Object.assign(state.player.paths.military, { active: true, track, rank, standing: 40, joinedDay: state.day - 1000 });
  ensureUniform(game.sim);
  return game;
}

describe('rank-specific command board', () => {
  it('offers five distinct choices at every enlisted and officer rank', () => {
    for (const track of ['enlisted', 'officer'] as const) {
      const signatures = new Set<string>();
      for (let rank = 0; rank <= MAX_RANK; rank += 1) {
        const game = serving(track, rank);
        const choices = serviceDecisions(game.sim);
        expect(choices, `${track} rank ${rank}`).toHaveLength(5);
        expect(new Set(choices.map((choice) => choice.id)).size).toBe(5);
        signatures.add(choices.map((choice) => choice.id).sort().join('|'));
      }
      expect(signatures.size).toBe(MAX_RANK + 1);
    }
  });

  it('shows named colleagues and applies the chosen unit and relationship effects once a month', async () => {
    const game = serving('enlisted', 1, 'army-named-choice');
    const uniform = ensureUniform(game.sim)!;
    const mate = game.state.npcs[uniform.mateIds[0]!]!;
    const before = mate.relationship;
    const choice = serviceDecisions(game.sim).find((row) => row.id === 'lance_course')!;
    expect(choice.label).toContain(`${mate.firstName} ${mate.surname}`);
    const result = await resolveServiceDecision(game.sim, choice.id);
    const { actionFlow } = await import('../../engine/actions');
    expect(result.outcome?.ok).toBe(true);
    expect(result.outcome?.text).toContain(`${mate.firstName} ${mate.surname}`);
    expect(mate.relationship).toBe(before + 4);
    expect(actionFlow(game.sim).inbox.at(-1)?.title).toBe('A course recommendation');
    const second = await resolveServiceDecision(game.sim, choice.id);
    expect(second.outcome?.ok).toBe(false);
    expect(second.outcome?.outcome).toBe('already_decided');
  });

  it('ticks training once per month, gates command to senior officers, and preserves old saves', () => {
    const game = serving('enlisted', 0, 'army-monthly-ledger');
    const uniform = ensureUniform(game.sim)!;
    const unit = uniform.unitState!;
    unit.readiness = 40;
    unit.discipline = 40;
    game.state.player.paths.military.busy = 'training';
    uniformMonthly(game.sim, 77);
    uniformMonthly(game.sim, 77);
    expect(unit.readiness).toBe(42);
    expect(unit.discipline).toBe(42);
    expect(serviceUnitReadout(game.sim).readiness).toBe('Steady');

    const junior = serving('officer', MAX_RANK - 1, 'army-not-senior');
    const war = startWarCampaign(junior.sim, WAR_COUNTRIES.find((entry) => entry.id === 'korea')!);
    const refused = commandResult(junior.sim, war.id);
    expect(refused.outcome?.outcome).toBe('not_commander');

    const oldSave = serving('enlisted', 0, 'army-old-save');
    delete oldSave.state.uniform!.unitState;
    const restored = Game.load(oldSave.save(), content);
    expect(ensureUniform(restored.sim)?.unitState).toMatchObject({ readiness: 50, morale: 55, supplies: 55, discipline: 50 });
  });

  it('uses a senior command assessment to change campaign strength through the action flow', async () => {
    const game = serving('officer', MAX_RANK, 'army-war-command');
    const war = startWarCampaign(game.sim, WAR_COUNTRIES.find((entry) => entry.id === 'korea')!);
    const unit = ensureUniform(game.sim)!.unitState!;
    unit.readiness = 90;
    unit.morale = 90;
    unit.supplies = 90;
    unit.discipline = 90;
    const before = war.campaign!.playerStrength;
    const result = commandResult(game.sim, war.id);
    expect(result.outcome?.ok).toBe(true);
    expect(war.campaign!.playerStrength).toBe(before + 4);
    const { actionFlow } = await import('../../engine/actions');
    expect(actionFlow(game.sim).history.at(-1)?.kind).toBe('command_result');
    const repeated = commandResult(game.sim, war.id);
    expect(repeated.outcome?.outcome).toBe('already_commanded');
    expect(war.campaign!.playerStrength).toBe(before + 4);
  });
});
