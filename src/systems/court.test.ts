import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromYmd } from '../engine/calendar';
import { Game } from '../engine/game';
import { ageOf } from '../engine/sim';
import type { Npc } from '../engine/state';
import { askConsent, courtMonthly, doEngagement, handOverCourt, kinPerson, relationWord, renounce, royalAllowance, royalMatchBlocker, stepBack, successionLine } from './court';
import { abdicate, disinheritRival, palaceIntrigue } from './royalty';
import { roomFor } from './week';

const content = loadContentDir(fileURLToPath(new URL('../../content', import.meta.url)));

function royal(seed: string, age = 0, year = 1960): Game {
  const game = Game.start(createLifeState(seed, { year, city: 'london', background: 'royal' }, content), content);
  game.state.player.birthDay -= Math.round(age * 365.25);
  if (age) for (const n of Object.values(game.state.npcs)) n.birthDay -= Math.round(age * 365.25);
  game.state.queue = [];
  return game;
}
const kill = (game: Game, id: string) => { game.state.npcs[id]!.deathDay = game.state.day; };
const seeds = Array.from({ length: 12 }, (_, i) => `court-${i}`);

describe('the royal family', () => {
  it('is made of real relatives, with somebody else on the throne', () => {
    for (const seed of seeds) {
      const s = royal(seed).state;
      const court = s.royalty!.court!;
      const monarch = kinPerson(s, court.monarchId)!;
      expect(court.monarchId).not.toBe(s.player.id);
      expect(monarch.surname).toBe(s.player.surname);
      const parent = kinPerson(s, court.kin.find((k) => k.id === s.player.id)!.parentId)!;
      expect(ageOf(monarch, s.day) - ageOf(parent, s.day)).toBeGreaterThanOrEqual(18);
      expect(relationWord(s, monarch.id)).toMatch(/^your grand/);
      expect(successionLine(s)).toContain(s.player.id);
      expect(new Set(successionLine(s)).size).toBe(successionLine(s).length);
    }
  });

  it('puts a brother ahead of an older sister only for children born before 2011', () => {
    const s = royal('court-order').state;
    const court = s.royalty!.court!;
    const two = Object.values(s.npcs).slice(0, 2) as [Npc, Npc];
    const place = (boyBorn: number) => {
      court.kin = [
        { id: two[0].id, birthDay: boyBorn - 1000, sex: 'female', name: 'a' },
        { id: two[1].id, birthDay: boyBorn, sex: 'male', name: 'b' },
      ];
      court.monarchId = undefined;
      return successionLine(s)[0];
    };
    expect(place(dayFromYmd(1990, 1, 1))).toBe(two[1].id);
    expect(place(dayFromYmd(2014, 1, 1))).toBe(two[0].id);
  });

  it('never moves the throne while the monarch lives, and moves it when they die', () => {
    const game = royal('court-pass', 30);
    const s = game.state;
    const first = s.royalty!.court!.monarchId!;
    for (let i = 0; i < 24; i++) courtMonthly(game.sim);
    expect(s.royalty!.court!.monarchId).toBe(first);
    const next = successionLine(s)[0]!;
    kill(game, first);
    courtMonthly(game.sim);
    expect(s.royalty!.court!.monarchId).toBe(next);
    expect(s.royalty!.court!.coronationDue).toBeGreaterThan(s.day);
  });

  it('crowns the player only once everybody ahead is gone, with a regent for a child and a dated coronation', () => {
    const game = royal('court-child', 10);
    const s = game.state;
    let guard = 0;
    while (s.royalty!.rank !== 'monarch' && guard++ < 30) { kill(game, s.royalty!.court!.monarchId!); courtMonthly(game.sim); }
    expect(s.royalty!.rank).toBe('monarch');
    expect(s.royalty!.regency?.untilDay).toBeGreaterThan(s.day);
    expect(s.royalty!.coronationDay).toBeUndefined();
    s.day = s.royalty!.court!.coronationDue!;
    courtMonthly(game.sim);
    expect(s.royalty!.coronationDay).toBe(s.day);
  });

  it('hands over when a monarch abdicates', () => {
    const game = royal('court-abdicate', 40);
    const s = game.state;
    while (s.royalty!.rank !== 'monarch') { kill(game, s.royalty!.court!.monarchId!); courtMonthly(game.sim); }
    expect(abdicate(game.sim).ok).toBe(true);
    expect(s.royalty!.rank).toBe('royal');
    expect(s.royalty!.court!.monarchId).not.toBe(s.player.id);
    expect(successionLine(s)).not.toContain(s.player.id);
    courtMonthly(game.sim);
    expect(s.royalty!.rank).toBe('royal');
  });
});

describe('a working royal life', () => {
  it('has one engagement a month, done once', () => {
    const game = royal('court-diary', 30);
    courtMonthly(game.sim);
    expect(game.state.royalty!.court!.diary?.child).toBe(false);
    expect(doEngagement(game.sim, 'smile').ok).toBe(false);
    expect(doEngagement(game.sim, 'stay').ok).toBe(true);
    expect(doEngagement(game.sim, 'stay').ok).toBe(false);
  });

  it('is paid instead of employed, until the player steps back', () => {
    const game = royal('court-pay', 30);
    game.state.player.education.stage = 'finished';
    expect(royalAllowance(game.sim)!.units).toBeGreaterThan(0n);
    expect(roomFor(game.sim, 'job')).toMatch(/royal family/);
    stepBack(game.sim);
    expect(royalAllowance(game.sim)).toBeUndefined();
    expect(roomFor(game.sim, 'job') ?? '').not.toMatch(/royal family/);
    expect(successionLine(game.state)).toContain(game.state.player.id);
  });

  it('needs the monarch to agree to a marriage, unless the claim is given up', () => {
    const game = royal('court-marry', 30);
    const love = Object.values(game.state.npcs).find((n) => !n.relation)!;
    expect(royalMatchBlocker(game.sim, love.id)).toBeTruthy();
    vi.spyOn(game.sim.rng.royalty, 'chance').mockReturnValue(true);
    askConsent(game.sim, love.id);
    expect(royalMatchBlocker(game.sim, love.id)).toBeUndefined();
    game.state.royalty!.court!.consent = undefined;
    renounce(game.sim);
    expect(royalMatchBlocker(game.sim, love.id)).toBeUndefined();
    vi.restoreAllMocks();
  });

  it('lets a rival be pushed at most once a year, and a constitutional monarch strike nobody', () => {
    const game = royal('court-rival', 30);
    const first = palaceIntrigue(game.sim, 'sibling');
    if (first.ok) expect(palaceIntrigue(game.sim, 'sibling').ok).toBe(false);
    game.state.royalty!.rank = 'monarch';
    expect(disinheritRival(game.sim).ok).toBe(false);
  });
});

it('passes to the player’s child when a new generation takes over', () => {
  const game = royal('court-heir', 60);
  const s = game.state;
  while (s.royalty!.rank !== 'monarch') { kill(game, s.royalty!.court!.monarchId!); courtMonthly(game.sim); }
  const child = Object.values(s.npcs).find((n) => !n.relation && n.deathDay === undefined)!;
  child.relation = 'child';
  s.royalty!.court!.kin = s.royalty!.court!.kin.filter((k) => k.id !== child.id);
  handOverCourt(s, child.id);
  const old = s.player;
  s.player = { ...old, ...child, relation: undefined } as typeof s.player;
  delete s.npcs[child.id];
  courtMonthly(game.sim);
  expect(s.royalty!.rank).toBe('monarch');
});

it('is a start, not something that happens to one family in fifty', () => {
  let n = 0;
  for (let i = 0; i < 300; i++) if (createLifeState(`rare-${i}`, { year: 1980, city: 'london' }, content).royalty) n += 1;
  expect(n).toBeLessThanOrEqual(3);
});
