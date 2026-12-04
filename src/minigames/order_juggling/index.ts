/**
 * Order Juggling — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "order_juggling". The host owns the lifecycle;
 * every input arrives through `handleAction` / `handlePointer`, so keyboard, gamepad and mouse
 * are the host's mapping, not this module's.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { OrderJugglingGame } from './game';
import { ORDER_JUGGLING_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: OrderJugglingGame | null = null;

const orderJuggling: MinigameModule<HTMLElement> = {
  id: ORDER_JUGGLING_ID,
  archetype: 'order_juggling',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new OrderJugglingGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { ORDER_JUGGLING_ID };
export default orderJuggling;
