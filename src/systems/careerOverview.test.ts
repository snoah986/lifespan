import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { startJob } from './career';
import {
  careerPowerMove,
  careerReceipts,
  careerSpotlight,
  poachMeter,
  promotionMeter,
  takeQuickGig,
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

describe('career overview: promotion and poach meters', () => {
  it('moves the promotion meter with performance, time and experience', () => {
    const weak = worker('weak', { performance: 0.2, mastery: 1 });
    const strong = worker('strong', { performance: 0.95, mastery: 18 });
    expect(promotionMeter(strong.sim).value).toBeGreaterThan(promotionMeter(weak.sim).value);
    expect(promotionMeter(strong.sim).label).toBe('Ready now');
    expect(promotionMeter(weak.sim).hint).toMatch(/review|experience/i);
  });

  it('stops promoting at the top grade and says so', () => {
    const top = worker('top', { performance: 0.9, mastery: 19, level: 2 });
    expect(promotionMeter(top.sim).label).toBe('Top of the ladder');
    expect(promotionMeter(top.sim).hint).toMatch(/poach|new employer/i);
  });

  it('raises the poach meter with mastery and a strong record', () => {
    const rookie = worker('rookie', { performance: 0.4, mastery: 2 });
    const known = worker('known', { performance: 0.85, mastery: 18 });
    expect(poachMeter(known.sim).value).toBeGreaterThan(poachMeter(rookie.sim).value);
    expect(poachMeter(known.sim).label).toBe('Being watched');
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
    expect(careerReceipts(g.sim).turningPoints.some((r) => r.eventId === 'career_overtime')).toBe(true);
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
    const receipts = careerReceipts(g.sim);
    const won = (g.state.player.job!.raise ?? 0) > 0;
    const lost = receipts.turningPoints.some((r) => r.eventId === 'career_raise_refused');
    expect(won || lost).toBe(true);
    if (won) expect(receipts.turningPoints.some((r) => r.eventId === 'career_raise')).toBe(true);
  });

  it('keeps the role timeline from the log and reads a reputation', () => {
    const g = worker('timeline');
    const receipts = careerReceipts(g.sim);
    expect(receipts.timeline.some((r) => r.title === 'New job')).toBe(true);
    expect(receipts.reputation).toBeGreaterThanOrEqual(0);
    expect(receipts.reputation).toBeLessThanOrEqual(100);
    expect(receipts.interviewNote.length).toBeGreaterThan(10);
  });
});

describe('career overview: side paths and gigs', () => {
  it('puts an active service career in the spotlight and keeps crime and fame out of it', () => {
    const g = worker('spotlight');
    const military = g.state.player.paths.military;
    military.active = true;
    military.joinedDay = g.state.day;
    military.rank = 2;
    military.track = 'enlisted';
    military.standing = 40;
    g.state.player.paths.fame.active = true;
    const spotlight = careerSpotlight(g.sim)!;
    expect(spotlight.id).toBe('military');
    expect(spotlight.title).toMatch(/sergeant|corporal|private|lance/i);
  });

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
