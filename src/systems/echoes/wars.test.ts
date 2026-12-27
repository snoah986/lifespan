import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { birthDayForAge, createNpc } from '../../engine/sim';
import { aftermathMonthly, resolveAftermath } from './aftermath';
import { pastMonthly, resolvePast } from './index';
import { callInquiry, inquiryMonthly, resolveInquiry, subjects } from './inquiry';

const content = loadContentDir('content');
/** A soldier in a war, with three people beside them and somebody in charge. */
function soldier(seed: string, city: 'london' | 'new_york' | 'berlin' = 'london', place = 'Iraq'): Game {
  const g = Game.start(createLifeState(seed, { year: 1980, city }, content), content);
  g.state.queue = [];
  g.state.day += Math.round(24 * 365.25);
  const s = g.state;
  const make = (age: number) => { const n = createNpc(g.sim, g.sim.rng.npc, { birthDay: birthDayForAge(g.sim, g.sim.rng.npc, age), context: 'work', relationship: 50 }); return n.id; };
  s.player.paths.military.active = true; s.player.paths.military.busy = 'deployment';
  s.uniform = { as: 'military', branch: 'army', unit: 'the third', base: 'somewhere', near: false, since: s.day, commanderId: make(38), mateIds: [make(24), make(25), make(23)], contactIds: [], lostIds: [], tours: [{ place, from: s.day, war: true }] };
  return g;
}
const goHome = (g: Game) => { g.state.uniform!.tours[0]!.to = g.state.day; g.state.player.paths.military.busy = undefined; g.state.player.paths.military.active = false; };
const orderFor = (g: Game) => { for (let m = 0; m < 400; m++) { g.state.day += 1; const c = aftermathMonthly(g.sim, false)[0]; if (c) return c; } throw new Error('no order'); };

describe('one order', () => {
  it('comes once, and what you did is on file with real people who saw it', () => {
    for (const choice of ['do', 'refuse', 'report'] as const) {
      const g = soldier(`o-${choice}`);
      const card = orderFor(g);
      expect(card.title).toBe('An order');
      resolveAftermath(g.sim, card, choice);
      const x = g.state.incidents!.at(-1)!;
      expect(x.offenderIds.includes(g.state.player.id)).toBe(choice === 'do');
      expect(x.offenderIds).toContain(g.state.uniform!.commanderId);
      expect(x.witnessIds).toEqual(expect.arrayContaining(g.state.uniform!.mateIds));
      expect(x.status).toBe(choice === 'report' ? 'reported' : 'unreported');
      for (let m = 0; m < 200; m++) { g.state.day += 1; expect(aftermathMonthly(g.sim, false)).toEqual([]); }
    }
  });
});

describe('coming home', () => {
  it('is different for each of them, and help changes how it ends', () => {
    const run = (help: boolean) => {
      let mended = 0; let lost = 0;
      for (let i = 0; i < 25; i++) {
        const g = soldier(`h${i}`); goHome(g);
        for (let m = 0; m < 200; m++) { g.state.day += 30; for (const c of aftermathMonthly(g.sim, false)) { const pick = help ? c.choices[0]! : c.choices.at(-1)!; expect(resolveAftermath(g.sim, c, pick.id)).not.toBe(''); } }
        for (const m of g.state.echoes!.home!.mates) { if (m.carry === 'mended') mended++; if (m.carry === 'lost') lost++; expect(g.state.npcs[m.id]).toBeDefined(); }
        expect(new Set(g.state.echoes!.home!.mates.map((m) => m.carry)).size).toBeGreaterThan(0);
      }
      return { mended, lost };
    };
    const kind = run(true); const cold = run(false);
    expect(kind.mended).toBeGreaterThan(8); expect(kind.lost).toBe(0);
    expect(cold.lost).toBeGreaterThan(8); expect(cold.mended).toBe(0);
  });

  it('can bring a family from the place you were sent, who become a witness to what was done there', () => {
    let seen = 0;
    for (let i = 0; i < 30 && !seen; i++) {
      const g = soldier(`f${i}`); resolveAftermath(g.sim, orderFor(g), 'do'); goHome(g);
      const x = g.state.incidents!.at(-1)!;
      for (let m = 0; m < 260; m++) {
        g.state.day += 30;
        for (const c of aftermathMonthly(g.sim, false)) {
          resolveAftermath(g.sim, c, c.choices[0]!.id);
          if (c.eventId.endsWith('known')) { seen++; expect(x.witnessIds).toContain(c.roles.newcomer); expect(g.state.npcs[c.roles.newcomer!]!.surname).toMatch(/^(Al-|Saleh)/); }
        }
      }
    }
    expect(seen).toBe(1);
  });
});

describe('a public inquiry', () => {
  const called = (seed: string, order: 'do' | 'refuse') => {
    const g = soldier(seed); resolveAftermath(g.sim, orderFor(g), order); goHome(g);
    expect(subjects(g.sim)).toEqual([]);
    g.state.day += 4 * 365;
    const x = subjects(g.sim)[0]!;
    return { g, x, card: callInquiry(g.sim, x) };
  };
  const give = (g: Game, card: ReturnType<typeof callInquiry>, how: string) => {
    let told = resolveInquiry(g.sim, card, 'read');
    let days = 0;
    while (told.cards?.length) { days++; told = resolveInquiry(g.sim, told.cards[0]!, how); }
    expect(days).toBe(3);
    const q = g.state.echoes!.inquiries![0]!;
    for (let m = 0; m < 40 && q.stage !== 'over'; m++) { g.state.day += 30; inquiryMonthly(g.sim, false); }
    expect(q.stage).toBe('over');
    return q;
  };
  it('believes the truth, and puts whoever gave the order in court', () => {
    const { g, x, card } = called('q1', 'refuse');
    const q = give(g, card, 'truth');
    expect(q.end).toBe('The report believed you.');
    expect(q.named).toBe(g.state.uniform!.commanderId);
    expect(g.state.courtCases?.some((c) => c.incidentId === x.id && !c.defendantIds.includes(g.state.player.id))).toBe(true);
  });
  it('often finds out a lie, and that is a crime of its own', () => {
    let caught = 0;
    for (let i = 0; i < 20; i++) {
      const { g, card } = called(`q2${i}`, 'do');
      if (give(g, card, 'lie').end === 'The report says you lied.') { caught++; expect(g.state.incidents!.at(-1)!.summary).toContain('not true'); }
    }
    expect(caught).toBeGreaterThan(8); expect(caught).toBeLessThan(20);
  });
});

describe('all of it together', () => {
  it('never piles up on one soldier', () => {
    let cards = 0; const lives = 24;
    for (let i = 0; i < lives; i++) {
      const g = soldier(`all${i}`, (['london', 'new_york', 'berlin'] as const)[i % 3]!, 'Afghanistan');
      for (let m = 0; m < 12 * 45; m++) {
        if (m === 12) goHome(g);
        g.state.day += 30;
        const now = pastMonthly(g.sim);
        cards += now.length;
        expect(now.length).toBeLessThan(3);
        let next = now;
        while (next.length) { const c = next[0]!; const open = c.choices.filter((o) => !o.disabled); next = [...next.slice(1), ...(resolvePast(g.sim, c, open[(m + i) % open.length]!.id).cards ?? [])]; }
      }
    }
    console.log(`cards a soldier's life: ${(cards / lives).toFixed(1)}`);
    expect(cards / lives).toBeGreaterThan(3);
    expect(cards / lives).toBeLessThan(16);
  });
});
