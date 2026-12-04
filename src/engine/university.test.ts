import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { emptySchooling } from './schooling';
import { COURSES, MAX_APPLICATIONS, assessCourse } from './university';
import type { SchoolLife } from './state';

const content = loadContentDir('content');

/** An 18-year-old who has just had good A-level results and opened the application window. */
function applicant(seed: string, school: Partial<SchoolLife> = {}, iq = 14, year = 1985, city: 'london' | 'new_york' = 'london'): Game {
  const game = Game.start(createLifeState(seed, { year, city }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(18 * 365.25) - 20;
  s.player.education = { ...s.player.education, stage: 'sixth_form', level: 2 };
  s.player.schooling = { ...emptySchooling(), grades: 70, ...school };
  for (const a of ['intelligence', 'memory', 'analytical', 'languageAptitude', 'mathAptitude'] as const) s.player.attributes[a] = iq;
  s.queue = [];
  s.queue.push({ id: 'cx', day: s.day, source: 'system', eventId: 'a_levels', category: 'school', interrupt: 'none', title: 'A-Level Results', body: '', choices: [{ id: 'apply', label: 'Apply' }, { id: 'work', label: 'Work' }], roles: {} });
  game.choose('apply');
  game.acknowledge();
  return game;
}

function untilCard(game: Game, eventId: string): void {
  for (let i = 0; i < 400 && !game.state.queue.some((c) => c.eventId === eventId); i++) {
    while (game.currentCard && game.currentCard.eventId !== eventId) {
      const c = game.currentCard;
      if (c.choices.length && !c.outcome) game.choose(c.choices[0]!.id);
      game.acknowledge();
    }
    if (!game.state.queue.some((c) => c.eventId === eventId)) game.advance('step');
  }
}

describe('university applications', () => {
  it('opens a window with every course, its requirements and odds, instead of enrolling at once', () => {
    const game = applicant('uni-open', {}, 12);
    expect(game.state.player.education.stage).toBe('sixth_form');
    const view = game.universityApplications()!;
    expect(view.open).toBe(true);
    expect(view.courses.map((c) => c.id)).toEqual(COURSES.map((c) => c.id));
    const law = view.courses.find((c) => c.id === 'law')!;
    expect(law.requirements.map((r) => r.label)).toEqual(expect.arrayContaining(['A-levels', 'Intelligence', 'School grades', 'Exam results', 'Clubs and sport']));
    expect(law.odds).toBeGreaterThan(0);
    expect(law.funding).toMatch(/grant/i); // 1985: fees paid and a maintenance grant
  });

  it('a conviction closes medicine and teaching and weighs on law', () => {
    const clean = applicant('uni-clean');
    const game = applicant('uni-record');
    game.state.player.flags.push('criminal_record');
    const course = (g: Game, id: string) => assessCourse(g.sim, COURSES.find((c) => c.id === id)!);
    expect(course(game, 'medicine').odds).toBe(0);
    expect(course(game, 'education').odds).toBe(0);
    expect(course(game, 'law').odds).toBeLessThan(course(clean, 'law').odds);
    expect(course(game, 'law').odds).toBeGreaterThan(0);
  });

  it('applies dated course thresholds after scaling the 1–20 intelligence stat to 0–100', () => {
    const low = applicant('uni-historical-threshold', {}, 1, 1998);
    const law = assessCourse(low.sim, COURSES.find((course) => course.id === 'law')!);
    expect(law.requirements.find((requirement) => requirement.label === 'Historical entry standard')?.met).toBe(false);
    expect(law.requirements.find((requirement) => requirement.label === 'Historical entry standard')?.detail).toMatch(/intelligence/);
  });

  it('clubs and intelligence move the odds', () => {
    const plain = applicant('uni-plain', {}, 12);
    const debater = applicant('uni-debate', { clubs: { debate: 0 } }, 12);
    const bright = applicant('uni-bright', {}, 16);
    const law = (g: Game) => g.universityApplications()!.courses.find((c) => c.id === 'law')!.odds;
    expect(law(debater)).toBeGreaterThan(law(plain));
    expect(law(bright)).toBeGreaterThan(law(plain));
  });

  it('applications get decisions, then an offers card; accepting fixes the degree', () => {
    const game = applicant('uni-flow', { clubs: { debate: 0, chess: 0 } }, 17);
    expect(game.applyToUniversity('law')).toMatch(/Application sent/);
    expect(game.applyToUniversity('law')).toBeUndefined(); // once per course
    game.applyToUniversity('politics');
    game.applyToUniversity('business');
    expect(game.applyToUniversity('stem')).toBeUndefined(); // three choices
    expect(game.universityApplications()!.used).toBe(MAX_APPLICATIONS);
    untilCard(game, 'uni_offers');
    const card = game.currentCard!;
    expect(card.eventId).toBe('uni_offers');
    const accept = card.choices.find((c) => c.id.startsWith('accept:'))!;
    game.choose(accept.id);
    const course = accept.id.slice(7);
    expect(game.state.player.education.stage).toBe('university');
    expect(game.state.player.schooling!.major).toBe(course);
    expect(game.universityApplications()).toBeUndefined();
    const major = game.schoolActions().find((a) => a.id === 'major');
    expect(major?.available).toBe(false);
    expect(major?.reason).toMatch(/accepted the offer/);
  });

  it('a window left untouched applies on its own, so headless lives are never stuck', () => {
    const game = applicant('uni-auto', {}, 15);
    untilCard(game, 'uni_offers');
    const s = game.state;
    expect(s.player.education.applications!.entries.length).toBeGreaterThan(0);
    expect(s.queue.some((c) => c.eventId === 'uni_offers') || s.player.education.stage === 'finished').toBe(true);
  });

  it('everything rejected: school is over and work begins', () => {
    const game = applicant('uni-none', { grades: 20 }, 6);
    for (let i = 0; i < 200 && game.state.player.education.stage === 'sixth_form'; i++) {
      while (game.currentCard) {
        const c = game.currentCard;
        if (c.choices.length && !c.outcome) game.choose(c.choices.at(-1)!.id);
        game.acknowledge();
      }
      game.advance('step');
    }
    expect(game.state.player.education.stage).toBe('finished');
  });

  it('era funding: county awards, then grants, then fees on a loan; tuition in New York; scholarships for the best', () => {
    expect(applicant('f60', {}, 12, 1960).universityApplications()!.courses[0]!.funding).toMatch(/county award/i);
    expect(applicant('f85', {}, 12, 1985).universityApplications()!.courses[0]!.funding).toMatch(/grant/i);
    expect(applicant('f00', {}, 12, 2000).universityApplications()!.courses[0]!.funding).toMatch(/£1,000/);
    expect(applicant('fstar', {}, 18, 2000).universityApplications()!.courses.find((c) => c.id === 'law')!.funding).toMatch(/scholarship/i);
    const ny = applicant('fny', {}, 13, 1990, 'new_york').universityApplications()!;
    expect(ny.scheme).toBe('College applications');
    expect(ny.courses[0]!.funding).toMatch(/tuition/i);
    expect(ny.courses[0]!.requirements[0]!.label).toBe('High school diploma');
  });
});
