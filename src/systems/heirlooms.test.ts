import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { continueAsHeir } from '../engine/heir';
import { multiply, pounds } from '../engine/money';
import { createNpc } from '../engine/sim';
import type { Card, Npc } from '../engine/state';
import { makeWill, settleEstate, willPreview } from './estate';
import { bequeathHeirloom, createHeirloom, heirloomsOf, playerHeirlooms, recordHeirloomEvent } from './heirlooms';
import { resolveLove } from './storyBeats';

const content = loadContentDir('content');

function adultGame(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(45 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 100);
  return g;
}

function childOf(g: Game, age: number): Npc {
  const s = g.state;
  const child = createNpc(g.sim, g.sim.rng.npc, {
    birthDay: s.day - Math.round(age * 365.25),
    relation: 'child',
    bond: 'family',
    context: 'family',
  });
  s.legacy.push({ id: child.id, name: `${child.firstName} ${child.surname}`, relation: 'child', generation: 1, birthDay: child.birthDay, parentId: s.player.id });
  return child;
}

describe('named heirlooms', () => {
  it('starts every life with a named family object and its first provenance row', () => {
    const g = Game.start(createLifeState('heirloom-seed', { year: 1970, city: 'london' }, content), content);
    const items = playerHeirlooms(g.sim);
    expect(items).toHaveLength(1);
    expect(items[0]!.provenance).toHaveLength(1);
    expect(items[0]!.provenance[0]!.kind).toBe('gifted');
    expect(items[0]!.provenance[0]!.note).toBe('family');
    expect(items[0]!.provenance[0]!.ownerId).toBe(g.state.player.id);
    expect(items[0]!.value.units).toBeGreaterThan(0n);
  });

  it('adds a wedding ring to the provenance ledger on marriage', () => {
    const g = adultGame('heirloom-marriage');
    const s = g.state;
    const partner = createNpc(g.sim, g.sim.rng.npc, {
      birthDay: s.day - Math.round(42 * 365.25),
      relation: undefined,
      bond: 'partner',
      context: 'other',
      relationship: 85,
    });
    partner.bond = 'partner';
    s.player.flags.push('living_together');
    const card = { roles: { partner: partner.id } } as unknown as Card;
    resolveLove(g.sim, card, 'propose');
    const ring = playerHeirlooms(g.sim).find((item) => item.name === 'Wedding ring');
    expect(ring).toBeDefined();
    expect(ring!.kind).toBe('ring');
    expect(ring!.provenance[0]!.kind).toBe('bought');
    expect(ring!.provenance[0]!.note).toBe('wedding');
    expect(ring!.ownerId).toBe(s.player.id);
  });

  it('passes a bequeathed object to the named person and other named objects to the will heirs', () => {
    const g = adultGame('heirloom-bequest');
    const s = g.state;
    const first = childOf(g, 30);
    const second = childOf(g, 28);
    const watch = createHeirloom(g.sim, { name: "Grandfather's watch", kind: 'watch', value: pounds(200), how: 'gifted', note: 'family' });
    const brooch = createHeirloom(g.sim, { name: 'Pearl brooch', kind: 'jewellery', value: pounds(150), how: 'bought' });
    expect(bequeathHeirloom(g.sim, watch.id, second.id)).toMatch(/left to/i);
    expect(willPreview(g.sim).heirlooms?.find((item) => item.id === watch.id)?.toName).toBe(`${second.firstName} ${second.surname}`);
    makeWill(g.sim, [first.id]);
    expect(recordHeirloomEvent(g.sim, brooch.id, 'event', 'repaired').startsWith('Pearl brooch')).toBe(true);
    settleEstate(g.sim);

    expect(watch.ownerId).toBe(second.id);
    expect(watch.provenance.at(-1)).toMatchObject({ kind: 'bequeathed', note: 'will', fromId: s.player.id, ownerId: second.id });
    expect(brooch.ownerId).toBe(first.id);
    expect(brooch.provenance.at(-1)).toMatchObject({ kind: 'inherited', note: 'estate', ownerId: first.id });
    expect(brooch.provenance.some((entry) => entry.kind === 'event' && entry.note === 'repaired')).toBe(true);
    expect(s.legacy.find((member) => member.id === second.id)?.heirloomIds).toContain(watch.id);
    expect(s.legacy.find((member) => member.id === first.id)?.heirloomIds).toContain(brooch.id);
  });

  it('keeps a named object with no heir and records that in its provenance', () => {
    const g = Game.start(createLifeState('heirloom-no-heir', { year: 1970, city: 'london' }, content), content);
    const item = playerHeirlooms(g.sim)[0]!;
    settleEstate(g.sim);
    expect(item.ownerId).toBe(g.state.player.id);
    expect(item.provenance.at(-1)).toMatchObject({ kind: 'event', note: 'no_heir' });
  });

  it('carries an heirloom through generations and keeps every owner in its history', () => {
    const g = adultGame('heirloom-generations');
    const s = g.state;
    const child = childOf(g, 22);
    child.lifePath = 'academic';
    const ring = createHeirloom(g.sim, { name: 'Wedding ring', kind: 'ring', value: pounds(50), how: 'bought', note: 'wedding' });
    bequeathHeirloom(g.sim, ring.id, child.id);
    s.ended = true;
    s.player.deathDay = s.day;
    settleEstate(g.sim);
    expect(ring.ownerId).toBe(child.id);
    expect(ring.provenance).toHaveLength(2);

    const nextState = continueAsHeir(s, child.id);
    expect(nextState.heirlooms?.some((item) => item.id === ring.id && item.ownerId === child.id)).toBe(true);
    const g2 = Game.start(nextState, content);
    expect(playerHeirlooms(g2.sim).map((item) => item.id)).toContain(ring.id);

    const gs = g2.state;
    const ring2 = gs.heirlooms!.find((item) => item.id === ring.id)!;
    expect(ring2.ownerId).toBe(child.id);
    gs.day += Math.round(25 * 365.25);
    const grandchild = createNpc(g2.sim, g2.sim.rng.npc, {
      birthDay: gs.day - Math.round(10 * 365.25),
      relation: 'child',
      bond: 'family',
      context: 'family',
    });
    gs.legacy.push({ id: grandchild.id, name: `${grandchild.firstName} ${grandchild.surname}`, relation: 'child', generation: 2, birthDay: grandchild.birthDay, parentId: gs.player.id });
    gs.ended = true;
    gs.player.deathDay = gs.day;
    settleEstate(g2.sim);

    expect(ring2.ownerId).toBe(grandchild.id);
    expect(ring2.provenance).toHaveLength(3);
    expect(ring2.provenance.map((entry) => entry.kind)).toEqual(['bought', 'bequeathed', 'inherited']);
    expect(ring2.provenance.map((entry) => entry.ownerId)).toEqual([s.player.id, child.id, grandchild.id]);
    expect(heirloomsOf(gs).every((item) => item.provenance.length > 0)).toBe(true);
  });
});
