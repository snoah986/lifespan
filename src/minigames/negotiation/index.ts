/**
 * Negotiation — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "negotiation": a turn-based leverage and patience
 * table. The host owns the lifecycle; every input arrives through `handleAction` / `handlePointer`.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { NegotiationGame } from './game';
import { NEGOTIATION_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: NegotiationGame | null = null;

const negotiation: MinigameModule<HTMLElement> = {
  id: NEGOTIATION_ID,
  archetype: 'negotiation',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new NegotiationGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { NEGOTIATION_ID };
export default negotiation;
