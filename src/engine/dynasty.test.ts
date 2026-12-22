import { describe, expect, it } from 'vitest';
import { createLifeState } from './creation';
import { Game, playToEnd } from './game';
import { continueAsHeir } from './heir';
import { ageOf } from './sim';
import type { GameState } from './state';
import { loadContentDir } from '../content/loader';

const content = loadContentDir('content');

/** Every born descendant in the family record is the same person as the NPC it points to. */
function checkDescendants(state: GameState): number {
  let checked = 0;
  for (const npc of Object.values(state.npcs)) {
    if (!['grandchild', 'great_grandchild', 'descendant'].includes(npc.relation ?? '')) continue;
    const record = state.legacy.find((member) => member.id === npc.id);
    expect(record, `${npc.firstName} has no family record`).toBeDefined();
    expect(record!.name).toBe(`${npc.firstName} ${npc.surname}`);
    expect(record!.birthDay).toBe(npc.birthDay);
    const parent = state.legacy.find((member) => member.id === record!.parentId);
    if (parent) expect(record!.generation).toBe(parent.generation + 1);
    checked += 1;
  }
  return checked;
}

describe('a dynasty played across generations', () => {
  it('keeps family records and people in step through a handover', () => {
    let checked = 0;
    let handovers = 0;
    for (let i = 0; i < 8 && (checked === 0 || handovers === 0); i += 1) {
      const game = Game.start(createLifeState(`dynasty-${i}`, { year: 1950 }, content), content);
      playToEnd(game);
      checked += checkDescendants(game.state);
      const heir = Object.values(game.state.npcs).find((npc) => npc.relation === 'child' && npc.deathDay === undefined && ageOf(npc, game.state.day) >= 18);
      if (!heir) continue;
      const next = Game.load(Game.start(continueAsHeir(game.state, heir.id), content).save(), content);
      playToEnd(next);
      checkDescendants(next.state);
      expect(next.state.sealedAncestors?.map((folder) => folder.id)).toEqual([game.state.player.id, heir.id]);
      handovers += 1;
    }
    expect(checked).toBeGreaterThan(0);
    expect(handovers).toBeGreaterThan(0);
  }, 90_000);
});
