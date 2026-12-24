/**
 * Team play scene for match play (§8c). Exports create, step, draw, result (+ auto, debug,
 * warnings) per ../contract.ts.
 */
import type { SceneModule } from '../contract';
import {
  auto as teamAuto,
  create as createTeam,
  debug as teamDebug,
  result as teamResult,
  step as stepTeam,
  warnings as teamWarnings,
  type TeamState,
} from './team';
import { draw as drawTeam } from './team';

export const create = createTeam;
export const step = stepTeam;
export const draw = drawTeam;
export const result = teamResult;
export const auto = teamAuto;
export const debug = teamDebug;
export const warnings = teamWarnings;

const sceneModule: SceneModule<TeamState> = {
  create: createTeam,
  step: stepTeam,
  draw: drawTeam,
  result: teamResult,
  auto: teamAuto,
  debug: teamDebug,
  warnings: teamWarnings,
};

export default sceneModule;
export type { TeamState };
export { computeTeamLayout, computeStandinLayout } from './team';
