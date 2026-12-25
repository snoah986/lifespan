/** Which picture goes with which kind of performance. */
import type { RandomStream } from '../../engine/rng';
import { GigScene } from './gigScene';
import type { Scene, Stagecraft } from './stage';

export function sceneFor(s: Stagecraft, r: RandomStream): Scene {
  switch (s.config.place.mode) {
    default: return new GigScene(s, r);
  }
}
