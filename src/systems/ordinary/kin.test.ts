import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../../content/loader';
import { addYears, dayFromIso } from '../../engine/calendar';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { createRng } from '../../engine/rng';
import { createNpc } from '../../engine/sim';
import { serialiseState, type Npc } from '../../engine/state';
import { knownIlls, settleKin, unsaidIll, type Ill } from '../../npc/heredity';
import type { City } from '../../world/historyTypes';
import { bookBlocker } from '../doctor';
import { elders } from './elders';
import { inheritOrdinary } from './heir';
import { doOrdinary, ordinaryMonthly, resolveOrdinary, topicOf } from './index';
import { kin } from './kin';
import { ordOf } from './kit';

import { startStory } from './talk';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });
function life(seed: string, on = '2000-06-01', age = 40, city: City = 'london'): Game {
  const day = dayFromIso(on);
  const game = Game.start(createLifeState(seed, { year: Math.max(1945, Number(on.slice(0, 4)) - age), city, sex: 'female' }, content), content);
  const s = game.state;
  s.queue = [];
  s.day = day;
  s.player.birthDay = addYears(day, -age) - 100;
  s.player.money = { ...s.player.money, units: 400_000_000n };
  return game;
}
const mum = (g: Game): Npc => Object.values(g.state.npcs).find((n) => n.relation === 'mother')!;
const page = (g: Game) => topicOf(g.sim, 'kin')!;
const words = (g: Game): string => { const t = page(g); return [...t.lines, ...(t.rows ?? []).flatMap((r) => [r.who, r.name, r.text]), ...t.deeds.flatMap((d) => [d.label, d.hint ?? '', d.reason ?? ''])].join('\n'); };
const has = (g: Game, id: string): boolean => page(g).deeds.some((d) => d.id === id);
/** Give somebody an illness, on the record. */
const give = (g: Game, id: string, c: Ill, hush = false, years = 3): void => { const k = settleKin(g.sim); k.people[id]!.ill[c] = { since: g.state.day - years * 365, known: g.state.day - years * 365, ...(hush ? { hush: true } : {}) }; };

describe('family health', () => {
  it('shows what has been said, and nothing about what has not', () => {
    const g = life('kin-page');
    const m = mum(g);
    give(g, m.id, 'breast');
    expect(words(g)).toMatch(/Your mother/);
    expect(words(g)).toMatch(/Breast cancer, in 1997/);
    give(g, m.id, 'huntington', true);
    expect(words(g)).not.toMatch(/Huntington/);
    expect(unsaidIll(g.state, m.id)).toBe('huntington');
  });
  it('never shows a number, a chance or a genotype', () => {
    for (let i = 0; i < 12; i++) {
      const g = life(`kin-leak-${i}`, i % 2 ? '1975-06-01' : '2012-06-01', 45, (['london', 'new_york', 'berlin'] as const)[i % 3]);
      const k = settleKin(g.sim);
      Object.assign(k.people[g.state.player.id]!.g.one, { hd: 1, brca: 1, fh: 1, cf: 1 });
      give(g, mum(g).id, 'huntington');
      expect(words(g)).not.toMatch(/%|risk|per cent|chance|poly|carrier|gene for|\d\.\d\d(?!\.)(?=[^,]*likely)|undefined|NaN/i);
    }
  });
  it('is not changed by being looked at', () => {
    const g = life('kin-look');
    const before = serialiseState(g.state);
    page(g);
    expect(serialiseState(g.state)).toBe(before);
  });
  it('does not know what somebody still living will die of, or have', () => {
    const g = life('kin-later');
    const k = settleKin(g.sim);
    const id = Object.keys(k.people).find((x) => x.startsWith('v:'))!;
    Object.assign(k.people[id]!.self!, { deathDay: g.state.day + 4000, deathCause: 'of heart disease' });
    k.people[id]!.ill = { dementia: { since: g.state.day + 900, known: g.state.day + 900 } };
    k.known[id] = ['story'];
    expect(knownIlls(g.state, k, id)).toEqual([]);
    expect(page(g).rows!.every((r) => r.text.length > 0)).toBe(true);
    expect(words(g)).toMatch(/Well, as far as anybody has said/);
  });
  it('an older relative remembers what people died of', () => {
    const g = life('kin-ask');
    mum(g).relationship = 95;
    const before = page(g).rows!.filter((r) => /Nobody has said/.test(r.text)).length;
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < 12; i++) { if (has(g, `kin:ask:${mum(g).id}`)) doOrdinary(g.sim, `kin:ask:${mum(g).id}`); g.state.day += 310; }
    expect(page(g).rows!.filter((r) => /Nobody has said/.test(r.text)).length).toBeLessThan(before);
  });
  it('says nothing to a small child', () => expect(topicOf(life('kin-tot', '2000-06-01', 6).sim, 'kin')).toBeUndefined());
});

describe('tests', () => {
  it('do not exist before they existed', () => {
    for (const [on, there] of [['1992-06-01', false], ['1994-06-01', true]] as const) {
      const g = life('kin-test', on);
      give(g, mum(g).id, 'huntington');
      expect(has(g, 'kin:test:hd')).toBe(false); // not until a doctor has heard
      doOrdinary(g.sim, 'kin:doctor:');
      expect(has(g, 'kin:test:hd')).toBe(there);
    }
    const g = life('kin-brca', '1996-06-01', 40, 'berlin');
    give(g, mum(g).id, 'ovary');
    doOrdinary(g.sim, 'kin:doctor:');
    expect(has(g, 'kin:test:brca')).toBe(false);
    g.state.day += 1000;
    expect(has(g, 'kin:test:brca')).toBe(true);
    expect(has(g, 'kin:guard:')).toBe(false);
    expect(has(life('kin-early', '1980-06-01'), 'kin:guard:')).toBe(false);
  });
  it('answer truly, may be left shut, and a yes is a secret until it is told', () => {
    for (const yes of [true, false]) {
      const g = life('kin-env');
      const s = g.state;
      const k = settleKin(g.sim);
      const child = createNpc(g.sim, createRng('kid', 'npc'), { birthDay: addYears(s.day, -18), parents: [s.player], relation: 'child', bond: 'family', relationship: 50 });
      if (yes) k.people[s.player.id]!.g.one.hd = 1; else delete k.people[s.player.id]!.g.one.hd;
      give(g, mum(g).id, 'huntington');
      doOrdinary(g.sim, 'kin:doctor:');
      expect(doOrdinary(g.sim, 'kin:test:hd')).toMatch(/counsellor/);
      s.day += 200;
      const card = kin.month!(g.sim)!;
      expect(card.eventId).toBe('ord_kin:envelope');
      expect(resolveOrdinary(g.sim, card, 'drawer_hd').text).toMatch(/drawer/);
      expect(words(g)).toMatch(/it is not open/);
      expect(doOrdinary(g.sim, 'kin:open:hd')).toMatch(yes ? /says yes/ : /says no/);
      const o = ordOf(g.sim);
      expect(o.secrets.some((x) => x.kind === 'illness' && x.mine && !x.told)).toBe(yes);
      if (!yes) continue;
      expect(inheritOrdinary(s, child.id).secrets.find((x) => x.kind === 'illness')).toMatchObject({ mine: false, known: false, cond: 'huntington' });
      expect(doOrdinary(g.sim, 'kin:tell:child')).toMatch(child.firstName);
      expect(o.secrets.find((x) => x.kind === 'illness')!.told).toBe(true);
      expect(k.people[child.id]!.warned).toBe(true);
    }
  });
  it('a couple who both carry it can ask for a child who would not have it, and get one', () => {
    const g = life('kin-couple', '2005-06-01', 30);
    const s = g.state;
    const mate = createNpc(g.sim, createRng('m', 'npc'), { sex: 'male', birthDay: s.player.birthDay, bond: 'spouse', relationship: 70 });
    const k = settleKin(g.sim);
    for (const id of [s.player.id, mate.id]) k.people[id]!.g.one.cf = 1;
    give(g, mum(g).id, 'cystic');
    expect(doOrdinary(g.sim, `kin:couple:${mate.id}`)).toMatch(/both carry it/);
    expect(doOrdinary(g.sim, 'kin:careful:')).not.toBe('Not now.');
    s.day += 400;
    for (let i = 0; i < 25; i++) { const n = createNpc(g.sim, createRng(`c${i}`, 'npc'), { birthDay: s.day, parents: [s.player, mate], relation: 'child', bond: 'family' }); settleKin(g.sim); expect(k.people[n.id]!.g.one.cf ?? 0).toBeLessThan(2); }
  });
});

describe('where it meets the rest of the family', () => {
  it('a check-up finds what cannot be felt, and the doctor deals with it', () => {
    const g = life('kin-check', '1995-06-01', 55);
    const k = settleKin(g.sim);
    const me = k.people[g.state.player.id]!;
    me.ill = { diabetes: { since: g.state.day - 300 } };
    for (let i = 0; i < 5 && me.ill.diabetes!.known === undefined; i++) { doOrdinary(g.sim, 'kin:check:'); if (me.ill.diabetes!.known === undefined) g.state.day += 370; }
    expect(me.ill.diabetes!.known).toBeDefined();
    expect(g.state.care!.found!.id).toBe('diabetes');
  });
  it('a hushed illness can be a secret, and three clues say what it was', () => {
    const g = life('kin-secret');
    const s = g.state;
    const m = mum(g);
    ordOf(g.sim).secrets.push({ id: 'k', kind: 'illness', holderId: m.id, holder: m.firstName, year: 1962, clues: 2, aboutId: m.id, cond: 'huntington', who: 'your mother', what: 'Huntington’s' });
    ordOf(g.sim).secretsSet = true;
    give(g, m.id, 'huntington', true);
    for (let i = 0; i < 30 && !ordOf(g.sim).secrets[0]!.known; i++) { doOrdinary(g.sim, 'secrets:drawer:'); s.day += 400; }
    expect(ordOf(g.sim).secrets[0]!.known).toBe(true);
    expect(knownIlls(s, settleKin(g.sim), m.id)).toContain('huntington');
  });
  it('a story that somebody is ill comes from a real illness, and looking into it gives it a name', () => {
    const g = life('kin-talk');
    const m = mum(g);
    give(g, m.id, 'bowel', true);
    const st = startStory(g.sim, { kind: 'ill', aboutId: m.id, truth: true, first: ['you'] })!;
    expect(words(g)).toMatch(/People say there is something/);
    let said = '';
    for (let i = 0; i < 20 && !st.checked; i++) { said = doOrdinary(g.sim, `talk:check:${st.id}`); g.state.day += 40; }
    expect(said).toMatch(/bowel cancer/);
    expect(words(g)).toMatch(/Bowel cancer/);
  });
  it('looking after a parent reads what is the matter with them', () => {
    const g = life('kin-elder', '2000-06-01', 50);
    const m = mum(g);
    ordOf(g.sim).care.push({ npcId: m.id, need: 30, plan: 'visits', since: g.state.day });
    settleKin(g.sim).people[m.id]!.ill = {};
    expect(elders.topic(g.sim)!.lines[0]).not.toMatch(/fridge/);
    give(g, m.id, 'dementia');
    expect(elders.topic(g.sim)!.lines[0]).toMatch(/fridge/);
  });
  it('news of a parent is told to a child as a child would hear it', () => {
    const g = life('kin-young', '1990-06-01', 11);
    const m = mum(g);
    give(g, m.id, 'breast', false, 0);
    g.state.kin!.news.push({ id: m.id, c: 'breast' });
    const card = ordinaryMonthly(g.sim).find((c) => c.eventId === 'ord_kin:young')!;
    expect(card.body).not.toMatch(/cancer/);
    for (const c of card.choices) expect(resolveOrdinary(g.sim, card, c.id).text).toBeTruthy();
  });
  it('free treatment is free to somebody in debt, and debts change money when you change country', () => {
    const g = life('kin-debt', '1995-06-01', 45);
    const s = g.state;
    s.player.money = { ...s.player.money, units: -4_000_000n };
    expect(bookBlocker(g.sim) ?? '').not.toMatch(/pay/);
    ordOf(g.sim).shark = { npcId: mum(g).id, owed: { currency: 'USD', units: 50_000n }, since: s.day, missed: 0 };
    ordinaryMonthly(g.sim);
    expect(ordOf(g.sim).shark?.owed.currency ?? 'GBP').toBe('GBP');
  });
});
