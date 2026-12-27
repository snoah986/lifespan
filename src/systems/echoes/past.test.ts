import { describe, expect, it } from 'vitest';
import type { IncidentDraft } from '../../contracts/incidents';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { continueAsHeir } from '../../engine/heir';
import { birthDayForAge, createNpc } from '../../engine/sim';
import { deserialiseState, serialiseState } from '../../engine/state';
import { inPrison } from '../../paths/paths';
import { ensureFamily } from '../family';
import { fileIncident } from '../investigation';
import { playerHeirlooms } from '../heirlooms';
import { coldLive } from './coldCases';
import { pastLines, pastMonthly, resolvePast } from './index';
import { gone, keepsakeMonthly, leaveSomething, proofChoices, proofsOf, sources, useProof } from './keepsakes';
import { resolveStory, startStory, stories, storyMonthly, whoKnows } from './reporter';
import { awardFor } from './wrongLaw';
import { accuseYou, appealOdds, blamable, chargeSomebodyElse, freeWith, resolveWrong, wrongMonthly } from './wrongly';

const content = loadContentDir('content');
type City = 'london' | 'new_york' | 'berlin';
const COUNTRY = { london: 'UK', new_york: 'US', berlin: 'DE' } as const;
function life(seed: string, city: City = 'london', year = 1950, age = 32): Game {
  const g = Game.start(createLifeState(seed, { year, city }, content), content);
  g.state.queue = [];
  g.state.day += Math.round(age * 365.25);
  g.state.player.money = { ...g.state.player.money, units: g.state.player.money.units + g.sim.economy.averageWeeklyEarnings(COUNTRY[city], g.state.day).units * 400n };
  return g;
}
const person = (g: Game, age = 40, liking = 0) => createNpc(g.sim, g.sim.rng.npc, { birthDay: birthDayForAge(g.sim, g.sim.rng.npc, age), context: 'other', relationship: liking });
const crime = (g: Game, over: Partial<IncidentDraft> = {}) => fileIncident(g.sim, {
  kind: 'robbery', place: { where: g.state.city, neighbourhood: 'Hackney', country: g.state.country }, offenderIds: [g.state.player.id], severity: 4,
  summary: 'A post office was robbed.', evidence: [{ kind: 'forensic', strength: 10, heldBy: 'police', note: 'A glove.' }], ...over,
} as Parameters<typeof fileIncident>[1], { status: 'investigating' });
const later = (g: Game, years: number) => { g.state.day += Math.round(years * 365.25); };

describe('a reporter', () => {
  it('needs something you really did, and somebody left who knows', () => {
    const g = life('r1');
    expect(stories(g.sim)).toEqual([]);
    const x = crime(g); later(g, 2);
    expect(stories(g.sim)).toEqual([]);
    x.witnessIds.push(person(g).id);
    expect(stories(g.sim)).toEqual([x]);
    x.status = 'tried';
    expect(stories(g.sim)).toEqual([]);
  });

  it('only prints what real people told them, and friends keep quiet more than enemies', () => {
    const printed = (liking: number, grudge: number) => {
      let n = 0;
      for (let i = 0; i < 30; i++) {
        const g = life(`r2:${i}`); const a = person(g, 40, liking); const b = person(g, 50, liking); a.grudge = b.grudge = grudge;
        const x = crime(g, { witnessIds: [a.id, b.id] }); later(g, 2);
        resolveStory(g.sim, startStory(g.sim, x), 'nothing');
        for (let m = 0; m < 24; m++) { g.state.day += 30; for (const c of storyMonthly(g.sim, false)) { if (c.eventId.startsWith('story_')) resolveStory(g.sim, c, c.eventId.startsWith('story_before') ? 'ask' : 'let'); } }
        const y = g.state.echoes!.stories![0]!;
        expect(y.stage).toBe('over');
        expect([...y.talked, ...y.quiet].every((id) => whoKnows(g.sim, x).some((k) => k.id === id))).toBe(true);
        if (y.end === 'It was printed.') { n++; expect(y.talked.length).toBeGreaterThan(0); }
      }
      return n;
    };
    const friends = printed(70, 0); const enemies = printed(-40, 60);
    expect(friends).toBeLessThan(8);
    expect(enemies).toBeGreaterThan(20);
  });

  it('is gentler if you say it first, and worse if you lied', () => {
    const cost = (first: string, last?: string) => {
      const g = life('r3'); const x = crime(g, { witnessIds: [person(g).id] }); later(g, 2);
      ensureFamily(g.state).reputation = 60;
      const y = () => g.state.echoes!.stories![0]!;
      resolveStory(g.sim, startStory(g.sim, x), first);
      if (last) { y().knows = 90; y().due = 0; resolveStory(g.sim, storyMonthly(g.sim, false)[0]!, last); }
      return 60 - g.state.family!.reputation;
    };
    expect(cost('tell')).toBeLessThan(cost('nothing', 'let'));
    expect(cost('nothing', 'first')).toBeLessThan(cost('nothing', 'let'));
    expect(cost('deny', 'let')).toBeGreaterThan(cost('nothing', 'let'));
  });
});

describe('something in a drawer', () => {
  const kept = (seed: string, mine = false) => {
    const g = life(seed); const them = person(g, 35);
    const x = crime(g, { offenderIds: mine ? [g.state.player.id, them.id] : [them.id], witnessIds: mine ? [] : [g.state.player.id] });
    g.state.day += 60;
    expect(sources(g.sim)).toEqual([x]);
    const card = leaveSomething(g.sim, x);
    resolvePast(g.sim, card, 'keep');
    return { g, them, x, h: proofsOf(g.sim)[0]! };
  };
  it('puts them in court if you hand it over, unless you are in it as well', () => {
    const { g, them, x, h } = kept('k1');
    useProof(g.sim, h.id, 'police');
    expect(g.state.courtCases?.some((c) => c.incidentId === x.id && c.defendantIds.includes(them.id))).toBe(true);
    expect(gone(h)).toBe(true);
    const own = kept('k2', true);
    expect(proofChoices(own.g.sim, own.h).find((c) => c.id === 'police')!.why).toContain('You are in it too');
    expect(useProof(own.g.sim, own.h.id, 'police')).toContain('You are in it too');
  });
  it('is remembered by whoever was shown it, and is itself a crime', () => {
    const { g, them, h } = kept('k3');
    const before = g.state.incidents!.length;
    useProof(g.sim, h.id, 'show');
    expect(them.grudge).toBeGreaterThan(30);
    expect(g.state.incidents!.length).toBe(before + 1);
    expect(g.state.incidents!.at(-1)!.offenderIds).toEqual([g.state.player.id]);
  });
  it('comes to a child, who finds it and has the same choice', () => {
    const { g, x, h } = kept('k4');
    const child = createNpc(g.sim, g.sim.rng.npc, { birthDay: birthDayForAge(g.sim, g.sim.rng.npc, 25), relation: 'child', bond: 'family', context: 'family', relationship: 60 });
    const id = h.id;
    h.ownerId = child.id; h.ownerName = child.firstName;
    h.provenance.push({ day: g.state.day, kind: 'inherited', ownerId: child.id, ownerName: child.firstName, fromId: g.state.player.id, fromName: 'Their parent' });
    g.state.ended = true; g.state.player.deathDay = g.state.day;
    const heir = Game.start(continueAsHeir(g.state, child.id), content);
    heir.state.queue = [];
    let card;
    for (let m = 0; m < 120 && !card; m++) { heir.state.day += 30; card = keepsakeMonthly(heir.sim, false)[0]; }
    expect(card?.title).toBe('At the back of the drawer');
    expect(card!.body).toContain('post office');
    resolvePast(heir.sim, card!, 'burn');
    expect(gone(playerHeirlooms(heir.sim).find((i) => i.id === id)!)).toBe(true);
    expect(x.id).toBe(heir.state.incidents!.find((k) => k.id === x.id)!.id);
  });
});

describe('the wrong person in prison', () => {
  const inside = () => {
    for (let i = 0; ; i++) {
      const g = life(`w${i}`); const x = crime(g); later(g, 1);
      expect(blamable(g.sim)).toEqual([x]);
      const card = chargeSomebodyElse(g.sim, x);
      const them = g.state.npcs[card.roles.accused!]!;
      resolveWrong(g.sim, card, 'quiet');
      if (g.state.echoes!.wrongs![0]!.stage === 'inside') return { g, x, them };
    }
  };
  it('goes home when you own up, and you do not', () => {
    const { g, x } = inside();
    later(g, 4);
    const card = wrongMonthly(g.sim, false)[0]!;
    expect(card.choices.map((c) => c.id)).toContain('own');
    resolveWrong(g.sim, card, 'own');
    expect(inPrison(g.sim)).toBe(true);
    expect(x.status).toBe('closed');
    expect(pastLines(g.state).every((l) => !l.open)).toBe(true);
  });
  it('is released if proof arrives without a name', () => {
    const { g, x } = inside();
    freeWith(g.sim, x);
    expect(g.state.echoes!.wrongs![0]!.stage).toBe('over');
    expect(['investigating', 'reported']).toContain(x.status);
  });
  it('can be you: cleared or convicted, then put right, and the record goes', () => {
    let cleared = 0; let freed = 0; let never = 0;
    for (let i = 0; i < 40; i++) {
      const g = life(`y${i}`, (['london', 'new_york', 'berlin'] as const)[i % 3]!);
      const card = accuseYou(g.sim);
      expect(card.body).toContain('You did not do this');
      resolveWrong(g.sim, card, 'truth');
      if (!inPrison(g.sim)) { cleared++; continue; }
      const x = g.state.incidents!.at(-1)!;
      expect(x.offenderIds).not.toContain(g.state.player.id);
      const w = g.state.echoes!.wrongs![0]!;
      const before = g.state.player.money.units;
      for (let m = 0; m < 90 && w.stage !== 'over'; m++) { g.state.day += 30; for (const c of wrongMonthly(g.sim, false)) resolveWrong(g.sim, c, appealOdds(w) > 0.3 ? 'appeal' : 'lawyer'); }
      if (w.end !== 'Put right.') { never++; continue; }
      freed++;
      expect(inPrison(g.sim)).toBe(false);
      expect(g.state.player.flags).not.toContain('criminal_record');
      expect(g.state.justiceLedger!.some((c) => c.status === 'convicted')).toBe(false);
      expect(g.state.player.money.units).not.toBe(before);
    }
    expect(cleared).toBeGreaterThan(8);
    expect(freed).toBeGreaterThan(8);
    expect(never).toBeLessThan(freed);
  });
  it('pays what the law of the place and year says', () => {
    const at = (city: City, year: number, days: number) => { const g = life('pay', city, year - 30, 30); return { a: awardFor(g.sim, days), g }; };
    expect(at('new_york', 1975, 900).a.amount).toBeUndefined();
    expect(at('berlin', 2012, 1000).a.amount!.units).toBe(195_583n * 2500n * 1000n);
    expect(at('berlin', 2025, 100).a.amount!.units).toBe(195_583n * 7500n * 100n);
    expect(at('london', 2020, Math.round(9.9 * 365)).a.amount!.units).toBe(500_000n * 4800n);
    expect(at('london', 2020, 20 * 365).a.amount!.units).toBeGreaterThan(500_000n * 4800n);
    expect(at('london', 2020, 40 * 365).a.amount!.units).toBeLessThanOrEqual(1_000_000n * 4800n);
  });
});

describe('over whole lives', () => {
  it('is rare for quiet people, never twice for one thing, and always about something real', () => {
    const run = (kind: 'quiet' | 'busy') => {
      let opened = 0;
      for (let i = 0; i < 40; i++) {
        const g = life(`${kind}${i}`, (['london', 'new_york', 'berlin'] as const)[i % 3]!, 1950, 20);
        if (kind === 'busy') for (let k = 0; k < 3; k++) { later(g, 2); crime(g, { offenderIds: [g.state.player.id, person(g, 25).id], witnessIds: [person(g, 30).id] }); }
        for (let m = 0; m < 480; m++) {
          g.state.day += 30;
          const cards = pastMonthly(g.sim);
          expect(cards.length).toBeLessThan(3);
          for (const c of cards) { const open = c.choices.filter((o) => !o.disabled); let next: typeof cards = [c]; while (next.length) { const one = next.shift()!; next = [...next, ...(resolvePast(g.sim, one, (one === c ? open : one.choices)[m % (one === c ? open : one.choices).length]!.id).cards ?? [])]; } }
        }
        const e = g.state.echoes;
        const all = [...(e?.cold ?? []), ...(e?.stories ?? []), ...(e?.wrongs ?? [])];
        opened += all.length;
        for (const y of all) expect(g.state.incidents!.some((x) => x.id === y.incidentId)).toBe(true);
        const ids = (e?.stories ?? []).map((y) => y.incidentId);
        expect(new Set(ids).size).toBe(ids.length);
        expect(coldLive(deserialiseState(serialiseState(g.state)))).toBe(coldLive(g.state));
      }
      return opened / 40;
    };
    const quiet = run('quiet'); const busy = run('busy');
    console.log(`big returns a life: quiet ${quiet.toFixed(2)}, busy ${busy.toFixed(2)}`);
    expect(quiet).toBeLessThan(0.3);
    expect(busy).toBeGreaterThan(0.8);
    expect(busy).toBeLessThan(4);
  });
});
