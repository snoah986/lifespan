import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { multiply } from '../../engine/money';
import { createRng } from '../../engine/rng';
import { createNpc } from '../../engine/sim';
import { startJob } from '../career';
import { finishJourney } from './journey';
import { SHIFT, finishOuting, outingsOpen, type OutingId } from './outings';

const content = loadContentDir('content');
/** Somebody of 36 with a job, a partner expecting a child, a child of seven, an old mother, a friend and a court date. */
const life = (job = 'shop_assistant', seed = 'outing') => {
  const g = Game.start(createLifeState(seed, { year: 2015, city: 'london' }, content), content);
  const s = g.state;
  const rng = createRng('people', 'npc');
  s.player.birthDay = s.day - 36 * 366;
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), 60);
  s.queue = [];
  startJob(g.sim, job);
  const mate = createNpc(g.sim, rng, { birthDay: s.day - 35 * 366, context: 'other', relationship: 60, sex: 'female' }); mate.bond = 'spouse';
  createNpc(g.sim, rng, { birthDay: s.day - 7 * 366, context: 'family', relationship: 40 }).relation = 'child';
  createNpc(g.sim, rng, { birthDay: s.day - 34 * 366, context: 'other', relationship: 55 });
  for (const n of Object.values(s.npcs)) if (n.relation === 'mother') { n.birthDay = s.day - 76 * 366; delete n.deathDay; }
  s.partner = { ...(s.partner ?? {}), npcId: mate.id, living: 'together', expecting: { due: s.day + 20, otherId: mate.id } } as NonNullable<typeof s.partner>;
  s.courtCases = [{ id: 'k', status: 'filed', defendantIds: ['player'], filedDay: s.day - 40, hearingDay: s.day + 10 }] as unknown as NonNullable<typeof s.courtCases>;
  return g;
};
const ids = (g: Game) => outingsOpen(g.sim, 'clear').map((o) => o.id);

describe('things worth doing yourself', () => {
  it('offers only what this life has to do', () => {
    expect(ids(life())).toEqual(['court', 'hospital', 'work', 'school_run', 'evening', 'night_out', 'parent']);
    for (const job of ['police_officer', 'paramedic', 'firefighter']) expect(ids(life(job)), job).toContain('callout');
    const child = life(); child.state.player.birthDay = child.state.day - 9 * 366; child.state.player.job = undefined;
    expect(ids(child)).toEqual(expect.not.arrayContaining(['work', 'school_run', 'evening', 'night_out', 'parent']));
  });

  it('gives every trip a door to leave by, a different one to reach, time to do it in and something to decide', () => {
    for (const job of ['shop_assistant', 'police_officer', 'paramedic', 'firefighter']) for (let i = 0; i < 6; i++) for (const o of outingsOpen(life(job, `o${i}`).sim, 'rain')) {
      expect(Math.hypot(o.there.from.x - o.there.to!.spot.x, o.there.from.z - o.there.to!.spot.z), o.id).toBeGreaterThan(5);
      expect(o.there.seconds, o.id).toBeGreaterThan(12);
      expect(o.back?.seconds, o.id).toBeUndefined();
      expect(o.moment.choices.length, o.id).toBeGreaterThan(1);
      expect(JSON.stringify(o)).not.toMatch(/undefined|NaN/);
    }
  });

  it('looks without writing', () => {
    const g = life(); const before = JSON.stringify(g.state, (_k, v) => (typeof v === 'bigint' ? `${v}` : v));
    outingsOpen(g.sim, 'clear');
    expect(JSON.stringify(g.state, (_k, v) => (typeof v === 'bigint' ? `${v}` : v))).toBe(before);
  });

  it('says what happened, whatever is chosen, and only once a month', () => {
    for (const job of ['shop_assistant', 'police_officer', 'paramedic', 'firefighter']) for (const o of outingsOpen(life(job).sim, 'clear')) for (const c of o.moment.choices) {
      const g = life(job);
      expect(finishOuting(g.sim, o.id, { choice: c.id }).length, `${o.id} ${c.id}`).toBeGreaterThan(10);
      expect(ids(g)).not.toContain(o.id);
      expect(finishOuting(g.sim, o.id, { choice: c.id })).toMatch(/next month/);
    }
  });

  it('can go either way, and the same way twice from the same save', () => {
    const said = new Set<string>();
    for (let i = 0; i < 24; i++) { const a = finishOuting(life('paramedic', `p${i}`).sim, 'callout', { choice: 'insist' }); expect(finishOuting(life('paramedic', `p${i}`).sim, 'callout', { choice: 'insist' })).toBe(a); said.add(a); }
    expect(said.size).toBeGreaterThan(1);
  });

  it('charges for a late start and for what was hit', () => {
    const on = life(), late = life();
    const who = outingsOpen(on.sim, 'clear').find((o) => o.id === 'school_run')!.who!;
    finishOuting(on.sim, 'school_run', { choice: 'teacher', onTime: true }); finishOuting(late.sim, 'school_run', { choice: 'teacher', onTime: false });
    expect(late.state.npcs[who]!.relationship).toBeLessThan(on.state.npcs[who]!.relationship);
    const p = life('police_officer'), q = life('police_officer');
    finishOuting(p.sim, 'callout', { bumps: 0 }); finishOuting(q.sim, 'callout', { bumps: 5 });
    expect(q.state.player.job!.performance).toBeLessThan(p.state.player.job!.performance);
  });

  it('plays a day at work through: in, the shift, and home', () => {
    const g = life(); const o = outingsOpen(g.sim, 'clear').find((x) => x.id === 'work')!;
    finishJourney(g.sim, o.there, { sceneId: o.there.id, arrived: true, seconds: 5, bumps: 0, skipped: false });
    const was = g.state.player.job!.performance;
    finishOuting(g.sim, 'work', { choice: SHIFT });
    expect(g.state.player.job!.performance).toBe(was);
    expect(ids(g)).not.toContain('work' as OutingId);
  });

  it('goes the same whether skipped or not: somebody skipping gets a result too', () => {
    const g = life();
    expect(finishOuting(g.sim, 'night_out', { skipped: true }).length).toBeGreaterThan(10);
  });
});
