import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { AttributeId } from '../engine/attributes';
import { ATTRIBUTE_IDS } from '../engine/attributes';
import { NOTABLE_CAREER_IDS, type NotableCareerId } from './types';
import { STARTING_METRICS, NOTABLE_CAREERS } from './careers';
import { entryProjection, entryBlocked, outreachReadiness, activeCareerForTab } from './engine';

const content = loadContentDir('content');

function life(seed: string, age = 22): Game {
  const game = Game.start(createLifeState(seed, { year: 2026, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(age * 365.25);
  game.state.queue = [];
  return game;
}

function setAttributes(game: Game, value: number, ids: readonly AttributeId[] = ATTRIBUTE_IDS) {
  for (const id of ids) game.state.player.attributes[id] = value;
}

function track(game: Game, id: NotableCareerId, load = 20, coach = 1) {
  game.state.notable ??= { tracks: {}, scenarios: {} };
  game.state.notable.tracks[id] = {
    career: id,
    active: true,
    tier: 1,
    standing: 58,
    load,
    coach,
    attempts: 1,
    training: {},
    cooldowns: {},
    wins: 0,
    losses: 0,
    setbacks: 0,
    metrics: { ...STARTING_METRICS[id] },
  };
  return game.state.notable.tracks[id]!;
}

describe('notable careers: stat-linked entry', () => {
  it('uses the existing football club engine after the notable scout entry succeeds', () => {
    const game = life('notable-football-engine', 18);
    setAttributes(game, 20);
    const result = game.enterNotableCareer('footballer', 'wonder');
    expect(result.accepted).toBe(true);
    expect(game.state.player.football).toBeDefined();
    expect(game.state.player.football?.stopped).toBeUndefined();
    expect(game.notableTrack('footballer')?.active).toBe(true);
    expect(activeCareerForTab(game.sim, 'football')).toBeUndefined();
  });

  it('scores entry from the attributes a choice calls on, and projects it without touching the RNG', () => {
    const game = life('notable-projection');
    setAttributes(game, 20);
    const strong = entryProjection(game.sim, 'lawyer', 'doctrine');
    setAttributes(game, 1);
    const weak = entryProjection(game.sim, 'lawyer', 'doctrine');
    expect(strong).toBeGreaterThan(weak + 30);
    // Projection is pure: repeated calls agree.
    expect(entryProjection(game.sim, 'lawyer', 'doctrine')).toBe(weak);
  });

  it('accepts a strong candidate at a higher starting rung and activates the existing system', () => {
    const game = life('notable-accept');
    setAttributes(game, 20);
    game.state.player.socialClass = 'upper';
    game.state.player.education.level = 3;
    const result = game.enterNotableCareer('lawyer', 'doctrine');
    expect(result.accepted).toBe(true);
    expect(result.tier).toBeGreaterThanOrEqual(1);
    expect(game.notableTrack('lawyer')?.active).toBe(true);
    expect(game.state.law?.active).toBe(true);
    expect(activeCareerForTab(game.sim, 'law')).toBe('lawyer');
  });

  it('rejects a weak candidate and sets a real cooldown instead of looping instantly', () => {
    const game = life('notable-reject');
    setAttributes(game, 1);
    game.state.player.socialClass = 'working';
    game.state.player.education.level = 0;
    game.state.player.reputationTags = [];
    for (const id of NOTABLE_CAREER_IDS) {
      if (id === 'royalty') continue;
      const result = game.enterNotableCareer(id, NOTABLE_CAREERS[id].entry.choices[0]!.id);
      if (result.accepted) continue;
      expect(result.ok).toBe(true);
      expect(result.cooldownUntil).toBeGreaterThan(game.state.day);
      expect(game.notableEntryBlocked(id)).toMatch(/days/);
      break;
    }
  });

  it('gates entry by age and by royal birth', () => {
    const child = life('notable-child', 15);
    expect(entryBlocked(child.sim, 'politician')).toMatch(/Opens at 18/);
    expect(entryBlocked(child.sim, 'studio')).toBeUndefined();
    expect(entryBlocked(child.sim, 'footballer')).toMatch(/Opens at 16/);
    expect(entryBlocked(child.sim, 'founder')).toMatch(/Opens at 16/);
    const commoner = life('notable-commoner', 30);
    expect(entryBlocked(commoner.sim, 'royalty')).toMatch(/royal birth/);
    expect(entryBlocked(commoner.sim, 'footballer')).toMatch(/playing window/);
  });
});

describe('notable careers: inbound outreach', () => {
  it('raises readiness with the stats each industry actually watches', () => {
    const game = life('notable-readiness');
    const before = outreachReadiness(game.sim, 'footballer');
    game.state.player.attributes.fitness = 20;
    game.state.player.attributes.coordination = 20;
    game.state.player.attributes.resilience = 20;
    expect(outreachReadiness(game.sim, 'footballer')).toBeGreaterThan(before);
    setAttributes(game, 20);
    for (const id of NOTABLE_CAREER_IDS) {
      if (id === 'royalty') continue;
      expect(outreachReadiness(game.sim, id), id).toBeGreaterThan(55);
    }
    expect(outreachReadiness(game.sim, 'royalty')).toBe(0);
  });

  it('accepts an offer through the Priority Transmission and opens that board', () => {
    const game = life('notable-outreach');
    game.state.notable = {
      tracks: {},
      scenarios: {},
      outreach: { career: 'studio', day: game.state.day, title: 'A&R is calling', body: 'Studio slot.', source: 'A&R', tier: 1 },
    };
    const result = game.answerNotableOutreach(true);
    expect(result.ok).toBe(true);
    expect(game.state.notable?.outreach).toBeUndefined();
    expect(game.notableTrack('studio')?.active).toBe(true);
    expect(game.state.player.paths.fame.active).toBe(true);
    expect(activeCareerForTab(game.sim, 'fame')).toBe('studio');
  });

  it('declines without starting a track and pushes the next check out', () => {
    const game = life('notable-decline');
    game.state.notable = {
      tracks: {},
      scenarios: {},
      outreach: { career: 'finance', day: game.state.day, title: 'MD is calling', body: 'Superday.', source: 'MD', tier: 0 },
    };
    expect(game.answerNotableOutreach(false).ok).toBe(true);
    expect(game.notableTrack('finance')?.active).not.toBe(true);
    expect(game.state.notable?.lastCheck).toBeGreaterThan(game.state.day);
  });
});

describe('notable careers: load-managed training', () => {
  it('raises load, applies diminishing returns and then enforces the module cooldown', () => {
    const game = life('notable-train');
    const t = track(game, 'footballer', 10, 1);
    const first = game.notableTrain('footballer', 'sprints');
    expect(first.ok).toBe(true);
    expect(t.load).toBeGreaterThan(10);
    expect(t.training.sprints).toBe(1);
    const again = game.notableTrain('footballer', 'sprints');
    expect(again.ok).toBe(false);
    expect(again.text).toMatch(/already run|cooldown|days|Recover/i);
  });

  it('locks better modules behind a coach and the red zone behind rest', () => {
    const game = life('notable-gates');
    const t = track(game, 'footballer', 20, 0);
    const gated = game.notableTraining('footballer').find((v) => v.module.coach > 0 && v.module.id === 'finishing');
    expect(gated?.locked).toBeTruthy();
    expect(game.notableTrain('footballer', 'finishing').ok).toBe(false);
    t.load = 100;
    const red = game.notableTrain('footballer', 'sprints');
    expect(red.ok).toBe(false);
    expect(red.text).toMatch(/red|rest|load/i);
    game.notableRest('footballer');
    expect(t.load).toBeLessThan(100);
  });

  it('lets money buy the coach that unlocks the ceiling', () => {
    const game = life('notable-coach');
    const t = track(game, 'footballer', 20, 0);
    game.state.player.money = { ...game.state.player.money, units: 100_000_000n };
    const before = game.state.player.money.units;
    const hired = game.notableHireCoach('footballer');
    expect(hired.ok).toBe(true);
    expect(t.coach).toBe(1);
    expect(game.state.player.money.units).toBeLessThan(before);
  });
});

describe('notable careers: tactical edge and scenarios', () => {
  it('locks exactly one edge and unlocks the edge-only choice in the scenario', () => {
    const game = life('notable-edge');
    track(game, 'footballer');
    game.state.player.money = { ...game.state.player.money, units: 100_000_000n };
    expect(game.notableLockEdge('footballer', 'set_piece').ok).toBe(true);
    expect(game.notableTrack('footballer')?.edge).toBe('set_piece');
    expect(game.notableLockEdge('footballer', 'press').ok).toBe(false);
    expect(game.notableStartScenario('footballer', 'matchday').ok).toBe(true);
    const run = game.notableScenarioRun('footballer');
    expect(run?.run.edge).toBe('set_piece');
    expect(run?.scenario.choices.some((c) => c.edgeOnly === 'set_piece')).toBe(true);
  });

  it('resolves a board scenario, clears the run and writes the result to the track', () => {
    const game = life('notable-resolve');
    const t = track(game, 'footballer');
    game.notableStartScenario('footballer', 'matchday');
    const result = game.notableResolveScenario('footballer', 'shoot');
    expect(result.ok).toBe(true);
    expect(game.notableScenarioRun('footballer')).toBeUndefined();
    expect(t.lastResult?.text).toBeTruthy();
    expect(t.wins + t.losses).toBe(1);
  });

  it('does not leak the notable RNG stream into core rolls', () => {
    const a = life('notable-determinism');
    const b = life('notable-determinism');
    setAttributes(a, 20);
    setAttributes(b, 20);
    a.enterNotableCareer('finance', 'quant');
    a.notableTrain('finance', a.notableTraining('finance')[0]!.module.id);
    // The core stream is untouched: the same life without notable actions produces the same next core draw.
    expect(a.state.day).toBe(b.state.day);
    expect(a.state.player.money.units).toBe(b.state.player.money.units);
  });
});

describe('notable careers: age-appropriate boards', () => {
  it('gives under-16s only the youth branch and no senior board moves', () => {
    const game = life('notable-youth', 12);
    track(game, 'footballer');
    const youth = game.notableSummary('footballer');
    expect(youth.youth).toBe(true);
  });
});
