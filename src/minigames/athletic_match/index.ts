/**
 * Athletic Match — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "athletic_match". Input only arrives through
 * handleAction / handlePointer.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { AthleticMatchGame } from './game';
import { ATHLETIC_MATCH_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: AthleticMatchGame | null = null;

const athleticMatch: MinigameModule<HTMLElement> = {
  id: ATHLETIC_MATCH_ID,
  archetype: 'athletic_match',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new AthleticMatchGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { ATHLETIC_MATCH_ID };
export default athleticMatch;
