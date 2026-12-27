import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { multiply } from '../../engine/money';
import { startJob } from '../career';
import { areaNow } from '../../world/areas';
import { causesMonthly, causesOpen, goodIn, mine, startCause, threatHere, workFor } from './causes';
import { cityMonthly } from './index';
import { hauntHere, setHabit, visit } from './haunts';
import { commuteMonthly, finishDrive, finishJourney, journeyBrief, journeyTo, latenessOf, playedThisMonth, wayToWork, workDistrict } from './journey';
import { cityOf } from './state';
import { buyVehicle, fillUp } from '../vehicles';
import { freshOrdinary } from '../ordinary/types';

const content = loadContentDir('content');
const life = (seed = 'city', year = 2015) => {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - 34 * 366;
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), 60);
  s.queue = [];
  startJob(g.sim, 'shop_assistant');
  return g;
};
const look = 'clear' as const;

describe('getting to work', () => {
  it('has a real workplace, and a further one takes longer', () => {
    const g = life();
    expect(workDistrict(g.state)).toBeTruthy();
    const near = journeyTo(g.sim, g.state.player.neighbourhood).find((o) => o.mode === 'bus')!;
    const far = journeyTo(g.sim, g.state.player.neighbourhood === 'Croydon' ? 'Tottenham' : 'Croydon').find((o) => o.mode === 'bus')!;
    expect(far.minutes).toBeGreaterThan(near.minutes);
    expect(journeyTo(g.sim, 'Croydon').find((o) => o.mode === 'car')!.reason).toBe('You do not have a car.');
  });

  it('counts a played journey once a month, on time or late', () => {
    const g = life();
    const brief = journeyBrief(g.sim, look)!;
    const before = g.state.player.job!.performance;
    finishJourney(g.sim, brief, { sceneId: brief.id, arrived: true, seconds: 5, bumps: 0, skipped: false });
    expect(playedThisMonth(g.state)).toBe(true);
    expect(g.state.player.job!.performance).toBeGreaterThan(before);
    expect(finishJourney(g.sim, brief, { sceneId: brief.id, arrived: false, seconds: 99, bumps: 0, skipped: false })).toMatch(/already|made that journey/);
    expect(latenessOf(g.state).count).toBe(0);
  });

  it('warns, then suspends without pay, then lets go', () => {
    const g = life();
    const said: string[] = [];
    for (let i = 0; i < 7; i++) {
      const brief = journeyBrief(g.sim, look)!;
      said.push(finishJourney(g.sim, brief, { sceneId: brief.id, arrived: false, seconds: 500, bumps: 0, skipped: false }));
      if (i === 2) expect(latenessOf(g.state).warned).toBe(true);
      if (i === 4) expect(latenessOf(g.state).suspended).toBe(true);
      g.state.day += 31;
    }
    expect(g.state.player.job).toBeUndefined();
    expect(new Set(said).size).toBeGreaterThan(4);
  });

  it('gives the same morning again after a reload', () => {
    const g = life();
    const save = g.save();
    const run = () => { const h = Game.load(save, content); const b = journeyBrief(h.sim, look)!; return finishJourney(h.sim, b, { sceneId: b.id, arrived: true, seconds: 1, bumps: 0, skipped: true }); };
    expect(run()).toBe(run());
  });

  it('does not offer a drive when the tank cannot cover there and back', () => {
    const g = life('fuel-short');
    g.state.ordinary = { ...freshOrdinary(g.state.day), driving: { lessons: 20, theory: true, fails: 0, passed: g.state.day, points: [] } };
    buyVehicle(g.sim, 'family', 'cash');
    g.state.player.assets!.vehicle!.fuelPermille = 1;
    const drive = journeyTo(g.sim, workDistrict(g.state)!).find((choice) => choice.mode === 'car')!;
    expect(drive.reason).toMatch(/Not enough fuel/i);
    expect(wayToWork(g.sim)?.mode).not.toBe('car');
  });

  it('burns the car tank when a commute is played', () => {
    const g = life('fuel-played');
    g.state.ordinary = { ...freshOrdinary(g.state.day), driving: { lessons: 20, theory: true, fails: 0, passed: g.state.day, points: [] } };
    buyVehicle(g.sim, 'family', 'cash');
    cityOf(g.sim).way = 'car';
    const before = g.state.player.assets!.vehicle!.fuelPermille!;
    const brief = journeyBrief(g.sim, look)!;
    finishJourney(g.sim, brief, { sceneId: brief.id, arrived: true, seconds: 5, bumps: 0, skipped: false });
    expect(g.state.player.assets!.vehicle!.fuelPermille).toBeLessThan(before);
  });

  it('takes what was driven round the streets out of the tank, and says nothing about it', () => {
    const g = life('fuel-stroll');
    expect(finishDrive(g.sim, 0, 12)).toBe('');
    g.state.ordinary = { ...freshOrdinary(g.state.day), driving: { lessons: 20, theory: true, fails: 0, passed: g.state.day, points: [] } };
    buyVehicle(g.sim, 'family', 'cash'); const car = g.state.player.assets!.vehicle!; const before = car.fuelPermille ?? 1000;
    expect(finishDrive(g.sim, 0, 62)).toBe(''); expect(car.fuelPermille).toBeLessThan(before);
    const after = car.fuelPermille; expect(finishDrive(g.sim, 0, 0)).toBe(''); expect(car.fuelPermille).toBe(after);
  });

  it('never leaves a car empty for good, and never charges twice for the same petrol', () => {
    const g = life('fuel-again');
    g.state.ordinary = { ...freshOrdinary(g.state.day), driving: { lessons: 20, theory: true, fails: 0, passed: g.state.day, points: [] } };
    buyVehicle(g.sim, 'family', 'cash');
    cityOf(g.sim).way = 'car';
    const car = g.state.player.assets!.vehicle!;
    for (let k = 0; k < 6; k++) { g.state.day += 31; commuteMonthly(g.sim); }
    expect(car.fuelPermille).toBe(1000);
    expect(wayToWork(g.sim)?.mode).toBe('car');
    const brief = journeyBrief(g.sim, look)!;
    const money = g.state.player.money.units;
    finishJourney(g.sim, brief, { sceneId: brief.id, arrived: true, seconds: 5, bumps: 0, skipped: false });
    expect(g.state.player.money.units).toBe(money);
    expect(fillUp(g.sim)).toMatch(/Filled for/);
    expect(car.fuelPermille).toBe(1000);
    expect(g.state.player.money.units).toBeLessThan(money);
  });

  it('does not sack ordinary people who never play it', () => {
    let gone = 0;
    for (let k = 0; k < 40; k++) {
      const g = life(`c${k}`);
      for (let m = 0; m < 120 && g.state.player.job; m++) { g.state.day += 30; cityOf(g.sim).months++; commuteMonthly(g.sim); }
      if (!g.state.player.job) gone++;
    }
    expect(gone).toBeLessThanOrEqual(6);
  });
});

describe('the same place, for years', () => {
  it('makes real friends, who turn up when things go wrong', () => {
    const g = life();
    const s = g.state;
    visit(g.sim, 'cafe');
    expect(visit(g.sim, 'cafe')).toMatch(/already/);
    setHabit(g.sim, 'cafe', true);
    for (let i = 0; i < 12; i++) { s.day += 31; cityMonthly(g.sim); }
    const h = hauntHere(s, 'cafe')!;
    expect(h.visits).toBeGreaterThanOrEqual(9);
    expect(h.people.length).toBe(2);
    s.player.job = undefined;
    const log = s.log.length;
    for (let i = 0; i < 24; i++) { s.day += 31; cityMonthly(g.sim); }
    expect(s.log.slice(log).some((l) => l.title === 'Somebody turned up')).toBe(true);
  });
});

describe('causes', () => {
  it('coaching children changes the figures of the district itself', () => {
    const g = life();
    const s = g.state;
    const here = s.player.neighbourhood;
    const before = areaNow(g.sim, here)!;
    startCause(g.sim, 'youth_team');
    for (let i = 0; i < 12; i++) { s.day += 31; workFor(g.sim, mine(s)[0]!.id, 'train'); causesMonthly(g.sim); }
    const after = areaNow(g.sim, here)!;
    expect(after.youthServicesBp).toBeGreaterThan(before.youthServicesBp);
    expect(after.violenceBp).toBeLessThan(before.violenceBp);
    expect(goodIn(s)).toBeGreaterThan(3);
  });

  it('a threatened place is really saved, or really shuts for good', () => {
    const ends = new Set<string>();
    for (let k = 0; k < 30 && ends.size < 2; k++) {
      const g = life(`threat${k}`);
      const s = g.state;
      for (let i = 0; i < 300 && !threatHere(s); i++) { s.day += 31; cityOf(g.sim).months++; causesMonthly(g.sim); }
      const t = threatHere(s);
      if (!t) continue;
      expect(causesOpen(g.sim).some((c) => c.kind === 'save_place')).toBe(true);
      startCause(g.sim, 'save_place');
      while (threatHere(s)?.placeId === t.placeId) { const c = mine(s).find((x) => x.placeId); if (c && k % 2) workFor(g.sim, c.id, 'doors'); s.day += 31; causesMonthly(g.sim); }
      const shut = s.citylife!.shut[t.placeId];
      ends.add(shut ? 'shut' : 'saved');
      if (shut && (t.kind === 'cafe' || t.kind === 'pub' || t.kind === 'library' || t.kind === 'allotment')) expect(visit(g.sim, t.kind)).toContain(shut.now);
    }
    expect([...ends].sort()).toEqual(['saved', 'shut']);
  });
});
