/**
 * Playable minigame modules by archetype (UI side: modules mount into DOM elements). Archetypes not listed here are
 * auto-resolved by the engine (see `autoResolvers.ts`).
 */
import { factoryConveyor } from './factory_conveyor/module';
import { conveyorPresentation } from './factory_conveyor/presentation';
import type { MinigamePresentation } from './presentationTypes';
import type { MinigameArchetype, MinigameModule } from './types';

export interface PlayableMinigame {
  module: MinigameModule<HTMLElement>;
  presentation: MinigamePresentation;
}

export const PLAYABLE_MINIGAMES: Partial<Record<MinigameArchetype, PlayableMinigame>> = {
  conveyor_rhythm: { module: factoryConveyor, presentation: conveyorPresentation },
};

export const playableFor = (archetype: MinigameArchetype | undefined): PlayableMinigame | undefined =>
  archetype ? PLAYABLE_MINIGAMES[archetype] : undefined;
