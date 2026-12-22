import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromIso } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { continueAsHeir } from '../engine/heir';
import { createRng } from '../engine/rng';
import { createNpc, type Sim } from '../engine/sim';
import { openSealedFolder, sealAncestorFolder, sealedAncestorList, sealedAncestorsOf } from './ancestorFolder';

const content = loadContentDir('content');

function endedLife(seed: string) {
  const state = createLifeState(seed, { year: 1950 }, content);
  state.day = dayFromIso('2025-06-01');
  state.log.push({
    day: dayFromIso('2001-04-12'),
    age: 51,
    kind: 'milestone',
    title: 'The business opens',
    text: 'A shop with your name above the door.',
    significance: 5,
    eventId: 'business_opened',
  });
  state.player.deathDay = state.day;
  state.player.deathCause = 'old age';
  state.ended = true;
  const child = createNpc({ state } as Sim, createRng(seed, 'npc'), {
    birthDay: dayFromIso('1995-01-01'),
    relation: 'child',
    bond: 'family',
    context: 'family',
  });
  return { state, child };
}

describe('sealed ancestor folder', () => {
  it('seals a read-only Chronicle snapshot on death and replaces rather than duplicates it', () => {
    const { state } = endedLife('sealed-seal');
    const parentId = state.player.id;
    const folder = sealAncestorFolder(state);
    expect(folder.id).toBe(parentId);
    expect(folder.name).toBe(`${state.player.firstName} ${state.player.surname}`);
    expect(folder.relation).toBe('founder');
    expect(folder.readOnly).toBe(true);
    expect(folder.obituary.length).toBeGreaterThan(10);
    expect(folder.timeline.some((entry) => entry.title === 'The business opens')).toBe(true);
    expect(folder.hiddenTraits.length).toBeGreaterThan(0);
    expect(folder.sections.some((section) => section.heading === 'Early life')).toBe(true);
    expect(sealedAncestorsOf(state)).toHaveLength(1);

    sealAncestorFolder(state);
    expect(sealedAncestorsOf(state)).toHaveLength(1);
    expect(sealedAncestorList(state)[0]).toMatchObject({ id: parentId, relation: 'founder', readOnly: true });
  });

  it('carries the sealed folder into the heir and returns copies that cannot change the save', () => {
    const { state, child } = endedLife('sealed-heir');
    const parentId = state.player.id;
    const next = continueAsHeir(state, child.id);
    expect(next.sealedAncestors).toHaveLength(1);
    const folder = next.sealedAncestors![0]!;
    expect(folder.id).toBe(parentId);
    expect(folder.relation).toBe('founder');
    expect(folder.readOnly).toBe(true);

    const opened = openSealedFolder(next, parentId)!;
    expect(opened.obituary).toBe(folder.obituary);
    opened.obituary = 'changed';
    opened.timeline.push({ year: 1, age: 1, kind: 'event', title: 'fake', text: 'fake' });
    expect(openSealedFolder(next, parentId)!.obituary).toBe(folder.obituary);
    expect(next.sealedAncestors![0]!.timeline.some((entry) => entry.title === 'fake')).toBe(false);
    expect(openSealedFolder(next, 'missing')).toBeUndefined();
  });

  it('keeps both ancestors after a second generation takes over', () => {
    const { state, child } = endedLife('sealed-generations');
    const first = continueAsHeir(state, child.id);
    first.day = dayFromIso('2055-02-01');
    first.player.deathDay = first.day;
    first.ended = true;
    first.log.push({
      day: dayFromIso('2030-09-01'),
      age: 35,
      kind: 'milestone',
      title: 'A second act',
      text: 'The name on the shop changes hands again.',
      significance: 4,
    });
    const grandchild = createNpc({ state: first } as Sim, createRng('sealed-generations', 'npc'), {
      birthDay: dayFromIso('2030-01-01'),
      relation: 'child',
      bond: 'family',
      context: 'family',
    });
    const second = continueAsHeir(first, grandchild.id);
    expect(second.sealedAncestors).toHaveLength(2);
    const ids = sealedAncestorList(second).map((row) => row.id);
    expect(ids[0]).toBe(first.player.id);
    expect(ids[1]).toBe(state.player.id);
    expect(openSealedFolder(second, first.player.id)!.timeline.some((entry) => entry.title === 'A second act')).toBe(true);
  });
});
