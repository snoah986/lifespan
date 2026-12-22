/**
 * Precision Timing — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "precision_timing". Input only arrives through
 * handleAction / handlePointer.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { PrecisionTimingGame } from './game';
import { PRECISION_TIMING_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: PrecisionTimingGame | null = null;

const precisionTiming: MinigameModule<HTMLElement> = {
  id: PRECISION_TIMING_ID,
  archetype: 'precision_timing',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new PrecisionTimingGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { PRECISION_TIMING_ID };
export default precisionTiming;
