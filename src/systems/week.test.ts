import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { startJob } from './career';
import { joinFootball } from './football';
import { jobMarket } from './jobMarket';
import { startLawCareer } from './law';
import { startVenture } from './venture';
import { occupationLine, roomFor, weekHours, weekTick } from './week';
import { workMenu } from '../ui/frame/workMenu';
import { SECTIONS } from '../ui/frame/sections';

const content = loadContentDir('content');

function life(age: number, stage: Game['state']['player']['education']['stage'] = age < 5 ? 'none' : age < 11 ? 'primary' : age < 16 ? 'secondary' : 'finished'): Game {
  const g = Game.start(createLifeState(`week-${age}`, { year: 2010, city: 'london' }, content), content);
  g.state.queue = [];
  g.state.player.birthDay = g.state.day - Math.round(age * 365.25) - 1;
  g.state.player.education.stage = stage;
  if (age >= 22) g.state.player.education.level = 3;
  return g;
}
const ids = (g: Game) => workMenu(g).pages.map((p) => p.id);

describe('the week', () => {
  it('counts school, clubs and football against a child’s hours', () => {
    const g = life(8);
    const before = g.week().free;
    expect(before).toBeGreaterThan(0);
    expect(joinFootball(g.sim)).toBeTruthy();
    expect(g.takeSchoolAction('club', 'art')).toBeTruthy();
    expect(g.week().free).toBe(before - 6 - 2);
  });

  it('leaving a club gives the hours back and rejoining takes them again', () => {
    const g = life(8);
    g.takeSchoolAction('club', 'art');
    const free = g.week().free;
    expect(g.dropCommitment('club:art')).toMatch(/art club/i);
    expect(g.week().free).toBe(free + 2);
    // The membership stays on the record that jobs read.
    expect(g.state.player.schooling!.clubs.art).toBeDefined();
  });

  it('refuses a second full-time life, and says why', () => {
    const g = life(30);
    startJob(g.sim, 'shop_assistant', 0);
    const refused = startLawCareer(g.sim);
    expect(refused.ok).toBe(false);
    expect(refused.text).toMatch(/No room in your week/);
    expect(g.dropCommitment('job')).toBeTruthy();
    expect(startLawCareer(g.sim).ok).toBe(true);
    expect(jobMarket(g.sim).closedReason).toMatch(/No room/);
  });

  it('lets someone in work look for a different job', () => {
    const g = life(30);
    startJob(g.sim, 'shop_assistant', 0);
    expect(jobMarket(g.sim).closedReason).toBeUndefined();
  });

  it('counts the outer-London train journey in the working week and its fatigue', () => {
    const g = life(30);
    startJob(g.sim, 'shop_assistant', 0);
    const calm = g.state.player.stress;
    g.state.player.neighbourhood = 'Dartford';
    expect(g.week().items.find((item) => item.kind === 'job')).toMatchObject({ label: expect.stringContaining('train from Dartford'), hours: 47 });
    weekTick(g.sim);
    expect(g.state.player.stress).toBeGreaterThan(calm);
  });

  it('only charges an over-full week, and never blocks what life pushes on you', () => {
    const g = life(30);
    startJob(g.sim, 'shop_assistant', 0);
    const calm = g.state.player.stress;
    weekTick(g.sim);
    expect(g.state.player.stress).toBe(calm);
    g.state.law = { active: true, rank: 0, firm: 'x', reputation: 45, ethics: 80, wins: 0, losses: 0, disbarred: false, bribeExposure: 0 };
    expect(g.week().over).toBe(true);
    weekTick(g.sim);
    expect(g.state.player.stress).toBeGreaterThan(calm);
  });

  it('counts a professional contract once', () => {
    const g = life(20);
    joinFootball(g.sim) ?? undefined;
    g.state.player.football = { ...(g.state.player.football ?? {}), tier: 4, club: 'Test Town', stopped: undefined } as never;
    startJob(g.sim, 'athlete', 1);
    expect(g.week().items.filter((c) => c.hours >= 40)).toHaveLength(1);
  });

  it('gives more hours to older people', () => {
    expect(weekHours(life(8).sim)).toBeLessThan(weekHours(life(15).sim));
    expect(roomFor(life(30).sim, 'job')).toBeUndefined();
  });
});

describe('Work & school menu', () => {
  it('shows a child school and clubs, never the forces, spying or doors', () => {
    const pages = ids(life(8));
    expect(pages).toEqual(['today', 'school', 'clubs']);
    expect(workMenu(life(8)).more.map((p) => p.id)).toEqual(['football', 'sport']);
  });

  it('says what somebody without a payslip does all day (playtest bug 16)', () => {
    const g = life(30);
    expect(occupationLine(g.sim)).toBeUndefined();
    g.state.politics = { office: { officeId: 'uk_councillor', party: 'Labour', from: g.state.day } } as never;
    expect(occupationLine(g.sim)).toMatch(/councillor/i);
    g.state.player.money = { currency: 'GBP', units: 4_800_000_000n };
    g.state.politics = undefined;
    startVenture(g.sim, 'Tiny Tools', 'a calendar', false);
    expect(occupationLine(g.sim)).toBe('Founder of Tiny Tools');
  });

  it('names an adult’s job, and links a career that lives in another section', () => {
    const g = life(30);
    startJob(g.sim, 'nurse', 0);
    expect(workMenu(g).pages.find((p) => p.id === 'career')?.label).not.toBe('Career');
    g.dropCommitment('job');
    startLawCareer(g.sim);
    expect(ids(g)).toContain('law');
    expect(ids(g)).not.toContain('career');
  });

  it('can reach every work page at some point in a life', () => {
    const work = SECTIONS.find((s) => s.id === 'work')!.pages.map((p) => p.id);
    expect(work).toEqual(expect.arrayContaining(['today', 'school', 'clubs', 'football', 'career', 'service', 'market']));
  });
});
