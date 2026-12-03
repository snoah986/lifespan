import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, MinigameInputSchema, MinigameResultSchema, type MinigameInput } from '../types';
import { ConveyorGame, autoResolveConveyor, resultFromGame, scoreMetrics, skinForYear } from './logic';

function input(overrides: Partial<MinigameInput> = {}): MinigameInput {
  return MinigameInputSchema.parse({
    sessionId: 'test',
    archetype: 'conveyor_rhythm',
    skin: { id: 'conveyor_factory_1950s', jobId: 'factory_worker', label: 'Machine operative', palette: '1950s' },
    intensity: 'standard',
    difficulty: 0.3,
    year: 1958,
    city: 'london',
    attributes: { coordination: 12, stamina: 11, stressTolerance: 10 },
    targetDurationSec: 75,
    ...overrides,
  });
}

type Bot = (g: ConveyorGame) => void;
const perfect: Bot = (g) => {
  if (g.jam) g.clearJam();
  const it = g.itemInGate();
  if (it && it.fault >= 0) g.pull();
};
const idle: Bot = () => undefined;
const spam: Bot = (g) => {
  if (g.jam) g.clearJam();
  if (g.itemInGate()) g.pull();
};

function play(bot: Bot, seed = 'bot', inp = input()): ConveyorGame {
  const g = new ConveyorGame(inp, createRng(seed, 'minigame'));
  while (!g.finished) {
    g.tick(33);
    bot(g);
  }
  return g;
}

describe('factory conveyor', () => {
  it('is deterministic for a seed', () => {
    expect(play(perfect, 's').metrics).toEqual(play(perfect, 's').metrics);
  });

  it('runs a whole shift with faults and jams', () => {
    const g = play(perfect);
    expect(g.metrics.itemsProcessed).toBeGreaterThan(40);
    expect(g.metrics.faults).toBeGreaterThan(5);
    expect(g.metrics.jams).toBeGreaterThan(0);
  });

  it('rewards careful play and punishes both idling and pulling everything', () => {
    const good = scoreMetrics(play(perfect).metrics);
    const none = scoreMetrics(play(idle).metrics);
    const all = scoreMetrics(play(spam).metrics);
    expect(good).toBeGreaterThan(0.9);
    expect(none).toBeLessThan(0.2);
    expect(all).toBeLessThan(0.5);
    expect(good).toBeGreaterThan(AUTO_RESOLVE_SCORE_CAP);
  });

  it('gets harder with difficulty', () => {
    const easy = play(perfect, 'd', input({ difficulty: 0 }));
    const hard = play(perfect, 'd', input({ difficulty: 1 }));
    expect(hard.metrics.itemsProcessed).toBeGreaterThan(easy.metrics.itemsProcessed);
    expect(hard.tuning.subtlety).toBeGreaterThan(easy.tuning.subtlety);
  });

  it('produces contract-valid results, played or abandoned', () => {
    const done = resultFromGame(play(perfect), true);
    expect(MinigameResultSchema.parse(done).completed).toBe(true);
    const g = new ConveyorGame(input(), createRng('q', 'minigame'));
    for (let i = 0; i < 300; i++) {
      g.tick(33);
      perfect(g);
    }
    const quit = MinigameResultSchema.parse(resultFromGame(g, false));
    expect(quit.completed).toBe(false);
    expect(quit.score).toBeLessThan(0.2);
    expect(quit.incidents).toContain('walked_off_the_line');
  });

  it('auto-resolves within the cap', () => {
    for (let i = 0; i < 50; i++) {
      const r = MinigameResultSchema.parse(autoResolveConveyor(input({ attributes: { coordination: 20, stamina: 20, stressTolerance: 20 }, mastery: 20, difficulty: 0 }), createRng(`a${i}`, 'minigame')));
      expect(r.autoResolved).toBe(true);
      expect(r.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    }
  });

  it('reskins by era', () => {
    expect(skinForYear(1950).product).toBe('biscuit');
    expect(skinForYear(1975).product).toBe('tin');
    expect(skinForYear(1995).product).toBe('board');
    expect(skinForYear(2020).product).toBe('parcel');
  });
});
