/**
 * Resource Management — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "resource_management". Input only arrives through
 * handleAction / handlePointer.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { ResourceManagementGame } from './game';
import { RESOURCE_MANAGEMENT_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: ResourceManagementGame | null = null;

const resourceManagement: MinigameModule<HTMLElement> = {
  id: RESOURCE_MANAGEMENT_ID,
  archetype: 'resource_management',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new ResourceManagementGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { RESOURCE_MANAGEMENT_ID };
export default resourceManagement;
