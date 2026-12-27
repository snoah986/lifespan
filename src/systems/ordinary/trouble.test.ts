import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../../content/loader';
import { addYears, dayFromIso } from '../../engine/calendar';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { createRng } from '../../engine/rng';
import { createNpc } from '../../engine/sim';
import type { Card, Npc } from '../../engine/state';
import { EMERGENCIES } from '../../data/emergencies';
import { LATE, start } from './emergency';
import { inheritOrdinary } from './heir';
import { doOrdinary, resolveOrdinary, topicOf } from './index';
import { bringHome, inlaws } from './inlaws';
import { ordOf } from './kit';
import { tell } from './lives';
import { stash } from './stash';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });
function life(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1945, city: 'london', sex: 'female' }, content), content);
  g.state.queue = [];
  g.state.day = dayFromIso('1996-06-01');
  g.state.player.birthDay = addYears(g.state.day, -51);
  g.state.player.money = { ...g.state.player.money, units: 900_000_000n };
  return g;
}
const add = (g: Game, age: number, o: Partial<Parameters<typeof createNpc>[2]> = {}): Npc => createNpc(g.sim, createRng(`t${age}`, 'npc'), { birthDay: g.state.day - age * 365 - 40, bond: 'friend', context: 'other', relationship: 40, ...o });
/** Answer every card of one emergency through the real rules. */
function run(g: Game, id: string, n: Npc, choose: (at: number) => string): string {
  let card: Card | undefined = start(g.sim, id, n.id);
  let last = '';
  for (let at = 0; card; at++) { const told = resolveOrdinary(g.sim, card, choose(at)); last = told.text; card = told.cards?.[0]; }
  return last;
}

describe('two bad minutes', () => {
  it('has no blanks, and always something worth doing', () => {
    const g = life('bad-words');
    const n = add(g, 40);
    for (const e of EMERGENCIES) {
      for (const t of [e.title, e.well, e.badly, ...e.steps.flatMap((s) => [s.line, s.frozen, ...s.ways.flatMap((w) => [w.label, w.text])])]) expect(tell(t, n)).not.toMatch(/[{}]|undefined/);
      for (const s of e.steps) { expect(Math.max(...s.ways.map((w) => w.good))).toBeGreaterThanOrEqual(2); expect(s.ways.some((w) => w.id === LATE)).toBe(false); }
    }
  });
  it('is mostly saved by doing the right things, and mostly lost by doing nothing', () => {
    let good = 0; let none = 0;
    for (const e of EMERGENCIES) for (let i = 0; i < 8; i++) {
      for (const help of [true, false]) {
        const g = life(`bad-${e.id}-${i}-${help}`);
        const n = add(g, 40 + i);
        run(g, e.id, n, (at) => (help ? [...e.steps[at]!.ways].sort((a, b) => b.good - a.good)[0]!.id : LATE));
        const won = g.state.log.some((l) => l.title.startsWith('You saved'));
        if (won && help) good++;
        if (won && !help) none++;
        if (e.grave && !won) expect(n.deathDay).toBe(g.state.day);
        expect(g.state.player.health).toBeGreaterThan(0);
      }
    }
    expect(good).toBeGreaterThan(30);
    expect(none).toBeLessThan(6);
  });
  it('puts the next decision in front of anything else that is waiting', () => {
    const g = life('bad-queue');
    const n = add(g, 44);
    const first = start(g.sim, 'lost', n.id)!;
    const other: Card = { ...first, id: 'other', eventId: 'x' };
    g.state.queue = [first, other];
    expect(g.currentCard?.clock?.late).toBe(LATE);
    g.choose('stay');
    expect(g.state.queue[1]?.clock?.step).toBe(2);
    expect(g.state.queue[2]?.id).toBe('other');
  });
});

describe('under the floorboards', () => {
  it('goes to whoever comes next, book and all', () => {
    const g = life('stash');
    ordOf(g.sim).secrets.push({ id: 'x', kind: 'bankrupt', holder: 'You', year: 1980, clues: 0, mine: true });
    const kid = add(g, 24, { bond: 'family', relation: 'child' });
    doOrdinary(g.sim, 'stash:put:');
    doOrdinary(g.sim, 'stash:write:');
    const next = inheritOrdinary(g.state, kid.id);
    expect(next.found?.money?.units).toBeGreaterThan(0n);
    expect(next.found?.diary).toBe(true);
    g.state.ordinary = next;
    const card = stash.chance!(g.sim)!;
    const had = g.state.player.money.units;
    expect(stash.answer!(g.sim, 'found', 'read', card).text).toMatch(/bankrupt/);
    stash.answer!(g.sim, 'found', 'keep', card);
    expect(g.state.player.money.units).toBeGreaterThan(had);
    expect(g.state.ordinary.found).toBeUndefined();
  });
});

describe('a child marries into the business', () => {
  it('goes from flowers to favours to a car outside', () => {
    const g = life('inlaws');
    const kid = add(g, 25, { bond: 'family', relation: 'child' });
    const card = bringHome(g.sim, kid.id)!;
    expect(card.body).toMatch(/runs/);
    resolveOrdinary(g.sim, card, 'glad');
    const x = ordOf(g.sim).inlaws!;
    const seen: string[] = [];
    for (let i = 0; i < 6 && x.stage !== 'over'; i++) {
      g.state.day = x.next + 1;
      const next = inlaws.month!(g.sim);
      if (!next) break;
      seen.push(next.eventId);
      expect(`${next.body}${next.choices.map((c) => c.label + c.hint).join()}`).not.toMatch(/undefined|\{/);
      expect(resolveOrdinary(g.sim, next, next.choices[0]!.id).text).not.toBe('');
    }
    expect(seen).toEqual(['ord_inlaws:wedding', 'ord_inlaws:favour', 'ord_inlaws:favour', 'ord_inlaws:end']);
    expect(topicOf(g.sim, 'inlaws')).toBeUndefined();
  });
});
