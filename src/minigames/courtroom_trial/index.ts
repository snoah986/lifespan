/**
 * Courtroom Trial — module entry point.
 *
 * id "courtroom_trial" / archetype "courtroom_trial". Inputs arrive only through the handle.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { CourtroomTrialGame } from './game';
import { COURTROOM_TRIAL_ID } from './logic';
import { autoResolve } from './autoResolve';

const courtroomTrial: MinigameModule<HTMLElement> = {
  id: COURTROOM_TRIAL_ID,
  archetype: 'courtroom_trial',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new CourtroomTrialGame(host, input, callbacks);
    game.start();
    return game;
  },
};

export { COURTROOM_TRIAL_ID };
export default courtroomTrial;
