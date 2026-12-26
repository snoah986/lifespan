/** Swipe Moment — module entry point (id and archetype "swipe_moment"). */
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
