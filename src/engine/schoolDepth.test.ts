import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { MUSIC_LEVELS, SPORT_LEVELS, emptySchooling, scoutingBars } from './schooling';
import { weeklyCosts } from '../systems/finance';

const content = loadContentDir('content');

function atAge(seed: string, age: number, stage: 'secondary' | 'sixth_form' | 'university'): Game {
  const game = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 20;
  s.player.education = { ...s.player.education, stage, level: stage === 'university' ? 2 : stage === 'sixth_form' ? 1 : 0 };
  s.player.money = { currency: 'GBP', units: 400_000_000n };
  s.player.schooling = emptySchooling();
  s.queue = [];
  return game;
}

describe('school depth: study effort, work and the way out', () => {
  it('cramming buys more marks than coasting, and charges more stress', () => {
    const cram = atAge('cram', 15, 'secondary');
    const coast = atAge('coast', 15, 'secondary');
    cram.takeSchoolAction('effort', 'cramming');
    coast.takeSchoolAction('effort', 'coasting');
    const stressBefore = cram.state.player.stress;
    cram.takeSchoolAction('exam_prep');
    coast.takeSchoolAction('exam_prep');
    expect(cram.state.player.schooling!.grades).toBeGreaterThan(coast.state.player.schooling!.grades);
    expect(cram.state.player.stress - stressBefore).toBeGreaterThan(6);
    expect(cram.state.player.schooling!.coursework!).toBeGreaterThan(coast.state.player.schooling!.coursework!);
  });

  it('coursework banks marks and feeds exam results', () => {
    const g = atAge('coursework', 15, 'secondary');
    const before = g.state.player.schooling?.coursework ?? 0;
    g.takeSchoolAction('coursework');
    expect(g.state.player.schooling!.coursework!).toBeGreaterThan(before);
    g.takeSchoolAction('study');
    expect(g.state.player.schooling!.coursework!).toBeGreaterThan(before);
  });

  it('a crowd comes with named classmates, a rival and a flag that lasts', () => {
    const g = atAge('clique', 14, 'secondary');
    g.takeSchoolAction('clique', 'brainy');
    const sc = g.state.player.schooling!;
    expect(sc.clique).toBe('brainy');
    expect(sc.classmateIds!.length).toBeGreaterThan(0);
    expect(sc.rivalId).toBeDefined();
    expect(g.state.player.flags).toContain('school_clique_brainy');
    expect(sc.rivalId && g.state.npcs[sc.rivalId]!.relationship).toBeLessThan(0);
  });

  it('keeps scouting bars honest about who gets noticed', () => {
    const g = atAge('scout', 16, 'sixth_form');
    g.state.player.schooling!.sports = { football: { level: 4, seasons: 3 } };
    g.state.player.schooling!.music = { level: 3, terms: 4 };
    const bars = scoutingBars(g.sim);
    expect(bars.sports[0]!.scouted).toBe(true);
    expect(bars.sports[0]!.label).toBe('Football');
    expect(bars.music!.scouted).toBe(true);
    expect(SPORT_LEVELS[bars.sports[0]!.level]).toBe('Academy / varsity');
    expect(MUSIC_LEVELS[bars.music!.level]).toBe('Support slots');
  });

  it('routes a scouted athlete and a signed musician onto the fame path', () => {
    const athlete = atAge('athlete', 17, 'sixth_form');
    athlete.state.player.schooling!.sports = { football: { level: 4, seasons: 4 } };
    expect(athlete.takeSchoolAction('next_step', 'sports')).toMatch(/scout|trial/i);
    expect(athlete.state.player.education.stage).toBe('finished');
    expect(athlete.state.player.paths.fame.active).toBe(true);
    expect(athlete.state.player.paths.fame.lane).toBe('sports');
    expect(athlete.state.player.schooling!.legacy!.length).toBeGreaterThan(0);

    const musician = atAge('musician', 17, 'sixth_form');
    musician.state.player.schooling!.music = { level: 3, terms: 3 };
    expect(musician.takeSchoolAction('next_step', 'music')).toMatch(/label|demo/i);
    expect(musician.state.player.paths.fame.lane).toBe('music');
  });

  it('refuses sport or music without the record, and takes a trade or gap year for real', () => {
    const plain = atAge('plain', 17, 'sixth_form');
    expect(plain.takeSchoolAction('next_step', 'sports')).toMatch(/scout is interested/i);
    expect(plain.takeSchoolAction('next_step', 'trade')).toMatch(/apprenticeship/i);
    expect(plain.state.player.education.stage).toBe('finished');
    expect(plain.state.player.schooling!.track).toBe('apprenticeship');

    const gap = atAge('gap', 17, 'sixth_form');
    gap.takeSchoolAction('next_step', 'gap_year');
    expect(gap.state.player.flags).toContain('gap_year');
    expect(gap.state.player.education.stage).toBe('finished');
  });

  it('charges deposits, buys a real home, and puts vehicle upkeep into weekly costs', () => {
    const g = atAge('digs', 20, 'university');
    const cash = g.state.player.money.units;
    g.takeSchoolAction('digs', 'flatshare');
    expect(g.state.player.schooling!.living).toBe('flatshare');
    expect(g.state.player.money.units).toBeLessThan(cash);

    const costsBefore = weeklyCosts(g.sim).units;
    g.takeSchoolAction('buy_vehicle', 'scooter');
    expect(g.state.player.schooling!.vehicle).toBe('scooter');
    expect(weeklyCosts(g.sim).units).toBeGreaterThan(costsBefore);

    const home = g.takeSchoolAction('buy_home', 'fixed')!;
    expect(home).toMatch(/key|mortgage/i);
    expect(g.state.player.assets!.housing.tenure).toBe('mortgaged');
  });
});
