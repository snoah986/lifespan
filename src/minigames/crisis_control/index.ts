/**
 * Crisis Control — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "crisis_control": a high-stakes incident board for
 * the upper-tier paths. The host owns the lifecycle; every input arrives through `handleAction` /
 * `handlePointer`.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { CrisisGame } from './game';
import { CRISIS_CONTROL_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: CrisisGame | null = null;

const crisisControl: MinigameModule<HTMLElement> = {
  id: CRISIS_CONTROL_ID,
  archetype: 'crisis_control',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new CrisisGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { CRISIS_CONTROL_ID };
export default crisisControl;
