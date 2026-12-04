/**
 * Lazy lookup of every registered minigame module.
 *
 * The glob is Vite's: one loader per `src/minigames/<folder>/index.ts`, resolved by folder name (the
 * module's `id`). Loading is deferred until a harness session mounts, so the manual clock can be
 * installed before renderers such as Pixi capture `requestAnimationFrame`.
 */
import type { MinigameModule } from '../types';
import { HARNESS_GAMES } from './catalog';
import type { ModuleFactory } from './session';

type Loader = () => Promise<{ default: MinigameModule<HTMLElement> }>;

const loaders = import.meta.glob<{ default: MinigameModule<HTMLElement> }>('../*/index.ts');

function findLoader(moduleId: string): Loader | undefined {
  const suffix = `/${moduleId}/index.ts`;
  return Object.entries(loaders).find(([path]) => path.endsWith(suffix))?.[1];
}

export function moduleLoader(moduleId: string): ModuleFactory {
  const loader = findLoader(moduleId);
  if (!loader) {
    throw new Error(`No minigame module registered for "${moduleId}"`);
  }
  return async () => (await loader()).default;
}

export interface RegisteredModule {
  readonly moduleId: string;
  readonly archetype: string;
  readonly load: ModuleFactory;
}

/** Every catalog entry that actually resolves to a module loader. */
export function registeredModules(): RegisteredModule[] {
  return HARNESS_GAMES.flatMap((game) => {
    const loader = findLoader(game.moduleId);
    if (!loader) return [];
    return [
      {
        moduleId: game.moduleId,
        archetype: game.archetype,
        load: async () => (await loader()).default,
      },
    ];
  });
}

export async function loadRegisteredModules(): Promise<MinigameModule<HTMLElement>[]> {
  const modules: MinigameModule<HTMLElement>[] = [];
  for (const entry of registeredModules()) modules.push(await entry.load());
  return modules;
}
