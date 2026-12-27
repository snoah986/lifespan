/**
 * Boxing scene for match play (§8a). Exports create, step, draw, result (+ auto, debug,
 * warnings) per ../contract.ts. Replaces the temporary stand-in entirely.
 */
import type { SceneModule } from '../contract';
import {
  boxingAuto,
  boxingDebug,
  boxingResult,
  boxingWarnings,
  createBoxing,
  stepBoxing,
  type BoxState,
} from './logic';
import { drawBoxing } from './draw';

export const create = createBoxing;
export const step = stepBoxing;
export const draw = drawBoxing;
export const result = boxingResult;
export const auto = boxingAuto;
export const debug = boxingDebug;
export const warnings = boxingWarnings;

const sceneModule: SceneModule<BoxState> = {
  create: createBoxing,
  step: stepBoxing,
  draw: drawBoxing,
  result: boxingResult,
  auto: boxingAuto,
  debug: boxingDebug,
  warnings: boxingWarnings,
};

export default sceneModule;
export type { BoxState };
