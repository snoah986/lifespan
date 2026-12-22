/**
 * Code Puzzle — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "code_puzzle". The host owns the lifecycle;
 * every input arrives through `handleAction` / `handlePointer`, so keyboard, mouse and gamepad
 * are the host's mapping, not this module's.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { CodePuzzleGame } from './game';
import { CODE_PUZZLE_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: CodePuzzleGame | null = null;

const codePuzzle: MinigameModule<HTMLElement> = {
  id: CODE_PUZZLE_ID,
  archetype: 'code_puzzle',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new CodePuzzleGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { CODE_PUZZLE_ID };
export default codePuzzle;
