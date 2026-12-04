/** Interrogation & Vetting — module entry point. */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { InterrogationVettingGame } from './game';
import { INTERROGATION_VETTING_ID } from './logic';
import { autoResolve } from './autoResolve';

const interrogationVetting: MinigameModule<HTMLElement> = {
  id: INTERROGATION_VETTING_ID,
  archetype: 'interrogation_vetting',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new InterrogationVettingGame(host, input, callbacks);
    game.start();
    return game;
  },
};

export { INTERROGATION_VETTING_ID };
export default interrogationVetting;
