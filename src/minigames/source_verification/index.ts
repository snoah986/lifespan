/**
 * Source Verification — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "source_verification". Input only arrives through
 * handleAction / handlePointer.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { SourceVerificationGame } from './game';
import { SOURCE_VERIFICATION_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: SourceVerificationGame | null = null;

const sourceVerification: MinigameModule<HTMLElement> = {
  id: SOURCE_VERIFICATION_ID,
  archetype: 'source_verification',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new SourceVerificationGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { SOURCE_VERIFICATION_ID };
export default sourceVerification;
