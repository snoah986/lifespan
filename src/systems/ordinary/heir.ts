/** What of an ordinary life passes on: nothing of the trouble, and every untold secret. */
import type { GameState } from '../../engine/state';
import { inheritGossip } from '../../npc/gossip';
import { inheritStash } from './stash';
import { inheritLives } from './lives';
import { freshOrdinary, type OrdinaryState } from './types';

export function inheritOrdinary(state: GameState, heirId: string): OrdinaryState {
  const old = state.ordinary;
  const next = freshOrdinary(state.day);
  if (!old) return next;
  const parent = state.player;
  for (const s of old.secrets) {
    if (!s.mine) continue;
    // Being adopted is only a secret from the child it is about.
    if (s.kind === 'adopted' && s.otherId !== heirId) continue;
    const { otherId: _gone, ...rest } = s;
    next.secrets.push({ ...rest, holderId: parent.id, holder: parent.firstName, mine: false, clues: s.told ? 3 : 0, known: Boolean(s.told) });
  }
  // The next generation has had its own silence settled for it when there is one waiting.
  next.secretsSet = next.secrets.length > 0;
  const talk = inheritGossip(old.gossip, parent.id, heirId);
  if (talk) next.gossip = talk;
  const others = inheritLives(state, heirId);
  if (others) next.lives = others;
  const left = inheritStash(state);
  if (left) { next.found = left; next.tinSet = true; }
  // People you convicted, and the people who had your name, are the parent's business; the furniture insurance is not.
  if (old.insured) next.insured = true;
  next.buried = Object.values(state.npcs).filter((n) => n.deathDay !== undefined).map((n) => n.id);
  return next;
}
