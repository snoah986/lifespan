/**
 * Factory conveyor minigame module (archetype `conveyor_rhythm`), implementing the contract in `../types.ts`.
 * Logic and auto-resolve are pure (`logic.ts`); drawing and input live in `view.ts`.
 */
import type { MinigameModule } from '../types';
import { MODULE_ID, autoResolveConveyor } from './logic';
import { mountConveyor } from './view';

export const factoryConveyor: MinigameModule<HTMLElement> = {
  id: MODULE_ID,
  archetype: 'conveyor_rhythm',
  autoResolve: autoResolveConveyor,
  mount: mountConveyor,
};
