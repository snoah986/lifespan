import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { BIG_JOBS, FIRST_RUNG, GRADE, jobTitle, rungOf } from '../data/bigJobs';
import { careerById } from '../data/careers';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { weeklyWage } from '../engine/sim';
import { deserialiseState, serialiseState } from '../engine/state';
import { applyUp, bigJobMonthly, callingView, fill, matterOf, nextRung, powersOf, settleMatter, useJobPower } from './bigJobs';
import { fileIncident } from './investigation';
import { person } from './ordinary/kit';

const content = loadContentDir('content');
function worker(seed: string, careerId: string, level: 0 | 1 | 2 = 0, city: 'london' | 'new_york' | 'berlin' = 'london'): Game {
  const g = Game.start(createLifeState(seed, { year: 1960, city }, content), content);
  g.state.queue = [];
  g.state.day += Math.round(24 * 365.25);
  const day = g.state.day;
  g.state.player.job = { careerId, level, startDay: day, levelSince: day, performance: 0.5, mastery: 0, intensity: 'steady' as never, monthsPoor: 0 };
  return g;
}

describe('the words', () => {
  it('give every job seven rungs, work for each of them, and five real choices or more', () => {
    for (const j of BIG_JOBS) {
      expect(careerById(j.id), j.id).toBeDefined();
      expect(j.powers.length, j.id).toBeGreaterThanOrEqual(5);
      for (const g of ['climb', 'country', 'quiet']) expect(j.powers.some((p) => p.group === g), `${j.id} ${g}`).toBe(true);
      for (let r = 0; r <= 6; r++) expect(j.matters.filter((m) => m.from <= r && m.to >= r).length, `${j.id} rung ${r}`).toBeGreaterThan(0);
      for (const w of [...j.powers, ...j.matters.flatMap((m) => m.ways)]) if (w.odds !== undefined) expect(w.bad, `${j.id} ${w.id}`).toBeDefined();
    }
  });
  it('fill in the person, with a capital where a sentence starts', () => {
    const g = worker('fill', 'doctor');
    const n = person(g.sim, g.sim.rng.npc, { from: 40, to: 41, sex: 'female' });
    expect(fill('It is {n}. {his} coat is red, and {he} knows.', n)).toBe(`It is ${n.firstName}. Her coat is red, and she knows.`);
    for (const j of BIG_JOBS) for (const m of j.matters) for (const t of [m.body, ...m.ways.flatMap((w) => [w.label, w.hint, w.good.text, w.bad?.text ?? ''])]) expect(fill(t, n), t).not.toMatch(/[{}]|undefined/);
  });
});

describe('the ladder', () => {
  it('reads an old life without writing to it, and starts it on the first rung of its grade', () => {
    const g = worker('old', 'teacher', 2);
    const before = serialiseState(g.state);
    expect(rungOf(g.state)).toBe(FIRST_RUNG[2]);
    expect(jobTitle(g.state)).toBe('Head of department');
    callingView(g.state); powersOf(g.sim); nextRung(g.sim);
    expect(serialiseState(g.state)).toBe(before);
  });
  it('pays more on the way up, and says what is missing', () => {
    const g = worker('up', 'bank_teller', 2);
    bigJobMonthly(g.sim);
    const was = weeklyWage(g.sim).units;
    expect(applyUp(g.sim).ok).toBe(false);
    expect(nextRung(g.sim)!.needs).toMatch(/^You need .+\.$/);
    for (let i = 0; i < 80 && g.state.calling!.rung < 6; i++) { g.state.day += 5 * 365; Object.assign(g.state.calling!, { name: 100, settled: 3 }); applyUp(g.sim); }
    expect(g.state.calling!.rung).toBe(6);
    expect(weeklyWage(g.sim).units).toBeGreaterThan(was * 5n);
    expect(jobTitle(g.state)).toBe('Chief executive of the bank');
  });
  it('follows the job when it moves a grade, and lets go of a job you left', () => {
    const g = worker('grade', 'doctor', 0);
    bigJobMonthly(g.sim);
    g.state.player.job!.level = 1;
    bigJobMonthly(g.sim);
    expect(g.state.calling!.rung).toBe(1);
    g.state.player.job!.careerId = 'chef';
    expect(rungOf(g.state)).toBeUndefined();
    expect(powersOf(g.sim)).toEqual([]);
  });
});

describe('what it touches', () => {
  it('lets a detective solve, and a reporter print, a real crime', () => {
    for (const [job, power] of [['police_officer', 'solve'], ['journalist', 'expose']] as const) {
      let named = 0;
      for (let i = 0; i < 12; i++) {
        const g = worker(`${job}${i}`, job, 2);
        expect(powersOf(g.sim).find((p) => p.id === power)!.reason).toBeDefined();
        const n = person(g.sim, g.sim.rng.npc, { from: 30, to: 40 });
        const x = fileIncident(g.sim, { kind: 'robbery', place: { where: 'london', country: 'UK' }, offenderIds: [n.id], witnessIds: [n.id], severity: 3, summary: 'A post office was robbed.', evidence: [{ kind: 'witness', strength: 40, heldBy: 'police', note: 'x' }] });
        expect(useJobPower(g.sim, power).ok).toBe(true);
        if (g.state.courtCases?.some((c) => c.incidentId === x.id)) { named++; expect(n.grudge).toBeGreaterThan(20); }
      }
      expect(named, job).toBeGreaterThan(3);
    }
  });
  it('can only be used again after its rest', () => {
    const g = worker('rest', 'doctor', 2);
    expect(useJobPower(g.sim, 'private').ok).toBe(true);
    expect(useJobPower(g.sim, 'private').ok).toBe(false);
    g.state.day += 70;
    expect(useJobPower(g.sim, 'private').ok).toBe(true);
    expect(useJobPower(g.sim, 'private').ok).toBe(false);
  });
});

describe('a working life', () => {
  const live = (seed: string, job: string, crooked: boolean) => {
    const g = worker(seed, job, 0, (['london', 'new_york', 'berlin'] as const)[seed.length % 3]!);
    let matters = 0;
    for (let m = 0; m < 12 * 40 && g.state.player.job; m++) {
      g.state.day += 30;
      if (g.state.player.job.level < 2 && m % 60 === 59) g.state.player.job.level += 1;
      bigJobMonthly(g.sim);
      const c = callingView(g.state);
      if (!c) break;
      const on = matterOf(c.job, c.me);
      if (on) { matters++; expect(settleMatter(g.sim, on.ways[m % 3]!.id).text).not.toBe(''); }
      if (crooked) for (const p of powersOf(g.sim).filter((k) => k.group === 'quiet' && !k.reason)) useJobPower(g.sim, p.id);
      else if (m % 7 === 0) { const p = powersOf(g.sim).filter((k) => k.group !== 'quiet' && !k.reason)[0]; if (p) expect(useJobPower(g.sim, p.id).text).not.toBe(''); }
      if (!nextRung(g.sim)?.needs) applyUp(g.sim);
    }
    const back = deserialiseState(serialiseState(g.state));
    expect(back.calling).toEqual(g.state.calling);
    return { matters, rung: g.state.calling?.rung ?? -1, fired: !g.state.player.job, dials: g.state.policyModifiers };
  };
  it('rises for the honest, ends badly for the crooked, and leaves the country standing', () => {
    let rung = 0; let fired = 0; let matters = 0; let honestFired = 0; let n = 0;
    for (const j of BIG_JOBS) for (let i = 0; i < 4; i++) {
      n++;
      const a = live(`${j.id}${'x'.repeat(i)}`, j.id, false); const b = live(`${j.id}${'y'.repeat(i)}`, j.id, true);
      rung += Math.max(0, a.rung); matters += a.matters; if (a.fired) honestFired++; if (b.fired) fired++;
      for (const v of Object.values(a.dials)) expect(Math.abs(v as number)).toBeLessThan(3500);
    }
    console.log(`per career: ${(matters / n).toFixed(1)} matters, rung ${(rung / n).toFixed(1)}, fired honest ${honestFired}/${n}, crooked ${fired}/${n}`);
    expect(matters / n).toBeGreaterThan(8);
    expect(rung / n).toBeGreaterThan(3);
    expect(rung / n).toBeLessThan(5.3);
    expect(honestFired).toBeLessThan(n / 4);
    expect(fired).toBeGreaterThan(n / 2);
  }, 30000);
});
