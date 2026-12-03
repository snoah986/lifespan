/**
 * Focus, hit-testing and camera maths for the street.
 *
 * All functions are pure and take the *placed* street (pixels for the current layout) plus the
 * camera position; the renderer owns the camera easing.
 */
import type { StreetLocation } from '../../contracts/render';
import type { SceneLayout } from './layout';
import { findBuilding, type PlacedBuilding, type PlacedStreet } from './plan';

export type FocusDirection = 'next' | 'prev';

export interface FocusRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface FocusTarget {
  readonly building: PlacedBuilding;
  readonly location: StreetLocation;
  readonly rect: FocusRect;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Clickable area of a building: its facade plus the pavement in front of it. */
export function buildingRect(building: PlacedBuilding, layout: SceneLayout): FocusRect {
  const top = layout.buildingBaseY - building.height;
  const bottom = layout.roadY;
  return {
    x: building.x,
    y: top,
    width: building.width,
    height: Math.max(1, bottom - top),
  };
}

export function screenTargets(street: PlacedStreet, layout: SceneLayout): readonly FocusTarget[] {
  return street.buildings.map((building) => ({
    building,
    location: building.location,
    rect: buildingRect(building, layout),
  }));
}

export function hitTest(
  street: PlacedStreet,
  layout: SceneLayout,
  cameraX: number,
  pointerX: number,
  pointerY: number,
): StreetLocation | null {
  const worldX = pointerX + cameraX;
  for (let i = street.buildings.length - 1; i >= 0; i--) {
    const building = street.buildings[i];
    if (!building) continue;
    const rect = buildingRect(building, layout);
    if (
      worldX >= rect.x &&
      worldX <= rect.x + rect.width &&
      pointerY >= rect.y &&
      pointerY <= rect.y + rect.height
    ) {
      return building.location;
    }
  }
  return null;
}

/** Cycle the focus through locations in street order, wrapping at both ends. */
export function focusNext(
  street: PlacedStreet,
  currentId: string | null,
  direction: FocusDirection,
): StreetLocation | null {
  const order = street.focusOrder;
  if (order.length === 0) return null;

  const currentIndex = currentId ? order.indexOf(currentId) : -1;
  let nextIndex: number;
  if (currentIndex === -1) {
    nextIndex = direction === 'next' ? 0 : order.length - 1;
  } else {
    const step = direction === 'next' ? 1 : -1;
    nextIndex = (currentIndex + step + order.length) % order.length;
  }

  const id = order[nextIndex];
  if (!id) return null;
  return findBuilding(street, id)?.location ?? null;
}

/** Camera x that centres a building, clamped to the street. */
export function cameraFor(building: PlacedBuilding, street: PlacedStreet, layout: SceneLayout): number {
  const maxCameraX = Math.max(0, street.worldWidth - layout.width);
  return clamp(building.x + building.width / 2 - layout.width / 2, 0, maxCameraX);
}

export function cameraTargetForFocus(
  street: PlacedStreet,
  layout: SceneLayout,
  locationId: string,
): number | null {
  const building = findBuilding(street, locationId);
  return building ? cameraFor(building, street, layout) : null;
}

/** True when a building is (mostly) inside the current viewport. */
export function isVisible(building: PlacedBuilding, layout: SceneLayout, cameraX: number): boolean {
  const centre = building.x + building.width / 2;
  return centre >= cameraX - building.width * 0.25 && centre <= cameraX + layout.width + building.width * 0.25;
}
