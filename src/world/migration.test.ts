import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromIso } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { assessMigration, credentialCareerAccess, establishMigration, recordCredentialExam, tickMigration } from './migration';

const content = loadContentDir('content');

function candidate() {
  const game = Game.start(createLifeState('migration-rules', { year: 1980, city: 'london' }, content), content);
  game.state.day = dayFromIso('2005-01-01');
  game.state.player.birthDay = dayFromIso('1980-01-01');
  game.state.player.education = { ...game.state.player.education, stage: 'finished' };
  game.state.player.job = { careerId: 'office_clerk', level: 0, startDay: game.state.day, levelSince: game.state.day, performance: 0.5, mastery: 0, intensity: 'standard', monthsPoor: 0 };
  return game;
}

describe('era-sensitive transatlantic migration rules', () => {
  it('selects sponsored work routes by destination and blocks an unspent conviction', () => {
    const game = candidate();
    expect(assessMigration(game.sim, 'US')).toMatchObject({ eligible: true, route: 'work', ruleId: 'us_destination_1990_2026' });
    game.state.player.paths.crime.convictions = 1;
    expect(assessMigration(game.sim, 'US')).toMatchObject({ eligible: false });
  });

  it('tracks temporary residence, permanent residence and naturalisation over time', () => {
    const game = candidate();
    const assessment = assessMigration(game.sim, 'US');
    establishMigration(game.sim, assessment, 'US', 'UK');
    expect(game.state.immigration?.status).toBe('temporary');
    game.state.day = dayFromIso('2010-01-02');
    tickMigration(game.sim);
    expect(game.state.immigration?.status).toBe('permanent');
    game.state.day = dayFromIso('2015-01-03');
    tickMigration(game.sim);
    expect(game.state.immigration).toMatchObject({ status: 'citizen', dualCitizenship: true, homeCountry: 'UK' });
  });

  it('requires a local licensing exam for mapped foreign nursing credentials', () => {
    const game = candidate();
    game.state.immigration = { routeId: 'us_destination_1990_2026', visaRoute: 'work', destination: 'US', enteredDay: game.state.day, status: 'permanent', permanentResidentDay: game.state.day, dualCitizenship: true, homeCountry: 'UK' };
    game.state.player.schooling = {
      grades: 50, conduct: 70, social: 40, dissertation: 0, internships: 0, sports: {}, clubs: {},
      record: { detentions: 0, suspensions: 0, truancies: 0, expulsions: 0 },
      qualifications: [{ id: 'bachelors_degree', label: 'Degree', day: game.state.day }], term: { index: -1, taken: [] },
    };
    expect(credentialCareerAccess(game.sim, 'nurse')).toMatchObject({ allowed: false });
    recordCredentialExam(game.sim, 'nurse', true);
    expect(credentialCareerAccess(game.sim, 'nurse')).toMatchObject({ allowed: true });
  });
});
