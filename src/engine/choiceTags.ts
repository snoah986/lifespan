/**
 * Outcome tags for choice cards written before tags existed (public-life cards in paths/fame.ts and paths.ts).
 * Each tag says what the resolver actually does to the numbers; it is added when the card is queued, so the
 * resolvers stay untouched. Pure.
 */
import type { Card } from './state';

const TAGS: Record<string, Record<string, string[]>> = {
  path_scandal: {
    apologise: ['+Reputation', '--Press heat', '-Momentum'],
    ride: ['Coin flip', 'Big fall if it sticks'],
    sue: ['-Cash', 'Win: ++Reputation', 'Lose: --Reputation'],
  },
  path_paparazzi: {
    smile: ['-Press heat', '+Clout'],
    confront: ['++Clout', '+Press heat', '-Reputation'],
    back_door: ['-Press heat'],
  },
  path_sponsor: {
    sign: ['+Weekly cash', '-Reputation', '+Clout'],
    haggle: ['+50% if it lands', 'Deal may walk'],
    reject: ['+Reputation', '-Clout'],
  },
  path_sponsor_drop: {
    apologise: ['-Sponsor', '+Reputation', '-Press heat'],
    stand_firm: ['-Sponsor', '+Clout', '+Press heat'],
  },
  path_viral: {
    ride: ['++Clout', '+Fans', '-Credibility', '+Press heat'],
    ignore: ['+Credibility', '+Reputation'],
  },
  path_awards: {
    attend: ['Bigger win', '+Press heat'],
    skip: ['Smaller win', 'Quiet'],
  },
};

/** Fill in tags where a known card's choice has none. */
export function withTags(card: Card): Card {
  const table = TAGS[card.eventId];
  if (!table) return card;
  for (const choice of card.choices) {
    if (!choice.tags && table[choice.id]) choice.tags = table[choice.id];
  }
  return card;
}
