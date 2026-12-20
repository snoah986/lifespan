import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { money, multiply } from '../engine/money';
import { deserialiseState, serialiseState } from '../engine/state';
import { yearOfDay } from '../engine/calendar';
import { careerById } from '../data/careers';
import { assessVacancy } from '../systems/jobMarket';
import { addFine, FINE_DAYS, tickFines } from '../systems/fines';
import { recordSpentMonths, recordSpentNow, youthSpentMonths } from '../systems/youthJustice';
import { resolvePathChoice, runPathAction } from './paths';
import { arrestCard, trialCard } from './crime';

const content = loadContentDir('content');

function youngCrook(seed: string, age: number, year = 2010): Game {
  const game = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.player.health = 90;
  s.queue = [];
  runPathAction(game.sim, 'crime_join');
  const c = s.player.paths.crime;
  c.rank = 0;
  c.heat = 40;
  c.charge = 12;
  c.active = false;
  s.day += 31;
  s.queue = [];
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 200);
  return game;
}

describe('youth justice (A-PT-03)', () => {
  it('a 15-year-old charged with shoplifting goes to the Youth Court with an appropriate adult', () => {
    const g = youngCrook('youth-court', 15);
    const s = g.state;
    const kase = recordCrimeCase(g.sim, { crimeType: 'shoplift', perpetratorIds: [s.player.id] });
    setCaseStatus(g.sim, kase.caseId, 'charged');

    const arrest = arrestCard(g.sim);
    expect(arrest.title).toBe('Charged: shoplifting');
    expect(arrest.body).toContain('Youth Court');
    expect(arrest.body).toContain('appropriate adult');

    const arrestOutcome = resolvePathChoice(g.sim, arrest, 'duty');
    expect(arrestOutcome.length).toBeGreaterThan(0);
    const trial = s.queue.find((c) => c.eventId === 'path_trial')!;
    expect(trial.title).toBe('The case against you: shoplifting');
    expect(trial.body).toContain('Youth Court');
    expect(trial.body).toContain('appropriate adult');

    const outcome = resolvePathChoice(g.sim, trial, 'plead_guilty');
    expect(outcome).toContain('Youth Court');
    expect(outcome).toContain('appropriate adult');
    expect(outcome).toContain('shoplifting');
    expect(outcome).toContain('referral order');
    expect(s.player.paths.crime.busy).not.toBe('prison');
    // Minor's fine is small and lands on the parents; the case is marked as a youth conviction.
    const fine = s.fines!.at(-1)!;
    expect(fine.youth).toBe(true);
    expect(fine.amount.units).toBeLessThan(multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 2).units);
    expect(fine.dueDay).toBe(s.day + 28);
    const record = s.justiceLedger!.find((item) => item.caseId === kase.caseId)!;
    expect(record.status).toBe('convicted');
    expect(record.youth).toBe(true);
  });

  it('a serious youth offence gets a youth disposal, not an adult prison sentence', () => {
    const g = youngCrook('youth-custody', 15);
    const s = g.state;
    s.player.paths.crime.charge = 190;
    recordCrimeCase(g.sim, { crimeType: 'burglary', perpetratorIds: [s.player.id] });
    const arrest = arrestCard(g.sim);
    resolvePathChoice(g.sim, arrest, 'duty');
    const trial = s.queue.find((c) => c.eventId === 'path_trial')!;
    const outcome = resolvePathChoice(g.sim, trial, 'plead_guilty');
    expect(outcome).toContain('Youth Court');
    expect(outcome).toContain('burglary');
    expect(outcome).toContain('detention and training order');
    expect(s.player.paths.crime.busy).toBe('prison'); // youth custody, capped at 12 months
    expect(trialCard(g.sim).body).toContain('burglary');
  });

  it('an adult fine has a due date: paid from the money on the day, or missed with costs and heat', () => {
    const paid = youngCrook('fine-paid', 28);
    paid.state.fines = [];
    const paidArrest = arrestCard(paid.sim);
    paid.state.queue = [paidArrest];
    resolvePathChoice(paid.sim, paidArrest, 'duty');
    const paidTrial = paid.state.queue.find((c) => c.eventId === 'path_trial')!;
    paid.state.queue = [];
    resolvePathChoice(paid.sim, paidTrial, 'plead_guilty');
    const fine = paid.state.fines!.at(-1)!;
    expect(fine.status).toBe('due');
    expect(fine.dueDay).toBe(paid.state.day + FINE_DAYS);
    const before = paid.state.player.money.units;
    expect(tickFines(paid.sim)).toEqual([]);
    paid.state.day = fine.dueDay;
    expect(tickFines(paid.sim)).toEqual([]); // resolved by payment, no interruption
    expect(fine.status).toBe('paid');
    expect(paid.state.player.money.units).toBe(before - fine.amount.units);

    const missed = youngCrook('fine-missed', 28);
    missed.state.fines = [];
    missed.state.player.money = money(missed.state.player.money.currency, 0n);
    missed.state.player.paths.crime.charge = 12;
    addFine(missed.sim, money(missed.state.player.money.currency, 1000n), { reason: 'shoplifting — court fine', days: 28 });
    missed.state.day += 28;
    const heatBefore = missed.state.player.paths.crime.heat;
    const cards = tickFines(missed.sim);
    const missedRecord = missed.state.fines!.find((f) => f.status === 'missed')!;
    expect(missedRecord).toBeDefined();
    expect(missedRecord.amount.units).toBeGreaterThan(1000n); // costs added
    expect(missed.state.player.paths.crime.heat).toBeGreaterThan(heatBefore);
    expect(cards[0]?.eventId).toBe('fine_missed');
    expect(tickFines(missed.sim)).toEqual([]); // resolved once, not every month
  });

  it('a youth record spends on the shorter schedule and then no longer closes a vetted profession', () => {
    const g = youngCrook('youth-spent', 22, 2000);
    const s = g.state;
    s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
    s.player.flags.push('criminal_record');
    const kase = recordCrimeCase(g.sim, { crimeType: 'shoplift', perpetratorIds: [s.player.id] });
    const thisYear = yearOfDay(s.day);
    kase.year = thisYear;
    kase.status = 'convicted';
    kase.youth = true;
    expect(youthSpentMonths(g.sim)).toBe(12); // ASSUMED default until content/justice carries a sourced youth rule
    expect(recordSpentMonths(g.sim, kase)).toBe(12);
    expect(recordSpentNow(g.sim, kase)).toBe(false);
    const teacher = careerById('teacher')!;
    expect(assessVacancy(g.sim, teacher, 0).requirements.find((r) => r.label.startsWith('Enhanced'))!.met).toBe(false);

    kase.year = thisYear - 1; // one year later: 12 months on, the youth record is spent
    expect(recordSpentNow(g.sim, kase)).toBe(true);
    const check = assessVacancy(g.sim, teacher, 0).requirements.find((r) => r.label.startsWith('Enhanced'))!;
    expect(check.met).toBe(true);
    expect(check.hard).toBe(false);
    expect(check.detail).toContain('Spent');

    // An adult conviction on the same day still needs the pack's longer period (60 months for UK 1974 rules).
    kase.youth = false;
    expect(recordSpentNow(g.sim, kase)).toBe(false);
  });

  it('old saves load without a fines ledger', () => {
    const g = youngCrook('old-save', 28);
    const raw = JSON.parse(serialiseState(g.state));
    delete raw.fines;
    delete raw.justiceLedger?.[0]?.youth;
    const loaded = deserialiseState(JSON.stringify(raw));
    expect(loaded.fines).toEqual([]);
  });
});
