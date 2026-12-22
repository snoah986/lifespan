/** Shared fixtures for the Swipe Moment tests (not collected). */
import type { SwipeMomentContext } from '../../contracts/sport';
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const seeded = (seed: number | string): RandomStream => createRng(`swipe-test-${seed}`, 'minigame');

export function context(over: Partial<SwipeMomentContext> = {}): SwipeMomentContext {
  return { sportId: 'football', momentId: 'edge_of_box', kind: 'shot', skills: { finishing: 12, composure: 12 }, defenders: 3, keeper: true, pressure: 0.5, chainIndex: 0, chainLength: 3, ...over };
}

export function sampleInput(ctx: Partial<SwipeMomentContext> = {}, over: Partial<MinigameInput> = {}): MinigameInput {
  return MinigameInputSchema.parse({
    sessionId: 'swipe-test', archetype: 'swipe_moment', skin: { id: 'football_stadium', jobId: 'footballer', label: 'Edge of the box', palette: '1980s' }, intensity: 'standard',
    difficulty: 0.5, year: 1986, city: 'london', attributes: { coordination: 12 }, mastery: 0, targetDurationSec: 20, params: {}, context: context(ctx), ...over,
  });
}
