/**
 * Diagnostic Puzzle — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "diagnostic_puzzle". Input arrives only through
 * handleAction / handlePointer.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { DiagnosticPuzzleGame } from './game';
import { DIAGNOSTIC_PUZZLE_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: DiagnosticPuzzleGame | null = null;

const diagnosticPuzzle: MinigameModule<HTMLElement> = {
  id: DIAGNOSTIC_PUZZLE_ID,
  archetype: 'diagnostic_puzzle',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new DiagnosticPuzzleGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { DIAGNOSTIC_PUZZLE_ID };
export default diagnosticPuzzle;
