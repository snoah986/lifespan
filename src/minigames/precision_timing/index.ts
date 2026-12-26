/** Steady hands: three job games behind one module. Carpenter, hairdresser and vet. */
import type { MinigameModule } from '../types';
import { autoResolve } from './autoResolve';
import { SteadyHandsGame } from './game';

const precisionTiming: MinigameModule<HTMLElement> = {
  id: 'precision_timing',
  archetype: 'precision_timing',
  autoResolve,
  mount(host, input, callbacks) {
    const game = new SteadyHandsGame(host, input, callbacks);
    game.start();
    return game;
  },
};
export default precisionTiming;
