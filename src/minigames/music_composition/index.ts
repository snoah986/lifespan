/**
 * Music Composition — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "music_composition". The host owns the lifecycle;
 * every input arrives through `handleAction` / `handlePointer`, so keyboard, gamepad and mouse
 * are the host's mapping, not this module's.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { MusicCompositionGame } from './game';
import { MUSIC_COMPOSITION_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: MusicCompositionGame | null = null;

const musicComposition: MinigameModule<HTMLElement> = {
  id: MUSIC_COMPOSITION_ID,
  archetype: 'music_composition',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new MusicCompositionGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { MUSIC_COMPOSITION_ID };
export default musicComposition;
