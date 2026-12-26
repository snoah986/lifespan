/** Negotiation — module entry point. */
import type { MinigameHandle, MinigameInput, MinigameModule, MinigameSessionCallbacks } from '../types';
import { autoResolve } from './autoResolve';
import { NegotiationGame } from './game';
import { NEGOTIATION_ID } from './logic';

const negotiation: MinigameModule<HTMLElement> = {
  id: NEGOTIATION_ID,
  archetype: 'negotiation',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new NegotiationGame(host, input, callbacks);
    game.start();
    return game;
  },
};
export { NEGOTIATION_ID };
export default negotiation;
