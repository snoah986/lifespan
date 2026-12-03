/**
 * Finds the minigame module for an archetype. Every folder src/minigames/<name>/ with an index.ts whose default export
 * is a MinigameModule is picked up automatically at build time; nothing to register by hand.
 */
import type { MinigameArchetype, MinigameModule } from '../minigames/types';

const loaders = import.meta.glob<{ default: MinigameModule<HTMLElement> }>('../minigames/*/index.ts');
const cache = new Map<MinigameArchetype, MinigameModule<HTMLElement> | null>();

export async function findMinigame(archetype: MinigameArchetype): Promise<MinigameModule<HTMLElement> | undefined> {
  if (cache.has(archetype)) return cache.get(archetype) ?? undefined;
  for (const load of Object.values(loaders)) {
    try {
      const mod = (await load()).default;
      if (mod && typeof mod.mount === 'function') cache.set(mod.archetype, mod);
    } catch (e) {
      console.error('minigame failed to load', e);
    }
  }
  if (!cache.has(archetype)) cache.set(archetype, null);
  return cache.get(archetype) ?? undefined;
}
