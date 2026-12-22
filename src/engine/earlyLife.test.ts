import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { systemCard } from './events';
import { HOT_HEAT, dealsOpen, laterInLife, routineYouthChoice, streetRecord, tabAccess, tagTone, turningPoint, willOpen } from './earlyLife';
import { RISKY_HEAT } from './schooling';
import { crimeBrief, sortMoves, COOLDOWN_REASON } from '../paths/crimeBrief';
import type { PathActionView } from '../paths/paths';

const content = loadContentDir('content');

function at(seed: string, age: number): Game {
  const game = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 10;
  s.player.education = { ...s.player.education, stage: age >= 16 ? 'sixth_form' : age >= 11 ? 'secondary' : 'primary' };
  s.queue = [];
  s.inbox = [];
  return game;
}

const tagsOf = (game: Game, id: string) => game.schoolActions().find((a) => a.id === id);

describe('early life: later-in-life tabs', () => {
  it('tucks adult tabs away for a child and opens them by age', () => {
    const tabs = (g: Game) => laterInLife(g.sim).map((t) => t.tab);
    const kid = at('el-kid', 8);
    expect(tabs(kid)).toEqual(expect.arrayContaining(['career', 'fame', 'crime', 'business', 'lifestyle', 'cases', 'desk', 'politics']));
    expect(tabAccess(kid.sim, 'school').open).toBe(true);
    // The Home page starts with a child's own room; signing for a home still waits for eighteen.
    expect(tabAccess(kid.sim, 'property').open).toBe(true);
    expect(tabAccess(at('el-tot', 3).sim, 'property')).toMatchObject({ open: false, when: 'At 5', opensAt: 5 });
    expect(tabAccess(kid.sim, 'politics')).toMatchObject({ open: false, when: 'At 18', opensAt: 18 });
    // Soonest first.
    expect(laterInLife(kid.sim)[0]!.opensAt).toBe(13);
    const teen = at('el-teen', 14);
    expect(tabs(teen)).not.toContain('career');
    expect(tabs(teen)).toEqual(expect.arrayContaining(['business', 'desk', 'politics']));
    expect(tabs(at('el-adult', 18))).toEqual([]);
  });

  it('opens a tab early once that system is part of the life', () => {
    const kid = at('el-early', 11);
    expect(tabAccess(kid.sim, 'crime').open).toBe(false);
    kid.state.player.flags.push('teen_hustler');
    expect(tabAccess(kid.sim, 'crime').open).toBe(true);
    kid.state.inbox.push({ id: 'm1', day: kid.state.day, kind: 'letter', sender: 'School', subject: 'Trip', body: 'Bring a coat.', read: false } as never);
    expect(tabAccess(kid.sim, 'desk').open).toBe(true);
  });

  it('keeps the will and the deals room for adults', () => {
    const teen = at('el-will', 15);
    expect(willOpen(teen.sim)).toBe(false);
    expect(dealsOpen(teen.sim)).toBe(false);
    expect(willOpen(at('el-will-18', 18).sim)).toBe(true);
    expect(dealsOpen(at('el-deals-18', 18).sim)).toBe(true);
  });
});

describe('early life: outcome tags', () => {
  it('puts mechanics-tied tags on school actions and options', () => {
    const g = at('el-tags', 14);
    expect(tagsOf(g, 'study')?.tags).toEqual(['+Grades', '+Coursework', '-Social']);
    expect(tagsOf(g, 'truant')?.tags).toContain('-Grades');
    const effort = tagsOf(g, 'effort')!.options!;
    expect(effort.find((o) => o.id === 'cramming')?.tags).toEqual(['+Exam marks', '+Stress', '-Health']);
    const hustle = tagsOf(g, 'hustle')!.options!;
    expect(hustle.find((o) => o.id === 'selling')?.tags).toContain('+Police heat');
    expect(hustle.find((o) => o.id === 'paper_round')?.tags).toEqual(['+Cash', '-Grades']);
    // Join a club and the school team reads as a football trade-off.
    g.footballAction('join');
    expect(tagsOf(g, 'team')?.tags).toEqual(['+Selection odds', '+Scout buzz', '-Energy', '+Knock risk']);
    expect(tagsOf(g, 'hustle')!.options!.find((o) => o.id === 'saturday_job')?.tags).toContain('-Match form');
  });

  it('reads costs as costs', () => {
    expect(tagTone('+Grades')).toBe('good');
    expect(tagTone('-Grades')).toBe('bad');
    expect(tagTone('+Police heat')).toBe('bad');
    expect(tagTone('+Knock risk')).toBe('bad');
    expect(tagTone('-Stress')).toBe('good');
    expect(tagTone('45% caught')).toBe('bad');
    expect(tagTone('Step up a level')).toBe('neutral');
  });
});

describe('early life: turning points and breezing', () => {
  it('labels real turning points and plays routine matchdays', () => {
    const g = at('el-tp', 12);
    g.footballAction('join');
    const routine = systemCard(g.sim, 'football_matchday', { title: 'Matchday', body: '', choices: [{ id: 'teamplay', label: 'a' }, { id: 'spotlight', label: 'b' }] });
    const knock = systemCard(g.sim, 'football_matchday', { title: 'Matchday', body: '', choices: [{ id: 'play_through', label: 'a' }, { id: 'sub_off', label: 'b' }] });
    const trial = systemCard(g.sim, 'football_trial', { title: 'Trial', body: '', choices: [{ id: 'go', label: 'a' }] });
    const leaving = systemCard(g.sim, 'leave_school', { title: 'Leaving Age', body: '', choices: [{ id: 'leave', label: 'a' }] });
    expect(turningPoint(routine)).toBeUndefined();
    expect(turningPoint(knock)).toBe('Matchday knock');
    expect(turningPoint(trial)).toBe('Scout trial');
    expect(turningPoint(leaving)).toBe('Leaving age');
    expect(routineYouthChoice(g.sim, routine)).toBe('teamplay');
    expect(routineYouthChoice(g.sim, knock)).toBeUndefined();
    expect(routineYouthChoice(g.sim, trial)).toBeUndefined();
    // A scout on the touchline (big buzz) makes even an ordinary game worth stopping for.
    g.state.player.football!.buzz = 40;
    expect(routineYouthChoice(g.sim, routine)).toBeUndefined();
    // Adults decide every game themselves.
    expect(routineYouthChoice(at('el-tp-adult', 20).sim, routine)).toBeUndefined();
  });

  it('fast-forward never stops on a routine youth matchday and reports what it breezed past', () => {
    const g = at('el-breeze', 9);
    g.footballAction('join');
    let breezed = 0;
    for (let i = 0; i < 6; i++) {
      const r = g.advance('year');
      breezed += r.breezed ?? 0;
      const card = g.currentCard;
      if (card?.eventId === 'football_matchday') {
        // Stopped on a matchday: only because it was a knock or a scout was watching.
        expect(card.choices.some((c) => c.id === 'play_through') || g.state.player.football!.buzz >= 25).toBe(true);
      }
      if (r.stoppedBy === 'card' && card && turningPoint(card)) expect(r.turningPoint).toBe(turningPoint(card));
      while (g.currentCard) {
        const c = g.currentCard;
        if (c.choices.length && !c.outcome) g.choose(c.choices.find((x) => !x.disabled)?.id ?? c.choices[0]!.id);
        g.acknowledge();
      }
    }
    expect(breezed).toBeGreaterThan(0);
    // The matches still counted.
    expect(g.state.player.football!.apps).toBeGreaterThan(0);
  });
});

describe('early life: hard gates', () => {
  it('benches you from the school team for failing grades, bunking off, a knock or police heat', () => {
    const g = at('el-gate', 14);
    const sc = (g.takeSchoolAction('study'), g.state.player.schooling!);
    sc.term.taken = [];
    const team = () => tagsOf(g, 'team')!;
    expect(team().available).toBe(true);
    sc.grades = 20;
    expect(team().reason).toMatch(/failing grades/);
    sc.grades = 50;
    g.takeSchoolAction('truant');
    expect(team().reason).toMatch(/bunked off/);
    sc.term.taken = [];
    g.footballAction('join');
    g.state.player.football!.outDays = 10;
    expect(team().reason).toMatch(/Injured/);
    g.state.player.football!.outDays = 0;
    g.state.player.paths.crime.heat = HOT_HEAT;
    expect(team().reason).toMatch(/police/i);
  });

  it('risky hustles add police heat, close when too hot, and can end in a caution', () => {
    const g = at('el-hustle', 14);
    g.takeSchoolAction('study');
    const sc = g.state.player.schooling!;
    sc.term.taken = [];
    g.takeSchoolAction('hustle', 'selling');
    expect(g.state.player.paths.crime.heat).toBe(RISKY_HEAT);
    expect(sc.streetHustles).toBe(1);
    g.state.player.paths.crime.heat = HOT_HEAT;
    sc.term.taken = [];
    expect(tagsOf(g, 'hustle')!.options!.find((o) => o.id === 'selling')?.reason).toMatch(/Too hot/);
    expect(g.takeSchoolAction('hustle', 'selling')).toBeUndefined();
    // Safe work is still open.
    expect(g.takeSchoolAction('hustle', 'paper_round')).toMatch(/Paper round/);
    // Keep hustling at moderate heat and a caution arrives; it bars the team and the scouts.
    let cautioned = false;
    for (let i = 0; i < 40 && !cautioned; i++) {
      g.state.player.paths.crime.heat = 20;
      sc.term.taken = [];
      g.takeSchoolAction('hustle', 'ticket_tout');
      cautioned = (sc.cautions ?? 0) > 0;
    }
    expect(cautioned).toBe(true);
    expect(g.state.player.flags).toContain('police_caution');
    g.state.player.paths.crime.heat = 0;
    sc.grades = 50;
    sc.term.taken = [];
    expect(tagsOf(g, 'team')!.reason).toMatch(/caution/i);
    g.footballAction('join');
    expect(g.football().trialBar).toMatch(/No scout trials/);
    expect(streetRecord(g.sim)).toMatchObject({ cautions: 1 });
  });

  it('exhaustion shows on the football panel as a reason trials will hurt', () => {
    const g = at('el-tired', 13);
    g.footballAction('join');
    g.state.player.football!.fatigue = 85;
    expect(g.football().trialBar).toMatch(/Running on empty/);
  });
});

describe('crime brief', () => {
  it('leads with cash, heat and a next step for a teenager with a street record', () => {
    const g = at('el-brief', 15);
    g.takeSchoolAction('study');
    g.state.player.schooling!.term.taken = [];
    g.takeSchoolAction('hustle', 'selling');
    const b = crimeBrief(g.sim);
    expect(b.active).toBe(false);
    expect(b.heat).toBe(RISKY_HEAT);
    expect(b.street?.hustles).toBe(1);
    expect(b.nextStep).toMatch(/small job/);
    g.state.player.paths.crime.heat = HOT_HEAT;
    expect(crimeBrief(g.sim).nextStep).toMatch(/Too hot/);
  });

  it('says when the month is used instead of listing dead moves', () => {
    const g = at('el-brief-adult', 25);
    expect(g.takePathAction('crime_join')).toBe(true);
    while (g.currentCard) g.acknowledge();
    const b = crimeBrief(g.sim);
    expect(b.active).toBe(true);
    expect(b.nextMoveDay).toBeDefined();
    expect(b.nextStep).toMatch(/Month used|Raids/);
    const moves = g.pathActions().filter((a) => a.path === 'crime');
    const sorted = sortMoves(moves);
    expect(sorted.ready.every((a) => a.available)).toBe(true);
    expect(sorted.notNow.length + sorted.ready.length).toBe(moves.length);
  });

  it('sorts ready moves first and spots a spent month', () => {
    const mv = (id: string, available: boolean, reason?: string): PathActionView => ({ id, path: 'crime', label: id, hint: '', available, ...(reason ? { reason } : {}) });
    expect(sortMoves([mv('a', false, COOLDOWN_REASON), mv('b', false, COOLDOWN_REASON)]).monthUsed).toBe(true);
    const mixed = sortMoves([mv('a', false, 'Needs crew.'), mv('b', true), mv('c', false, COOLDOWN_REASON)]);
    expect(mixed.ready.map((a) => a.id)).toEqual(['b']);
    expect(mixed.monthUsed).toBe(false);
    expect(mixed.notNow).toHaveLength(2);
  });
});
