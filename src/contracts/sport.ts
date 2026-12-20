/**
 * Sport contract (docs/SPORTS_REDESIGN.md §4): one engine for every sport.
 *
 * - `sport` content packs: skills (with very specific words), positions, age curve, competitions by era, transfer
 *   rules by country and era, and key-moment setups for the swipe minigame.
 * - Runtime state: the player's sport career, visible sport skills (1–20), and the sport event stream that fame and
 *   social systems comment on. Hidden potential stays in engine state only and is never shown or sent to minigames.
 * - The `swipe_moment` minigame archetype (src/minigames/types.ts) takes `SwipeMomentContext` as its context.
 *
 * Pure: types and Zod only.
 */
import { z } from 'zod';
import { VISIBLE_ATTRIBUTE_IDS } from '../engine/attributes';
import { CountrySchema, type City, type Country } from '../world/historyTypes';
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import { BpSchema, PackIdSchema, YearSchema, sourcedFields, yearRange } from './packCommon';

export const SKILL_GROUPS = ['technical', 'physical', 'mental', 'tactical'] as const;

export const SportSkillDefSchema = z.strictObject({
  id: PackIdSchema,
  label: z.string().min(2),
  group: z.enum(SKILL_GROUPS),
  /** Which visible base attributes feed this skill, by weight (bp, summing to about 10000). */
  feeds: z.partialRecord(z.enum(VISIBLE_ATTRIBUTE_IDS), BpSchema),
  /** Very specific words by level, lowest first: "can't pick out a pass" … "sees the pass before it exists". */
  words: z.array(z.strictObject({ min: z.int().min(1).max(20), word: z.string().min(3) })).min(4),
});

export const AgeCurvePointSchema = z.strictObject({
  age: z.int().min(4).max(60),
  /** Growth (+) or decline (−) per year at this age, in bp of the skill's current value. */
  yearlyChangeBp: z.int().min(-5000).max(5000),
});

export const CompetitionSchema = z.strictObject({
  id: PackIdSchema,
  /** Real competition structure, invented club names (owner decision). */
  name: z.string().min(2),
  country: CountrySchema,
  tier: z.int().min(1).max(12),
  level: z.enum(['school', 'youth', 'amateur', 'semi_pro', 'professional', 'college', 'international']),
  ...yearRange,
  /** Months of the season (1–12), in order. */
  seasonMonths: z.array(z.int().min(1).max(12)).min(1),
  fixturesPerSeason: z.int().min(1).max(200),
  ...sourcedFields,
});

export const TRANSFER_MECHANISMS = ['transfer', 'loan', 'free_agency', 'trade', 'draft', 'promoter', 'scholarship'] as const;

export const TransferRuleSchema = z.strictObject({
  id: PackIdSchema,
  country: CountrySchema,
  mechanism: z.enum(TRANSFER_MECHANISMS),
  ...yearRange,
  /** Months the window is open (empty = any time). */
  windowMonths: z.array(z.int().min(1).max(12)).default([]),
  note: z.string().min(3),
  ...sourcedFields,
});

/** What a key moment looks like on screen: the swipe minigame reads this. */
export const MOMENT_KINDS = ['penalty', 'free_kick', 'shot', 'pass', 'cross', 'conversion', 'drop_goal', 'try_line', 'sprint_start', 'throw', 'jump', 'punch_combo', 'free_throw', 'three_pointer', 'layup', 'block', 'save', 'seven_metre'] as const;

export const KeyMomentSchema = z.strictObject({
  id: PackIdSchema,
  kind: z.enum(MOMENT_KINDS),
  label: z.string().min(2),
  /** Skills that set the swipe's accuracy and power windows. */
  skills: z.array(PackIdSchema).min(1),
  defenders: z.int().min(0).max(10).default(0),
  keeper: z.boolean().default(false),
});

export const SportPackSchema = z.strictObject({
  kind: z.literal('sport'),
  id: PackIdSchema,
  sportId: PackIdSchema,
  name: z.string().min(2),
  countries: z.array(CountrySchema).min(1),
  skills: z.array(SportSkillDefSchema).min(4),
  positions: z.array(z.strictObject({ id: PackIdSchema, label: z.string().min(2), keySkills: z.array(PackIdSchema).min(1) })).min(1),
  ageCurve: z.array(AgeCurvePointSchema).min(3),
  competitions: z.array(CompetitionSchema).min(1),
  transferRules: z.array(TransferRuleSchema).min(1),
  keyMoments: z.array(KeyMomentSchema).min(1),
});
export type SportPack = z.infer<typeof SportPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Swipe minigame context (minigame input `context` for archetype `swipe_moment`)

export const SwipeMomentContextSchema = z.strictObject({
  sportId: PackIdSchema,
  momentId: PackIdSchema,
  kind: z.enum(MOMENT_KINDS),
  /** Visible sport skills only, 1–20. Never hidden potential (AGENTS.md invariant 6). */
  skills: z.record(z.string(), z.int().min(1).max(20)),
  defenders: z.int().min(0).max(10),
  keeper: z.boolean(),
  /** 0 calm … 1 cup final in the last minute. */
  pressure: z.number().min(0).max(1),
  /** Moments chain 2–4 per fixture (owner decision). */
  chainIndex: z.int().min(0).max(3),
  chainLength: z.int().min(1).max(4),
});
export type SwipeMomentContext = z.infer<typeof SwipeMomentContextSchema>;

/** Metric keys a swipe_moment result reports (MinigameResult.metrics). */
export const SWIPE_METRICS = ['accuracy', 'power', 'outcome', 'ratingDelta'] as const;

// ---------------------------------------------------------------------------------------------------------------------
// Sport event stream (fame and social read this)

export const SPORT_EVENT_KINDS = ['goal', 'assist', 'try', 'basket', 'win', 'loss', 'rating', 'transfer_rumour', 'transfer', 'loan', 'injury', 'red_card', 'signing', 'debut', 'dropped', 'trophy', 'call_up', 'retired', 'sacked', 'appointed'] as const;

export const SportEventSchema = z.strictObject({
  id: z.string(),
  day: z.int(),
  sportId: PackIdSchema,
  kind: z.enum(SPORT_EVENT_KINDS),
  /** Person id: "player" or an NPC id. */
  personId: z.string(),
  clubId: z.string().optional(),
  competitionId: z.string().optional(),
  /** Match rating ×10, goals, fee band… depends on kind. */
  value: z.number().optional(),
  /** Plain-words line from the writing engine. */
  text: z.string(),
});
export type SportEvent = z.infer<typeof SportEventSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Runtime state

export interface SportClub {
  id: string;
  /** Invented name on the real league structure. */
  name: string;
  city: City;
  country: Country;
  competitionId: string;
  /** Matchday-programme colours, for the UI. */
  colours: [string, string];
}

export interface SportContract {
  clubId: string;
  role: 'youth' | 'scholar' | 'squad' | 'first_team' | 'manager' | 'coach';
  weeklyWage: Money;
  fromDay: Day;
  untilDay: Day;
  releaseClause?: Money;
  onLoanFrom?: string;
}

export interface SportCareerState {
  sportId: string;
  positionId?: string;
  /** Visible sport skills, 1–20. */
  skills: Record<string, number>;
  /** Hidden ceiling, 1–20. Engine-only: never shown in live UI, never sent to minigames (Chronicle after death). */
  potentialHidden: number;
  contract?: SportContract;
  agentNpcId?: string;
  /** Set when sport is the main career (income share rule in SPORTS_REDESIGN.md). */
  isMainCareer: boolean;
  mainSinceDay?: Day;
  clubs: SportClub[];
  /** Newest last; capped by the engine. */
  events: SportEvent[];
  /** After playing: the route taken (coaching, punditry, business, management…). */
  afterRoute?: string;
}

export const SPORT_MAIN_CAREER_SHARE_BP = 5000;
