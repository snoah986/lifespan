/**
 * City × sector economy contract (docs/WORLD_SYSTEMS.md §8).
 *
 * The economy starts from historical conditions (content/economics/* series, sourced) and then changes through
 * modelled activity: businesses opening and failing, wars, sanctions, policy, crime. It is tracked per city and per
 * sector; the national macro cycle (src/world/cycles.ts) stays as the weather over all of it. The crime plan's
 * neighbourhood economy reads its city figures from here.
 *
 * Indices are basis points of the city's 1945 (or first-modelled-year) level: 10000 = that level.
 *
 * THIS FILE IS PURE: types and Zod only.
 */
import { z } from 'zod';

export const ECONOMY_SECTORS = [
  'manufacturing',
  'retail',
  'hospitality',
  'finance',
  'property',
  'construction',
  'transport',
  'media',
  'tech',
  'health',
  'public',
  'defence',
  'energy',
  'agriculture',
  'informal',
] as const;
export type EconomySector = (typeof ECONOMY_SECTORS)[number];

export const SectorStateSchema = z.object({
  /** Output index, bp of the base year. */
  outputBp: z.number().int().min(0),
  /** Jobs index, bp of the base year. */
  jobsBp: z.number().int().min(0),
  /** Typical wage index, bp of the base year (real terms come from the economics packs' price series). */
  wageBp: z.number().int().min(0),
  /** -100 (panic) … 100 (boom): drives hiring, openings and failures. */
  confidence: z.number().int().min(-100).max(100),
});
export type SectorState = z.infer<typeof SectorStateSchema>;

export const CityEconomySchema = z.object({
  city: z.string().min(1),
  year: z.number().int(),
  sectors: z.record(z.enum(ECONOMY_SECTORS), SectorStateSchema),
  /** Unemployment, basis points of the workforce. */
  unemploymentBp: z.number().int().min(0).max(10000),
  /** Every figure that came from a sourced series rather than the model says so, for the Chronicle and tests. */
  seededFrom: z.array(z.string()).default([]),
});
export type CityEconomy = z.infer<typeof CityEconomySchema>;

/** A modelled push on the economy, produced by an action (a war, a sanction, a factory closing, a boom). */
export const EconomyShockSchema = z.object({
  id: z.string(),
  /** The action that caused it. */
  actionId: z.string(),
  /** A city id, or "national" for the whole country the player lives in. */
  scope: z.string().min(1),
  sector: z.enum(ECONOMY_SECTORS),
  outputBp: z.number().int().default(0),
  jobsBp: z.number().int().default(0),
  wageBp: z.number().int().default(0),
  confidence: z.number().int().default(0),
  /** Spread over this many months, then gone (its effect on levels stays). */
  months: z.number().int().min(1).max(240),
  startDay: z.number().int(),
});
export type EconomyShock = z.infer<typeof EconomyShockSchema>;

/** Saved economy state (optional in older saves). */
export interface WorldEconomyState {
  cities: CityEconomy[];
  shocks: EconomyShock[];
}
