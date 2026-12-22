/**
 * Street planning: which locations are on the street, in what order, how big and what procedural
 * detail each has.
 *
 * Plans are in SLOT UNITS, not pixels, so a resize never consumes RNG or reshuffles the street:
 * `placeStreetPlan` maps a plan onto the current layout. The only randomness is the injected
 * seeded stream (AGENTS.md invariant 2).
 */
import type { StreetLocation, StreetLocationKind, StreetViewProps } from '../../contracts/render';
import type { RandomStream } from '../../engine/rng';
import type { SceneLayout } from './layout';
import { byCity } from '../../world/countries';

export type BuildingStyle = 'terrace' | 'shop' | 'school' | 'park' | 'busStop';

export interface NeighbourCue {
  readonly curtains: 'open' | 'closed';
  readonly waving: boolean;
}

export interface BuildingPlan {
  readonly location: StreetLocation;
  readonly style: BuildingStyle;
  /** Left edge, in slot units. */
  readonly slotX: number;
  /** Width, in slot units. */
  readonly slotWidth: number;
  /** Height as a fraction of `SceneLayout.maxBuildingHeight`. */
  readonly heightFactor: number;
  readonly floors: number;
  readonly seed: number;
  readonly doorVariant: number;
  readonly wallVariant: number;
  readonly awningVariant: number;
  /** 0 … 1 */
  readonly condition: number;
  readonly neighbour: NeighbourCue | null;
  readonly hasChimney: boolean;
  readonly hasAerial: boolean;
  readonly hasDish: boolean;
  readonly hasSolar: boolean;
  readonly treeCount: number;
  /** New York brownstone stoop at the front door. */
  readonly hasStoop: boolean;
  /** Berlin Altbau balcony on the upper floor. */
  readonly hasBalcony: boolean;
  /** New York iron fire escape down the facade. */
  readonly hasFireEscape: boolean;
  /** Late-era shop neon above the fascia. */
  readonly hasNeon: boolean;
}

export interface StreetPlan {
  readonly buildings: readonly BuildingPlan[];
  /** Location ids in street order — the focus cycle. */
  readonly focusOrder: readonly string[];
  /** Total width of the built street, in slot units. */
  readonly slotSpan: number;
  readonly skylineSeed: number;
}

export interface PlacedBuilding extends BuildingPlan {
  readonly x: number;
  readonly width: number;
  readonly height: number;
}

export interface PlacedStreet {
  readonly buildings: readonly PlacedBuilding[];
  readonly worldWidth: number;
  readonly focusOrder: readonly string[];
}

/** Default London street: the seven M1 locations. */
export const DEFAULT_LOCATIONS: readonly StreetLocation[] = [
  { id: 'park', kind: 'park', name: 'The rec', position: 0.06 },
  { id: 'shop', kind: 'shop', name: 'Adeyemi & Sons', position: 0.24 },
  { id: 'home', kind: 'home', name: 'No. 14', position: 0.42 },
  { id: 'neighbour_a', kind: 'neighbour', name: 'No. 12', position: 0.55 },
  { id: 'neighbour_b', kind: 'neighbour', name: 'No. 16', position: 0.68 },
  { id: 'bus_stop', kind: 'bus_stop', name: 'Bus stop', position: 0.8 },
  { id: 'school', kind: 'school', name: 'St Clement’s', position: 0.93 },
];

/** Relative street frontage per location kind, in slot units. */
export function widthUnitsFor(kind: StreetLocationKind): number {
  switch (kind) {
    case 'home':
    case 'neighbour':
      return 1;
    case 'shop':
      return 1.16;
    case 'school':
      return 1.95;
    case 'park':
      return 2.1;
    case 'bus_stop':
      return 0.5;
  }
}

export function styleFor(kind: StreetLocationKind): BuildingStyle {
  switch (kind) {
    case 'home':
    case 'neighbour':
      return 'terrace';
    case 'shop':
      return 'shop';
    case 'school':
      return 'school';
    case 'park':
      return 'park';
    case 'bus_stop':
      return 'busStop';
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function heightFactorFor(style: BuildingStyle, rng: RandomStream, city: StreetViewProps['neighbourhood']['city']): number {
  switch (style) {
    case 'terrace': {
      const base = 0.55 + rng.next() * 0.12;
      return base + byCity(city, { london: 0, new_york: 0.05, berlin: 0.03 });
    }
    case 'shop':
      return byCity(city, { london: 0.62, new_york: 0.68, berlin: 0.62 });
    case 'school':
      return 1.06;
    case 'park':
      return 0.3;
    case 'busStop':
      return 0.32;
  }
}

function floorsFor(style: BuildingStyle, rng: RandomStream, city: StreetViewProps['neighbourhood']['city']): number {
  if (style === 'terrace') {
    const spread = byCity(city, { london: 1, new_york: 0, berlin: 2 });
    return byCity(city, { london: 2, new_york: 3, berlin: 2 }) + (spread ? rng.int(0, spread) : 0);
  }
  if (style === 'shop') return 3;
  if (style === 'school') return 3;
  return 1;
}

function neighbourCueFor(props: StreetViewProps, locationId: string): NeighbourCue | null {
  const cue = props.neighbours.find((n) => n.locationId === locationId);
  if (!cue) return null;
  return { curtains: cue.curtains, waving: cue.waving };
}

/**
 * Build the street plan. Deterministic for a given props snapshot + RNG state; consumes the stream
 * once per plan (the renderer builds a plan only when the locations themselves change).
 */
export function createStreetPlan(props: StreetViewProps, rng: RandomStream): StreetPlan {
  const source = props.locations.length > 0 ? props.locations : DEFAULT_LOCATIONS;
  const ordered = [...source].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const city = props.neighbourhood.city ?? 'london';
  const lateEra = ['1980s', '1990s', '2000s', '2010s', '2020s', 'future'].includes(props.era);

  const gutter = 0.02 + rng.next() * 0.04;
  let cursor = 0.12;
  const buildings: BuildingPlan[] = [];

  for (const location of ordered) {
    const style = styleFor(location.kind);
    const slotWidth = widthUnitsFor(location.kind);
    const isHome = location.kind === 'home';
    const condition = isHome
      ? clamp01(props.home.condition)
      : clamp01(1 - props.neighbourhood.decay * 0.75 + (rng.next() - 0.5) * 0.12);
    const heightFactor = heightFactorFor(style, rng, city);
    const floors = floorsFor(style, rng, city);

    buildings.push({
      location,
      style,
      slotX: cursor,
      slotWidth,
      heightFactor,
      floors,
      seed: rng.int(0, 1_000_000_000),
      doorVariant: rng.int(0, 2),
      wallVariant: rng.int(0, 1),
      awningVariant: rng.int(0, 2),
      condition,
      neighbour: neighbourCueFor(props, location.id),
      hasChimney: (style === 'terrace' || style === 'shop') && rng.chance(0.8),
      hasAerial: rng.chance(0.5),
      hasDish: rng.chance(0.28),
      hasSolar: rng.chance(0.2),
      treeCount: style === 'park' ? 3 + rng.int(0, 1) : rng.chance(0.28) ? 1 : 0,
      hasStoop: style === 'terrace' && byCity(city, { london: false, new_york: true, berlin: false }),
      hasBalcony: style === 'terrace' && city === 'berlin',
      hasFireEscape: style === 'terrace' && byCity(city, { london: false, new_york: true, berlin: false }) && rng.chance(0.65),
      hasNeon: style === 'shop' && lateEra,
    });

    cursor += slotWidth + gutter;
  }

  return {
    buildings,
    focusOrder: buildings.map((b) => b.location.id),
    slotSpan: Math.max(0, cursor - gutter),
    skylineSeed: rng.int(0, 0x7ffd_ffff),
  };
}

/** Map a plan onto pixels for one layout. Pure: no RNG, so resizing never reshuffles the street. */
export function placeStreetPlan(plan: StreetPlan, layout: SceneLayout): PlacedStreet {
  const slot = layout.slotWidth;
  const buildings = plan.buildings.map<PlacedBuilding>((building) => ({
    ...building,
    x: building.slotX * slot,
    width: building.slotWidth * slot,
    height: Math.max(8, layout.maxBuildingHeight * building.heightFactor),
  }));

  return {
    buildings,
    worldWidth: Math.max(layout.width, (plan.slotSpan + 0.25) * slot),
    focusOrder: plan.focusOrder,
  };
}

export function findBuilding(street: PlacedStreet, locationId: string): PlacedBuilding | null {
  for (const building of street.buildings) {
    if (building.location.id === locationId) return building;
  }
  return null;
}
