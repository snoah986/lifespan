/**
 * Market Terminal — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "market_terminal" / archetype
 * "resource_management". Every input reaches the game through `handleAction` / `handlePointer`;
 * the host owns lifecycle and the canvas only draws.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { MarketTerminalGame } from './game';
import { MARKET_TERMINAL_ID } from './logic';
import { autoResolve } from './autoResolve';

const marketTerminal: MinigameModule<HTMLElement> = {
  id: MARKET_TERMINAL_ID,
  archetype: 'resource_management',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new MarketTerminalGame(host, input, callbacks);
    game.start();
    return game;
  },

  autoResolve,
};

export { MARKET_TERMINAL_ID };
export default marketTerminal;
