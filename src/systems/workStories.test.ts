import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { isVisibleAttribute } from '../engine/attributes';
import { createLifeState } from '../engine/creation';
import { castRoles, cardFromEvent, isPickable } from '../engine/events';
import { Game } from '../engine/game';
import { startJob } from './career';
import { properWords, sentenceCaseTitle } from '../ui/frame/textCase';
import { HARD_SHIFT_GAP_DAYS, STORY_RESULTS } from './workStories';

const content = loadContentDir('content');
const JOBS = ['nurse', 'shop_assistant', 'office_clerk', 'analyst', 'programmer', 'journalist', 'coach'];
const MISSIONS = [...content.events.values()].filter((e) => /^(tour|field)_story_/.test(e.id));
const SHIFTS = [...content.events.values()].filter((e) => e.id.startsWith('hard_shift_'));

function worker(careerId: string, year = 1995, seed = 'story'): Game {
  const game = Game.start(createLifeState(`${seed}-${careerId}`, { year: year - 30, city: 'london' }, content), content);
  const s = game.state;
  s.day = s.player.birthDay + Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  startJob(game.sim, careerId);
  s.queue = [];
  return game;
}

describe('story shifts: content', () => {
  it('gives ordinary jobs a distinct set of situations and both services five stories', () => {
    for (const job of JOBS) {
      const count = SHIFTS.filter((e) => JSON.stringify(e.when).includes(`"${job}"`)).length;
      expect(count, job).toBe(job === 'nurse' ? 8 : job === 'shop_assistant' ? 9 : 6);
    }
    expect(MISSIONS).toHaveLength(10);
  });

  it('sets exactly one result per outcome and only ever turns on visible skills', () => {
    for (const ev of [...SHIFTS, ...MISSIONS]) {
      expect(ev.choices.length, ev.id).toBeGreaterThanOrEqual(3);
      for (const c of ev.choices) {
        expect(c.outcomes.some((o) => !o.when), `${ev.id}/${c.id} can always resolve`).toBe(true);
        for (const o of c.outcomes) {
          expect(o.effects.filter((fx) => fx.type === 'set_flag' && fx.flag in STORY_RESULTS), `${ev.id}/${c.id}`).toHaveLength(1);
          const attr = o.when && 'path' in o.when ? o.when.path.split('.').pop()! : undefined;
          if (attr) expect(isVisibleAttribute(attr), attr).toBe(true);
        }
      }
    }
  });
});

describe('story shifts: at work', () => {
  it('raises a card for each ordinary job in its era, and never through the ordinary picker', () => {
    for (const job of JOBS) for (const year of job === 'analyst' || job === 'programmer' ? [1995] : [1976, 1995]) {
      const g = worker(job, year);
      expect(SHIFTS.some((ev) => isPickable(g.sim, ev)), job).toBe(false);
      expect(g.takeHardShift(), `${job} ${year}`).toBe(true);
      expect(g.currentCard!.eventId).toMatch(new RegExp('^hard_shift_'));
      expect(g.state.player.flags).not.toContain('hard_shift');
    }
  });

  it('offers nothing to a job with its own game', () => {
    expect(worker('bus_driver').hardShiftReady).toBe(false);
  });

  it('counts the choice as a played shift, clears the flag, and waits a quarter before the next', () => {
    const g = worker('nurse');
    g.takeHardShift();
    const card = g.currentCard!;
    g.choose(card.choices.at(-1)!.id);
    const job = g.state.player.job!;
    expect(job.playedShifts).toHaveLength(1);
    expect([0.3, 0.6, 0.85]).toContain(job.playedShifts![0]!.score);
    expect(job.playedShifts![0]!.completed).toBe(true);
    expect(g.state.player.flags.filter((f) => f.startsWith('shift_went'))).toEqual([]);
    g.state.queue = [];
    expect(g.hardShiftReady).toBe(false);
    g.state.day += HARD_SHIFT_GAP_DAYS;
    expect(g.hardShiftReady).toBe(true);
  });

  it('skill makes the brave choice safe', () => {
    for (let i = 0; i < 12; i++) {
      const g = worker('nurse', 1995, `skilled-${i}`);
      for (const a of ['empathy', 'stressTolerance', 'stamina'] as const) g.state.player.attributes[a] = 16;
      const event = content.events.get('hard_shift_nurse_two_bells')!;
      const roles = castRoles(g.sim, event)!;
      g.state.queue = [cardFromEvent(g.sim, event, roles)];
      g.choose('quiet_one');
      expect(g.state.player.job!.playedShifts![0]!.score).toBe(0.85);
    }
  });
});

describe('story shifts: missions', () => {
  it.each([['military', 'military_deploy'], ['intelligence', 'intel_assignment']] as const)('puts a story inside a %s mission that changes how it ends', (path, action) => {
    const g = worker('nurse', 1995, action);
    const s = g.state;
    s.player.job = undefined;
    Object.assign(s.player.paths[path], { active: true, ever: true, rank: 1, joinedDay: s.day - 400, ...(path === 'military' ? { track: 'enlisted' } : { clearance: 1 }) });
    expect(g.takePathAction(action)).toBe(true);
    const due = s.scheduled.find((x) => MISSIONS.some((m) => m.id === x.eventId))!;
    expect(due).toBeDefined();
    expect(due.day).toBeGreaterThan(s.day);
    expect(due.day).toBeLessThan(s.player.paths[path].busyUntil!);
    for (let i = 0; i < 60 && !g.state.queue.some((c) => c.eventId === due.eventId); i++) {
      s.queue = [];
      g.advance('step');
    }
    const card = s.queue.find((c) => c.eventId === due.eventId)!;
    s.queue = [card];
    g.choose(card.choices.at(-1)!.id);
    expect(s.player.paths[path].prepared).toBe(0.6);
  });
});

it('keeps a person’s surname capital in a headline', () => {
  const { player: p, ...rest } = worker('nurse').state;
  const title = `${p.firstName} ${p.surname}`;
  expect(sentenceCaseTitle(title, properWords({ ...rest, player: p }, title))).toBe(title);
});
