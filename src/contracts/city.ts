/**
 * Places, journeys and scenes (docs/LIVING_CITY.md). The simulation decides everything here; a playable scene is handed a
 * `SceneBrief`, and hands back a `SceneResult` and nothing else. A scene never changes money, health, evidence or people.
 *
 * THIS FILE IS PURE: types and Zod only. No engine state, DOM, React or Electron.
 */
import { z } from 'zod';
import type { City } from '../world/historyTypes';

/** What a door on the street can be. A place keeps its id for as long as the save lasts, whatever trades there. */
export const PLACE_KINDS = [
  'home', 'work', 'school', 'shop', 'cafe', 'pub', 'park', 'library', 'youth_club', 'allotment', 'pitch', 'hospital', 'police', 'station', 'garage',
] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export const TRAVEL_MODES = ['walk', 'bicycle', 'bus', 'train', 'moped', 'car'] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** Metres east (x) and south (z) from the middle of the district. */
export interface Spot { x: number; z: number }

export interface CityPlace {
  /** `city:district:kind`, and never anything else. */
  id: string;
  kind: PlaceKind;
  name: string;
  district: string;
  /** The front door, on the pavement. */
  door: Spot;
  /** Set when it is shut for good or not built yet: the reason, in words. */
  shut?: string;
}

/** A building beside a road. `seed` keeps its look the same for ever; the year decides the shopfront. */
export interface Building { x: number; z: number; w: number; d: number; h: number; seed: number; placeId?: string }

export interface Road { x: number; z: number; length: number; along: 'x' | 'z'; name: string }

/** One district, small enough to walk. The same district is the same plan in 1955 and in 2055. */
export interface DistrictPlan {
  city: City;
  district: string;
  /** Half the width of the playable square, in metres. */
  half: number;
  roadWidth: number;
  roads: Road[];
  buildings: Building[];
  /** Green squares: a park, the pitch, the allotments. */
  greens: { x: number; z: number; w: number; d: number; kind: 'park' | 'pitch' | 'allotment' }[];
  trees: Spot[];
  places: CityPlace[];
}

/** Somebody who is really on this street today, by their id in the save. */
export interface SceneNeighbour { npcId: string; name: string; at: Spot; age: number; longHair: boolean; line: string }

/** What a scene is told. Nothing hidden is ever in here. */
export interface SceneBrief {
  id: string;
  kind: 'stroll' | 'journey' | 'dash';
  plan: DistrictPlan;
  year: number;
  weather: 'clear' | 'overcast' | 'rain' | 'snow';
  season: 'winter' | 'spring' | 'summer' | 'autumn';
  /** 0 spotless … 1 run down. What people have done for the place shows here. */
  wear: number;
  /** Places that have shut for good, by id, and what is there now. */
  shut: Record<string, string>;
  /** 0–24. */
  hour: number;
  mode: TravelMode;
  /** Driving somebody else's: the working vehicle this shift belongs to. */
  vehicle?: 'police' | 'ambulance' | 'fire';
  /** 0 quiet … 1 jammed. */
  traffic: number;
  /** 0 empty … 1 packed. */
  crowds: number;
  from: Spot;
  /** Absent on a stroll: go where you like. */
  to?: { spot: Spot; name: string };
  /** Seconds of play that count as on time; absent when there is no hurry. */
  seconds?: number;
  neighbours: SceneNeighbour[];
  /** The one being played, as anybody in the street would see them. */
  me: { age: number; longHair: boolean };
  /** Dents on the car being driven. */
  marks: number;
  /** On foot, but with a car of your own at the kerb to get into. `locked` says why you may not drive it. */
  car?: { marks: number; locked?: string };
  /** Which car, moped or motorbike it is, wherever one is driven: a model in src/data/cars.ts, and its colour. */
  ride?: { model: string; paint?: string };
}

export const SceneResultSchema = z.object({
  sceneId: z.string().min(1),
  /** Reached the place it was heading for. */
  arrived: z.boolean(),
  /** Seconds taken, as played. */
  seconds: z.number().min(0).max(3600),
  /** Knocks taken by the vehicle. */
  bumps: z.number().int().min(0).max(99),
  /** The driver chose to be simulated instead. */
  skipped: z.boolean().default(false),
}).strict();
export type SceneResult = z.infer<typeof SceneResultSchema>;
