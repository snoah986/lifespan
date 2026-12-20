/**
 * World history pack contracts (docs/WORLD_SYSTEMS.md §3–§8): sourced data the Law, Military, Spy, War, Politics and
 * economy systems read instead of hard-coded tables.
 *
 *   `war_anchors`      — real wars 1945→2026: sides, goals, regions, endings. The War game anchors history to these
 *                        and lets the player prevent or change them ("real until you diverge").
 *   `military_ranks`   — rank ladders and service rules per country, branch and era (conscription, entry ages).
 *   `court_ladders`    — court levels, judge titles and lawyer titles per country and era.
 *   `election_rules`   — franchise age, election timing, voting system, spending rules per country and era.
 *   `sanctions_regimes`— who sanctioned whom, what kind, when; the triggers the War and Spy games use.
 *   `spy_settings`     — mission settings by era and country: tension trigger, lawful and unlawful methods.
 *   `sector_seeds`     — starting figures for the city × sector economy (contracts/economy.ts), by city and era.
 *
 * Every historical fact carries sources and a confidence level (AGENTS.md §5). Real countries, institutions and wars
 * are allowed; operations, units, parties and companies are fictional (WORLD_SYSTEMS.md §10).
 *
 * Pure: Zod only.
 */
import { z } from 'zod';
import { CitySchema, CountrySchema } from '../world/historyTypes';
import { ECONOMY_SECTORS } from './economy';
import { BpSchema, PackIdSchema, YearSchema, sourcedFields, yearRange } from './packCommon';

/** A country anywhere in the world for wars, sanctions and spy settings: ISO 3166-1 alpha-3 ("GBR", "ARG", "SUN" for the USSR). */
export const WorldCountrySchema = z.string().regex(/^[A-Z]{3}$/, 'use a three-letter country code, e.g. GBR, ARG, SUN');

// ---------------------------------------------------------------------------------------------------------------------
// War anchors

export const WAR_ENDINGS = ['peace_treaty', 'ceasefire', 'armistice', 'withdrawal', 'victory', 'defeat', 'stalemate', 'ongoing'] as const;

export const WarAnchorsPackSchema = z.strictObject({
  kind: z.literal('war_anchors'),
  id: PackIdSchema,
  wars: z.array(z.strictObject({
    id: PackIdSchema,
    name: z.string().min(3),
    ...yearRange,
    /** Exact start and end dates where known (YYYY or YYYY-MM-DD). */
    startDate: z.string().regex(/^\d{4}(-\d{2}-\d{2})?$/).optional(),
    endDate: z.string().regex(/^\d{4}(-\d{2}-\d{2})?$/).optional(),
    sides: z.array(z.strictObject({
      id: PackIdSchema,
      label: z.string().min(2),
      countries: z.array(WorldCountrySchema).min(1),
      /** Plain goals, one line each. */
      goals: z.array(z.string().min(3)).min(1),
    })).min(2),
    /** Theatre regions for the campaign map, plain names. */
    regions: z.array(z.string().min(2)).min(1),
    ending: z.enum(WAR_ENDINGS),
    endingNote: z.string().min(3),
    /** Which of the game's countries took part, and on which side id. */
    involves: z.partialRecord(CountrySchema, PackIdSchema).default({}),
    /** How firmly history holds before the player can change it: 0 fixed … 10000 easily prevented. */
    divergenceBp: BpSchema.default(3000),
    ...sourcedFields,
  })).min(1),
});
export type WarAnchorsPack = z.infer<typeof WarAnchorsPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Military ranks and service rules

export const MILITARY_BRANCHES = ['army', 'navy', 'air_force', 'intel', 'marines'] as const;

export const MilitaryRanksPackSchema = z.strictObject({
  kind: z.literal('military_ranks'),
  id: PackIdSchema,
  country: CountrySchema,
  ladders: z.array(z.strictObject({
    id: PackIdSchema,
    branch: z.enum(MILITARY_BRANCHES),
    ...yearRange,
    /** Lowest first. `tier` groups ranks for the game's five-step ladder (0 enlisted … 4 top command). */
    ranks: z.array(z.strictObject({ title: z.string().min(2), tier: z.int().min(0).max(4), officer: z.boolean() })).min(3),
    ...sourcedFields,
  })).min(1),
  serviceRules: z.array(z.strictObject({
    id: PackIdSchema,
    kind: z.enum(['conscription', 'national_service', 'draft', 'volunteer', 'integration', 'reserve', 'other']),
    ...yearRange,
    minAge: z.int().min(14).max(30),
    maxAge: z.int().min(16).max(65).optional(),
    /** Length of compulsory service in months, if any. */
    months: z.int().min(0).max(60).optional(),
    note: z.string().min(3),
    ...sourcedFields,
  })).default([]),
});
export type MilitaryRanksPack = z.infer<typeof MilitaryRanksPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Courts

export const CourtLaddersPackSchema = z.strictObject({
  kind: z.literal('court_ladders'),
  id: PackIdSchema,
  country: CountrySchema,
  courts: z.array(z.strictObject({
    id: PackIdSchema,
    /** Maps onto contracts/incidents.ts COURT_LEVELS. */
    level: z.enum(['magistrates', 'crown', 'high', 'appeal', 'supreme', 'military', 'international']),
    name: z.string().min(3),
    ...yearRange,
    judgeTitle: z.string().min(2),
    hearsYouth: z.boolean().default(false),
    ...sourcedFields,
  })).min(1),
  /** Lawyer titles, lowest first, mapping to the Law ladder's four practising steps (0 trainee … 3 senior). */
  lawyerTitles: z.array(z.strictObject({ title: z.string().min(2), step: z.int().min(0).max(3), ...yearRange, ...sourcedFields })).min(1),
});
export type CourtLaddersPack = z.infer<typeof CourtLaddersPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Elections

export const ElectionRulesPackSchema = z.strictObject({
  kind: z.literal('election_rules'),
  id: PackIdSchema,
  country: CountrySchema,
  rules: z.array(z.strictObject({
    id: PackIdSchema,
    ...yearRange,
    votingAge: z.int().min(16).max(25),
    /** Longest gap between national elections, in years. */
    maxTermYears: z.int().min(1).max(10),
    system: z.enum(['first_past_the_post', 'mixed_member_proportional', 'proportional', 'two_round', 'electoral_college']),
    /** Entry thresholds and spending limits in plain words; numbers where known. */
    thresholdBp: BpSchema.optional(),
    spendingNote: z.string().optional(),
    note: z.string().min(3),
    ...sourcedFields,
  })).min(1),
});
export type ElectionRulesPack = z.infer<typeof ElectionRulesPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Sanctions

export const SanctionsRegimesPackSchema = z.strictObject({
  kind: z.literal('sanctions_regimes'),
  id: PackIdSchema,
  regimes: z.array(z.strictObject({
    id: PackIdSchema,
    /** "UN", "EU", or a country code. */
    imposedBy: z.array(z.string().min(2)).min(1),
    target: WorldCountrySchema,
    ...yearRange,
    kinds: z.array(z.enum(['arms_embargo', 'trade', 'financial', 'travel', 'oil', 'technology', 'sport', 'other'])).min(1),
    trigger: z.string().min(3),
    /** Rough effect on the target's economy for the game, bp of output lost per year while in force. */
    outputHitBp: BpSchema.default(0),
    ...sourcedFields,
  })).min(1),
});
export type SanctionsRegimesPack = z.infer<typeof SanctionsRegimesPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Spy mission settings

export const SpySettingsPackSchema = z.strictObject({
  kind: z.literal('spy_settings'),
  id: PackIdSchema,
  settings: z.array(z.strictObject({
    id: PackIdSchema,
    /** Plain title, e.g. "A defector at a Vienna embassy". Real setting; the operation itself is fictional. */
    title: z.string().min(5),
    ...yearRange,
    countries: z.array(WorldCountrySchema).min(1),
    /** Which game countries' services can run it. */
    services: z.array(CountrySchema).min(1),
    /** What raises its odds: a war id from war_anchors, a sanctions regime id, or a plain tension tag. */
    trigger: z.strictObject({ warId: PackIdSchema.optional(), sanctionsId: PackIdSchema.optional(), tension: PackIdSchema.optional() }),
    lawful: z.strictObject({ method: z.string().min(3), risk: BpSchema }),
    unlawful: z.strictObject({ method: z.string().min(3), risk: BpSchema, consequence: z.string().min(3) }),
    ...sourcedFields,
  })).min(1),
});
export type SpySettingsPack = z.infer<typeof SpySettingsPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Economy seeds

export const SectorSeedsPackSchema = z.strictObject({
  kind: z.literal('sector_seeds'),
  id: PackIdSchema,
  city: CitySchema,
  seeds: z.array(z.strictObject({
    year: YearSchema,
    sector: z.enum(ECONOMY_SECTORS),
    /** Share of the city's jobs in this sector, bp. */
    jobsShareBp: BpSchema,
    /** Optional indices against the city's first seeded year (10000 = that level). */
    outputBp: z.int().min(0).max(1_000_000).optional(),
    wageBp: z.int().min(0).max(1_000_000).optional(),
    confidence0to100: z.int().min(-100).max(100).optional(),
    ...sourcedFields,
  })).min(1),
  unemployment: z.array(z.strictObject({ year: YearSchema, rateBp: BpSchema, ...sourcedFields })).default([]),
});
export type SectorSeedsPack = z.infer<typeof SectorSeedsPackSchema>;
