/** Goal Rush — football's one-chance minigame. Keep the registered id and archetype stable. */
import type { MinigameHandle, MinigameInput, MinigameModule, MinigameSessionCallbacks } from '../types';
import { autoResolve } from './autoResolve';
import { GoalRushGame } from './goalRushGame';

export const SWIPE_MOMENT_ID = 'swipe_moment';

const swipeMoment: MinigameModule<HTMLElement> = {
  id: SWIPE_MOMENT_ID,
  archetype: 'swipe_moment',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new GoalRushGame(host, input, callbacks);
    game.start();
    return game;
  },
};

export default swipeMoment;
