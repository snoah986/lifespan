import { describe, expect, it } from 'vitest';
import { createLifeState } from './creation';
import { Game, hashPolicy } from './game';
import { createRng } from './rng';
import { loadContentDir } from '../content/loader';
import { ConveyorGame, resultFromGame } from '../minigames/factory_conveyor/logic';
import { startJob } from '../systems/career';

const content = loadContentDir('content');

/** A life advanced to working age with a factory job. */
function factoryWorker(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 1950 }, content), content);
  const policy = hashPolicy(seed);
  while (!game.state.ended && !(game.state.player.education.stage === 'finished' && game.age >= 16)) {
    while (game.currentCard) {
      const card = game.currentCard;
      if (card.choices.length > 0 && !card.outcome) game.choose(card.eventId === 'leave_school' ? 'leave' : policy(card, game));
      game.acknowledge();
    }
    game.advance('step');
  }
  while (game.currentCard) {
    if (game.currentCard.choices.length && !game.currentCard.outcome) game.choose(game.currentCard.choices.at(-1)!.id);
    game.acknowledge();
  }
  if (game.state.player.job) game.state.player.job = undefined;
  startJob(game.sim, 'factory_worker');
  return game;
}

function playShift(game: Game, careful: boolean) {
  const status = game.shiftStatus();
  if (!status.ok) throw new Error(status.reason);
  const g = new ConveyorGame(status.input, createRng(game.state.seed, status.input.sessionId));
  while (!g.finished) {
    g.tick(33);
    if (g.jam && careful) g.clearJam();
    const it = g.itemInGate();
    if (it && (careful ? it.fault >= 0 : true)) g.pull();
  }
  return resultFromGame(g, true);
}

describe('working a shift', () => {
  it('offers a shift with a conveyor input for a factory job', () => {
    const game = factoryWorker('shift-a');
    expect(game.jobArchetype).toBe('conveyor_rhythm');
    const status = game.shiftStatus();
    expect(status.ok).toBe(true);
    if (status.ok) expect(status.input.targetDurationSec).toBeGreaterThan(0);
  });

  it('checking for a shift changes nothing in the save', () => {
    const game = factoryWorker('shift-b');
    const before = game.save();
    game.shiftStatus();
    game.shiftStatus();
    expect(game.save()).toBe(before);
  });

  it('banks one shift per month and feeds it into the next work session', () => {
    const game = factoryWorker('shift-c');
    const job = game.state.player.job!;
    job.performance = 0.5;
    const result = playShift(game, true);
    expect(result.score).toBeGreaterThan(0.7);
    game.bankShift(result);
    expect(game.shiftStatus().ok).toBe(false);
    expect(() => game.bankShift(result)).toThrow();
    const sessions = game.state.stats.playedSessions;
    // Advance until the next month's work session has run.
    while (game.state.player.job?.bankedShift && !game.state.ended) {
      game.advance('step');
      while (game.currentCard) {
        if (game.currentCard.choices.length && !game.currentCard.outcome) game.choose(game.currentCard.choices[0]!.id);
        game.acknowledge();
      }
    }
    expect(game.state.stats.playedSessions).toBe(sessions + 1);
    expect(game.state.player.job?.performance ?? 1).toBeGreaterThan(0.5);
    expect(game.shiftStatus().ok).toBe(true);
  });

  it('rejects results for another session or auto-resolved ones', () => {
    const game = factoryWorker('shift-d');
    const result = playShift(game, true);
    expect(() => game.bankShift({ ...result, sessionId: 'other' })).toThrow();
    expect(() => game.bankShift({ ...result, autoResolved: true, score: 0.5, grade: 'fair' })).toThrow();
  });
});
