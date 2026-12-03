/**
 * The words a minigame host shows around a session (briefing, HUD hint, pause menu, result card). Kept apart from
 * the I/O contract in `types.ts` so modules can be reworded without touching the engine. Pure: no DOM.
 */
import type { MinigameInput, MinigameResult } from './types';

export interface MinigamePresentation {
  briefing(input: MinigameInput): { kicker: string; title: string; body: string; controls: [string, string][]; start: string };
  /** One-line control reminder shown while playing. */
  hud: string;
  pause: { title: string; body: string; resume: string; quit: string };
  result(result: MinigameResult): { kicker: string; title: string; body: string; stats: [string, string][]; done: string };
}
