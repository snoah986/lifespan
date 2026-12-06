import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import type { Card } from './state';

const content = loadContentDir('content');
const card = (patch: Partial<Card> = {}): Card => ({
  id: 'routine', day: 1, source: 'history', eventId: 'routine_note', category: 'life', interrupt: 'none',
  title: 'A quiet afternoon', body: 'The day carries on.', choices: [], roles: {}, ...patch,
});
const enqueue = (game: Game, item: Card) => (game as unknown as { push: (...cards: (Card | undefined)[]) => void }).push(item);

describe('low-interruption event flow', () => {
  it('logs passive flavor directly without opening a Continue card', () => {
    const game = Game.start(createLifeState('passive-flavor', { year: 2026 }, content), content);
    game.state.queue = [];
    enqueue(game, card());
    expect(game.currentCard).toBeUndefined();
    expect(game.state.log.some((entry) => entry.eventId === 'routine_note' && entry.title === 'A quiet afternoon')).toBe(true);
  });

  it('auto-resolves a one-option non-urgent system card and logs its outcome', () => {
    const game = Game.start(createLifeState('single-option', { year: 2026 }, content), content);
    game.state.queue = [];
    enqueue(game, card({ source: 'system', eventId: 'routine_choice', choices: [{ id: 'continue', label: 'Continue' }] }));
    expect(game.currentCard).toBeUndefined();
    expect(game.state.log.some((entry) => entry.eventId === 'routine_choice' && entry.title === 'A quiet afternoon')).toBe(true);
  });

  it('keeps urgent crises and cards with real choices in front of the player', () => {
    const game = Game.start(createLifeState('urgent-card', { year: 2026 }, content), content);
    game.state.queue = [];
    enqueue(game, card({ interrupt: 'danger', choices: [{ id: 'stay', label: 'Stay' }] }));
    expect(game.currentCard?.title).toBe('A quiet afternoon');
    expect(game.blocked).toBe(true);
    game.state.queue = [];
    enqueue(game, card({ id: 'urgent-info', interrupt: 'danger' }));
    expect(game.currentCard?.id).toBe('urgent-info');
    expect(game.blocked).toBe(true);
    game.state.queue = [];
    enqueue(game, card({ choices: [{ id: 'stay', label: 'Stay' }, { id: 'leave', label: 'Leave' }] }));
    expect(game.currentCard?.choices).toHaveLength(2);
  });
});
