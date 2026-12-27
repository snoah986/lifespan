/** Who is who in a street scene, as their portraits show them. */
import type { Game } from '../../engine/game';
import { looksOf } from '../../systems/ordinary/look';
import type { PortraitSubject } from '../frame/Portrait';
import { subjectOf } from '../frame/YouPanel';

/** Without an id, the one being played. */
export type Faces = (npcId?: string) => PortraitSubject | undefined;
export const facesOf = (game: Game): Faces => (id) => {
  const s = game.state;
  if (id === undefined) return subjectOf(s.player, s.day, looksOf(s));
  const n = s.npcs[id];
  return n && subjectOf(n, s.day);
};
