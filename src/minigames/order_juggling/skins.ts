/** Which room a job is worked in. The rooms themselves are in venues.ts. */
import type { MinigameInput } from '../types';
import { VENUES, venueFor, type VenueDef } from './venues';

export function resolveOrderSkin(input: MinigameInput): VenueDef {
  return VENUES[venueFor(input)];
}
