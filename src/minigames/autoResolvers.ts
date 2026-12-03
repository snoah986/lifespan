/**
 * Pure, headless auto-resolvers for minigame modules that provide their own (DECISIONS.md #25). The engine uses these
 * when the player doesn't play a session; archetypes without one fall back to the generic stat-based resolver.
 * No DOM imports here — only each module's `logic.ts`.
 */
import type { RandomStream } from '../engine/rng';
import { autoResolveConveyor } from './factory_conveyor/logic';
import type { MinigameArchetype, MinigameInput, MinigameResult } from './types';

export type AutoResolver = (input: MinigameInput, rng: RandomStream) => MinigameResult;

export const AUTO_RESOLVERS: Partial<Record<MinigameArchetype, AutoResolver>> = {
  conveyor_rhythm: autoResolveConveyor,
};
