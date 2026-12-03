/**
 * Factory Conveyor — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "factory_conveyor" / archetype "conveyor_rhythm".
 * The host owns the lifecycle through the handle `mount` returns; input reaches the game only through
 * normalised actions and pointer state, so keyboard and gamepad support is the host's mapping.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { FactoryConveyorGame } from './game';
import { FACTORY_CONVEYOR_ID } from './logic';
import { autoResolve } from './autoResolve';

const factoryConveyor: MinigameModule<HTMLElement> = {
  id: FACTORY_CONVEYOR_ID,
  archetype: 'conveyor_rhythm',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new FactoryConveyorGame(host, input, callbacks);
    void game.start();
    return game;
  },
};

export { FACTORY_CONVEYOR_ID };
export default factoryConveyor;
