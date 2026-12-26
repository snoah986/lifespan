/** Which picture goes with which kind of performance. */
import type { RandomStream } from '../../engine/rng';
import { DebateScene } from './debateScene';
import { FilmScene } from './filmScene';
import { FloorScene } from './floorScene';
import { GigScene } from './gigScene';
import { MatchScene } from './matchScene';
import { SofaScene } from './sofaScene';
import type { Scene, Stagecraft } from './stage';
import { StreamScene } from './streamScene';

export function sceneFor(s: Stagecraft, r: RandomStream): Scene {
  switch (s.config.place.mode) {
    case 'gig': return new GigScene(s, r);
    case 'sofa': return new SofaScene(s, r);
    case 'floor': return new FloorScene(s, r);
    case 'stream': return new StreamScene(s, r);
    case 'film': return new FilmScene(s, r);
    case 'debate': return new DebateScene(s, r);
    case 'match': return new MatchScene(s, r);
  }
}
