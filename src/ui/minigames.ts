/**
 * Finds minigame modules. Every folder src/minigames/<name>/ with an index.ts whose default export is a
 * MinigameModule is picked up automatically at build time; nothing to register by hand.
 *
 * A module only counts as playable when its folder also has a real game (`game.ts`). Placeholder modules built from
 * the shared sequence-game stub are skipped, so the session bridge auto-resolves instead of offering a stand-in.
 */
import type { MinigameArchetype, MinigameModule } from '../minigames/types';

const loaders = import.meta.glob<{ default: MinigameModule<HTMLElement> }>('../minigames/*/index.ts');
/** Folder names that contain a full implementation (not loaded here; only the paths are read). */
const REAL_GAMES = new Set(Object.keys(import.meta.glob('../minigames/*/game.ts')).map((p) => p.split('/')[2]!));
/** The one folder not named after what it plays. */
const folderOf = (archetype: MinigameArchetype): string => (archetype === 'conveyor_rhythm' ? 'factory_conveyor' : archetype);
const cache = new Map<MinigameArchetype, MinigameModule<HTMLElement> | null>();
let loaded: Promise<void> | undefined;

async function take(load: () => Promise<{ default: MinigameModule<HTMLElement> }>): Promise<void> {
  try {
    const mod = (await load()).default;
    if (mod && typeof mod.mount === 'function' && REAL_GAMES.has(mod.id)) cache.set(mod.archetype, mod);
  } catch (e) {
    console.error('minigame failed to load', e);
  }
}

function loadAll(): Promise<void> {
  loaded ??= (async () => {
    for (const load of Object.values(loaders)) await take(load);
  })();
  return loaded;
}

/** Is there a real game for this, loaded or not? */
export const hasMinigame = (archetype: MinigameArchetype): boolean => REAL_GAMES.has(folderOf(archetype));

/** The playable module for an archetype, if a real one is registered. */
export async function findMinigame(archetype: MinigameArchetype): Promise<MinigameModule<HTMLElement> | undefined> {
  if (cache.has(archetype)) return cache.get(archetype) ?? undefined;
  // The one that is wanted need not wait for the rest.
  const own = loaders[`../minigames/${folderOf(archetype)}/index.ts`];
  if (own) await take(own);
  if (!cache.has(archetype)) await loadAll();
  return cache.get(archetype) ?? undefined;
}

/** The first archetype in a preference list that has a real module, with that module. */
export async function findPlayable(archetypes: readonly MinigameArchetype[]): Promise<{ archetype: MinigameArchetype; module: MinigameModule<HTMLElement> } | undefined> {
  await loadAll();
  for (const archetype of archetypes) {
    const module = cache.get(archetype);
    if (module) return { archetype, module };
  }
  return undefined;
}
