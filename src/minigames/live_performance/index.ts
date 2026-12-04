/** Live Performance — module entry point (id and archetype "live_performance"). */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { LivePerformanceGame } from './game';
import { LIVE_PERFORMANCE_ID } from './logic';
import { autoResolve } from './autoResolve';

const livePerformance: MinigameModule<HTMLElement> = {
  id: LIVE_PERFORMANCE_ID,
  archetype: 'live_performance',
  autoResolve,
  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    const game = new LivePerformanceGame(host, input, callbacks);
    game.start();
    return game;
  },
};

export { LIVE_PERFORMANCE_ID };
export default livePerformance;
