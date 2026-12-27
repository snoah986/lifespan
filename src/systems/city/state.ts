/** What the streets remember about this life and this universe. One optional field on GameState (`citylife`). Pure. */
import type { Day } from '../../engine/calendar';
import type { GameState } from '../../engine/state';
import type { Sim } from '../../engine/sim';
import { createRng, type RandomStream } from '../../engine/rng';
import type { PlaceKind, TravelMode } from '../../contracts/city';

/** Somewhere this player goes. */
export interface Haunt {
  placeId: string;
  kind: PlaceKind;
  name: string;
  visits: number;
  since: Day;
  last: Day;
  /** People met there: ordinary NPCs, who stay when the place goes. */
  people: string[];
  /** Goes every month without being asked. */
  habit?: boolean;
}

export type CauseKind = 'save_place' | 'watch' | 'youth_team' | 'paper';
export interface Cause {
  id: string;
  kind: CauseKind;
  district: string;
  since: Day;
  /** 0–100: how far along it is. */
  strength: number;
  /** What is being saved. */
  placeId?: string;
  deadline?: Day;
  wins?: number;
  ended?: { day: Day; how: string };
  playerId: string;
}

export interface CityLife {
  haunts: Haunt[];
  causes: Cause[];
  /** Places gone for good, whoever is playing. */
  shut: Record<string, { day: Day; now: string }>;
  /** What people here owe to those who bothered. Key `city:district`. Never falls below nothing. */
  good: Record<string, number>;
  /** Lateness in the job it belongs to. */
  late?: { job: string; count: number; clean: number; warned?: boolean; suspended?: boolean };
  /** How the player gets to work, when they have said. */
  way?: TravelMode;
  /** The month the journey was played, and how it went. */
  played?: { month: number; onTime: boolean };
  lastHelp?: Day;
  /** Where the real London street left you and your car. Added after the old save fields so old lives still load. */
  realStreet?: { district: string; x: number; z: number; angle: number; inCar: boolean; speed: number; sideSpeed: number; yaw: number; fuel: number; marks: number; vehicleX: number; vehicleZ: number; vehicleAngle: number; vehicleDistrict?: string; waypointDistrict?: string; waypointBarrier?: string };
  nextId: number;
  months: number;
}

export const fresh = (): CityLife => ({ haunts: [], causes: [], shut: {}, good: {}, nextId: 1, months: 0 });
export const cityView = (s: GameState): CityLife => s.citylife ?? fresh();
export const cityOf = (sim: Sim): CityLife => (sim.state.citylife ??= fresh());
/** Its own dice, so a walk to the shop never changes who falls in love. */
export const dice = (sim: Sim, key: string): RandomStream => createRng(`${sim.state.seed}:city:${key}:${sim.state.day}:${sim.state.citylife?.months ?? 0}`, 'world');
