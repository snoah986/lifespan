import { describe, expect, it } from 'vitest';
import { BOT_KINDS, createBot, feedBot, idleBot, masherBot, oneButtonBot, pressedActions, sensibleBot, type Bot, type BotMove } from './bot';

type TimedMove = BotMove & { atMs: number };

function run(bot: Bot, durationMs: number, stepMs = 25, observation?: (elapsedMs: number) => Parameters<Bot['poll']>[1]): TimedMove[] {
  const moves: TimedMove[] = [];
  for (let t = 0; t <= durationMs; t += stepMs) {
    for (const move of bot.poll(t, observation?.(t))) moves.push({ ...move, atMs: t });
  }
  return moves;
}

function pressTimes(moves: readonly TimedMove[], action = 'confirm'): number[] {
  return moves.filter((move) => move.pressed && move.action === action).map((move) => move.atMs);
}

describe('kit bots', () => {
  it('exposes the four kinds through the factory', () => {
    for (const kind of BOT_KINDS) {
      const bot = createBot(kind, { seed: 'x' });
      expect(bot.kind).toBe(kind);
      expect(Array.isArray(bot.poll(100))).toBe(true);
      bot.reset();
    }
  });

  it('idle presses nothing', () => {
    const moves = run(idleBot(), 5000);
    expect(moves).toEqual([]);
  });

  it('one-button presses confirm on a steady cadence', () => {
    const moves = run(oneButtonBot(), 2000, 10);
    const presses = moves.filter((move) => move.pressed);
    expect(presses.every((move) => move.action === 'confirm')).toBe(true);
    expect(presses.length).toBeGreaterThanOrEqual(4);
    expect(presses.length).toBeLessThanOrEqual(5);
    expect(moves.some((move) => !move.pressed && move.action === 'confirm')).toBe(true);
    // deterministic
    expect(run(oneButtonBot(), 2000, 10)).toEqual(moves);
  });

  it('masher presses random buttons fast and deterministically', () => {
    const a = run(masherBot({ seed: 'mash-1' }), 3000, 20);
    const b = run(masherBot({ seed: 'mash-1' }), 3000, 20);
    const c = run(masherBot({ seed: 'mash-2' }), 3000, 20);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    const presses = a.filter((move) => move.pressed);
    expect(presses.length).toBeGreaterThan(20);
    expect(new Set(presses.map((move) => move.action)).size).toBeGreaterThan(3);
    expect(presses.some((move) => move.action === 'pause')).toBe(false);
  });

  it('sensible human answers a warning 250–400 ms later and is deterministic', () => {
    const warnings = [{ id: 'w1', atMs: 500, action: 'confirm' as const }];
    const moves = run(sensibleBot({ seed: 42, errorRate: 0 }), 1500, 10, () => ({ warnings }));
    const presses = moves.filter((move) => move.pressed);
    expect(presses).toHaveLength(1);
    expect(presses[0]!.action).toBe('confirm');
    expect(pressTimes(moves)[0]).toBeGreaterThanOrEqual(750);
    expect(pressTimes(moves)[0]).toBeLessThanOrEqual(900);
    const releases = moves.filter((move) => !move.pressed);
    expect(releases).toHaveLength(1);
    expect(run(sensibleBot({ seed: 42, errorRate: 0 }), 1500, 10, () => ({ warnings }))).toEqual(moves);
  });

  it('sensible human answers each warning only once', () => {
    const warnings = [{ id: 'w1', atMs: 100, action: 'confirm' as const }];
    const moves = run(sensibleBot({ seed: 7, errorRate: 0 }), 4000, 25, () => ({ warnings }));
    expect(moves.filter((move) => move.pressed)).toHaveLength(1);
  });

  it('sensible human sometimes gets it wrong', () => {
    const warnings = [{ id: 'w1', atMs: 500, action: 'confirm' as const }];
    let wrongAnswers = 0;
    for (let seed = 0; seed < 30; seed++) {
      const moves = run(sensibleBot({ seed, errorRate: 1 }), 1600, 20, () => ({
        warnings: [{ ...warnings[0]!, alternatives: ['left'] as const }],
      }));
      const presses = moves.filter((move) => move.pressed && move.action === 'confirm');
      if (presses.length === 0) wrongAnswers += 1;
    }
    expect(wrongAnswers).toBeGreaterThan(0);
    // With no alternatives, wrong means early or late, never the good window.
    for (let seed = 0; seed < 20; seed++) {
      const moves = run(sensibleBot({ seed: seed + 100, errorRate: 1 }), 2200, 10, () => ({ warnings }));
      const bad = moves.filter((move) => move.pressed && move.action === 'confirm');
      for (const move of bad) {
        expect(move.atMs >= 750 && move.atMs <= 900).toBe(false);
      }
    }
  });

  it('sensible human holds the movement the game suggests', () => {
    const bot = sensibleBot({ seed: 3 });
    const first = bot.poll(100, { desired: { left: true } });
    expect(first).toEqual([{ action: 'left', pressed: true }]);
    expect(bot.poll(150, { desired: { left: true } })).toEqual([]);
    expect(bot.poll(200, { desired: {} })).toEqual([{ action: 'left', pressed: false }]);
    const again = bot.poll(250, { desired: { left: true } });
    expect(again).toEqual([{ action: 'left', pressed: true }]);
  });

  it('feedBot forwards every move and pressedActions filters presses', () => {
    const bot = oneButtonBot();
    const fed: string[] = [];
    feedBot(bot, 700, undefined, (action, pressed) => fed.push(`${action}:${pressed ? 'down' : 'up'}`));
    expect(fed[0]).toBe('confirm:down');
    expect(pressedActions([{ action: 'confirm', pressed: true }, { action: 'confirm', pressed: false }])).toEqual(['confirm']);
  });
});
