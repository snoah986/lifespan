/**
 * Placement Puzzle — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "placement_puzzle". Input only arrives through
 * handleAction / handlePointer.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { PlacementPuzzleGame } from './game';
import { PLACEMENT_PUZZLE_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: PlacementPuzzleGame | null = null;

const placementPuzzle: MinigameModule<HTMLElement> = {
  id: PLACEMENT_PUZZLE_ID,
  archetype: 'placement_puzzle',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new PlacementPuzzleGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { PLACEMENT_PUZZLE_ID };
export default placementPuzzle;
