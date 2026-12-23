import type { SceneModule } from '../contract';
import {
  autoAthletics,
  createAthletics,
  debugAthletics,
  resultAthletics,
  stepAthletics,
  warningsAthletics,
  type AthState,
} from './athletics';
import { drawAthletics } from './draw';

export const create = createAthletics;
export const step = stepAthletics;
export const draw = drawAthletics;
export const result = resultAthletics;
export const auto = autoAthletics;
export const debug = debugAthletics;
export const warnings = warningsAthletics;

const sceneModule: SceneModule<AthState> = {
  create: createAthletics,
  step: stepAthletics,
  draw: drawAthletics,
  result: resultAthletics,
  auto: autoAthletics,
  debug: debugAthletics,
  warnings: warningsAthletics,
};

export default sceneModule;
export type { AthState };
export { computeAthleticsLayout } from './draw';
