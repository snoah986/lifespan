import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromIso } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { recordEducationChange } from '../engine/schooling';
import type { Country } from './historyTypes';
import { playerCredentials, resolveCredential, type EarnedQualification } from './credentials';

const content = loadContentDir('content');
const packs = content.qualifications;

const earned = (id: string, iso: string, extra: Partial<EarnedQualification> = {}): EarnedQualification => ({ id, day: dayFromIso(iso), ...extra });
const resolve = (country: Country, q: EarnedQualification) => resolveCredential(packs, country, q);

describe('earned qualifications resolve to pack credential ids by country and era', () => {
  it('UK: O-levels or CSEs before 1988, GCSEs from 1988; A-levels, BTEC and a bachelor’s degree', () => {
    expect(resolve('UK', earned('level1', '1975-07-01', { grade: 'good' }))).toBe('o_levels');
    expect(resolve('UK', earned('level1', '1975-07-01', { grade: 'poor' }))).toBe('cse');
    expect(resolve('UK', earned('level1', '1987-07-01', { grade: 'fair' }))).toBe('o_levels');
    // 1988 is the changeover year: both packs' windows include it and the newer credential wins.
    expect(resolve('UK', earned('level1', '1988-07-01', { grade: 'good' }))).toBe('gcse');
    expect(resolve('UK', earned('level1', '1995-07-01', { grade: 'poor' }))).toBe('gcse');
    expect(resolve('UK', earned('level2', '1977-07-01', { track: 'academic' }))).toBe('a_levels');
    expect(resolve('UK', earned('level2', '1997-07-01', { track: 'applied' }))).toBe('btec_level_3');
    expect(resolve('UK', earned('level2', '1997-07-01', { track: 'apprenticeship' }))).toBeUndefined();
    expect(resolve('UK', earned('degree', '1982-07-01'))).toBe('bachelors_degree');
  });

  it('US: credits are not a credential; the diploma comes at level 2; a bachelor’s degree', () => {
    expect(resolve('US', earned('level1', '1976-06-01', { grade: 'good' }))).toBeUndefined();
    expect(resolve('US', earned('level2', '1978-06-01', { track: 'vocational' }))).toBe('high_school_diploma');
    expect(resolve('US', earned('degree', '1982-06-01'))).toBe('bachelors_degree');
  });

  it('DE: Hauptschulabschluss or MSA, then Abitur or a journeyman’s certificate; Diplom, then Bachelor from 1999', () => {
    expect(resolve('DE', earned('level1', '1980-07-01', { grade: 'poor' }))).toBe('hauptschulabschluss');
    expect(resolve('DE', earned('level1', '1980-07-01', { grade: 'good' }))).toBe('msa');
    expect(resolve('DE', earned('level2', '1983-07-01', { track: 'academic' }))).toBe('abitur');
    expect(resolve('DE', earned('level2', '1983-07-01', { track: 'apprenticeship' }))).toBe('gesellenbrief');
    expect(resolve('DE', earned('level2', '1983-07-01', { track: 'applied' }))).toBeUndefined();
    expect(resolve('DE', earned('degree', '1988-07-01'))).toBe('diplom');
    expect(resolve('DE', earned('degree', '2005-07-01'))).toBe('bachelor');
  });

  it('unknown qualification ids resolve to nothing', () => {
    expect(resolve('UK', earned('trade_cert', '2000-01-01'))).toBeUndefined();
  });
});

describe('playerCredentials', () => {
  function londoner() {
    const game = Game.start(createLifeState('credentials', { year: 1960, city: 'london' }, content), content);
    game.state.day = dayFromIso('1976-07-01');
    game.state.player.education = { ...game.state.player.education, stage: 'secondary', level: 0 };
    return game;
  }

  it('reads what recordEducationChange recorded, in the era it was earned', () => {
    const game = londoner();
    game.state.player.education.level = 1;
    recordEducationChange(game.sim, { stage: 'secondary', level: 0 });
    game.state.day = dayFromIso('1978-07-01');
    game.state.player.schooling!.track = 'academic';
    game.state.player.education.level = 2;
    recordEducationChange(game.sim, { stage: 'sixth_form', level: 1 });
    expect(game.state.player.schooling!.qualifications.map((q) => q.id)).toEqual(['level1', 'level2']);
    const held = playerCredentials(game.sim).map((c) => `${c.country}:${c.credential}`);
    expect(held).toContain('UK:a_levels');
    expect(held.some((c) => c === 'UK:o_levels' || c === 'UK:cse')).toBe(true);
  });

  it('files a qualification earned after emigrating under the destination country', () => {
    const game = londoner();
    game.state.player.schooling = {
      grades: 50, conduct: 70, social: 40, dissertation: 0, internships: 0, sports: {}, clubs: {},
      record: { detentions: 0, suspensions: 0, truancies: 0, expulsions: 0 }, track: 'academic',
      qualifications: [{ id: 'level2', label: 'A-levels', day: dayFromIso('1978-07-01') }, { id: 'degree', label: 'BS', day: dayFromIso('1983-06-01') }],
      term: { index: -1, taken: [] },
    };
    game.state.immigration = { routeId: 'us_destination_1990_2026', visaRoute: 'student', destination: 'US', enteredDay: dayFromIso('1979-09-01'), status: 'temporary', dualCitizenship: true, homeCountry: 'UK' };
    expect(playerCredentials(game.sim)).toEqual([{ country: 'UK', credential: 'a_levels' }, { country: 'US', credential: 'bachelors_degree' }]);
  });
});
