/** What makes people happy, what going without does, and the rare dark road (docs/HAPPINESS_REDESIGN.md). */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../../content/loader';
import { addYears, dayFromIso } from '../../engine/calendar';
import { buildChronicle } from '../../engine/chronicle';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { createRng } from '../../engine/rng';
import { createNpc } from '../../engine/sim';
import { serialiseState, type Card } from '../../engine/state';
import { gain, lovesOf, lovesInWords, moodBase, MOST } from '../../npc/loves';
import { LOVES, LOVE_IDS, type LoveId } from '../../npc/lovesPool';
import { doOrdinary, ordinaryMonthly, resolveOrdinary, topicOf } from './index';
import { loseControlOfUrge } from './dark';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });
function life(seed: string, age = 30, on = '2005-06-01'): Game {
  const day = dayFromIso(on);
  const g = Game.start(createLifeState(seed, { year: Number(on.slice(0, 4)) - age, city: 'london' }, content), content);
  g.state.queue = [];
  g.state.day = day;
  g.state.player.birthDay = addYears(day, -age) - 100;
  g.state.player.money = { ...g.state.player.money, units: 40_000_000n };
  return g;
}
const only = (g: Game, ids: LoveId[], fed = 40): void => { const l = lovesOf(g.state, g.state.player); l.held = []; delete l.empty; for (const id of ids) gain(l, id, g.state.day, fed); };
/** A month of ordinary life. Cards are handed back, and answered with `say`. */
function months(g: Game, n: number, say: (c: Card) => string | undefined = () => undefined): Card[] {
  const out: Card[] = [];
  for (let i = 0; i < n; i++) {
    g.state.day += 31; g.state.player.birthDay += 31;
    for (const c of ordinaryMonthly(g.sim)) { out.push(c); const a = say(c); if (a && c.choices.some((x) => x.id === a && !x.disabled)) resolveOrdinary(g.sim, c, a); }
    g.state.queue = [];
  }
  return out;
}

describe('what people love', () => {
  it('is up to five of a pool of more than thirty, for everybody, and differs', () => {
    expect(LOVE_IDS.length).toBeGreaterThanOrEqual(30);
    const sizes = new Set<number>(); const kinds = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const l = lovesOf(life(`pool-${i}`).state, life(`pool-${i}`).state.player);
      expect(l.held.length).toBeLessThanOrEqual(MOST);
      if (!l.held.length) expect(l.empty).toBeDefined();
      sizes.add(l.held.length); kinds.add(l.held.map((h) => h.id).sort().join());
    }
    expect(sizes.size).toBeGreaterThanOrEqual(4);
    expect(kinds.size).toBeGreaterThan(40);
  });
  it('makes the same life feel different to two people', () => {
    const mood = (ids: LoveId[]) => {
      const g = life('same-life');
      only(g, ids);
      doOrdinary(g.sim, 'loves:time:nature');
      g.state.ordinary!.inner!.time = [{ id: 'nature', since: g.state.day }] as never;
      months(g, 16); // Short enough that nobody has time to grow into something new.
      return moodBase(g.state.player, 31);
    };
    expect(mood(['nature'])).toBeGreaterThan(mood(['fame']) + 12);
  });
  it('is found out by doing, and the dark ones are never named while anybody is alive', () => {
    const g = life('dark-quiet', 40);
    only(g, ['cruelty', 'control'], 60);
    for (const h of lovesOf(g.state, g.state.player).held) h.known = true;
    const live = ['loves', 'mind', 'hold', 'dark'].flatMap((id) => { const t = topicOf(g.sim, id as never); return t ? [t.title, ...t.lines, ...(t.rows ?? []).map((r) => `${r.who} ${r.text}`), ...t.deeds.flatMap((d) => [d.label, d.hint ?? ''])] : []; }).join('\n');
    for (const id of ['cruelty', 'control'] as const) expect(live.toLowerCase()).not.toContain(LOVES[id].label.toLowerCase());
    const n = Object.values(g.state.npcs)[0]!;
    n.loves = { held: [{ id: 'cruelty', since: 0, fed: 50 }] };
    expect(lovesInWords(g.state, n).join()).not.toMatch(/hurt|cruel/i);
    g.state.player.deathDay = g.state.day;
    expect(buildChronicle(g.state).loves.map((l) => l.id)).toEqual(['cruelty', 'control']);
  });
  it('loads a save from before any of this', () => {
    const g = life('old-save');
    delete g.state.player.loves;
    for (const n of Object.values(g.state.npcs)) delete n.loves;
    if (g.state.ordinary) { delete g.state.ordinary.inner; delete g.state.ordinary.dark; }
    const back = Game.load(serialiseState(g.state), content);
    months(back, 3);
    expect(back.state.player.loves).toBeDefined();
  });
  it('is the same twice', () => {
    const run = () => { const g = life('twice', 35); months(g, 60, (c) => c.choices[0]?.id); return serialiseState(g.state); };
    expect(run()).toBe(run());
  });
});

describe('going without', () => {
  it('is a slow slide, said out loud before anything comes of it', () => {
    const g = life('slide');
    only(g, ['fame', 'power', 'romance'], 5);
    const cards = months(g, 30, () => 'on').map((c) => c.eventId);
    const flat = cards.findIndex((x) => /loves:flat/.test(x));
    expect(flat).toBeGreaterThanOrEqual(0);
    expect(cards.findIndex((x) => /loves:low/.test(x))).toBeGreaterThan(flat);
  });
  it('never loses control without three warnings first', () => {
    for (const love of ['gambling', 'fighting', 'cruelty'] as const) {
      const g = life(`slip-${love}`, 30);
      only(g, [love], 0);
      let warned = 0; let slipped = false;
      months(g, 240, (c) => {
        if (new RegExp(`loves:warn:${love}`).test(c.eventId)) { warned++; return 'sit'; }
        if (/loves:slip|dark:done/.test(c.eventId) && !slipped) { slipped = true; expect(warned).toBeGreaterThanOrEqual(3); }
        return undefined;
      });
      expect(slipped).toBe(true);
    }
  });
});

describe('the dark road', () => {
  it('is closed to anybody under eighteen', () => {
    const g = life('young', 16);
    only(g, ['cruelty', 'control'], 0);
    expect(loseControlOfUrge(g.sim)).toBeUndefined();
    const cards = months(g, 18, () => 'sit');
    expect(cards.some((c) => /dark:|warn:(cruelty|control)/.test(c.eventId))).toBe(false);
    expect(topicOf(g.sim, 'dark')).toBeUndefined();
  });
  it('can be left by telling somebody, for good', () => {
    const g = life('told', 30);
    only(g, ['cruelty'], 0);
    months(g, 240, (c) => (/warn:cruelty/.test(c.eventId) ? 'tell' : undefined));
    expect(g.state.ordinary?.dark?.victims ?? []).toHaveLength(0);
  });
  it('leaves an adult with a name, a family who remember, and a detective who gets there', () => {
    let caught = 0;
    for (let i = 0; i < 6; i++) {
      const g = life(`hunted-${i}`, 30);
      only(g, ['cruelty'], 0);
      for (let k = 0; k < 4; k++) { const c = loseControlOfUrge(g.sim)!; expect(c.body).not.toMatch(/blood|knife|strangl|undefined/); g.state.day += 200; g.state.player.birthDay += 200; }
      for (const v of g.state.ordinary!.dark!.victims) {
        const dead = g.state.npcs[v.npcId]!;
        expect(dead.deathDay! - dead.birthDay).toBeGreaterThanOrEqual(18 * 365);
        expect(g.state.npcs[v.familyId!]!.grudge).toBe(20);
      }
      months(g, 360, (c) => (/dark:knock/.test(c.eventId) ? 'deny' : /dark:linked/.test(c.eventId) ? 'watch' : undefined));
      if (g.state.ordinary!.dark!.caught !== undefined) { caught++; expect(g.state.player.paths.crime.busy).toBe('prison'); }
    }
    expect(caught).toBeGreaterThanOrEqual(4);
  });
});

it('nobody in a hold is ever without a way out, and nobody in one is a child', () => {
  const g = life('hold', 30);
  const mate = createNpc(g.sim, createRng('hold-mate', 'npc'), { birthDay: addYears(g.state.day, -31), context: 'other', bond: 'partner', relationship: 70 });
  Object.assign(mate.attributes, { darkTriadPotential: 20, empathy: 1 });
  mate.loves = { held: [{ id: 'control', since: 0, fed: 0 }] };
  const cards = months(g, 240);
  const hold = cards.filter((c) => /hold:/.test(c.eventId) && c.choices.length);
  for (const c of hold) expect(c.choices.some((x) => !x.disabled)).toBe(true);
  const t = topicOf(g.sim, 'hold');
  if (g.state.ordinary?.hold) expect(t!.deeds.some((d) => !d.reason)).toBe(true);
  const kid = life('hold-kid', 15);
  expect(months(kid, 24).some((c) => /hold:/.test(c.eventId))).toBe(false);
});
