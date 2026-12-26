/** What comes back: old cases, reporters, things in drawers, and the wrong person in prison. One big thing at a time. */
import type { Sim } from '../../engine/sim';
import type { Card, GameState } from '../../engine/state';
import { ECHO_CARD, coldLines, coldLive, echoesMonthly, resolveEcho } from './coldCases';
import { PROOF_CARD, keepsakeMonthly, resolveProof } from './keepsakes';
import { STORY_CARD, resolveStory, storyLines, storyLive, storyMonthly } from './reporter';
import { WRONG_CARD, resolveWrong, wrongLines, wrongLive, wrongMonthly } from './wrongly';

export function pastMonthly(sim: Sim): Card[] {
  const s = sim.state;
  if (s.ended) return [];
  const busy = () => coldLive(s) || storyLive(s) !== undefined || wrongLive(s, 'you') !== undefined;
  const out = echoesMonthly(sim);
  out.push(...storyMonthly(sim, busy() || out.length > 0));
  out.push(...wrongMonthly(sim, busy() || out.length > 0));
  out.push(...keepsakeMonthly(sim, out.length > 0));
  return out;
}

const HANDLERS: [string, (sim: Sim, card: Card, choice: string) => { text: string; cards?: Card[] }][] = [
  [ECHO_CARD, resolveEcho],
  [STORY_CARD, (sim, card, choice) => ({ text: resolveStory(sim, card, choice) })],
  [WRONG_CARD, (sim, card, choice) => ({ text: resolveWrong(sim, card, choice) })],
  [PROOF_CARD, (sim, card, choice) => ({ text: resolveProof(sim, card, choice) })],
];
export const isPastCard = (card: Card): boolean => HANDLERS.some(([key]) => card.eventId.startsWith(key));
export const resolvePast = (sim: Sim, card: Card, choice: string): { text: string; cards?: Card[] } => HANDLERS.find(([key]) => card.eventId.startsWith(key))![1](sim, card, choice);

/** Everything from the past that is open, or was, for the law page. */
export const pastLines = (state: GameState): { id: string; title: string; text: string; open: boolean }[] =>
  [...coldLines(state), ...storyLines(state), ...wrongLines(state)].sort((a, b) => Number(a.open) - Number(b.open));
