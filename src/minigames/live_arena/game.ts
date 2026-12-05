/**
 * Live Arena — canvas shell.
 *
 * The arena is the same broadcast desk, stage and pitch as Live Performance, presented under its
 * own module id. Reusing that renderer keeps `renderSportsPitch` and `renderFameRadar` in one place.
 */
import type { MinigameInput, MinigameSessionCallbacks } from '../types';
import {
  LivePerformanceGame,
  computeLiveLayout,
  type LiveLayout,
} from '../live_performance/game';

export const computeLiveArenaLayout = computeLiveLayout;

export class LiveArenaGame extends LivePerformanceGame {
  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    super(host, input, callbacks, 'live_arena');
  }
}

export type LiveArenaLayout = LiveLayout;
