/**
 * Surveillance Monitor — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "surveillance_monitor". Input only arrives
 * through handleAction / handlePointer.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { SurveillanceMonitorGame } from './game';
import { SURVEILLANCE_MONITOR_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: SurveillanceMonitorGame | null = null;

const surveillanceMonitor: MinigameModule<HTMLElement> = {
  id: SURVEILLANCE_MONITOR_ID,
  archetype: 'surveillance_monitor',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new SurveillanceMonitorGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { SURVEILLANCE_MONITOR_ID };
export default surveillanceMonitor;
