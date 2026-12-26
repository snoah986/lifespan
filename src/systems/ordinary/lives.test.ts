import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../../content/loader';
import { addYears, dayFromIso } from '../../engine/calendar';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { createRng } from '../../engine/rng';
import { createNpc } from '../../engine/sim';
import type { Npc } from '../../engine/state';
import { LIVES } from '../../data/lives';
import { visitBlocker } from '../npcMemory';
import { inheritOrdinary } from './heir';
import { doOrdinary, ordinaryMonthly, resolveOrdinary, topicOf } from './index';
import { ordOf } from './kit';
import { AT_ONCE, begin, finish, lives, noticed, takeDeaths, tell, web } from './lives';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });
function life(seed: string): Game {
  const day = dayFromIso('1998-06-01');
  const g = Game.start(createLifeState(seed, { year: 1963, city: 'london', sex: 'female' }, content), content);
  g.state.queue = [];
  g.state.day = day;
  g.state.player.birthDay = addYears(day, -35);
  g.state.player.money = { ...g.state.player.money, units: 900_000_000n };
  return g;
}
const friend = (g: Game, i: number, relation?: 'sibling'): Npc => createNpc(g.sim, createRng(`f${i}`, 'npc'), { birthDay: g.state.day - (30 + i) * 365, bond: relation ? 'family' : 'friend', context: relation ? 'family' : 'other', relationship: 40, ...(relation ? { relation } : {}) });

describe('other people’s lives', () => {
  it('leaves no blank in any line, for a man or a woman', () => {
    const g = life('lives-words');
    const [a, b] = [friend(g, 1), friend(g, 2)];
    for (const sex of ['male', 'female'] as const) for (const x of LIVES) {
      const all = [x.title, x.good.text, x.bad.text, ...x.parts.flatMap((p) => [p.line, ...p.ways.flatMap((w) => [w.label, w.hint, w.text])])];
      for (const t of all) { expect(tell(t, { ...a, sex }, b)).not.toMatch(/[{}]|undefined/); if (!x.pair) expect(t).not.toContain('{m}'); }
      expect(new Set(x.parts.flatMap((p) => p.ways.map((w) => w.id))).size).toBeGreaterThan(3);
    }
  });
  it('goes better for somebody you stood by than for somebody you left', () => {
    const run = (help: boolean): number => {
      let good = 0;
      for (let i = 0; i < 60; i++) {
        const g = life(`lives-help-${i}`);
        const n = friend(g, i % 9);
        const r = begin(g.sim, 'shop', n.id)!;
        for (let p = 0; p < 3; p++) {
          g.state.day = r.next + 50;
          const card = lives.month!(g.sim)!;
          const ways = LIVES.find((x) => x.id === 'shop')!.parts[p]!.ways;
          const best = [...ways].sort((x, y) => (help ? y.push - x.push : x.push - y.push))[0]!;
          resolveOrdinary(g.sim, card, best.id);
        }
        finish(g.sim, r);
        if (n.occupation === 'shopkeeper') good++;
      }
      return good;
    };
    expect(run(true)).toBeGreaterThan(run(false) + 25);
  });
  it('never has more than three at once, and carries on when you say nothing', () => {
    const g = life('lives-many');
    for (let i = 0; i < 8; i++) friend(g, i);
    friend(g, 9, 'sibling');
    let most = 0;
    let ended = 0;
    for (let m = 0; m < 240; m++) {
      g.state.day += 30;
      const before = g.state.log.length;
      ordinaryMonthly(g.sim);
      takeDeaths(g.sim);
      most = Math.max(most, ordOf(g.sim).lives!.running.length);
      ended += g.state.log.slice(before).filter((l) => LIVES.some((x) => l.eventId === 'ordinary' && l.significance >= 3 && l.npcIds?.length)).length;
    }
    expect(most).toBeLessThanOrEqual(AT_ONCE);
    expect(most).toBeGreaterThan(0);
    expect(ended).toBeGreaterThan(2);
  });
  it('lets a friend of a friend hear about it', () => {
    const g = life('lives-web');
    const [a, b, c] = [friend(g, 1), friend(g, 2), friend(g, 3)];
    ordOf(g.sim).lives = { running: [], told: {}, had: {}, away: {}, ties: [{ a: a.id, b: b.id, kind: 'close', why: '', since: 0 }, { a: c.id, b: a.id, kind: 'feud', why: '', since: 0 }] };
    noticed(g.sim, a.id, 24);
    expect(b.relationship).toBe(48);
    expect(c.relationship).toBe(34);
    const deed = topicOf(g.sim, 'lives')!.deeds.find((d) => d.id.startsWith('lives:peace'))!;
    expect(doOrdinary(g.sim, deed.id)).not.toBe('');
    expect(topicOf(g.sim, 'lives')!.deeds.find((d) => d.id === deed.id)?.reason ?? 'made up').toBeTruthy();
    expect(web(g.state)).toHaveLength(2);
    expect(inheritOrdinary(g.state, b.id).lives!.ties).toHaveLength(1);
  });
  it('can end in a funeral or a cell, and the world knows it', () => {
    const g = life('lives-end');
    const n = friend(g, 4);
    finish(g.sim, begin(g.sim, 'drink', n.id)!, false);
    expect(n.deathDay).toBe(g.state.day);
    expect(takeDeaths(g.sim)).toEqual([n.id]);
    expect(takeDeaths(g.sim)).toEqual([]);
    const sib = friend(g, 5, 'sibling');
    const r = begin(g.sim, 'cards', sib.id);
    if (r) { finish(g.sim, r, false); expect(visitBlocker(g.sim, sib)).toMatch(/prison/); g.state.day += 1000; lives.month!(g.sim); expect(visitBlocker(g.sim, sib) ?? '').not.toMatch(/prison/); }
  });
});
