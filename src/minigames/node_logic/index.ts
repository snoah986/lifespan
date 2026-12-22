/**
 * Node Logic — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "node_logic". The host owns the lifecycle; every
 * input arrives through `handleAction` / `handlePointer`, so keyboard, gamepad and mouse are the
 * host's mapping, not this module's.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { NodeLogicGame } from './game';
import { NODE_LOGIC_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: NodeLogicGame | null = null;

const nodeLogic: MinigameModule<HTMLElement> = {
  id: NODE_LOGIC_ID,
  archetype: 'node_logic',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new NodeLogicGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { NODE_LOGIC_ID };
export default nodeLogic;
