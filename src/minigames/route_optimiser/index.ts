/**
 * Route Optimiser — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "route_optimiser": a street-grid shift where the
 * player collects and tips jobs while watching fuel, one-ways and the clock. The host owns the
 * lifecycle; every input arrives through `handleAction` / `handlePointer`.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { RouteOptimiserGame } from './game';
import { ROUTE_OPTIMISER_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: RouteOptimiserGame | null = null;

const routeOptimiser: MinigameModule<HTMLElement> = {
  id: ROUTE_OPTIMISER_ID,
  archetype: 'route_optimiser',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new RouteOptimiserGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { ROUTE_OPTIMISER_ID };
export default routeOptimiser;
