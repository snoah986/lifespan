/**
 * Street view geometry, pure and resolution-driven.
 *
 * Every vertical key is a fraction of the host height and the slot width scales with it, so the
 * scene keeps its proportions at 1920×1080, 2560×1440 and 2560×1600 (the camera simply shows
 * more or fewer terraces).
 */
export interface SceneLayout {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** Where the far skyline meets the sky. */
  readonly horizonY: number;
  /** Top of the pavement. */
  readonly pavementY: number;
  /** Where buildings, railings and trees stand. */
  readonly buildingBaseY: number;
  /** Top of the road surface. */
  readonly roadY: number;
  readonly sidewalkHeight: number;
  readonly slotWidth: number;
  readonly minBuildingHeight: number;
  readonly maxBuildingHeight: number;
  readonly cameraOverlap: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeSceneLayout(width: number, height: number): SceneLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1920);
  const h = Math.max(240, Number.isFinite(height) ? height : 1080);
  const scale = clamp(Math.min(w / 1920, h / 1080), 0.4, 3);

  const horizonY = h * 0.46;
  const buildingBaseY = h * 0.66;
  const pavementY = h * 0.7;
  const roadY = h * 0.735;

  return {
    width: w,
    height: h,
    scale,
    horizonY,
    pavementY,
    buildingBaseY,
    roadY,
    // The strip between the facades and the pavement is the front garden.
    sidewalkHeight: roadY - buildingBaseY,
    slotWidth: Math.min(h * 0.31, w * 0.2),
    minBuildingHeight: h * 0.24,
    maxBuildingHeight: h * 0.45,
    cameraOverlap: w * 0.04,
  };
}

/** Clamp the camera so the street can never scroll past its ends. */
export function clampCamera(cameraX: number, worldWidth: number, viewportWidth: number): number {
  const max = Math.max(0, worldWidth - viewportWidth);
  if (!Number.isFinite(cameraX)) return 0;
  return clamp(cameraX, 0, max);
}

/** Camera position that centres `worldX` in the viewport, clamped to the street. */
export function cameraForWorldX(
  worldX: number,
  worldWidth: number,
  viewportWidth: number,
): number {
  return clampCamera(worldX - viewportWidth / 2, worldWidth, viewportWidth);
}
