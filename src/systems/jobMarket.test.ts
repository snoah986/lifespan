import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { emptySchooling } from '../engine/schooling';
import type { SchoolLife } from '../engine/state';
import { careerById } from '../data/careers';
import { LEVEL_EXPERIENCE_YEARS, assessVacancy, jobMarket } from './jobMarket';
import { applyPathEffect } from '../paths/effects';
import { monthlyWork, routineShiftScore, startJob } from './career';
import { payFor } from '../engine/sim';
import { journeyTo, workDistrict } from './city/journey';

const content = loadContentDir('content');

function worker(seed: string, age: number, level: 0 | 1 | 2 | 3, school: Partial<SchoolLife> = {}, year = 1985): Game {
  const game = Game.start(createLifeState(seed, { year }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 20;
  s.player.education = { ...s.player.education, stage: 'finished', level };
  s.player.schooling = { ...emptySchooling(), ...school };
  s.queue = [];
  return game;
}

const vacancy = (g: Game, id: string, level: 0 | 1 | 2) => assessVacancy(g.sim, careerById(id)!, level);

describe('job market', () => {
  it('advertises what the job pays that year', () => {
    const game = worker('jm-historical-pay', 22, 0, {}, 1955);
    const expected = payFor(game.sim, 'factory_worker', 0);
    expect(vacancy(game, 'factory_worker', 0).pay).toEqual(expected);
  });

  it('shows a job location and transport times that match the workplace after hiring', () => {
    const game = worker('jm-commute-preview', 24, 0, {}, 2025);
    const listed = vacancy(game, 'shop_assistant', 0);
    expect(listed.workplace).toBeTruthy();
    expect(listed.distanceKm).toBeGreaterThan(0);
    expect(listed.commuteOptions).toEqual(journeyTo(game.sim, listed.workplace));
    expect(listed.commuteOptions.map((option) => option.mode)).toContain('walk');
    expect(listed.commuteOptions.find((option) => option.mode === 'car')?.reason).toBe('You do not have a car.');

    startJob(game.sim, 'shop_assistant', 0);
    expect(workDistrict(game.state)).toBe(listed.workplace);
    expect(journeyTo(game.sim, workDistrict(game.state)!)).toEqual(listed.commuteOptions);
  });

  it('gives different jobs their own typical start times', () => {
    const game = worker('jm-shift-times', 25, 3, { major: 'law' }, 2025);
    expect(vacancy(game, 'baker', 0).shiftStartMinute).toBe(180);
    expect(vacancy(game, 'warehouse_worker', 0).shiftStartMinute).toBe(360);
    expect(vacancy(game, 'shop_assistant', 0).shiftStartMinute).toBe(540);
    expect(vacancy(game, 'security_guard', 0).shiftStartMinute).toBe(1320);
  });

  it('lists nearby work for each London commuter town with a short local journey', () => {
    const townJobs = [
      ['Dartford', 'postal_worker'],
      ['Basildon', 'factory_worker'],
      ['Watford', 'shop_assistant'],
      ['Luton', 'warehouse_worker'],
    ] as const;
    for (const [town, careerId] of townJobs) {
      const game = worker(`jm-local-${town}`, 25, 3, {}, 2025);
      game.state.player.neighbourhood = town;
      const local = jobMarket(game.sim).vacancies.find((v) => v.localToHome && v.workplace === town && v.career.id === careerId);
      expect(local, `${careerId} should be listed in ${town}`).toBeDefined();
      expect(local!.distanceKm).toBeLessThan(2);
      expect(local!.commuteOptions.some((option) => option.minutes <= 20 && !option.reason)).toBe(true);
      expect(local!.listingId).toBe(`${careerId}:${town}`);
    }
  });

  it('keeps a local workplace on a successful local job offer', () => {
    const game = worker('jm-local-hire', 25, 3, {}, 2025);
    game.state.player.neighbourhood = 'Dartford';
    for (const key of Object.keys(game.state.player.attributes) as (keyof typeof game.state.player.attributes)[]) game.state.player.attributes[key] = 20;
    const local = jobMarket(game.sim).vacancies.find((v) => v.localToHome && v.career.id === 'shop_assistant')!;
    expect(local.eligible).toBe(true);
    const result = game.applyForJob(local.career.id, local.level, local.workplace);
    expect(result).toMatch(/Offer accepted/);
    expect(game.state.player.job?.workplace).toBe('Dartford');
  });

  it('offers varied everyday jobs with age and qualification gates', () => {
    const young = worker('jm-everyday-young', 15, 0, {}, 2025);
    const olderTeen = worker('jm-everyday-teen', 16, 0, {}, 2025);
    const adult = worker('jm-everyday-adult', 25, 0, {}, 2025);
    const youngIds = new Set(jobMarket(young.sim).vacancies.filter((v) => v.eligible).map((v) => v.career.id));
    const teenIds = new Set(jobMarket(olderTeen.sim).vacancies.filter((v) => v.eligible).map((v) => v.career.id));
    const adultIds = new Set(jobMarket(adult.sim).vacancies.filter((v) => v.eligible).map((v) => v.career.id));
    expect(youngIds).not.toContain('cleaner');
    expect(teenIds).toContain('cleaner');
    expect(youngIds).not.toContain('care_worker');
    for (const id of ['cleaner', 'care_worker', 'chef', 'warehouse_worker', 'builder', 'postal_worker']) {
      expect(adultIds.has(id), `${id} should be within reach for an adult with no qualifications`).toBe(true);
    }
  });

  it('lists vacancies with qualification, route, experience, skills, record check, pay and odds', () => {
    const game = worker('jm-list', 22, 3, { major: 'law' });
    const market = jobMarket(game.sim);
    expect(market.closedReason).toBeUndefined();
    const lawyer = market.vacancies.find((v) => v.career.id === 'lawyer')!;
    expect(lawyer.level).toBe(0);
    expect(lawyer.eligible).toBe(true);
    expect(lawyer.pay.units).toBeGreaterThan(0n);
    expect(lawyer.requirements.map((r) => r.label)).toEqual(expect.arrayContaining(['Qualification', 'Route in', 'Skills', 'Enhanced Criminal record check']));
    // A doctor's post needs a medicine degree: listed, but closed, with the reason.
    const doctor = market.vacancies.find((v) => v.career.id === 'doctor')!;
    expect(doctor.odds).toBe(0);
    expect(doctor.requirements.find((r) => r.label === 'Route in')!.met).toBe(false);
  });

  it('a reference on file moves the odds the way it reads', () => {
    const game = worker('jm-ref', 30, 0);
    game.state.policyModifiers.employmentAccessBp = -3000; // hard times, so the odds are not already as good as they get
    const before = vacancy(game, 'factory_worker', 0).odds;
    const job = { careerId: 'shop_assistant', startedDay: game.state.day - 900, endedDay: game.state.day - 30 };
    game.state.workLife = { jobs: [{ ...job, reference: { day: game.state.day, grade: 'strong', text: '' } }] };
    expect(vacancy(game, 'factory_worker', 0).odds).toBeGreaterThan(before);
    game.state.workLife = { jobs: [{ ...job, reference: { day: game.state.day, grade: 'poor', text: '' } }] };
    expect(vacancy(game, 'factory_worker', 0).odds).toBeLessThan(before);
  });

  it('senior posts ask for years in the trade', () => {
    const game = worker('jm-exp', 30, 0);
    expect(vacancy(game, 'factory_worker', 2).odds).toBe(0);
    // The historical job-market profile sets this sector's senior threshold at eight years.
    game.state.player.experience = { factory_worker: 8 * 12 };
    expect(vacancy(game, 'factory_worker', 2).odds).toBeGreaterThan(0);
    expect(vacancy(game, 'factory_worker', 2).requirements.find((r) => r.label === 'Experience')!.met).toBe(true);
  });

  it('a conviction closes vetted professions and costs elsewhere; the check is named for its era', () => {
    const game = worker('jm-record', 30, 3, { major: 'medicine' }, 1990);
    const clean = worker('jm-clean', 30, 3, { major: 'medicine' }, 1990);
    game.state.player.flags.push('criminal_record');
    expect(vacancy(game, 'doctor', 0).odds).toBe(0);
    expect(vacancy(game, 'office_clerk', 0).odds).toBeLessThan(vacancy(clean, 'office_clerk', 0).odds);
    expect(vacancy(game, 'office_clerk', 0).requirements.some((r) => r.label === 'Criminal record check')).toBe(true);
    const modern = worker('jm-dbs', 22, 3, {}, 2000);
    modern.state.day += 15 * 365; // 2015
    expect(vacancy(modern, 'teacher', 0).requirements.some((r) => r.label === 'Enhanced DBS check')).toBe(true);
  });

  it('a record is a hurdle, not a wall, after the recorded years, in every country (playtest bug 18)', () => {
    for (const [city, year] of [['london', 2028], ['new_york', 2028], ['berlin', 1995], ['berlin', 2030]] as const) {
      const game = worker(`jm-future-${city}-${year}`, 25, 1, {}, 1990);
      const s = game.state;
      s.city = city;
      s.country = city === 'london' ? 'UK' : city === 'new_york' ? 'US' : 'DE';
      s.day += Math.round((year - 1990) * 365.25);
      s.player.birthDay = s.day - 25 * 366;
      for (const a of ['coordination', 'stamina', 'stressTolerance'] as const) s.player.attributes[a] = 12;
      const clean = vacancy(game, 'factory_worker', 0).odds;
      applyPathEffect(game.sim, { path: 'crime', conviction: true });
      const fresh = vacancy(game, 'factory_worker', 0).odds;
      expect(fresh, `${city} ${year}`).toBeGreaterThan(0.15);
      expect(fresh).toBeLessThan(clean);
      // A conviction handed down by a card is dated like any other, so it is spent in the end.
      expect(vacancy(game, 'doctor', 0).odds).toBe(0);
      s.day += 15 * 365;
      expect(vacancy(game, 'factory_worker', 0).requirements.find((r) => /check/i.test(r.label))!.detail).toMatch(/^Spent/);
      expect(vacancy(game, 'factory_worker', 0).odds).toBeGreaterThan(fresh);
    }
  });

  it('applying is once a month and lands the job on success', () => {
    const game = worker('jm-apply', 25, 1);
    game.state.player.attributes.mathAptitude = 18;
    game.state.player.attributes.analytical = 18;
    game.state.player.attributes.memory = 18;
    game.state.player.attributes.languageAptitude = 18;
    const target = jobMarket(game.sim).vacancies.find((v) => v.eligible)!;
    const first = game.applyForJob(target.career.id, target.level);
    expect(first).toBeDefined();
    expect(game.applyForJob(target.career.id, target.level)).toBeUndefined();
    expect(jobMarket(game.sim).waitDays).toBeGreaterThan(0);
    if (/Offer accepted/.test(first!)) expect(game.state.player.job?.careerId).toBe(target.career.id);
    else expect(game.state.player.job).toBeUndefined();
  });

  it('promotion needs the experience as well as the years at level', () => {
    const game = worker('jm-promo', 30, 0);
    startJob(game.sim, 'factory_worker', 1);
    const job = game.state.player.job!;
    job.levelSince = game.state.day - 5 * 365;
    job.performance = 0.95;
    game.state.player.experience = { factory_worker: 12 };
    for (let m = 0; m < 24; m++) monthlyWork(game.sim);
    expect(game.state.player.job!.level).toBe(1); // 3 years' experience, not 6
  });
});

describe('routine shifts', () => {
  it('resolve on the record: a capable, hard-working hand clears the promotion bar without playing', () => {
    const game = worker('rs-good', 30, 0);
    startJob(game.sim, 'factory_worker', 0);
    for (const a of ['coordination', 'stamina', 'strength', 'ambition', 'resilience', 'stressTolerance'] as const) game.state.player.attributes[a] = 15;
    expect(routineShiftScore(game.sim, 0.5)).toBeGreaterThan(0.45);
    expect(routineShiftScore(game.sim, 1)).toBeLessThanOrEqual(0.7);
    const idle = worker('rs-idle', 30, 0);
    startJob(idle.sim, 'factory_worker', 0);
    for (const a of ['coordination', 'stamina', 'strength', 'ambition', 'resilience', 'stressTolerance'] as const) idle.state.player.attributes[a] = 4;
    expect(routineShiftScore(idle.sim, 0.5)).toBeLessThan(routineShiftScore(game.sim, 0.5));
  });

  it('build experience month by month', () => {
    const game = worker('rs-exp', 30, 0);
    startJob(game.sim, 'bus_driver', 0);
    for (let m = 0; m < 5; m++) monthlyWork(game.sim);
    expect(game.state.player.experience?.bus_driver).toBe(5);
  });
});
