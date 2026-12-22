/** Swipe Moment — looks. A page out of a matchday programme: paper, ink, and two printed kits. */
import type { MinigameInput } from '../types';

export interface SwipeSkin {
  readonly id: 'football_park' | 'football_stadium';
  readonly paper: string;
  readonly grass: string;
  readonly stripe: string;
  readonly ink: string;
  readonly line: string;
  readonly us: string;
  readonly them: string;
  readonly keeper: string;
  readonly accent: string;
  /** Printed dots in the crowd strip behind the goal. */
  readonly crowd: boolean;
}

const PARK: SwipeSkin = {
  id: 'football_park', paper: '#efe6d2', grass: '#8fa978', stripe: '#87a270', ink: '#2a2620', line: '#f6f1e3',
  us: '#b5392f', them: '#2f4d74', keeper: '#d9a63a', accent: '#b5392f', crowd: false,
};
const STADIUM: SwipeSkin = {
  id: 'football_stadium', paper: '#ece3cf', grass: '#5f8a63', stripe: '#578059', ink: '#221f1a', line: '#f3eee0',
  us: '#b5392f', them: '#27405f', keeper: '#d9a63a', accent: '#b5392f', crowd: true,
};
/** Old programmes were printed in one ink, and the pitch came out grey-green. */
const MONO = { paper: '#e9dfc8', grass: '#97a08a', stripe: '#8e9781' } as const;

export function resolveSwipeSkin(input: MinigameInput): SwipeSkin {
  const base = input.skin.id === 'football_stadium' ? STADIUM : PARK;
  return input.year < 1968 ? { ...base, ...MONO } : base;
}
