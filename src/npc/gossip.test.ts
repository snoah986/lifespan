import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { addYears, dayFromIso } from '../engine/calendar';
import { createRng } from '../engine/rng';
import { createNpc } from '../engine/sim';
import { deserialiseState, serialiseState, type Npc } from '../engine/state';
import { doOrdinary, resolveOrdinary } from '../systems/ordinary';
import { ordOf } from '../systems/ordinary/kit';
import { startStory, talk, talkAbout, talkTopics, wording } from '../systems/ordinary/talk';
import { YOU, circle, inheritGossip, knows, spread, tie, trail } from './gossip';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });

function life(seed: string, friends = 8): { game: Game; people: Npc[] } {
  const day = dayFromIso('2005-06-01');
  const game = Game.start(createLifeState(seed, { year: 1970, city: 'london' }, content), content);
  const s = game.state;
  s.queue = [];
  s.day = day;
  s.player.birthDay = addYears(day, -35) - 100;
  const people = Array.from({ length: friends }, (_, i) => createNpc(game.sim, createRng(`${seed}:${i}`, 'npc'), { birthDay: addYears(day, -30 - i), bond: 'friend', relationship: 45, context: 'other' }));
  return { game, people };
}
const months = (game: Game, n: number, each?: () => void): void => { for (let i = 0; i < n; i++) { game.state.day += 30; ordOf(game.sim).months++; const card = talk.month!(game.sim); if (card) game.state.queue.push(card); each?.(); } };

describe('gossip', () => {
  it('only travels between people who really meet, and always remembers who said it', () => {
    const { game, people } = life('g-net');
    const stranger = createNpc(game.sim, createRng('x', 'npc'), { birthDay: people[0]!.birthDay, context: 'other', relationship: 0 });
    const st = startStory(game.sim, { kind: 'debts', aboutId: people[0]!.id, truth: true, first: [people[1]!.id] })!;
    const g = ordOf(game.sim).gossip!;
    for (let i = 0; i < 20; i++) { st.heat = 1; game.state.day += 30; const rings = circle(game.sim); spread(game.sim, g, createRng(`r${i}`, 'npc'), (_s, h) => expect(tie(game.sim, rings, h.from!, h.id)).toBeGreaterThan(0)); }
    expect(st.heard.length).toBeGreaterThan(3);
    expect(knows(st, stranger.id)).toBeUndefined();
    expect(knows(st, people[0]!.id)).toBeUndefined();
    expect(knows(st, YOU)).toBeUndefined();
    for (const h of st.heard) expect(trail(st, h.id).at(-1)).toBe(people[1]!.id);
  });

  it('gets better as it goes', () => {
    const versions = new Set<number>();
    for (let k = 0; k < 6; k++) {
      const { game, people } = life(`g-ver-${k}`, 12);
      const st = startStory(game.sim, { kind: 'drink', aboutId: people[0]!.id, truth: true, first: [people[1]!.id] })!;
      for (let i = 0; i < 12; i++) { st.heat = 1; spread(game.sim, ordOf(game.sim).gossip!, createRng(`v${k}${i}`, 'npc'), () => {}); }
      for (const h of st.heard) { versions.add(h.v); if (h.from) expect(h.v).toBeGreaterThanOrEqual(knows(st, h.from)!.v); }
    }
    expect([...versions].sort()).toEqual([0, 1, 2]);
  });

  it('catches whoever talks, by the version that comes back', () => {
    let caught = 0;
    for (let k = 0; k < 12 && !caught; k++) {
      const { game } = life(`g-trap-${k}`);
      startStory(game.sim, { kind: 'debts', aboutId: YOU, truth: false, first: [YOU] });
      expect(doOrdinary(game.sim, 'talk:trap:')).toContain('ask each of them not to say anything');
      const st = ordOf(game.sim).gossip!.stories.find((x) => x.kind === 'trap')!;
      months(game, 14);
      const card = game.state.queue.find((c) => c.eventId === 'ord_talk:trap');
      if (!card) continue;
      caught++;
      const leak = card.roles.leak!;
      expect(card.body).toContain(st.places![knows(st, leak)!.v]!);
      expect(knows(st, leak)!.from).toBe(YOU);
      resolveOrdinary(game.sim, card, `cut_${leak}`);
      expect(ordOf(game.sim).gossip!.talkers).toEqual([leak]);
      expect(talkAbout(game.sim, leak)[0]).toMatch(/you told only/);
    }
    expect(caught).toBe(1);
  });

  it('can be walked back to whoever began it, and a lie taken to court', () => {
    const { game, people } = life('g-trace');
    const [a, b, c] = people as [Npc, Npc, Npc];
    const st = startStory(game.sim, { kind: 'theft', aboutId: YOU, truth: false, first: [a.id] })!;
    st.heard.push({ id: b.id, from: a.id, day: 0, v: 1, believes: true }, { id: c.id, from: b.id, day: 0, v: 1, believes: true }, { id: YOU, from: c.id, day: 0, v: 1, believes: false });
    const deeds = () => talkTopics(game.sim).flatMap((t) => t.deeds).map((d) => d.id);
    expect(deeds().some((d) => d.startsWith('talk:sue'))).toBe(false);
    for (let i = 0; i < 40 && !deeds().some((d) => d.startsWith('talk:sue')); i++) { game.state.day += 31; doOrdinary(game.sim, `talk:trace:${st.id}`); }
    expect(st.traced).toEqual([c.id, b.id, a.id]);
    expect(doOrdinary(game.sim, `talk:sue:${st.id}`)).toContain('Claims');
    expect(ordOf(game.sim).claims.at(-1)).toMatchObject({ kind: 'libel', npcId: a.id });
  });

  it('puts things right when a lie is cleared up', () => {
    let fixed = 0;
    for (let k = 0; k < 10; k++) {
      const { game, people } = life(`g-deny-${k}`);
      const n = people[0]!;
      const st = startStory(game.sim, { kind: 'theft', aboutId: YOU, truth: false, first: [people[1]!.id] })!;
      n.relationship = 30;
      st.heard.push({ id: n.id, from: people[1]!.id, day: 0, v: 0, believes: true, moved: -10 }, { id: YOU, from: n.id, day: 0, v: 0, believes: false });
      doOrdinary(game.sim, `talk:deny:${st.id}`);
      if (n.relationship > 30) fixed++;
    }
    expect(fixed).toBeGreaterThan(3);
  });

  it('shows only what you have been told, and never rolls anything by looking', () => {
    const { game, people } = life('g-page');
    const st = startStory(game.sim, { kind: 'debts', aboutId: people[0]!.id, truth: true, first: [people[1]!.id] })!;
    const before = serialiseState(game.state);
    expect(JSON.stringify(talkTopics(game.sim))).not.toContain(wording(game.sim, st, 0));
    expect(serialiseState(game.state)).toBe(before);
    st.heard.push({ id: YOU, from: people[1]!.id, day: 0, v: 0, believes: true });
    expect(JSON.stringify(talkTopics(game.sim))).toContain('in money trouble');
    expect(deserialiseState(serialiseState(game.state)).ordinary!.gossip).toEqual(ordOf(game.sim).gossip);
  });

  it('goes on about the parent when the child takes over', () => {
    const { game, people } = life('g-heir');
    const heir = people[0]!;
    startStory(game.sim, { kind: 'debts', aboutId: YOU, truth: true, first: [people[1]!.id, heir.id] });
    const next = inheritGossip(ordOf(game.sim).gossip, 'parent', heir.id)!;
    expect(next.stories[0]!.aboutId).toBe('parent');
    expect(knows(next.stories[0]!, YOU)).toBeDefined();
  });
});
