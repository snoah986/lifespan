import type { MapBuilding } from '../../../world/map/chunk';

/** The width of one house in a row, and how far its door is from the party wall. */
export const PLOT = 5.6; export const DOOR = 1.075;
/** A footpath this wide, in metres, is a place in itself: Olympic Way, a pedestrian square. */
export const PROMENADE = 12;
/** Buildings nobody had put up yet leave their ground open. */
export const standing = (b: MapBuilding, year: number): boolean => !b.from || b.from <= year;
