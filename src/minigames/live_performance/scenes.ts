/** Which picture goes with which kind of performance. */
import type { RandomStream } from '../../engine/rng';
import { FloorScene } from './floorScene';
import { GigScene } from './gigScene';
import { SofaScene } from './sofaScene';
import type { Scene, Stagecraft } from './stage';

export function sceneFor(s: Stagecraft, r: RandomStream): Scene {
  switch (s.config.place.mode) {
    case 'sofa': return new SofaScene(s, r);
    case 'floor': return new FloorScene(s, r);
    default: return new GigScene(s, r);
  }
}
