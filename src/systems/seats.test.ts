import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { SEATS } from '../data/bigJobs/seats';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { deserialiseState, serialiseState, type SeatId } from '../engine/state';
import { foundBusiness } from '../world/business';
import { addMoney } from '../engine/sim';
import { fill } from './bigJobs';
import { person, weeks } from './ordinary/kit';
import { SEAT_IDS, seatPowers, seatRung, seatView, seatsMonthly, settleSeat, useSeatPower } from './seats';

const content = loadContentDir('content');
function life(seed: string, id: SeatId, rank = 3): Game {
  const g = Game.start(createLifeState(seed, { year: 1960, city: 'london' }, content), content);
  const s = g.state;
  s.queue = [];
  s.day += Math.round(30 * 365.25);
  addMoney(g.sim, weeks(g.sim, 400));
  if (id === 'spy') Object.assign(s.player.paths.intelligence, { active: true, rank });
  if (id === 'crime') Object.assign(s.player.paths.crime, { active: true, rank });
  if (id === 'performer') Object.assign(s.player.paths.fame, { active: true, rank, lane: 'music' });
  if (id === 'royal') s.royalty = { active: true, country: 'UK', house: 'Ashcombe', rank: 'monarch', title: 'King', legitimacy: 60, publicApproval: 50, powers: 'ceremonial', scandals: 0, republicanPressure: 10, loyalistPressure: 30, marriedIn: false, disinherited: false, treasuryWeeks: 10 };
  if (id === 'business') foundBusiness(g.sim, 'Test and Sons', 'retail', weeks(g.sim, 100));
  if (id === 'sport') s.sport = { sportId: 'boxing', skills: {}, potentialHidden: 10, isMainCareer: true, clubs: [], events: [], career: { stage: 'professional', seasonYear: 1990, form: 50, trainingLoad: 10, season: { appearances: 0, wins: 0, losses: 0, income: { currency: 'GBP', units: 0n } } } };
  if (id === 'football') s.player.football = { tier: 4, trust: 50, mood: 50, form: 50, me: { events: [], clubs: [], fullTime: true, contract: { clubId: 'x' } } } as never;
  return g;
}

describe('the words', () => {
  it('give every life work on every rung, and five choices or more of every kind', () => {
    const g = life('words', 'spy');
    const n = person(g.sim, g.sim.rng.npc, { from: 40, to: 41, sex: 'female' });
    for (const id of SEAT_IDS) {
      const seat = SEATS[id];
      expect(seat.powers.length, id).toBeGreaterThanOrEqual(5);
      for (const k of ['climb', 'country', 'quiet']) expect(seat.powers.some((p) => p.group === k), `${id} ${k}`).toBe(true);
      expect(new Set([...seat.powers.map((p) => p.id)]).size, id).toBe(seat.powers.length);
      for (const w of [...seat.powers, ...seat.matters.flatMap((m) => m.ways)]) if (w.odds !== undefined) expect(w.bad, `${id} ${w.id}`).toBeDefined();
      for (const m of seat.matters) {
        expect(m.ways.length, `${id} ${m.id}`).toBeGreaterThanOrEqual(3);
        expect(m.ages[0], `${id} ${m.id}`).toBeGreaterThanOrEqual(16);
        for (const t of [m.body, ...m.ways.flatMap((w) => [w.label, w.hint, w.good.text, w.bad?.text ?? ''])]) expect(fill(t, n), t).not.toMatch(/[{}]|undefined/);
      }
      for (const p of seat.powers) expect([p.hint, p.good.text, p.bad?.text ?? ''].join(' '), p.id).not.toMatch(/[{}]/);
      const seen = [...new Set(seat.matters.flatMap((m) => m.from))];
      expect(seen.length, id).toBeGreaterThan(1);
    }
  });
});

describe('each life', () => {
  it('has a place on its own page, reads without writing, and survives a save', () => {
    for (const id of SEAT_IDS) {
      const g = life(`read${id}`, id);
      const before = serialiseState(g.state);
      expect(seatRung(g.sim, id), id).toBeDefined();
      seatView(g.sim, id); expect(seatPowers(g.sim, id).length, id).toBeGreaterThanOrEqual(5);
      expect(serialiseState(g.state), id).toBe(before);
      for (const p of seatPowers(g.sim, id)) {
        const r = useSeatPower(g.sim, id, p.id);
        expect(r.ok, `${id} ${p.id}`).toBe(!p.reason);
        if (r.ok) expect(useSeatPower(g.sim, id, p.id).ok, `${id} ${p.id} twice`).toBe(false);
      }
      expect(deserialiseState(serialiseState(g.state)).seats?.[id]).toEqual(g.state.seats![id]);
    }
  });
  it('is closed to everybody else', () => {
    const g = Game.start(createLifeState('plain', { year: 1960, city: 'london' }, content), content);
    g.state.day += 11_000;
    for (const id of SEAT_IDS) { expect(seatRung(g.sim, id), id).toBeUndefined(); expect(useSeatPower(g.sim, id, 'pills').ok).toBe(false); }
    seatsMonthly(g.sim);
    expect(g.state.seats).toBeUndefined();
  });
  it('is visited now and then, and every answer does something', () => {
    for (const id of SEAT_IDS) {
      const g = life(`visit${id}`, id);
      let visits = 0;
      for (let m = 0; m < 240; m++) {
        g.state.day += 30;
        seatsMonthly(g.sim);
        const v = seatView(g.sim, id);
        if (v?.matter) { visits++; const r = settleSeat(g.sim, id, v.matter.ways[m % v.matter.ways.length]!.id); expect(r.ok).toBe(true); expect(r.text.length).toBeGreaterThan(20); expect(settleSeat(g.sim, id, 'x').ok).toBe(false); }
      }
      expect(visits, id).toBeGreaterThan(3);
      expect(visits, id).toBeLessThan(22);
    }
  });
});

describe('when it comes out', () => {
  it('finds the crooked, leaves the honest alone, and becomes a real case', () => {
    for (const id of SEAT_IDS) {
      let caught = 0;
      for (let i = 0; i < 6; i++) {
        const g = life(`fall${id}${i}`, id);
        for (let m = 0; m < 240 && seatRung(g.sim, id) !== undefined; m++) { g.state.day += 30; (g.state.seats ??= {})[id] = { ...(g.state.seats[id] ?? { seen: {} }), dirt: 80 }; seatsMonthly(g.sim); if (g.state.incidents?.length) { caught++; break; } }
        const h = life(`good${id}${i}`, id);
        for (let m = 0; m < 240; m++) { h.state.day += 30; seatsMonthly(h.sim); }
        expect(h.state.incidents?.length ?? 0, id).toBe(0);
      }
      expect(caught, id).toBeGreaterThan(3);
    }
  });
});
