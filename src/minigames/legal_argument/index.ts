/**
 * Legal Argument — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "legal_argument". The host owns the lifecycle;
 * every input arrives through `handleAction` / `handlePointer`, so keyboard, gamepad and mouse
 * are the host's mapping, not this module's.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { LegalArgumentGame } from './game';
import { LEGAL_ARGUMENT_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: LegalArgumentGame | null = null;

const legalArgument: MinigameModule<HTMLElement> = {
  id: LEGAL_ARGUMENT_ID,
  archetype: 'legal_argument',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new LegalArgumentGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { LEGAL_ARGUMENT_ID };
export default legalArgument;
