import type { Game } from '../engine/game';

/** Resolve a visible card choice and clear it in the same action so the next screen never shows a stale result card. */
export function resolveAndDismiss(game: Game, choiceId: string): { title: string; label: string; result: string } {
  const card = game.currentCard;
  if (!card) throw new Error('no card to answer');
  const label = card.choices.find((choice) => choice.id === choiceId)?.label ?? choiceId;
  const result = game.choose(choiceId);
  game.acknowledge();
  return { title: card.title, label, result };
}
