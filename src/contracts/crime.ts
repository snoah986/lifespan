/**
 * Crime contract (docs/CRIME_REDESIGN.md §4–§9): area economy, turf cells, crews, era crime profiles, music scenes
 * and local justice extensions.
 *
 * Content (sourced, real geography, fictional crews):
 *   `crime_areas`   — yearly area state per district, anchored to history until the divergence year.
 *   `turf_cells`    — the geography below districts: London outward postcodes, NYC blocks by precinct, Berlin Kieze.
 *   `crime_eras`    — per city and era: crime types, products, crew styles and rank ladders.
 *   `music_scenes`  — per city and era: genre, platforms, gatekeepers, the scene ladder, policing of shows.
 *   `justice_extensions` — youth courts, joint enterprise, knife minimum terms, stop and search eras, RICO, raise the
 *                    age, Jugendstrafrecht… era-bounded rules per country.
 * Runtime: `CrimeWorldState` (areas, cells, crews) and the belonging inputs. Race is never an input (invariant 7).
 *
 * Pure: types and Zod only.
 */
import { z } from 'zod';
import { CitySchema, CountrySchema, type City } from '../world/historyTypes';
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import { BpSchema, PackIdSchema, SignedBpSchema, sourcedFields, yearRange } from './packCommon';

// ---------------------------------------------------------------------------------------------------------------------
// Area economy

export const AreaFiguresSchema = z.strictObject({
  deprivationBp: BpSchema,
  /** Rent against the city average: 0 = average. */
  rentBp: SignedBpSchema,
  youthServicesBp: BpSchema,
  policingBp: BpSchema,
  estateShareBp: BpSchema,
  gentrificationBp: BpSchema,
  violenceBp: BpSchema,
  drugMarket: z.strictObject({ product: PackIdSchema, demandBp: BpSchema }),
});
export type AreaFigures = z.infer<typeof AreaFiguresSchema>;

export const CrimeAreasPackSchema = z.strictObject({
  kind: z.literal('crime_areas'),
  id: PackIdSchema,
  city: CitySchema,
  areas: z.array(z.strictObject({
    /** District name as the map shows it. */
    district: z.string().min(2),
    ...yearRange,
    figures: AreaFiguresSchema,
    note: z.string().optional(),
    ...sourcedFields,
  })).min(1),
});
export type CrimeAreasPack = z.infer<typeof CrimeAreasPackSchema>;

export interface AreaState extends AreaFigures {
  city: City;
  district: string;
  year: number;
  /** True once the area is simulated rather than read from history (after divergence). */
  simulated: boolean;
}

// ---------------------------------------------------------------------------------------------------------------------
// Turf cells

export const TurfCellsPackSchema = z.strictObject({
  kind: z.literal('turf_cells'),
  id: PackIdSchema,
  city: CitySchema,
  cells: z.array(z.strictObject({
    id: PackIdSchema,
    /** "N22", "Precinct 75 · East New York blocks", "Wrangelkiez". */
    label: z.string().min(2),
    district: z.string().min(2),
    neighbours: z.array(PackIdSchema).default([]),
    ...sourcedFields,
  })).min(1),
});
export type TurfCellsPack = z.infer<typeof TurfCellsPackSchema>;

export interface TurfCellState {
  cellId: string;
  ownerCrewId?: string;
  contested: boolean;
  /** Police and rival attention, 0–100. */
  heat: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Crime eras and crews

export const CREW_STYLES = ['firm', 'gang', 'crew', 'clan', 'family', 'network'] as const;
export const CRIME_TYPES = ['drugs', 'organised', 'fraud', 'property', 'violence', 'exploitation'] as const;

export const RankLadderSchema = z.strictObject({
  id: PackIdSchema,
  style: z.enum(CREW_STYLES),
  /** Lowest first, e.g. younger → older → running a line → link. */
  ranks: z.array(z.string().min(2)).min(3),
});

export const CrimeErasPackSchema = z.strictObject({
  kind: z.literal('crime_eras'),
  id: PackIdSchema,
  city: CitySchema,
  eras: z.array(z.strictObject({
    id: PackIdSchema,
    ...yearRange,
    crimeTypes: z.partialRecord(z.enum(CRIME_TYPES), BpSchema),
    products: z.array(PackIdSchema).default([]),
    styles: z.array(z.enum(CREW_STYLES)).min(1),
    ladders: z.array(RankLadderSchema).min(1),
    /** Grammar rule that writes fictional crew names for this era (never real groups). */
    crewNameRule: PackIdSchema,
    knifeCarryBp: BpSchema.default(0),
    note: z.string().optional(),
    ...sourcedFields,
  })).min(1),
});
export type CrimeErasPack = z.infer<typeof CrimeErasPackSchema>;

export interface CrewMember {
  npcId: string;
  rank: number;
  joinedDay: Day;
  status: 'active' | 'jailed' | 'left' | 'dead';
}

export interface CrewBeef {
  crewId: string;
  sinceDay: Day;
  heat: number;
  /** What started and fed it (incidents from contracts/incidents.ts). */
  incidentIds: string[];
}

export interface Crew {
  id: string;
  /** Fictional name from the era's crew-name rule. */
  name: string;
  city: City;
  style: (typeof CREW_STYLES)[number];
  ladderId: string;
  homeCellIds: string[];
  members: CrewMember[];
  alliances: string[];
  beefs: CrewBeef[];
  reputation: number;
  money: Money;
  formedDay: Day;
  foldedDay?: Day;
}

export interface CrimeWorldState {
  areas: AreaState[];
  cells: TurfCellState[];
  crews: Crew[];
  /** The player's first serious act: their own streets and crew diverge from history from here (owner decision). */
  divergedDay?: Day;
}

/**
 * Inputs to a belonging score for one crew. Ties come from place, family, friends, school and shared time.
 * There is deliberately no race, ethnicity or religion field (AGENTS.md invariant 7).
 */
export interface BelongingInputs {
  grewUpInCell: boolean;
  grewUpNextDoor: boolean;
  yearsLivedNearby: number;
  sameSchool: boolean;
  familyInCrew: number;
  friendsInCrew: number;
  vouchedBy?: string;
  testsPassed: number;
  prisonTimeTogether: boolean;
}

// ---------------------------------------------------------------------------------------------------------------------
// Music scenes (built on the fame path's music lane)

export const MusicScenesPackSchema = z.strictObject({
  kind: z.literal('music_scenes'),
  id: PackIdSchema,
  city: CitySchema,
  scenes: z.array(z.strictObject({
    id: PackIdSchema,
    /** "grime", "uk_drill", "ny_hip_hop", "ny_drill", "deutschrap"… */
    genre: PackIdSchema,
    ...yearRange,
    platforms: z.array(z.string().min(2)).min(1),
    gatekeepers: z.array(z.string().min(2)).default([]),
    /** Lowest first: bedroom recordings → freestyle series → viral track → independent deal → major deal / touring. */
    ladder: z.array(z.string().min(2)).min(3),
    /** e.g. UK Form 696 era, lyrics used as evidence. */
    policing: z.array(z.string().min(3)).default([]),
    ...sourcedFields,
  })).min(1),
});
export type MusicScenesPack = z.infer<typeof MusicScenesPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Local justice extensions

export const JUSTICE_RULE_KINDS = [
  'youth_court', 'youth_disposal', 'appropriate_adult', 'joint_enterprise', 'knife_minimum_term', 'stop_and_search',
  'violence_reduction_order', 'modern_slavery', 'record_spent', 'plea_bargaining', 'drug_sentencing', 'rico',
  'raise_the_age', 'three_strikes', 'asset_confiscation', 'clan_policing', 'other',
] as const;

export const JusticeExtensionsPackSchema = z.strictObject({
  kind: z.literal('justice_extensions'),
  id: PackIdSchema,
  country: CountrySchema,
  rules: z.array(z.strictObject({
    id: PackIdSchema,
    kind: z.enum(JUSTICE_RULE_KINDS),
    label: z.string().min(3),
    ...yearRange,
    under18: z.boolean().default(false),
    /** Optional numbers the engine reads; omit what does not apply. */
    minimumTermMonths: z.int().min(0).max(600).optional(),
    maximumTermMonths: z.int().min(0).max(1200).optional(),
    searchRateBp: BpSchema.optional(),
    convictionChangeBp: SignedBpSchema.optional(),
    spentAfterMonths: z.int().min(0).max(1200).optional(),
    note: z.string().min(3),
    ...sourcedFields,
  })).min(1),
});
export type JusticeExtensionsPack = z.infer<typeof JusticeExtensionsPackSchema>;

