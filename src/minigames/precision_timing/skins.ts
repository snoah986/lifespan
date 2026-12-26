/** Steady hands: which job is being played, and what it trains. The year always comes from the input, never from the skin's name. */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';
import type { JobKey } from './logic';

export function jobOf(input: MinigameInput): JobKey {
  const id = input.skin.id;
  return id.startsWith('hairdresser') ? 'hairdresser' : id.startsWith('vet') ? 'vet' : 'carpenter';
}

export const JOB_ATTRIBUTES: Readonly<Record<JobKey, readonly VisibleAttributeId[]>> = {
  carpenter: ['coordination', 'creativity', 'mathAptitude'],
  hairdresser: ['coordination', 'creativity', 'charisma'],
  vet: ['coordination', 'empathy', 'intelligence'],
};
