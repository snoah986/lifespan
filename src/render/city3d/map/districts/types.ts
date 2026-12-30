/**
 * What makes one London district look like itself on the real streets. Data only: no code, no map data and nothing
 * that touches roads, collision, doors or travel. The renderer picks the profile from the district of the square.
 */
export type WallSurface = 'brick' | 'stock' | 'render' | 'concrete';
/** A named family of weathered wall colours, kept in the shared catalogue. */
export type WallShade = 'red' | 'soot' | 'stock' | 'yellow' | 'stucco' | 'render' | 'dash' | 'pale';
export type FacadePattern = 'brick' | 'stock' | 'stucco' | 'render' | 'pebbledash' | 'panel' | 'mixed';
export type RoofStyle = 'slate' | 'clay' | 'mixed' | 'flat';
export type ShopfrontStyle = 'awnings' | 'blinds' | 'plain' | 'mixed';
export type PaletteName = 'suburban-warm' | 'suburban-green' | 'stock-ochre' | 'stucco-cream' | 'inner-brick' | 'high-street' | 'industrial' | 'riverside-pale' | 'outer-green';

export interface WallMix {
  /** The surface texture used for walls of this kind. */
  surface: WallSurface;
  /** Which family of colours those walls are painted or fired in. */
  shade: WallShade;
  /** Relative share of this kind among the district's ordinary buildings. */
  weight: number;
}

/** One district's own street finish: paving, front gardens, grass verges, tree size and bay fronts. Data only. */
export interface StreetDetail {
  /** Colour of the pavement slabs and paths. */
  paving?: string;
  /** Colour of the kerb stones; the paving colour when absent. */
  kerb?: string;
  /** Share of front gardens bounded by a clipped hedge instead of a low wall, from 0 to 1. */
  hedges?: number;
  /** Grass verge between kerb and pavement on residential streets, in metres; 0 for none. */
  verge?: number;
  /** Multiplier for street and garden trees: bigger numbers give mature trees. */
  trees?: number;
  /** What the bay windows of a house are faced with: 'wall' follows the house wall; 'stucco' is pale render. */
  bay?: 'wall' | 'stucco';
}

export interface DistrictProfile {
  /** The district name exactly as the game and the map data spell it. */
  id: string;
  /** File-name slug for this district, unique across the registry. */
  slug: string;
  /** A short note on the area this profile describes. Never shown during play. */
  blurb: string;
  /** Shared palette for trims and painted woodwork. */
  palette: PaletteName;
  /** The dominant facade treatment. */
  facade: FacadePattern;
  /** The dominant roof covering. */
  roof: RoofStyle;
  /** How shopfronts along a high road are dressed. */
  shops: ShopfrontStyle;
  /** Share of homes that are flat-fronted town terraces, out of ten. */
  terrace: number;
  /** Share of houses with a bay window, from 0 to 1. */
  bays: number;
  /** How much greenery the streets carry, from 0.4 to 1.6. 1 is the base. */
  green: number;
  /** How much street furniture the streets carry, from 0.4 to 1.6. 1 is the base. */
  props: number;
  /** Wall mix in priority order. Weights are relative shares, not probabilities. */
  walls: readonly WallMix[];
  /** The district's own street finish. Districts without one keep the shared street look. */
  street?: StreetDetail;
}
