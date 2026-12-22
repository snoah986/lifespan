import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { buildChronicle, chronicleToText } from './chronicle';
import { createLifeState } from './creation';
import { continueAsHeir } from './heir';
import { dayFromIso } from './calendar';
import { resolvePath, createNpc, type Sim } from './sim';
import { createRng } from './rng';
import type { MemoryEntry, Npc } from './state';

const content = loadContentDir('content');

function parentAndHeir(seed: string): { next: ReturnType<typeof continueAsHeir>; parentName: string; rival: Npc; ancestorEventId: string } {
  const state = createLifeState(seed, { year: 1950 }, content);
  state.day = dayFromIso('2025-06-01');
  state.ended = true;
  const rival = createNpc({ state } as Sim, createRng(seed, 'npc'), {
    birthDay: dayFromIso('1960-01-01'),
    context: 'other',
    bond: 'acquaintance',
    relationship: -40,
  });
  rival.grudge = 10;
  const memory: MemoryEntry = {
    id: 'mem_betrayal',
    npcId: rival.id,
    day: dayFromIso('2000-01-01'),
    playerAge: 50,
    interaction: 'burned_deal',
    domain: 'social',
    valence: -1,
    severity: 7,
    resurfaced: 0,
  };
  state.memory.push(memory);
  state.log.push({
    day: dayFromIso('2000-06-01'),
    age: 50,
    kind: 'karma',
    title: 'The old partner returns',
    text: 'A face from a burned deal turns up at the worst moment.',
    significance: 4,
    npcIds: [rival.id],
    causes: [memory.id],
    eventId: 'karma_old_partner',
  });
  const parentName = `${state.player.firstName} ${state.player.surname}`;
  const child = createNpc({ state } as Sim, createRng(seed, 'npc'), {
    birthDay: dayFromIso('1995-01-01'),
    relation: 'child',
    bond: 'family',
    context: 'family',
  });
  const next = continueAsHeir(state, child.id);
  const ancestorEventId = next.ancestors?.[0]?.events[0]?.id ?? '';
  return { next, parentName, rival, ancestorEventId };
}

describe('causality across generations', () => {
  it('keeps the ancestor public events and links the new chapter back to their defining moments', () => {
    const { next, parentName, rival, ancestorEventId } = parentAndHeir('causality-line');
    expect(next.ancestors).toHaveLength(1);
    const ancestor = next.ancestors![0]!;
    expect(ancestor.name).toBe(parentName);
    expect(ancestor.events.length).toBeGreaterThan(0);
    expect(ancestorEventId).toMatch(/^anc_/);
    const event = ancestor.events.find((entry) => entry.id === ancestorEventId)!;
    expect(event.title).toBe('The old partner returns');
    expect(event.npcIds).toContain(rival.id);
    expect(event.causes?.[0]).toMatchObject({ interaction: 'burned_deal', npc: expect.any(String) });

    // The new chapter's causes resolve to the ancestor's event in the heir's Chronicle.
    expect(next.log[0]?.causes).toContain(ancestorEventId);
    const chronicle = buildChronicle(next);
    const chapter = chronicle.causality.find((link) => link.title === 'A new chapter');
    expect(chapter).toBeDefined();
    expect(chapter!.causes[0]).toMatchObject({ interaction: 'The old partner returns', ancestor: parentName, generation: ancestor.generation });
    expect(chronicle.ancestors).toHaveLength(1);
    expect(chronicleToText(chronicle)).toContain('Family record');
    // Public data only: no hidden traits in the ancestor snapshot.
    expect(JSON.stringify(next.ancestors)).not.toMatch(/attributes|traits|personality|intelligence|charisma|resilience/);
  });

  it('links a present-day milestone to an ancestor event through a shared person', () => {
    const { next, parentName, rival } = parentAndHeir('causality-shared-person');
    next.day = dayFromIso('2050-03-01');
    next.log.push({
      day: next.day,
      age: 55,
      kind: 'milestone',
      title: 'The grudge comes back',
      text: 'Someone from the old story arrives at the door.',
      significance: 4,
      npcIds: [rival.id],
    });
    const chronicle = buildChronicle(next);
    const link = chronicle.causality.find((entry) => entry.title === 'The grudge comes back');
    expect(link).toBeDefined();
    expect(link!.causes[0]).toMatchObject({ interaction: 'The old partner returns', npc: parentName, ancestor: parentName });
    expect(chronicleToText(chronicle)).toMatch(new RegExp(`${parentName}.*an ancestor`));
  });

  it('exposes the most recent ancestor through the data path', () => {
    const { next, parentName } = parentAndHeir('causality-path');
    expect(resolvePath({ state: next } as Sim, {}, 'ancestor.name')).toBe(parentName);
    expect(resolvePath({ state: next } as Sim, {}, 'ancestor.events')).toBeGreaterThan(0);
  });
});
