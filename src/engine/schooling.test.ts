import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { TERM_ACTIONS, listSchoolActions, recordEducationChange, schoolStage, schoolingBonus, stageLabel } from './schooling';
import { buildChronicle } from './chronicle';
import { money } from './money';

const content = loadContentDir('content');

function atAge(seed: string, age: number, stage: 'primary' | 'secondary' | 'sixth_form' | 'university', city: 'london' | 'new_york' = 'london'): Game {
  const game = Game.start(createLifeState(seed, { year: 1960, city }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 20;
  s.player.education = { ...s.player.education, stage, level: stage === 'university' ? 2 : stage === 'sixth_form' ? 1 : 0 };
  s.queue = [];
  return game;
}

const ids = (g: Game) => g.schoolActions().map((a) => a.id);

describe('school life: stages', () => {
  it('keeps adult study open as a resumable part-time course after school ends', () => {
    const game = atAge('adult-learning', 30, 'university');
    game.state.player.education.stage = 'finished';
    game.state.player.money = money('GBP', 5000n * 4800n);
    game.state.player.schooling = { ...game.state.player.schooling!, qualifications: [{ id: 'degree', label: 'BA', day: game.state.day }], adultCredentials: [] };
    expect(game.schoolActions().some((a) => a.id === 'adult_course')).toBe(true);
    expect(game.takeSchoolAction('adult_course', 'trade_cert')).toMatch(/Enrolled/);
    for (let i = 0; i < 5; i++) game.takeSchoolAction('adult_study');
    expect(game.state.player.schooling!.adultCredentials?.map((course) => course.id)).toContain('trade_cert');
    expect(game.state.player.schooling!.adultCourse).toBeUndefined();
  });

  it('offers stage-specific actions with UK and US names', () => {
    expect(ids(atAge('p', 7, 'primary'))).toEqual(expect.arrayContaining(['study', 'sports_day', 'club', 'make_friends', 'act_up']));
    expect(ids(atAge('p', 7, 'primary'))).not.toContain('major');
    const sec = atAge('s', 14, 'secondary');
    expect(ids(sec)).toEqual(expect.arrayContaining(['focus', 'exam_prep', 'team', 'truant', 'hustle', 'act_up']));
    expect(ids(atAge('c', 17, 'sixth_form'))).toEqual(expect.arrayContaining(['track', 'coursework', 'team', 'activism', 'drop_out']));
    expect(ids(atAge('u', 19, 'university'))).toEqual(expect.arrayContaining(['major', 'lectures', 'dissertation', 'society', 'team', 'internship', 'nightlife', 'drop_out']));
    expect(stageLabel(sec.sim)).toBe('Secondary school');
    expect(stageLabel(atAge('n', 12, 'secondary', 'new_york').sim)).toBe('Middle school');
    expect(stageLabel(atAge('n', 15, 'secondary', 'new_york').sim)).toBe('High school');
    expect(stageLabel(atAge('n', 19, 'university', 'new_york').sim)).toBe('College');
    expect(atAge('n', 15, 'secondary', 'new_york').schoolActions().find((a) => a.id === 'team')!.options!.map((o) => o.label)).toContain('Baseball');
  });

  it('listing actions never changes the save', () => {
    const game = atAge('list', 8, 'primary');
    const before = game.save();
    game.schoolActions();
    expect(game.save()).toBe(before);
  });
});

describe('school life: actions', () => {
  it('has a per-term budget, once per action, with free decisions', () => {
    const game = atAge('budget', 14, 'secondary');
    expect(game.takeSchoolAction('focus', 'sciences')).toBeDefined();
    expect(game.takeSchoolAction('study')).toBeDefined();
    expect(game.takeSchoolAction('study')).toBeUndefined();
    game.takeSchoolAction('exam_prep');
    game.takeSchoolAction('club', 'debate');
    expect(game.schoolActions().filter((a) => a.available && !['focus', 'effort', 'clique'].includes(a.id)).length).toBe(0);
    expect(game.state.player.schooling!.term.taken.length).toBe(TERM_ACTIONS);
    game.state.day += 130;
    expect(game.takeSchoolAction('study')).toBeDefined();
    expect(game.state.player.schooling!.focus).toBe('sciences');
  });

  it('studying raises grades, and grades move the exam rolls', () => {
    const game = atAge('grades', 15, 'secondary');
    expect(schoolingBonus(game.sim)).toBe(0);
    for (let t = 0; t < 6; t++) {
      game.takeSchoolAction('study');
      game.takeSchoolAction('exam_prep');
      game.state.day += 122;
    }
    expect(game.state.player.schooling!.grades).toBeGreaterThan(80);
    expect(schoolingBonus(game.sim)).toBeGreaterThan(2);
  });

  it('trouble builds a record, ending in expulsion and a new school', () => {
    const game = atAge('trouble', 13, 'secondary');
    for (let t = 0; t < 12 && !game.state.player.flags.includes('expelled'); t++) {
      game.takeSchoolAction('act_up');
      game.takeSchoolAction('truant');
      game.state.day += 122;
    }
    const sc = game.state.player.schooling!;
    expect(sc.record.expulsions).toBe(1);
    expect(sc.record.detentions + sc.record.suspensions).toBeGreaterThan(0);
    expect(game.state.player.education.stage).toBe('secondary');
    expect(game.state.log.some((l) => l.eventId === 'school_expelled')).toBe(true);
  });

  it('sport builds a record level by level, capped by stage', () => {
    const game = atAge('sport', 14, 'secondary');
    game.state.player.attributes.fitness = 19;
    game.state.player.attributes.coordination = 19;
    for (let t = 0; t < 15; t++) {
      game.takeSchoolAction('team', 'football');
      game.state.day += 122;
    }
    expect(game.state.player.schooling!.sports.football!.level).toBe(3);
  });

  it('making friends creates real school friends', () => {
    const game = atAge('friends', 8, 'primary');
    game.state.player.attributes.charisma = 18;
    for (let t = 0; t < 8; t++) {
      game.takeSchoolAction('make_friends');
      game.state.day += 122;
    }
    expect(Object.values(game.state.npcs).filter((n) => n.context === 'school' && n.bond === 'friend').length).toBeGreaterThan(0);
  });

  it('a hustle pays, and selling flags a teenage hustler', () => {
    const game = atAge('hustle', 14, 'secondary');
    const before = game.state.player.money.units;
    game.takeSchoolAction('hustle', 'selling');
    expect(game.state.player.money.units).toBeGreaterThan(before);
    expect(game.state.player.flags).toContain('teen_hustler');
  });
});

describe('school life: college and university', () => {
  it('track, major (grade-gated, locked after a year), dissertation, internship and drop-out', () => {
    const c = atAge('track', 16, 'sixth_form');
    c.takeSchoolAction('track', 'apprenticeship');
    expect(c.state.player.schooling!.track).toBe('apprenticeship');
    expect(c.schoolActions().find((a) => a.id === 'track')!.available).toBe(false);

    const u = atAge('uni', 18, 'university');
    expect(u.takeSchoolAction('major', 'medicine')).toMatch(/better grades/);
    expect(u.state.player.schooling!.major).toBeUndefined();
    u.takeSchoolAction('major', 'law');
    u.state.player.schooling!.grades = 70;
    expect(u.takeSchoolAction('major', 'medicine')).toMatch(/medicine/);
    u.state.day += 400;
    expect(u.schoolActions().find((a) => a.id === 'major')!.available).toBe(false);
    u.state.player.birthDay -= 365 * 2;
    u.takeSchoolAction('dissertation');
    expect(u.state.player.schooling!.dissertation).toBeGreaterThan(0);
    u.state.player.attributes.networking = 20;
    u.state.player.attributes.charisma = 20;
    for (let t = 0; t < 6; t++) {
      u.takeSchoolAction('internship');
      u.state.day += 122;
    }
    expect(u.state.player.schooling!.internships).toBeGreaterThan(0);
    u.takeSchoolAction('drop_out');
    expect(u.state.player.education.stage).toBe('finished');
    expect(schoolStage(u.sim)).toBeUndefined();
    expect(listSchoolActions(u.sim).some((a) => a.id === 'adult_course')).toBe(true);
  });

  it('records qualifications and honours, saves them, and writes them into the Chronicle', () => {
    const game = atAge('honours', 21, 'university');
    game.takeSchoolAction('lectures');
    const school = game.state.player.schooling!;
    school.major = 'engineering';
    school.grades = 90;
    school.dissertation = 100;
    game.state.player.education.level = 3;
    recordEducationChange(game.sim, { stage: 'university', level: 2 });
    expect(school.honours).toBe('First');
    expect(school.qualifications.at(-1)).toMatchObject({ id: 'degree', grade: 'First' });
    const loaded = Game.load(game.save(), content);
    expect(loaded.state.player.schooling).toEqual(school);
    const edu = buildChronicle(loaded.state).sections.find((s) => s.heading === 'Education')!.paragraphs.join(' ');
    expect(edu).toMatch(/Engineering/);
  });

  it('a whole life still runs with school actions taken along the way', () => {
    const game = Game.start(createLifeState('whole', { year: 1970 }, content), content);
    for (let i = 0; i < 3000 && !game.state.ended; i++) {
      for (const a of game.schoolActions().filter((x) => x.available && x.id !== 'drop_out' && x.id !== 'act_up')) game.takeSchoolAction(a.id);
      while (game.currentCard) {
        const card = game.currentCard;
        if (card.choices.length > 0 && !card.outcome) game.choose((card.choices.find((x) => !x.disabled) ?? card.choices[0]!).id);
        game.acknowledge();
      }
      game.advance('step');
    }
    expect(game.state.player.schooling!.qualifications.length).toBeGreaterThan(0);
  });
});
