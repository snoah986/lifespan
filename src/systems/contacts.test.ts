import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { createNpc } from '../engine/sim';
import type { Npc } from '../engine/state';
import { callInFavour, contactRows, digForDirt, ensureContacts, recordLeverage, syncContacts, useLeverage } from './contacts';

const content = loadContentDir('content');

function gameWithFriend(seed: string): { game: Game; friend: Npc } {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 100);
  const friend = createNpc(game.sim, game.sim.rng.npc, {
    birthDay: s.day - Math.round(34 * 365.25),
    bond: 'friend',
    context: 'other',
    relationship: 45,
  });
  friend.firstName = 'Sam';
  friend.surname = 'Contact';
  friend.occupation = 'electrician';
  friend.favour = 2;
  friend.grudge = 1;
  return { game, friend };
}

describe('contacts and leverage book', () => {
  it('mirrors the favour and grudge ledger and never stores hidden traits', () => {
    const { game, friend } = gameWithFriend('contacts-book');
    const rows = contactRows(game.sim);
    const row = rows.find((entry) => entry.npcId === friend.id)!;
    expect(row.name).toBe('Sam Contact');
    expect(row.knownFor).toBe('electrician');
    expect(row.favour).toBe(2);
    expect(row.grudge).toBe(1);
    expect(row.alive).toBe(true);

    recordLeverage(game.sim, friend.id, 'secret', 2, 'A secret they would rather you did not repeat', 'test');
    syncContacts(game.sim);
    const record = ensureContacts(game.state).contacts[friend.id]!;
    expect(Object.keys(record).sort()).toEqual(['alive', 'favour', 'grudge', 'knownFor', 'leverage', 'metDay', 'name', 'npcId', 'relation']);
    expect(JSON.stringify(game.state.contacts)).not.toMatch(/attributes|traits|personality|intelligence|charisma|resilience/);
  });

  it('calls in a favour, pays half a week, spends the favour and records the action in the Inbox', () => {
    const { game, friend } = gameWithFriend('contacts-favour');
    const s = game.state;
    const before = s.player.money.units;
    const resolution = callInFavour(game.sim, friend.id);
    expect(resolution.outcome?.ok).toBe(true);
    expect(resolution.outcome?.outcome).toBe('favour_called');
    expect(friend.favour).toBe(1);
    expect(s.player.money.units).toBeGreaterThan(before);
    expect(s.actions?.history.at(-1)).toMatchObject({ system: 'life', kind: 'call_in_favour', ok: true });
    expect(s.actions?.inbox.at(-1)?.title).toMatch(/favour from Sam/i);
    expect(ensureContacts(s).calledIn).toBe(1);

    // The same person will not pay up again in the same year.
    const again = callInFavour(game.sim, friend.id);
    expect(again.outcome?.ok).toBe(false);
    expect(again.outcome?.outcome).toBe('refused');
    expect(friend.favour).toBe(1);

    // No favour owed, no help.
    friend.favour = 0;
    s.day += 400;
    const none = callInFavour(game.sim, friend.id);
    expect(none.outcome?.ok).toBe(false);
  });

  it('digs for dirt, records leverage, and spends the hold to cool a grudge', () => {
    const { game, friend } = gameWithFriend('contacts-dirt');
    const s = game.state;
    friend.relationship = -10;
    friend.grudge = 6;
    vi.spyOn(game.sim.rng.npc, 'chance').mockReturnValue(true);
    const found = digForDirt(game.sim, friend.id);
    expect(found.outcome?.outcome).toBe('dirt_found');
    expect(ensureContacts(s).dirtFound).toBe(1);
    const row = contactRows(game.sim, { sort: 'leverage' }).find((entry) => entry.npcId === friend.id)!;
    expect(row.leverageCount).toBe(1);
    expect(row.leverage[0]).toMatchObject({ kind: 'secret', source: 'dug_up', weight: 2 });
    expect(s.actions?.history.at(-1)).toMatchObject({ system: 'life', kind: 'dig_for_dirt', ok: true });

    const used = useLeverage(game.sim, friend.id);
    expect(used.outcome?.ok).toBe(true);
    expect(friend.grudge).toBe(3);
    expect(friend.favour).toBe(3);
    expect(contactRows(game.sim).find((entry) => entry.npcId === friend.id)!.leverageCount).toBe(0);
    expect(useLeverage(game.sim, friend.id).outcome?.ok).toBe(false);

    // A failed dig cools the friendship and leaves no leverage.
    s.day += 400;
    vi.spyOn(game.sim.rng.npc, 'chance').mockReturnValue(false);
    const beforeRelationship = friend.relationship;
    const beforeGrudge = friend.grudge;
    const failed = digForDirt(game.sim, friend.id);
    expect(failed.outcome?.outcome).toBe('nothing_found');
    expect(friend.relationship).toBeLessThan(beforeRelationship);
    expect(friend.grudge).toBeGreaterThan(beforeGrudge);
    expect(contactRows(game.sim).find((entry) => entry.npcId === friend.id)!.leverageCount).toBe(0);
    vi.restoreAllMocks();
  });

  it('records dead contacts as memory and hides them from the living book unless asked', () => {
    const { game, friend } = gameWithFriend('contacts-dead');
    recordLeverage(game.sim, friend.id, 'favour', 1, 'A debt never repaid', 'test');
    friend.deathDay = game.state.day;
    syncContacts(game.sim);
    const living = contactRows(game.sim);
    expect(living.some((entry) => entry.npcId === friend.id)).toBe(false);
    const all = contactRows(game.sim, { includeDead: true });
    const record = all.find((entry) => entry.npcId === friend.id)!;
    expect(record.alive).toBe(false);
    expect(record.leverageCount).toBe(1);
  });
});
