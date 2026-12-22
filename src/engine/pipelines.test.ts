import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { careerDoor, onEducationTransition, pathEducationBoost } from './pipelines';
import { emptySchooling } from './schooling';
import { careerById } from '../data/careers';
import { eligibleCareers, jobSearchCard, startJob } from '../systems/career';
import type { SchoolLife } from './state';

const content = loadContentDir('content');

function leaver(seed: string, age: number, level: 0 | 1 | 2 | 3, school: Partial<SchoolLife> = {}, year = 1985): Game {
  const game = Game.start(createLifeState(seed, { year }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 20;
  s.player.education = { ...s.player.education, stage: 'finished', level };
  s.player.schooling = { ...emptySchooling(), ...school };
  s.queue = [];
  return game;
}

const ids = (g: Game) => eligibleCareers(g.sim).map((c) => c.id);

describe('degree → career pipelines', () => {
  it('lets a conviction clear after the current record-spending period', () => {
    const game = leaver('spent-record-door', 22, 3, { major: 'law' }, 2026);
    game.state.player.flags.push('criminal_record');
    const old = { caseId: 'old-law-case', crimeType: 'fraud', city: 'london' as const, year: 2019,
      perpetratorIds: [game.state.player.id], stolenAmount: game.state.player.money, forensicClues: ['invoice trail'], witnessIds: [], status: 'convicted' as const };
    game.state.justiceLedger = [old];
    expect(careerDoor(game.sim, careerById('lawyer')!).open).toBe(true);
    game.state.justiceLedger = [{ ...old, caseId: 'recent-law-case', year: 2025 }];
    expect(careerDoor(game.sim, careerById('lawyer')!).reasons).toContain('Closed by a criminal record');
  });

  it('a degree opens its professions and nothing else', () => {
    const law = leaver('law', 22, 3, { major: 'law' });
    expect(ids(law)).toContain('lawyer');
    expect(ids(law)).not.toContain('doctor');
    expect(ids(law)).toContain('teacher'); // ordinary graduate jobs stay open
    expect(ids(leaver('med', 24, 3, { major: 'medicine' }))).toContain('doctor');
    expect(ids(leaver('eng', 22, 3, { major: 'engineering' }))).toEqual(expect.arrayContaining(['engineer', 'programmer']));
    expect(ids(leaver('none', 22, 3))).not.toContain('lawyer');
    expect(careerDoor(leaver('none', 22, 3).sim, careerById('lawyer')!).reasons[0]).toMatch(/Needs a law degree/);
  });

  it('good honours or internships start graduates a level up, with the reason shown', () => {
    const first = leaver('first', 22, 3, { major: 'business', honours: 'First' });
    const door = careerDoor(first.sim, careerById('analyst')!);
    expect(door).toMatchObject({ open: true, startLevel: 1 });
    expect(door.reasons).toEqual(expect.arrayContaining(['Economics and business degree', 'First degree']));
    startJob(first.sim, 'analyst');
    expect(first.state.player.job!.level).toBe(1);
    expect(careerDoor(leaver('2:2', 22, 3, { major: 'business', honours: 'Lower second (2:2)' }).sim, careerById('analyst')!).startLevel).toBe(0);
    expect(careerDoor(leaver('interns', 22, 3, { major: 'media', internships: 2 }).sim, careerById('journalist')!).startLevel).toBe(1);
  });

  it('job adverts show education-opened jobs first, with why', () => {
    const game = leaver('advert', 22, 3, { major: 'law', honours: 'First' });
    const card = jobSearchCard(game.sim)!;
    const lawyer = card.choices.find((c) => c.id === 'job:lawyer')!;
    expect(lawyer).toBeDefined();
    expect(lawyer.label).toMatch(/^Lawyer/);
    expect(lawyer.hint).toMatch(/Law degree/);
  });

  it('school clubs, subjects and tracks open jobs without a degree; apprenticeships start a rung up', () => {
    expect(ids(leaver('paper', 18, 2, { clubs: { student_paper: 0 } }))).toContain('journalist');
    expect(ids(leaver('tech', 16, 0, { focus: 'technical' }))).toEqual(expect.arrayContaining(['electrician', 'mechanic']));
    const app = leaver('app', 18, 1, { track: 'apprenticeship' });
    expect(careerDoor(app.sim, careerById('electrician')!).startLevel).toBe(1);
    expect(ids(leaver('plain', 16, 0))).not.toContain('electrician');
  });

  it('sport opens pro contracts and coaching; scouted players start as professionals', () => {
    expect(ids(leaver('sport3', 18, 2, { sports: { football: { level: 3, seasons: 4 } } }))).toEqual(expect.arrayContaining(['coach']));
    expect(ids(leaver('sport3', 18, 2, { sports: { football: { level: 3, seasons: 4 } } }))).not.toContain('athlete');
    const scouted = leaver('scouted', 18, 1, { sports: { football: { level: 5, seasons: 6 } } });
    expect(ids(scouted)).toContain('athlete');
    expect(careerDoor(scouted.sim, careerById('athlete')!)).toMatchObject({ startLevel: 1 });
    expect(careerDoor(scouted.sim, careerById('athlete')!).reasons[0]).toMatch(/Football: scouted/);
  });
});

describe('education → upper-tier paths', () => {
  it('playground dealing and expulsion ease the way into crime; languages and a law degree into intelligence', () => {
    const rough = leaver('rough', 17, 0);
    expect(pathEducationBoost(rough.sim, 'crime').bonus).toBe(0);
    rough.state.player.flags.push('teen_hustler', 'expelled');
    expect(pathEducationBoost(rough.sim, 'crime').bonus).toBeCloseTo(0.11);
    expect(rough.pathActions().find((a) => a.id === 'crime_join')!.hint).toMatch(/In your favour: you were dealing/);
    const spy = leaver('spy', 22, 3, { focus: 'languages', major: 'law', honours: 'Upper second (2:1)' });
    expect(pathEducationBoost(spy.sim, 'intelligence').bonus).toBeCloseTo(0.15);
    const star = leaver('star', 20, 2, { sports: { athletics: { level: 4, seasons: 4 } }, clubs: { drama: 0 } });
    expect(pathEducationBoost(star.sim, 'fame').reasons.length).toBe(2);
  });

  it('stage changes bring scholarships, scouts and recruiters', () => {
    const athlete = leaver('scholar', 18, 2, { sports: { football: { level: 4, seasons: 5 } } });
    athlete.state.player.education.stage = 'university';
    const before = athlete.state.player.money.units;
    onEducationTransition(athlete.sim, { stage: 'sixth_form' });
    expect(athlete.state.player.money.units).toBeGreaterThan(before);
    expect(athlete.state.player.flags).toContain('sports_scholarship');
    const early = leaver('early', 16, 0, {});
    onEducationTransition(early.sim, { stage: 'secondary' });
    expect(early.state.inbox.some((m) => /Careers Office|Recruiting/.test(m.sender))).toBe(true);
  });

  it('dropping out through the School tab triggers the transition', () => {
    const game = leaver('drop', 17, 1, { sports: { football: { level: 4, seasons: 3 } } });
    game.state.player.education.stage = 'sixth_form';
    expect(game.takeSchoolAction('drop_out')).toBeDefined();
    expect(game.state.inbox.some((m) => m.sender === 'Club scout')).toBe(true);
  });
});
