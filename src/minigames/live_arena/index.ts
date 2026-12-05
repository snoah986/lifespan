/** Live Arena — module entry point (id and archetype "live_arena"). */
import type { MinigameHandle, MinigameInput, MinigameModule, MinigameSessionCallbacks } from '../types';
import { autoResolve } from './autoResolve';
import { LiveArenaGame } from './game';

export const LIVE_ARENA_ID = 'live_arena';

const liveArena: MinigameModule<HTMLElement> = {
  id: LIVE_ARENA_ID,
  archetype: 'live_arena',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new LiveArenaGame(host, input, callbacks);
    game.start();
    return game;
  },
};

export { LIVE_ARENA_ID as id };
export default liveArena;
