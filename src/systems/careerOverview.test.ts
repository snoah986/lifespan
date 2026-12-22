import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { startJob } from './career';
import {
  careerPowerMove,
  takeQuickGig,
  workStanding,
  workingLife,
  workmates,
} from './careerOverview';

const content = loadContentDir('content');

function worker(seed: string, over: { performance?: number; mastery?: number; level?: 0 | 1 | 2 } = {}): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.experience = { factory_worker: 40 };
  s.queue = [];
  startJob(game.sim, 'factory_worker', over.level ?? 0);
  const job = s.player.job!;
  job.performance = over.performance ?? 0.5;
  job.mastery = over.mastery ?? 5;
  job.startDay = s.day - Math.round(4 * 365.25);
  job.levelSince = s.day - Math.round(3 * 365.25);
  return game;
}

describe('how the work is going', () => {
  it('says how it is going and what the next job up takes, in words', () => {
    const weak = workStanding(worker('weak', { performance: 0.2, mastery: 1 }).sim)!;
    const strong = workStanding(worker('strong', { performance: 0.95, mastery: 18 }).sim)!;
    expect(weak.doing).toMatch(/badly/);
    expect(strong.doing).toMatch(/very good/);
    expect(strong.next).toMatch(/next in line/);
    expect(`${weak.doing}${weak.next}${strong.doing}${strong.next}`).not.toMatch(/%|\/100/);
    const new_ = worker('new');
    new_.state.player.job!.levelSince = new_.state.day;
    expect(workStanding(new_.sim)!.next).toMatch(/3 more years/);
    expect(workStanding(worker('top', { level: 2 }).sim)!.next).toMatch(/no higher job/);
  });

  it('moves the colleague you name, not one from an old job', () => {
    const g = worker('mates');
    const now = workmates(g.sim);
    expect(now.length).toBe(2);
    g.state.day += 400;
    startJob(g.sim, 'factory_worker', 0);
    expect(workmates(g.sim).map((n) => n.id)).not.toContain(now[0]!.id);
  });
});

describe('career overview: power plays leave receipts', () => {
  it('turns overtime into performance and stress', () => {
    const g = worker('overtime');
    const job = g.state.player.job!;
    const performance = job.performance;
    const stress = g.state.player.stress;
    careerPowerMove(g.sim, 'overtime');
    expect(job.performance).toBeGreaterThan(performance);
    expect(g.state.player.stress).toBeGreaterThan(stress);
    expect(g.state.log.some((r) => r.eventId === 'career_overtime')).toBe(true);
  });

  it('moves the boss and the colleague in opposite directions when credit is taken', () => {
    const g = worker('credit');
    const npcs = Object.values(g.state.npcs);
    const boss = npcs.find((n) => n.isBoss && n.context === 'work')!;
    const colleague = npcs.find((n) => !n.isBoss && n.context === 'work')!;
    const bossBefore = boss.relationship;
    const mateBefore = colleague.relationship;
    careerPowerMove(g.sim, 'take_credit');
    expect(boss.relationship).toBeGreaterThan(bossBefore);
    expect(colleague.relationship).toBeLessThan(mateBefore);
  });

  it('banks a favour when covering for someone', () => {
    const g = worker('cover');
    const colleague = Object.values(g.state.npcs).find((n) => !n.isBoss && n.context === 'work')!;
    const before = colleague.relationship;
    careerPowerMove(g.sim, 'cover');
    expect(colleague.relationship).toBeGreaterThan(before);
  });

  it('either wins a raise on the record or records the refusal', () => {
    const g = worker('raise', { performance: 1, mastery: 20 });
    careerPowerMove(g.sim, 'raise');
    const won = (g.state.player.job!.raise ?? 0) > 0;
    const lost = g.state.log.some((r) => r.eventId === 'career_raise_refused');
    expect(won || lost).toBe(true);
    if (won) expect(g.state.log.some((r) => r.eventId === 'career_raise')).toBe(true);
  });

  it('keeps a working life from the log', () => {
    expect(workingLife(worker('timeline').sim).some((r) => r.title === 'New job')).toBe(true);
  });
});

describe('career overview: gigs', () => {
  it('pays for a quick gig between jobs and costs energy', () => {
    const g = worker('gig');
    g.state.player.job = undefined;
    const before = g.state.player.money.units;
    const stress = g.state.player.stress;
    takeQuickGig(g.sim, 'labour');
    expect(g.state.player.money.units).toBeGreaterThan(before);
    expect(g.state.player.stress).toBeGreaterThan(stress);
    expect(g.state.player.experience?.odd_jobs).toBe(1);
  });

  it('refuses a gig when already employed', () => {
    const g = worker('gig-employed');
    const note = takeQuickGig(g.sim, 'shift');
    expect(note).toMatch(/already have a job/i);
  });
});
