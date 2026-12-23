/**
 * Scene lookup for match play. Each folder exports a default `SceneModule` per `contract.ts`;
 * this file only maps the three scene keys to their folders.
 */
import type { SceneKey, SceneModule } from './contract';
import boxing from './boxing';
import athletics from './athletics';
import team from './team';

export const SCENE_KEYS: readonly SceneKey[] = ['boxing', 'athletics', 'team'];

const MODULES: Readonly<Record<SceneKey, SceneModule<unknown>>> = {
  boxing: boxing as unknown as SceneModule<unknown>,
  athletics: athletics as unknown as SceneModule<unknown>,
  team: team as unknown as SceneModule<unknown>,
};

export function sceneModuleFor(key: SceneKey): SceneModule<unknown> {
  return MODULES[key] ?? MODULES.athletics;
}
