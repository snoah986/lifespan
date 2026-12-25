/** Heist Ops — the Break-In. */
import type { MinigameHandle, MinigameInput, MinigameModule, MinigameSessionCallbacks } from '../types';
import { autoResolve } from './autoResolve';
import { HeistGame } from './game';
import { HEIST_OPS_ID } from './logic';

const heistOps: MinigameModule<HTMLElement> = {
  id: HEIST_OPS_ID, archetype: 'heist_ops', autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle { const game = new HeistGame(host, input, callbacks); game.start(); return game; },
};
export { HEIST_OPS_ID };
export default heistOps;
