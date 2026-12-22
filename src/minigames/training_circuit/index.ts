/**
 * Training Circuit — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "training_circuit". The host owns the lifecycle;
 * every input arrives through `handleAction` / `handlePointer`, so keyboard, gamepad and mouse are
 * the host's mapping, not this module's.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { TrainingCircuitGame } from './game';
import { TRAINING_CIRCUIT_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: TrainingCircuitGame | null = null;

const trainingCircuit: MinigameModule<HTMLElement> = {
  id: TRAINING_CIRCUIT_ID,
  archetype: 'training_circuit',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new TrainingCircuitGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { TRAINING_CIRCUIT_ID };
export default trainingCircuit;
