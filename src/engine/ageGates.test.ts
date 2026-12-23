import { describe, expect, it } from 'vitest';
import { freshOrdinary } from '../systems/ordinary/types';
import { loadContentDir } from '../content/loader';
import { dayFromYmd, ymdFromDay } from './calendar';
import { createLifeState } from './creation';
import { Game } from './game';
import { multiply } from './money';
import { ageRuleReason, minimumAge } from './ageRules';
import { joinBlocker } from '../paths/effects';
import { schemeBlocker, schemeDef } from '../paths/fraud';
import { feedHabit } from '../systems/vices';
import { buyVehicle } from '../systems/vehicles';
import { careerPowerMove, quickGigsFor, takeQuickGig } from '../systems/careerOverview';
import { leavingSchoolCheck, resolveEducationChoice, schoolLeavingDay, schoolLeavingAge } from '../systems/education';
import { jobMarket } from '../systems/jobMarket';

const content = loadContentDir('content');

function life(seed: string, age: number, country: 'UK' | 'US' | 'DE' = 'UK'): Game {
  const g = Game.start(createLifeState(seed, { year: 2000, city: country === 'US' ? 'new_york' : country === 'DE' ? 'berlin' : 'london' }, content), content);
  const s = g.state;
  s.country = country;
  s.player.birthDay = s.day - age * 366;
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.queue = [];
  return g;
}

describe('A-PT-02: one age rule per thing', () => {
  it('refuses vices at 7 and allows them from the table age', () => {
    const child = life('age-vices', 7);
    feedHabit(child.sim, 'drink', 80);
    expect(ageRuleReason(child.sim, 'vices')).toBe('Opens at 18.');
    expect(minimumAge(child.sim, 'vices')).toBe(18);
    expect(ageRuleReason(life('age-vices-adult', 18).sim, 'vices')).toBeUndefined();
    expect(child.sim.state.vice?.addiction ?? 0).toBe(0);
  });

  it('refuses a car at 15, refuses finance at 17, and allows cash at 17', () => {
    const teen = life('age-car', 15);
    teen.state.player.money = multiply(teen.sim.economy.averageWeeklyEarnings('UK', teen.state.day), 200);
    expect(buyVehicle(teen.sim, 'runabout', 'cash')).toMatch(/Not old enough to drive/i);
    expect(teen.state.player.assets?.vehicle).toBeUndefined();

    const seventeen = life('age-car-17', 17);
    seventeen.state.player.money = multiply(seventeen.sim.economy.averageWeeklyEarnings('UK', seventeen.state.day), 200);
    expect(buyVehicle(seventeen.sim, 'runabout', 'finance')).toMatch(/No car finance until you are 18/i);
    expect(buyVehicle(seventeen.sim, 'runabout', 'cash')).toMatch(/not passed your driving test/i);
    seventeen.state.ordinary = { ...freshOrdinary(seventeen.state.day), driving: { lessons: 20, theory: true, fails: 1, passed: seventeen.state.day, points: [] } };
    expect(buyVehicle(seventeen.sim, 'runabout', 'cash')).toMatch(/outright/i);

    const american = life('age-car-us', 16, 'US');
    expect(minimumAge(american.sim, 'car')).toBe(16);
  });

  it('gates crime tiers from the same table: street at 14, organised at 18, syndicate at 21', () => {
    expect(joinBlocker(life('age-crime-13', 13).sim, 'crime')).toBeDefined();
    expect(joinBlocker(life('age-crime-14', 14).sim, 'crime')).toBeUndefined();

    expect(minimumAge(life('age-synd-18', 18).sim, 'crimeOrganised')).toBe(18);

    const fraud = schemeDef('tax_grant')!;
    const twenty = life('age-fraud-20', 20);
    expect(schemeBlocker(twenty.sim, fraud)).toMatch(/Over 21s only/);
    const twentyOne = life('age-fraud-21', 21);
    twentyOne.state.player.money = multiply(twentyOne.sim.economy.averageWeeklyEarnings('UK', twentyOne.state.day), 500);
    expect(schemeBlocker(twentyOne.sim, fraud)).toBeUndefined();
  });

  it('limits quick gigs to one a week and gives schoolchildren age-appropriate work only', () => {
    const child = life('age-gig-15', 15);
    const offeredYouth = quickGigsFor(child.sim).map((g) => g.id);
    expect(offeredYouth).toContain('paper_round');
    expect(offeredYouth).not.toContain('labour');
    expect(takeQuickGig(child.sim, 'labour')).toMatch(/opens at 16/i);
    expect(takeQuickGig(child.sim, 'paper_round')).toMatch(/paper round/i);
    expect(takeQuickGig(child.sim, 'saturday_job')).toMatch(/already done yours/i);

    const adult = life('age-gig-adult', 30);
    const offeredAdult = quickGigsFor(adult.sim).map((g) => g.id);
    expect(offeredAdult).toContain('labour');
    expect(offeredAdult).not.toContain('paper_round');
    expect(offeredAdult).not.toContain('shift');
    expect(takeQuickGig(adult.sim, 'shift')).toMatch(/Extra shifts come with a job/i);
    expect(takeQuickGig(adult.sim, 'labour')).toMatch(/labouring/i);
    expect(takeQuickGig(adult.sim, 'delivery')).toMatch(/already done yours/i);
  });

  it('fires Leaving Age after the summer exams, not on the birthday before them', () => {
    // Leaving age raised in 1973; the leaving day is the end of the summer after Year 11.
    expect(schoolLeavingAge(1972)).toBe(15);
    expect(schoolLeavingAge(1973)).toBe(16);
    expect(schoolLeavingDay(dayFromYmd(2026, 2, 8))).toBe(dayFromYmd(2042, 8, 31));
    expect(schoolLeavingDay(dayFromYmd(1956, 9, 10))).toBe(dayFromYmd(1971, 8, 31));

    const g = life('age-leaving', 16);
    const s = g.state;
    s.player.birthDay = dayFromYmd(2026, 2, 8);
    s.day = dayFromYmd(2042, 2, 8); // 16th birthday, before GCSEs
    s.player.education = { ...s.player.education, stage: 'secondary', level: 1 };
    expect(ymdFromDay(s.day)).toMatchObject({ year: 2042, month: 2, day: 8 });
    expect(leavingSchoolCheck(g.sim)).toEqual([]);

    s.day = dayFromYmd(2042, 9, 1); // after the summer exams
    const cards = leavingSchoolCheck(g.sim);
    expect(cards.map((c) => c.eventId)).toEqual(['leave_school']);
    expect(cards[0]!.title).toBe('Leaving Age');
    expect(leavingSchoolCheck(g.sim)).toEqual([]); // once only
    expect(resolveEducationChoice(g.sim, 'leave_school', 'leave')).toMatch(/gates/i);
    expect(s.player.education.stage).toBe('finished');
  });

  it('does not show job adverts to a school pupil and refuses power plays without a job', () => {
    const pupil = life('age-jobs-pupil', 15);
    pupil.state.player.education = { ...pupil.state.player.education, stage: 'secondary' };
    const market = jobMarket(pupil.sim);
    expect(market.closedReason).toMatch(/Finish your education first/i);
    const shop = market.vacancies.find((v) => v.title === 'Shop assistant');
    if (shop) {
      expect(shop.eligible).toBe(false);
      expect(shop.requirements.some((r) => r.label === 'Education' && !r.met)).toBe(true);
    }

    const jobless = life('age-power', 25);
    jobless.state.player.job = undefined;
    expect(careerPowerMove(jobless.sim, 'overtime')).toMatch(/no job/i);
  });
});
