/**
 * Street view / render view-model contract (DESIGN.md §7.2, §13, §17 — Milestone 1).
 *
 * The simulation hands the renderer a `StreetViewProps` snapshot of the street it wants drawn, and
 * the renderer reports focus, hover and selection back through callbacks. The renderer never reads
 * the world, the database or hidden traits: only what is in this file.
 *
 * THIS FILE IS PURE: no DOM, PixiJS, React or Electron types, so the engine can import it
 * headlessly. The render host type is a generic parameter that the render layer fills in
 * (e.g. HTMLElement). Input is normalised by the UI shell (DECISIONS.md #50): keyboard, mouse and
 * gamepad all arrive here as actions and pointer events.
 */
import type { seasonOf } from '../engine/calendar';
import type { RandomStream } from '../engine/rng';
import type { City } from '../world/historyTypes';

// ---------------------------------------------------------------------------------------------------------------------
// Time, era and weather

/** The calendar's own season union — one source of truth (`seasonOf` in engine/calendar). */
export type Season = ReturnType<typeof seasonOf>;

export const WEATHER_STATES = ['clear', 'overcast', 'rain', 'snow'] as const;
export type Weather = (typeof WEATHER_STATES)[number];

/** Decades the street view has art for, plus the simulated future (1945+). */
export const ERA_IDS = [
  '1940s',
  '1950s',
  '1960s',
  '1970s',
  '1980s',
  '1990s',
  '2000s',
  '2010s',
  '2020s',
  'future',
] as const;
export type Era = (typeof ERA_IDS)[number];

/** Era bucket for an in-world year: 1945 → "1940s", 1977 → "1970s", 2030+ → "future". */
export function eraFromYear(year: number): Era {
  if (!Number.isFinite(year)) return '2020s';
  if (year >= 2030) return 'future';
  const clamped = Math.max(1940, Math.min(2029, Math.floor(year)));
  const index = Math.floor((clamped - 1940) / 10);
  return ERA_IDS[index] ?? '2020s';
}

// ---------------------------------------------------------------------------------------------------------------------
// The street view-model

export const STREET_LOCATION_KINDS = [
  'home',
  'neighbour',
  'shop',
  'school',
  'bus_stop',
  'park',
] as const;
export type StreetLocationKind = (typeof STREET_LOCATION_KINDS)[number];

export interface StreetLocation {
  /** Stable id, e.g. "home", "shop", "neighbour_a" (lower_snake_case). */
  readonly id: string;
  readonly kind: StreetLocationKind;
  /** Display name in the house voice, e.g. "No. 14", "Adeyemi & Sons". */
  readonly name: string;
  /** 0 … 1 along the street. Ordering only — the renderer owns the geometry. */
  readonly position: number;
}

/** Relationship cues the simulation knows about a neighbouring house. */
export interface StreetNeighbourView {
  readonly locationId: string;
  /** Curtains drawn or open. */
  readonly curtains: 'open' | 'closed';
  /** Whether they wave as the character passes. */
  readonly waving: boolean;
}

export interface StreetHomeView {
  readonly locationId: string;
  /** 0 (derelict) … 1 (immaculate). Drives paint, garden, windows, door and gate. */
  readonly condition: number;
}

export interface StreetNeighbourhoodView {
  /** Real neighbourhood name, e.g. "Shepherd's Bush". */
  readonly name: string;
  /** 0 … 1 */
  readonly wealth: number;
  /** 0 … 1 — decay is visible on the street (grime, boarding, litter, patched road). */
  readonly decay: number;
  readonly city: City;
}

export interface StreetViewProps {
  readonly era: Era;
  readonly season: Season;
  readonly weather: Weather;
  /** In-world year, for era-accurate detail and signage. */
  readonly year: number;
  readonly neighbourhood: StreetNeighbourhoodView;
  readonly home: StreetHomeView;
  readonly neighbours: readonly StreetNeighbourView[];
  /** The street's locations, in any order; `position` decides left-to-right order. */
  readonly locations: readonly StreetLocation[];
  /** Location the character is currently at, if any. */
  readonly focusId?: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Input (normalised by the UI shell)

export const STREET_VIEW_ACTIONS = [
  'focus_next',
  'focus_prev',
  'select',
  'pan_left',
  'pan_right',
] as const;
export type StreetViewAction = (typeof STREET_VIEW_ACTIONS)[number];

/** Pointer input in CSS pixels relative to the mount host. */
export interface StreetViewPointer {
  readonly x: number;
  readonly y: number;
  readonly kind: 'move' | 'down' | 'up';
}

// ---------------------------------------------------------------------------------------------------------------------
// Callbacks and handle

export interface StreetViewCallbacks {
  /** Seeded stream for this view — never use Math.random() (AGENTS.md invariant 2). */
  readonly rng: RandomStream;
  readonly onSelectLocation?: (location: StreetLocation) => void;
  readonly onFocusChange?: (location: StreetLocation | null) => void;
  readonly onHoverLocation?: (location: StreetLocation | null) => void;
}

export interface StreetViewHandle {
  /** Feed a normalised action (pressed = true on down, false on up). */
  handleAction(action: StreetViewAction, pressed: boolean): void;
  handlePointer(pointer: StreetViewPointer): void;
  /** New simulation state: era, season, weather, condition, cues, locations. */
  update(props: StreetViewProps): void;
  /** The host resized (CSS pixels). Must lay out for 1920×1080 → 3840×2160 and 16:10. */
  resize(width: number, height: number): void;
  /** Free every Pixi resource, ticker and observer. The host calls this when navigating away. */
  destroy(): void;
}

export interface StreetViewRenderer<THost = unknown> {
  /** Module id = folder name, e.g. "streetView". */
  readonly id: string;
  /** Start rendering inside `host`. */
  mount(host: THost, props: StreetViewProps, callbacks: StreetViewCallbacks): StreetViewHandle;
}

export const STREET_VIEW_ID = 'street_view';
