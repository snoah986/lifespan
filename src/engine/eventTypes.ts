/**
 * Life events and choices — the BitLife-style card stream (DESIGN.md §4.2).
 *
 * An event pack (in content/events/) holds events. Each event:
 *   - says WHEN it can fire (life stage, age, years, city, conditions, weight, cooldown)
 *   - casts NPC ROLES (mother, a classmate, a brand-new stranger…)
 *   - shows a title + body (text templates)
 *   - offers up to 5 CHOICES (none = an information card with "Continue")
 *   - each choice has weighted OUTCOMES, each with text and EFFECTS on the simulation
 */
import { STAT_TARGETS } from './domainHooks';
import { z } from 'zod';
import { ATTRIBUTE_IDS, LIFE_STATS } from './attributes';
import { ConditionSchema, FlagNameSchema } from './conditionTypes';
import { CitySchema, ConfidenceSchema, IdSchema, MoneyAmountSchema, SourceSchema } from '../world/historyTypes';
import { TextTemplateSchema, YearRangeSchema } from '../writing/types';

export const LIFE_STAGES = ['early_childhood', 'childhood', 'adolescence', 'adulthood', 'old_age'] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];

/** Fast-forward interrupt categories (DECISIONS.md #47). `none` = waits for the next normal stop. */
export const INTERRUPT_CATEGORIES = ['danger', 'people', 'money', 'history', 'none'] as const;
export type InterruptCategory = (typeof INTERRUPT_CATEGORIES)[number];

export const EVENT_CATEGORIES = [
  'family',
  'childhood',
  'school',
  'friendship',
  'romance',
  'work',
  'money',
  'housing',
  'health',
  'crime',
  'neighbourhood',
  'history',
  'karma',
  'nemesis',
  'legacy',
  'discrimination',
  'leisure',
  'politics',
  'military',
  'celebrity',
  'health_vices',
  'lifestyle_vip_parties',
  'youth_education',
  'finance_shocks',
  'travel_relocation',
  'crew_memory',
  'endgame_legacy',
  // Choice-first batch categories (lx_* life events).
  'crime_street',
  'career_fame',
  'property_economy',
  'dating_family',
  'wildcard_shock',
  'legal_prison',
  // Micro-events fired only by the daily pulse (engine/dailyPulse.ts), never by the main scheduler.
  'daily',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

/** Life domains for the NPC memory log (Master Context: NPC memory log). */
export const MEMORY_DOMAINS = ['professional', 'social', 'romantic', 'financial', 'criminal', 'family'] as const;
export type MemoryDomain = (typeof MEMORY_DOMAINS)[number];

/** How a role's NPC is found or created. */
export const ROLE_SELECTORS = [
  'mother',
  'father',
  'parent',
  'sibling',
  'grandparent',
  'partner',
  'ex_partner',
  'child',
  'friend',
  'classmate',
  'teacher',
  'colleague',
  'boss',
  'neighbour',
  'nemesis',
  'ally',
  'any_known', // anyone already in the memory log
  'new_person', // create a brand-new NPC
] as const;

export const RoleIdSchema = z.string().regex(/^[a-z][a-z0-9_]*$/, 'role ids are lower_snake_case');

export const RoleSchema = z.strictObject({
  id: RoleIdSchema,
  select: z.enum(ROLE_SELECTORS),
  /** Extra filter on candidates, evaluated with `npc` bound to the candidate. */
  when: ConditionSchema.optional(),
  /** If no existing NPC matches, create a new one instead of skipping the event. */
  createIfMissing: z.boolean().default(false),
});
export type Role = z.infer<typeof RoleSchema>;

const PLAYER = 'player';
/** "player" or a role id defined on the event. */
const TargetSchema = z.string().regex(/^[a-z][a-z0-9_]*$/).default(PLAYER);

// ---------------------------------------------------------------------------------------------------------------------
// Effects

export const EffectSchema = z.discriminatedUnion('type', [
  /** Change a 1–20 attribute (visible or hidden) on the player or a role's NPC. */
  z.strictObject({
    type: z.literal('attribute'),
    target: TargetSchema,
    attribute: z.enum(ATTRIBUTE_IDS),
    delta: z.int().min(-5).max(5),
  }),
  /** Change health / happiness / stress (0–100). */
  z.strictObject({
    type: z.literal('life_stat'),
    target: TargetSchema,
    stat: z.enum(LIFE_STATS),
    delta: z.int().min(-100).max(100),
  }),
  /**
   * Money in or out. Either an absolute historical amount (inflated from its year to the current one), or a
   * multiple of the character's current weekly income (era-proof).
   */
  z.strictObject({
    type: z.literal('money'),
    direction: z.enum(['in', 'out']),
    amount: z.union([
      z.strictObject({ fixed: MoneyAmountSchema }),
      z.strictObject({ weeksOfIncome: z.number().positive().max(520) }),
    ]),
  }),
  /** Write an entry to the NPC memory log — the raw material of karma. */
  z.strictObject({
    type: z.literal('memory'),
    role: RoleIdSchema,
    /** What happened, e.g. betrayed_confidence, lent_money, stood_up_for. */
    interaction: z.string().regex(/^[a-z][a-z0-9_]*$/),
    domain: z.enum(MEMORY_DOMAINS),
    /** -3 (very negative for them) … +3 (very positive for them). */
    valence: z.int().min(-3).max(3),
    /** 1 (trivial) … 10 (life-defining). Drives how long and how hard it echoes. */
    severity: z.int().min(1).max(10),
  }),
  /** Move the two-way ledger. favour > 0: they owe the player. grudge > 0: they resent the player. */
  z
    .strictObject({
      type: z.literal('ledger'),
      role: RoleIdSchema,
      favour: z.int().min(-10).max(10).optional(),
      grudge: z.int().min(-10).max(10).optional(),
    })
    .refine((e) => e.favour !== undefined || e.grudge !== undefined, 'ledger needs favour and/or grudge'),
  /** Change relationship quality with a role (-100 … 100 scale). */
  z.strictObject({
    type: z.literal('relationship'),
    role: RoleIdSchema,
    delta: z.int().min(-100).max(100),
  }),
  /** Change what a role's NPC IS to the player (friendship, romance, marriage, break-up). */
  z.strictObject({
    type: z.literal('bond'),
    role: RoleIdSchema,
    bond: z.enum(['friend', 'partner', 'spouse', 'ex_partner', 'child', 'acquaintance']),
  }),
  /** The player has a child (with their current partner/spouse if any). */
  z.strictObject({ type: z.literal('have_child') }),
  z.strictObject({
    type: z.literal('correspondence'),
    kind: z.enum(['letter', 'bill', 'job_notice', 'email']).optional(),
    sender: z.string().min(1),
    subject: z.string().min(1),
    body: z.string().min(1),
  }),
  z.strictObject({
    type: z.literal('business_start'),
    name: z.string().min(1),
    sector: z.enum(['hospitality', 'retail', 'franchise', 'media', 'tech', 'logistics', 'finance', 'property']),
    capitalWeeks: z.number().positive().max(520),
  }),
  z.strictObject({ type: z.literal('set_flag'), flag: FlagNameSchema }),
  z.strictObject({ type: z.literal('clear_flag'), flag: FlagNameSchema }),
  /** Break a history anchor so its conditional timeline branch no longer runs. */
  z.strictObject({ type: z.literal('break_anchor'), anchor: IdSchema }),
  /** Enact or repeal a law defined in a laws pack. */
  z.strictObject({ type: z.literal('law'), law: IdSchema, action: z.enum(['enact', 'repeal']) }),
  /** Persistent household-policy shifts in basis points, triggered by a law or major event. */
  z.strictObject({ type: z.literal('policy'), key: z.enum(['housingCostBp', 'incomeTaxBp', 'wageBp', 'employmentAccessBp', 'housingAccessBp', 'unrestBp']), deltaBp: z.int().min(-5000).max(5000) }),
  z.strictObject({ type: z.literal('emigrate'), city: z.enum(['london', 'new_york']) }),
  z.strictObject({ type: z.literal('political_office'), office: z.enum(['uk_prime_minister', 'us_president', 'nyc_mayor', 'london_mayor']), party: z.string().min(2), anchor: IdSchema }),
  /** Create a Memory Card (emotional album only — no gameplay effect, DECISIONS.md #21). */
  z.strictObject({
    type: z.literal('memory_card'),
    title: TextTemplateSchema,
    text: TextTemplateSchema,
  }),
  /** Queue another event to fire later. */
  z.strictObject({
    type: z.literal('follow_up'),
    event: IdSchema,
    afterWeeks: z
      .strictObject({ min: z.int().min(0), max: z.int().min(0) })
      .refine((r) => r.min <= r.max, 'min must be <= max'),
    /**
     * Which NPCs carry over, as { roleInNextEvent: roleInThisEvent }, e.g. { partner: stranger }.
     * Omitted: roles with the same id carry over.
     */
    roles: z.record(RoleIdSchema, RoleIdSchema).optional(),
  }),
  z.strictObject({ type: z.literal('life_path'), path: z.enum(['crime', 'fame', 'military', 'intelligence']), delta: z.int().min(-10).max(10), flag: FlagNameSchema.optional() }),
  z.strictObject({
    type: z.literal('path'),
    path: z.enum(['crime', 'fame', 'military', 'intelligence']),
    /** Put the player on the path (respects the same eligibility rules as the player actions). */
    join: z.boolean().optional(),
    /** Military entry ladder when joining. */
    track: z.enum(['enlisted', 'officer']).optional(),
    leave: z.boolean().optional(),
    /** Progress towards the next rank (0–100 scale). */
    standing: z.int().min(-50).max(50).optional(),
    /** Police heat / press heat / operational risk / exposure (0–100 scale). */
    heat: z.int().min(-50).max(50).optional(),
    /** Fame only: public reputation (0–100 scale). */
    reputation: z.int().min(-50).max(50).optional(),
    /** Crime only: record a conviction (the event text carries the sentence; a fine at most). */
    conviction: z.boolean().optional(),
    flag: FlagNameSchema.optional(),
  }),
  z.strictObject({ type: z.literal('sign_will'), beneficiaries: z.array(RoleIdSchema).max(8) }),
  /**
   * Nudge one number inside a deeper system (engine/domainHooks.ts): syndicate turf, scheme heat, approval,
   * football form, royal approval, company reputation… No-op when the player is not in that system.
   */
  z.strictObject({ type: z.literal('stat'), target: z.enum(STAT_TARGETS), delta: z.int().min(-50).max(50) }),
]);
export type Effect = z.infer<typeof EffectSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Outcomes, choices, events

export const OutcomeSchema = z.strictObject({
  /** Relative chance among this choice's outcomes (default 1). */
  weight: z.number().positive().default(1),
  /** Outcome only possible when this holds. */
  when: ConditionSchema.optional(),
  /** What happened, shown after choosing. */
  text: TextTemplateSchema,
  effects: z.array(EffectSchema).default([]),
});
export type Outcome = z.infer<typeof OutcomeSchema>;

export const ChoiceSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/, 'choice ids are lower_snake_case'),
  label: TextTemplateSchema,
  /** Choice only shown when this holds. */
  when: ConditionSchema.optional(),
  /** Optional hint under the button (never reveal hidden traits). */
  hint: TextTemplateSchema.optional(),
  outcomes: z.array(OutcomeSchema).min(1),
});
export type Choice = z.infer<typeof ChoiceSchema>;

export const EventDefSchema = z
  .strictObject({
    id: IdSchema,
    category: z.enum(EVENT_CATEGORIES),
    /** Content-pack tags, e.g. #DAILY_PULSE or #UNDERWORLD_SYNDICATE. Organisational, never gameplay. */
    tags: z.array(z.string().regex(/^#[A-Z][A-Z0-9_]*$/, 'tags look like #DAILY_PULSE')).max(6).default([]),
    title: TextTemplateSchema,
    body: TextTemplateSchema,
    stages: z.array(z.enum(LIFE_STAGES)).min(1),
    age: z.strictObject({ min: z.int().min(0), max: z.int().max(130) }).optional(),
    years: YearRangeSchema.optional(),
    cities: z.array(CitySchema).optional(),
    when: ConditionSchema.optional(),
    /** Relative frequency among eligible events (default 1). */
    weight: z.number().positive().default(1),
    /** Minimum in-game years before it can fire again. */
    cooldownYears: z.number().nonnegative().optional(),
    oncePerLife: z.boolean().default(false),
    /** Can this event stop a fast-forward? (DECISIONS.md #47) */
    interrupt: z.enum(INTERRUPT_CATEGORIES).default('none'),
    roles: z.array(RoleSchema).default([]),
    /** Empty = information card with a single "Continue". */
    choices: z.array(ChoiceSchema).max(5).default([]),
    /** Effects applied as soon as the event is shown (before any choice). */
    immediate: z.array(EffectSchema).default([]),
    /**
     * Citation for a historical fact the event states (a date, a policy, a price, a law). Optional: an event made only
     * of weather, mood and behaviour makes no historical claim. Sourced events also carry a confidence.
     */
    sources: z.array(SourceSchema).min(1).optional(),
    confidence: ConfidenceSchema.optional(),
  })
  .superRefine((ev, ctx) => {
    if (ev.age && ev.age.min > ev.age.max) {
      ctx.addIssue({ code: 'custom', message: 'age.min must be <= age.max', path: ['age'] });
    }
    if (ev.sources && !ev.confidence) {
      ctx.addIssue({ code: 'custom', message: 'a sourced event also needs a confidence', path: ['confidence'] });
    }
    const roleIds = new Set<string>();
    ev.roles.forEach((r, i) => {
      if (r.id === PLAYER) ctx.addIssue({ code: 'custom', message: '"player" is reserved', path: ['roles', i, 'id'] });
      if (roleIds.has(r.id)) ctx.addIssue({ code: 'custom', message: `duplicate role "${r.id}"`, path: ['roles', i, 'id'] });
      roleIds.add(r.id);
    });
    const checkEffects = (effects: Effect[], base: (string | number)[]) => {
      effects.forEach((e, i) => {
        const ref = 'role' in e ? e.role : 'target' in e && e.type !== 'stat' && e.target !== PLAYER ? e.target : undefined;
        const refs = e.type === 'follow_up' && e.roles ? Object.values(e.roles) : ref !== undefined ? [ref] : [];
        for (const r of refs) {
          if (roleIds.has(r)) continue;
          ctx.addIssue({
            code: 'custom',
            message: `effect refers to role "${r}" which this event does not define`,
            path: [...base, i],
          });
        }
      });
    };
    checkEffects(ev.immediate, ['immediate']);
    const choiceIds = new Set<string>();
    ev.choices.forEach((c, ci) => {
      if (choiceIds.has(c.id)) ctx.addIssue({ code: 'custom', message: `duplicate choice "${c.id}"`, path: ['choices', ci, 'id'] });
      choiceIds.add(c.id);
      c.outcomes.forEach((o, oi) => checkEffects(o.effects, ['choices', ci, 'outcomes', oi, 'effects']));
    });
  });
export type EventDef = z.infer<typeof EventDefSchema>;

export const EventPackSchema = z.strictObject({
  kind: z.literal('events'),
  id: IdSchema,
  description: z.string().optional(),
  events: z.array(EventDefSchema).min(1),
});
export type EventPack = z.infer<typeof EventPackSchema>;
