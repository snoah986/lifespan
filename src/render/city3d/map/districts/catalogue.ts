/**
 * The small shared catalogue that every district profile draws from. Kept here once, with the validator the profile
 * tests use, so the renderer and the tests agree on what a valid profile is.
 */
import type { DistrictProfile, FacadePattern, PaletteName, RoofStyle, ShopfrontStyle, WallShade, WallSurface } from './types';

/** Weathered wall colours by family. Muted on purpose: London brick, stock, stucco and render. */
export const WALL_SHADES: Record<WallShade, readonly string[]> = {
  red: ['#8d6454', '#95695a', '#7f5a4e', '#9d7462'],
  soot: ['#7d6459', '#8a6d5f', '#725a50', '#947868'],
  stock: ['#a8987a', '#9c8d70', '#b3a486', '#8f8168'],
  yellow: ['#b3a37c', '#a8966e', '#bfae86', '#9a8964'],
  stucco: ['#ded9cc', '#e6e2d8', '#d5cfc0', '#e9e4d6'],
  render: ['#cfc8b8', '#d9d3c5', '#c4bcab', '#ddd8ca'],
  dash: ['#c2b9a6', '#cfc7b6', '#b5ac99', '#c9bda4'],
  pale: ['#d7d2c8', '#c8c5bd', '#e0dbd0', '#bfbcb3'],
};

/** Roof colours by covering. Slate and clay dominate; flat roofs belong to modern blocks. */
export const ROOF_COLOURS: Record<RoofStyle, readonly string[]> = {
  slate: ['#444a50', '#4b4a4b', '#50565c', '#3f454b'],
  clay: ['#7a4b3a', '#8a5a45', '#6a4335', '#75483a'],
  mixed: ['#4b4a4b', '#6a4a3d', '#5a4d45', '#444a50'],
  flat: ['#55585c', '#4a4d52', '#5d6064', '#46494d'],
};

/** Trim and painted woodwork colours by palette. */
export const TRIMS: Record<PaletteName, readonly string[]> = {
  'suburban-warm': ['#d6cfbf', '#c9c0ad', '#e0d8c7'],
  'suburban-green': ['#d9d4c6', '#c6c4b4', '#e4dfd2'],
  'stock-ochre': ['#d4c9af', '#c4b89d', '#dfd5bf'],
  'stucco-cream': ['#e6e1d5', '#d8d2c4', '#eceae1'],
  'inner-brick': ['#d1c9b9', '#bfb7a6', '#ddd6c8'],
  'high-street': ['#d8d0bf', '#c7bfae', '#e2dccd'],
  industrial: ['#c9c7c0', '#b8b7b1', '#d6d4cd'],
  'riverside-pale': ['#dcdad3', '#cbcac4', '#e8e6e0'],
  'outer-green': ['#dedacb', '#cdc9b9', '#e8e4d7'],
};

/** How often a shopfront puts a blind or awning out over the pavement. */
export const SHOPFRONT_BLIND_SHARE: Record<ShopfrontStyle, number> = { awnings: 0.5, blinds: 0.28, plain: 0.1, mixed: 0.25 };

export const WALL_SURFACES: readonly WallSurface[] = ['brick', 'stock', 'render', 'concrete'];
export const WALL_SHADE_NAMES = Object.keys(WALL_SHADES) as WallShade[];
export const FACADE_PATTERNS: readonly FacadePattern[] = ['brick', 'stock', 'stucco', 'render', 'pebbledash', 'panel', 'mixed'];
export const ROOF_STYLES = Object.keys(ROOF_COLOURS) as RoofStyle[];
export const SHOPFRONT_STYLES = Object.keys(SHOPFRONT_BLIND_SHARE) as ShopfrontStyle[];
export const PALETTES = Object.keys(TRIMS) as PaletteName[];
export const BAY_FINISHES = ['wall', 'stucco'] as const;
const COLOUR = /^#[0-9a-f]{6}$/i;

/** What is wrong with a profile, as a list of plain sentences. Empty means valid. */
export function validateProfile(profile: DistrictProfile): string[] {
  const wrong: string[] = [];
  if (!profile.id.trim()) wrong.push('id is empty');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(profile.slug)) wrong.push(`slug "${profile.slug}" is not a lower-case slug`);
  if (!profile.blurb.trim()) wrong.push('blurb is empty');
  if (!PALETTES.includes(profile.palette)) wrong.push(`unknown palette "${profile.palette}"`);
  if (!FACADE_PATTERNS.includes(profile.facade)) wrong.push(`unknown facade "${profile.facade}"`);
  if (!ROOF_STYLES.includes(profile.roof)) wrong.push(`unknown roof "${profile.roof}"`);
  if (!SHOPFRONT_STYLES.includes(profile.shops)) wrong.push(`unknown shops "${profile.shops}"`);
  if (!Number.isFinite(profile.terrace) || profile.terrace < 0 || profile.terrace > 10) wrong.push('terrace must be 0 to 10');
  if (!Number.isFinite(profile.bays) || profile.bays < 0 || profile.bays > 1) wrong.push('bays must be 0 to 1');
  if (!Number.isFinite(profile.green) || profile.green < 0.4 || profile.green > 1.6) wrong.push('green must be 0.4 to 1.6');
  if (!Number.isFinite(profile.props) || profile.props < 0.4 || profile.props > 1.6) wrong.push('props must be 0.4 to 1.6');
  if (!profile.walls.length || profile.walls.length > 5) wrong.push('walls must list one to five kinds');
  let total = 0;
  for (const wall of profile.walls) {
    if (!WALL_SURFACES.includes(wall.surface)) wrong.push(`unknown wall surface "${wall.surface}"`);
    if (!WALL_SHADE_NAMES.includes(wall.shade)) wrong.push(`unknown wall shade "${wall.shade}"`);
    if (!Number.isFinite(wall.weight) || wall.weight <= 0) wrong.push(`wall weight for ${wall.shade} must be positive`);
    total += wall.weight;
  }
  if (profile.walls.length && total <= 0) wrong.push('wall weights add up to nothing');
  const street = profile.street;
  if (street !== undefined) {
    if (typeof street !== 'object' || street === null) wrong.push('street must be data');
    else {
      for (const key of ['paving', 'kerb'] as const) { const v = street[key]; if (v !== undefined && (typeof v !== 'string' || !COLOUR.test(v))) wrong.push(`street ${key} must be a #rrggbb colour`); }
      if (street.hedges !== undefined && (!Number.isFinite(street.hedges) || street.hedges < 0 || street.hedges > 1)) wrong.push('street hedges must be 0 to 1');
      if (street.verge !== undefined && (!Number.isFinite(street.verge) || street.verge < 0 || street.verge > 2)) wrong.push('street verge must be 0 to 2 metres');
      if (street.trees !== undefined && (!Number.isFinite(street.trees) || street.trees < 0.5 || street.trees > 2)) wrong.push('street trees must be 0.5 to 2');
      if (street.bay !== undefined && !BAY_FINISHES.includes(street.bay)) wrong.push(`unknown street bay "${street.bay}"`);
      for (const [key, value] of Object.entries(street)) if (typeof value === 'function') wrong.push(`street.${key} is a function, not data`);
    }
  }
  for (const [key, value] of Object.entries(profile)) {
    if (typeof value === 'function') wrong.push(`${key} is a function, not data`);
  }
  return wrong;
}
