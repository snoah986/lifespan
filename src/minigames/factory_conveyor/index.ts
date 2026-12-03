/**
 * Factory Conveyor — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "factory_conveyor" / archetype "conveyor_rhythm".
 * The host owns the lifecycle; input reaches the game only through normalised actions and pointer
 * state, so keyboard and gamepad support is the host's mapping, not this module's.
 */
import type {
  MinigameCallbacks,
  MinigameInput,
  MinigameInstance,
  MinigameModule,
} from '../types';
import { FactoryConveyorGame } from './game';
import { FACTORY_CONVEYOR_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: FactoryConveyorGame | null = null;

const factoryConveyor: MinigameModule<HTMLElement> = {
  id: FACTORY_CONVEYOR_ID,
  archetype: 'conveyor_rhythm',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameCallbacks): MinigameInstance {
    active?.destroy();
    const game = new FactoryConveyorGame(host, input, callbacks);
    active = game;
    void game.start();
    return game;
  },

  autoResolve,

  pause(): void {
    active?.pause();
  },
  resume(): void {
    active?.resume();
  },
  resize(): void {
    active?.resize();
  },
  destroy(): void {
    active?.destroy();
    active = null;
  },
};

export { FACTORY_CONVEYOR_ID };
export default factoryConveyor;
