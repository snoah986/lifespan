import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { ageOf } from '../engine/sim';
import { dayFromYmd } from '../engine/calendar';
import { cardFromEvent, castRoles } from '../engine/events';

const content = loadContentDir('content');

function familyGame(seed: string, year = 1985): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  g.state.queue = [];
  return g;
}

describe('family and people (A-PT-05)', () => {
  it('siblings are cast in their own age band, not as small children or adults', () => {
    const g = familyGame('sib-age');
    const s = g.state;
    s.player.birthDay = dayFromYmd(2000, 2, 8);
    s.day = dayFromYmd(2006, 2, 8); // player is 6
    const sibling = Object.values(s.npcs).find((n) => n.relation === 'sibling');
    expect(sibling).toBeDefined();
    sibling!.birthDay = dayFromYmd(1989, 2, 8); // 17 years old
    const ev = content.events.get('christmas_eve_by_the_fire')!;
    const roles = castRoles(g.sim, ev);
    expect(roles).toBeDefined();
    expect(roles!.sibling).not.toBe(sibling!.id);
    const cast = s.npcs[roles!.sibling!]!;
    expect(Math.abs(ageOf(cast, s.day) - 6)).toBeLessThanOrEqual(1);
  });

  it('the new-baby card brings home a real baby NPC instead of recasting an older sibling', () => {
    const g = familyGame('new-baby');
    const s = g.state;
    s.player.birthDay = dayFromYmd(2000, 2, 8);
    s.day = dayFromYmd(2003, 6, 1); // player is 3
    const older = Object.values(s.npcs).find((n) => n.relation === 'sibling');
    if (older) older.birthDay = dayFromYmd(1996, 2, 8);
    const before = Object.values(s.npcs).filter((n) => n.relation === 'sibling').length;
    const ev = content.events.get('new_arrival_in_the_next_room')!;
    const roles = castRoles(g.sim, ev);
    expect(roles).toBeDefined();
    const baby = s.npcs[roles!.sibling!]!;
    expect(baby.relation).toBe('sibling');
    expect(baby.birthDay).toBe(s.day);
    expect(ageOf(baby, s.day)).toBe(0);
    expect(baby.surname).toBe(s.player.surname);
    expect(Object.values(s.npcs).filter((n) => n.relation === 'sibling').length).toBe(before + 1);
  });

  it('moving day changes the neighbourhood and records the move', () => {
    const g = familyGame('moving-day');
    const s = g.state;
    s.player.birthDay = dayFromYmd(2000, 2, 8);
    s.day = dayFromYmd(2005, 4, 12);
    const before = s.player.neighbourhood;
    const movesBefore = s.player.assets!.housing.history!.moves;
    const ev = content.events.get('cardboard_boxes_on_moving_day')!;
    const roles = castRoles(g.sim, ev)!;
    cardFromEvent(g.sim, ev, roles);
    expect(s.player.neighbourhood).not.toBe(before);
    expect(s.player.assets!.housing.history!.moves).toBe(movesBefore + 1);
    expect(s.player.flags).toContain('moved_house');
  });

  it('the family shares one surname across parents, siblings and grandparents', () => {
    for (const seed of ['family-a', 'family-b', 'family-c']) {
      const g = familyGame(seed);
      const s = g.state;
      const kin = Object.values(s.npcs).filter((n) => ['mother', 'father', 'sibling', 'grandparent'].includes(n.relation ?? ''));
      expect(kin.length).toBeGreaterThan(0);
      for (const person of kin) expect(person.surname, `${person.relation} ${person.firstName} in ${seed}`).toBe(s.player.surname);
      // Given names fit the family surname (no Paul Begum or Neil Walker beside Elaine Khan).
      const anglo = ['Paul', 'John', 'William', 'George', 'Charlie', 'Neil', 'Elaine', 'Margaret', 'David'];
      for (const person of kin) {
        if (['Khan', 'Begum', 'Ali', 'Hussain', 'Patel', 'Singh'].includes(person.surname)) expect(anglo, `${person.firstName} ${person.surname}`).not.toContain(person.firstName);
      }
    }
  });
});
