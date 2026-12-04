/** Heist Ops — module entry point. */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { HeistOpsGame } from './game';
import { HEIST_OPS_ID } from './logic';
import { autoResolve } from './autoResolve';

const heistOps: MinigameModule<HTMLElement> = {
  id: HEIST_OPS_ID,
  archetype: 'heist_ops',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new HeistOpsGame(host, input, callbacks);
    game.start();
    return game;
  },
};

export { HEIST_OPS_ID };
export default heistOps;
