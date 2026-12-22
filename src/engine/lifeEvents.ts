/**
 * Context-filtered life events (LifeEventDefinition): triggers, weighted selection that avoids repeating the previous
 * life, choice cards with enforced requirements, and a delayed-callback queue that links each consequence back to the
 * decision that caused it.
 *
 * Content lives in `kind: life_events` packs. The older shape (title/body/effects, no choices) is still valid; the newer
 * shape adds headline, stage, wildcard shocks, choices, reputation tags and stat deltas.
 */
import { z } from 'zod';
import { addYears, yearOfDay, yearsBetween, type Day } from './calendar';
import { applyEffects, log, stageForAge, systemCard } from './events';
import { ConditionSchema } from './conditionTypes';
import { CitySchema, IdSchema } from '../world/historyTypes';
import { TextTemplateSchema } from '../writing/types';
import { addMoney, check, clamp, playerAge, write, type Sim } from './sim';
import type { RandomStream } from './rng';
import { currencySymbol, money, neg, type Money } from './money';
import type { Card, CardChoice } from './state';
import { EVENT_CATEGORIES, INTERRUPT_CATEGORIES, LIFE_STAGES, EffectSchema } from './eventTypes';
import { COUNTRY_PROFILES, cityOfHub, cityProfile, currencyOfEventHub, homeCityOf, localeOfRegion } from '../world/countries';

const hubFor = (sim: Sim): string => {
  const travel = sim.state.travel?.hub;
  const travelCity = travel ? cityOfHub(travel) : undefined;
  if (travelCity) return cityProfile(travelCity).eventHub;
  if (travel === 'dubai') return 'DUBAI';
  if (travel === 'marbella') return 'MARBELLA';
  if (travel === 'safe_haven') return 'NON_EXTRADITION';
  return cityProfile(homeCityOf(sim.state.country)).eventHub;
};

const cashAmount = (amount: number, currency: Money['currency'] = 'GBP'): Money => money(currency, BigInt(Math.round(Math.abs(amount) * 100)));

const inPurse = (sim: Sim, amount: number, currency: Money['currency'] = 'GBP'): Money => {
  const converted = sim.economy.convert(cashAmount(amount, currency), sim.state.player.money.currency, sim.state.day);
  return amount < 0 ? neg(converted) : converted;
};

const partnerOf = (sim: Sim) =>
  Object.values(sim.state.npcs).find((npc) => npc.deathDay === undefined && (npc.bond === 'spouse' || npc.bond === 'partner'));

const childrenOf = (sim: Sim) => Object.values(sim.state.npcs).filter((npc) => npc.relation === 'child' && npc.deathDay === undefined);

const moneyWeeks = (sim: Sim): number => {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (awe.units <= 0n) return 0;
  return Number(sim.state.player.money.units) / Number(awe.units);
};

/**
 * Stage names used by authored batches, mapped onto the engine's life stages (stageForAge). Accepted wherever a
 * life event names a stage; ages in `triggers` still do the fine filtering.
 */
export const LIFE_EVENT_STAGE_ALIASES = {
  teen_school: 'adolescence',
  young_adult: 'adulthood',
  prime_hustle: 'adulthood',
  fame_boss_era: 'adulthood',
  senior_legacy: 'old_age',
  behind_bars: 'behind_bars',
} as const;
const LIFE_EVENT_STAGES = [...LIFE_STAGES, ...(Object.keys(LIFE_EVENT_STAGE_ALIASES) as (keyof typeof LIFE_EVENT_STAGE_ALIASES)[])] as const;
const StageSchema = z.enum(LIFE_EVENT_STAGES);
type LifeEventStage = (typeof LIFE_EVENT_STAGES)[number];
const engineStage = (stage: LifeEventStage): string => (LIFE_EVENT_STAGE_ALIASES as Record<string, string>)[stage] ?? stage;

const TriggerSchema = z
  .strictObject({
    stages: z.array(StageSchema).optional(),
    /** Single-stage shorthand used by the newer batches. */
    stage: StageSchema.optional(),
    age: z.strictObject({ min: z.int().min(0).max(130), max: z.int().min(0).max(130) }).optional(),
    minAge: z.int().min(0).max(130).optional(),
    maxAge: z.int().min(0).max(130).optional(),
    cities: z.array(CitySchema).optional(),
    /** UK/US jurisdiction shorthand. */
    jurisdiction: z.enum(['uk', 'us', 'any', 'UK', 'US', 'ANY']).optional(),
    cityHub: z.enum(['LONDON', 'US_METRO', 'DUBAI', 'MARBELLA', 'NON_EXTRADITION', 'ANY']).optional(),
    /** Cash in pounds (major units), enforced against the player's purse at today's exchange rate. */
    minCash: z.number().nonnegative().optional(),
    maxCash: z.number().nonnegative().optional(),
    requiresPartner: z.boolean().optional(),
    requiresKids: z.boolean().optional(),
    requiresInPrison: z.boolean().optional(),
    requiresPropertyCount: z.int().nonnegative().optional(),
    /** New content uses a 0–100 public-fame score; values 1–5 keep the older rank shorthand. */
    minFame: z.int().min(0).max(100).optional(),
    minCrimeHeat: z.int().min(0).max(100).optional(),
    /** Every condition must hold. */
    all: z.array(ConditionSchema).default([]),
    /** At least one must hold (empty = no requirement). */
    any: z.array(ConditionSchema).default([]),
    /** Player cash, in weeks of average earnings. */
    minMoneyWeeks: z.number().nonnegative().optional(),
    maxMoneyWeeks: z.number().nonnegative().optional(),
  })
  .superRefine((t, ctx) => {
    const min = t.age?.min ?? t.minAge ?? 0;
    const max = t.age?.max ?? t.maxAge ?? 130;
    if (min > max) ctx.addIssue({ code: 'custom', message: 'minimum age must be <= maximum age', path: ['age'] });
  });

const CallbackDeltasSchema = z.strictObject({
  cashDelta: z.number().optional(),
  fameDelta: z.number().optional(),
  heatDelta: z.number().optional(),
  stressDelta: z.number().optional(),
  healthDelta: z.number().optional(),
});

const DelayedCallbackSchema = z
  .strictObject({
    /** Stable id for the callback, unique within the event (and the pack, by convention). */
    id: IdSchema.optional(),
    afterDays: z.int().min(1).max(3650).optional(),
    yearsLater: z.int().min(1).max(5).optional(),
    title: TextTemplateSchema.optional(),
    callbackHeadline: TextTemplateSchema.optional(),
    body: TextTemplateSchema.optional(),
    callbackBody: TextTemplateSchema.optional(),
    effects: z.array(EffectSchema).default([]),
    ...CallbackDeltasSchema.shape,
  })
  .superRefine((value, ctx) => {
    if (value.afterDays === undefined && value.yearsLater === undefined) {
      ctx.addIssue({ code: 'custom', message: 'a delayed callback needs afterDays or yearsLater', path: ['afterDays'] });
    }
    if (!value.title && !value.callbackHeadline) ctx.addIssue({ code: 'custom', message: 'a delayed callback needs a title', path: ['title'] });
    if (!value.body && !value.callbackBody) ctx.addIssue({ code: 'custom', message: 'a delayed callback needs a body', path: ['body'] });
  });

const ChoiceEffectsSchema = z.strictObject({
  cashDelta: z.number().optional(),
  fameDelta: z.number().optional(),
  heatDelta: z.number().optional(),
  stressDelta: z.number().optional(),
  healthDelta: z.number().optional(),
  partnerLoveDelta: z.number().optional(),
  familyStandingDelta: z.number().optional(),
  crewLoyaltyDelta: z.number().optional(),
  reputationTag: IdSchema.optional(),
});

const ChoiceRequirementSchema = z.strictObject({
  minCash: z.number().nonnegative().optional(),
  cashCurrency: z.enum(['GBP', 'USD']).optional(),
  minMoneyWeeks: z.number().nonnegative().optional(),
  minFame: z.int().min(0).max(100).optional(),
  minCrimeHeat: z.int().min(0).max(100).optional(),
  requiresPartner: z.boolean().optional(),
  requiresInPrison: z.boolean().optional(),
  requiresPropertyCount: z.int().nonnegative().optional(),
});

const LifeEventChoiceSchema = z.strictObject({
  id: IdSchema,
  label: TextTemplateSchema,
  requirementsText: z.string().max(160).optional(),
  requires: ChoiceRequirementSchema.optional(),
  /** Newer batch shape nests the stat deltas here. */
  effects: ChoiceEffectsSchema.optional(),
  /** Flat deltas are accepted too, for hand-authored packs. */
  ...ChoiceEffectsSchema.shape,
  outcome: TextTemplateSchema.optional(),
  delayedCallback: DelayedCallbackSchema.optional(),
});

export const LifeEventDefinitionSchema = z
  .strictObject({
    id: IdSchema,
    category: z.enum(EVENT_CATEGORIES),
    title: TextTemplateSchema.optional(),
    headline: TextTemplateSchema.optional(),
    body: TextTemplateSchema,
    /** Single-stage shorthand. */
    stage: StageSchema.optional(),
    /** A once-in-a-life shock: the card UI calls it out. */
    isWildcardShock: z.boolean().default(false),
    /** Relative frequency among the events this life qualifies for. */
    weight: z.number().positive().default(1),
    /** Minimum years before it can fire again in the same life. */
    cooldownYears: z.number().nonnegative().optional(),
    oncePerLife: z.boolean().default(false),
    interrupt: z.enum(INTERRUPT_CATEGORIES).default('none'),
    triggers: TriggerSchema,
    /** Applied immediately only when the event has no choices (older shape). */
    effects: z.array(EffectSchema).default([]),
    /** Preferred shape: the player picks, and only then do effects land. */
    choices: z.array(LifeEventChoiceSchema).min(1).optional(),
    delayedCallback: DelayedCallbackSchema.optional(),
  })
  .superRefine((def, ctx) => {
    if (!def.title && !def.headline) ctx.addIssue({ code: 'custom', message: 'an event needs a title or headline', path: ['title'] });
    if (def.choices) {
      const ids = new Set<string>();
      def.choices.forEach((choice, index) => {
        if (ids.has(choice.id)) ctx.addIssue({ code: 'custom', message: `duplicate choice id ${choice.id}`, path: ['choices', index, 'id'] });
        ids.add(choice.id);
      });
    }
  });

export const LifeEventsPackSchema = z.strictObject({
  kind: z.literal('life_events'),
  id: IdSchema,
  description: z.string().optional(),
  events: z.array(LifeEventDefinitionSchema).min(1),
});

export type LifeEventDefinition = z.infer<typeof LifeEventDefinitionSchema>;
export type LifeEventsPack = z.infer<typeof LifeEventsPackSchema>;
export type DelayedCallback = z.infer<typeof DelayedCallbackSchema>;
export type LifeEventChoice = z.infer<typeof LifeEventChoiceSchema>;

export interface DelayedCallbackInstance {
  id: string;
  eventId: string;
  callbackId: string;
  dueDay: Day;
  title: string;
  body: string;
  effects: DelayedCallback['effects'];
  /** The decision that caused it, for the UI's reminder line. */
  sourceTitle?: string;
  sourceDay?: Day;
  choiceLabel?: string;
  /** Currency used by authored cash deltas, retained if the player later relocates. */
  currency?: Money['currency'];
  deltas?: z.infer<typeof CallbackDeltasSchema>;
}

export interface LifeEventMemory {
  /** Event id → day it last fired (kept for cooldowns and the observer). */
  fired: Record<string, Day>;
  /** The last few ids fired, most recent last. */
  recent: string[];
}

export const REPUTATION_TAGS: Record<string, string> = {
  ride_or_die: 'Ride or die',
  snitch: 'Snitch',
  grade_finesser: 'Grade finesser',
  pro_prospect: 'Pro prospect',
  young_landlord: 'Young landlord',
  dropout_founder: 'Dropout founder',
  wildcard: 'Wildcard',
  party_fixture: 'Party fixture',
  clean_money: 'Clean money',
  family_first: 'Family first',
};

/** Human-readable tag, never a raw snake_case string in the UI. */
export function reputationTagLabel(tag: string): string {
  return REPUTATION_TAGS[tag] ?? tag.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const CATEGORY_LABELS: Record<string, string> = {
  lifestyle_vip_parties: 'VIP parties',
  health_vices: 'Health & vices',
  youth_education: 'Youth & education',
  finance_shocks: 'Money shocks',
  travel_relocation: 'Travel',
  crew_memory: 'Crew',
  endgame_legacy: 'Legacy',
  crime_street: 'Street',
  career_fame: 'Career & fame',
  property_economy: 'Property',
  dating_family: 'Dating & family',
  wildcard_shock: 'Wildcard',
  legal_prison: 'Prison',
};

/** Card kicker label, never a raw snake_case category. */
export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function lifeEventTitle(def: LifeEventDefinition): string {
  return def.title ?? def.headline ?? def.id;
}

function memoryOf(sim: Sim): LifeEventMemory {
  return (sim.state.lifeEvents ??= { fired: {}, recent: [] });
}

function stageList(def: LifeEventDefinition): readonly string[] | undefined {
  const named = def.triggers.stages ?? (def.stage ? [def.stage] : def.triggers.stage ? [def.triggers.stage] : undefined);
  return named?.map(engineStage);
}

function stageMatches(sim: Sim, stage: LifeEventStage): boolean {
  const actual = stageForAge(playerAge(sim));
  if (stage === 'behind_bars') return sim.state.player.paths.crime.busy === 'prison';
  if (stage === 'childhood') return actual === 'early_childhood' || actual === 'childhood';
  const mapped = engineStage(stage);
  return mapped === actual;
}

function ageRange(def: LifeEventDefinition): { min: number; max: number } | undefined {
  const age = def.triggers.age;
  if (age) return age;
  if (def.triggers.minAge !== undefined || def.triggers.maxAge !== undefined) {
    return { min: def.triggers.minAge ?? 0, max: def.triggers.maxAge ?? 130 };
  }
  return undefined;
}

/** Does the current life meet this definition's triggers right now? */
export function lifeEventEligible(sim: Sim, def: LifeEventDefinition): boolean {
  const s = sim.state;
  const { triggers } = def;
  const age = playerAge(sim);
  const stages = stageList(def);
  if (stages && !stages.some((stage) => stageMatches(sim, stage as LifeEventStage))) return false;
  const range = ageRange(def);
  if (range && (age < range.min || age > range.max)) return false;
  if (triggers.cities && !triggers.cities.includes(s.city)) return false;
  const jurisdiction = triggers.jurisdiction?.toLowerCase();
  if (jurisdiction && jurisdiction !== 'any' && jurisdiction !== s.region) return false;
  if (triggers.cityHub && triggers.cityHub !== 'ANY' && triggers.cityHub !== hubFor(sim)) return false;
  const weeks = moneyWeeks(sim);
  if (triggers.minMoneyWeeks !== undefined && weeks < triggers.minMoneyWeeks) return false;
  if (triggers.maxMoneyWeeks !== undefined && weeks > triggers.maxMoneyWeeks) return false;
  if (triggers.minCash !== undefined) {
    const required = sim.economy.convert(cashAmount(triggers.minCash), s.player.money.currency, s.day);
    if (s.player.money.units < required.units) return false;
  }
  if (triggers.maxCash !== undefined) {
    const cap = sim.economy.convert(cashAmount(triggers.maxCash), s.player.money.currency, s.day);
    if (s.player.money.units > cap.units) return false;
  }
  if (triggers.requiresPartner && !partnerOf(sim)) return false;
  if (triggers.requiresKids && childrenOf(sim).length === 0) return false;
  if (triggers.requiresInPrison && s.player.paths.crime.busy !== 'prison') return false;
  if (triggers.requiresPropertyCount !== undefined && (s.property?.owned.length ?? 0) < triggers.requiresPropertyCount) return false;
  if (triggers.minFame !== undefined) {
    if (!meetsFameThreshold(sim, triggers.minFame)) return false;
  }
  if (triggers.minCrimeHeat !== undefined && s.player.paths.crime.heat < triggers.minCrimeHeat) return false;
  if (!triggers.all.every((cond) => check(sim, cond))) return false;
  if (triggers.any.length > 0 && !triggers.any.some((cond) => check(sim, cond))) return false;
  const fired = memoryOf(sim).fired[def.id];
  if (fired !== undefined) {
    if (def.oncePerLife) return false;
    if (def.cooldownYears !== undefined && yearsBetween(fired, s.day) < def.cooldownYears) return false;
  }
  return true;
}

function meetsFameThreshold(sim: Sim, threshold: number): boolean {
  const fame = sim.state.player.paths.fame;
  if (threshold <= 5) return (fame.active ? fame.rank : 0) >= threshold;
  return Math.max(fame.clout ?? 0, fame.reputation ?? 0, fame.fanbase ?? 0) >= threshold;
}

/** Turn clear authored requirement text into enforceable gates, while keeping explicit schema fields authoritative. */
function requirementsFor(choice: LifeEventChoice): NonNullable<LifeEventChoice['requires']> {
  const inferred: NonNullable<LifeEventChoice['requires']> = {};
  const text = choice.requirementsText?.trim() ?? '';
  const cash = text.match(/^requires\s+([£$])\s*([\d,]+(?:\.\d+)?)\s+cash\b/i);
  if (cash) {
    inferred.minCash = Number(cash[2]!.replace(/,/g, ''));
    inferred.cashCurrency = cash[1] === '$' ? 'USD' : 'GBP';
  }
  const fame = text.match(/^requires\s+(?:at least\s+)?(\d+)\s+(?:fame|fame points?)\b/i);
  if (fame) inferred.minFame = Number(fame[1]);
  const heat = text.match(/^requires\s+(?:at least\s+)?(\d+)\s+(?:crime\s+)?heat\b/i);
  if (heat) inferred.minCrimeHeat = Number(heat[1]);
  const properties = text.match(/^requires\s+(?:at least\s+)?(\d+)\s+(?:owned\s+)?properties?\b/i);
  if (properties) inferred.requiresPropertyCount = Number(properties[1]);
  if (/^requires\s+(?:a|your) partner\b/i.test(text)) inferred.requiresPartner = true;
  if (/^requires\s+(?:you to be )?in prison\b/i.test(text)) inferred.requiresInPrison = true;
  return { ...inferred, ...choice.requires };
}

function eventCurrency(def: LifeEventDefinition): Money['currency'] {
  const jurisdiction = def.triggers.jurisdiction?.toLowerCase();
  const byJurisdiction = (Object.values(COUNTRY_PROFILES).find((c) => c.region === jurisdiction))?.currency;
  return byJurisdiction ?? (def.triggers.cityHub ? currencyOfEventHub(def.triggers.cityHub) : undefined) ?? 'GBP';
}

/** Weighted candidates, down-weighting events that fired in the previous life so consecutive lives differ. */
export function lifeEventCandidates(sim: Sim, defs: readonly LifeEventDefinition[], recentLives: readonly string[] = []): { def: LifeEventDefinition; weight: number }[] {
  const scar = new Map<string, number>();
  recentLives.forEach((id, index) => scar.set(id, Math.max(scar.get(id) ?? 0, 1 - index * 0.08)));
  return defs
    .filter((def) => lifeEventEligible(sim, def))
    .map((def) => ({ def, weight: def.weight * (scar.has(def.id) ? Math.max(0.1, 1 - scar.get(def.id)!) : 1) }))
    .sort((a, b) => a.def.id.localeCompare(b.def.id));
}

export function pickLifeEvent(sim: Sim, defs: readonly LifeEventDefinition[], recentLives: readonly string[] = [], rng: Pick<RandomStream, 'next'> = sim.rng.events): LifeEventDefinition | undefined {
  const candidates = lifeEventCandidates(sim, defs, recentLives);
  if (candidates.length === 0) return undefined;
  const total = candidates.reduce((sum, c) => sum + c.weight, 0);
  let roll = rng.next() * total;
  for (const candidate of candidates) {
    roll -= candidate.weight;
    if (roll <= 0) return candidate.def;
  }
  return candidates[candidates.length - 1]!.def;
}

/** Why a choice is locked, or undefined when it can be taken. */
export function choiceBlocker(sim: Sim, choice: LifeEventChoice): string | undefined {
  const req = requirementsFor(choice);
  if (Object.keys(req).length === 0) return undefined;
  const s = sim.state;
  let reason: string | undefined;
  if (req.minCash !== undefined) {
    const required = sim.economy.convert(cashAmount(req.minCash, req.cashCurrency ?? 'GBP'), s.player.money.currency, s.day);
    if (s.player.money.units < required.units) reason = `Requires ${formatCash(sim, req.minCash, req.cashCurrency ?? 'GBP')} cash.`;
  }
  if (!reason && req.minMoneyWeeks !== undefined && moneyWeeks(sim) < req.minMoneyWeeks) reason = `Requires ${req.minMoneyWeeks} weeks of income.`;
  if (!reason && req.minFame !== undefined) {
    if (!meetsFameThreshold(sim, req.minFame)) reason = 'Not famous enough yet.';
  }
  if (!reason && req.minCrimeHeat !== undefined && s.player.paths.crime.heat < req.minCrimeHeat) reason = 'Not enough heat on you for that.';
  if (!reason && req.requiresPartner && !partnerOf(sim)) reason = 'Requires a partner.';
  if (!reason && req.requiresInPrison && s.player.paths.crime.busy !== 'prison') reason = 'Only available inside.';
  if (!reason && req.requiresPropertyCount !== undefined && (s.property?.owned.length ?? 0) < req.requiresPropertyCount) reason = `Requires ${req.requiresPropertyCount} owned ${req.requiresPropertyCount === 1 ? 'property' : 'properties'}.`;
  return reason ? choice.requirementsText ?? reason : undefined;
}

function formatCash(sim: Sim, amount: number, currency: Money['currency'] = sim.state.player.money.currency): string {
  // Intl knows "DEM" and "EUR" but not that one lineage switches symbol in 1948 and 2002.
  if (currency === 'DEM') return `${currencySymbol(currency, sim.state.day)}${Math.round(amount)}`;
  try {
    return new Intl.NumberFormat(localeOfRegion(sim.state.region), {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currencySymbol(currency, sim.state.day)}${Math.round(amount)}`;
  }
}

function choiceDeltas(choice: LifeEventChoice): z.infer<typeof ChoiceEffectsSchema> {
  return { ...choice.effects, ...Object.fromEntries(Object.entries({
    cashDelta: choice.cashDelta,
    fameDelta: choice.fameDelta,
    heatDelta: choice.heatDelta,
    stressDelta: choice.stressDelta,
    healthDelta: choice.healthDelta,
    partnerLoveDelta: choice.partnerLoveDelta,
    familyStandingDelta: choice.familyStandingDelta,
    crewLoyaltyDelta: choice.crewLoyaltyDelta,
    reputationTag: choice.reputationTag,
  }).filter(([, value]) => value !== undefined)) };
}

function applyDeltas(sim: Sim, deltas: z.infer<typeof ChoiceEffectsSchema>, currency: Money['currency'] = 'GBP'): void {
  const s = sim.state;
  const p = s.player;
  if (deltas.cashDelta !== undefined && deltas.cashDelta !== 0) addMoney(sim, inPurse(sim, deltas.cashDelta, currency));
  if (deltas.stressDelta !== undefined) p.stress = clamp(p.stress + deltas.stressDelta, 0, 100);
  if (deltas.healthDelta !== undefined) p.health = clamp(p.health + deltas.healthDelta, 0, 100);
  if (deltas.fameDelta !== undefined && p.paths.fame.active) {
    p.paths.fame.reputation = clamp((p.paths.fame.reputation ?? 50) + deltas.fameDelta, 0, 100);
  }
  if (deltas.heatDelta !== undefined) p.paths.crime.heat = clamp(p.paths.crime.heat + deltas.heatDelta, 0, 100);
  if (deltas.partnerLoveDelta !== undefined) {
    const partner = partnerOf(sim);
    if (partner) partner.relationship = clamp(partner.relationship + deltas.partnerLoveDelta, -100, 100);
  }
  if (deltas.familyStandingDelta !== undefined) {
    for (const member of Object.values(s.npcs)) {
      const isFamily = ['mother', 'father', 'sibling', 'grandparent', 'child'].includes(member.relation ?? '') || member.bond === 'spouse';
      if (isFamily && member.deathDay === undefined) member.relationship = clamp(member.relationship + deltas.familyStandingDelta, -100, 100);
    }
  }
  if (deltas.crewLoyaltyDelta !== undefined) {
    for (const member of p.paths.crime.crew ?? []) member.loyalty = clamp(member.loyalty + deltas.crewLoyaltyDelta, 0, 100);
  }
  if (deltas.reputationTag) {
    p.reputationTags ??= [];
    if (!p.reputationTags.includes(deltas.reputationTag)) p.reputationTags.push(deltas.reputationTag);
  }
}

function scheduleCallback(sim: Sim, def: LifeEventDefinition, callback: DelayedCallback | undefined, choice?: LifeEventChoice): void {
  if (!callback) return;
  const s = sim.state;
  const dueDay = callback.afterDays !== undefined ? s.day + callback.afterDays : addYears(s.day, callback.yearsLater ?? 1);
  const title = callback.title ?? callback.callbackHeadline ?? 'A consequence';
  const body = callback.body ?? callback.callbackBody ?? '';
  const id = callback.id ?? `${def.id}_${choice?.id ?? 'callback'}`;
  const instance: DelayedCallbackInstance = {
    id,
    eventId: def.id,
    callbackId: id,
    dueDay,
    title: write(sim, title),
    body: write(sim, body),
    effects: callback.effects,
    sourceTitle: lifeEventTitle(def),
    sourceDay: s.day,
    ...(choice ? { choiceLabel: write(sim, choice.label) } : {}),
    currency: eventCurrency(def),
    deltas: {
      cashDelta: callback.cashDelta,
      fameDelta: callback.fameDelta,
      heatDelta: callback.heatDelta,
      stressDelta: callback.stressDelta,
      healthDelta: callback.healthDelta,
    },
  };
  (s.delayedCallbacks ??= []).push(instance);
}

function presentedChoices(sim: Sim, def: LifeEventDefinition): CardChoice[] {
  return (def.choices ?? []).map((choice) => {
    const blocker = choiceBlocker(sim, choice);
    const hint = blocker ?? choice.requirementsText ?? (() => {
      const deltas = choiceDeltas(choice);
      const parts: string[] = [];
      if (deltas.cashDelta) parts.push(`${deltas.cashDelta > 0 ? '+' : ''}${formatCash(sim, deltas.cashDelta)}`);
      if (deltas.stressDelta) parts.push(`stress ${deltas.stressDelta > 0 ? '+' : ''}${deltas.stressDelta}`);
      return parts.join(' · ');
    })();
    return { id: choice.id, label: write(sim, choice.label), ...(hint ? { hint } : {}), ...(blocker ? { disabled: true } : {}) };
  });
}

/** Present a definition: record it, and either settle an old-style info event or show its choices. */
export function presentLifeEvent(sim: Sim, def: LifeEventDefinition): Card {
  const s = sim.state;
  const memory = memoryOf(sim);
  memory.fired[def.id] = s.day;
  memory.recent = [...memory.recent, def.id].slice(-16);
  const choices = presentedChoices(sim, def);
  const card = systemCard(sim, 'life_event', {
    title: write(sim, lifeEventTitle(def)),
    body: write(sim, def.body),
    category: def.category,
    interrupt: def.interrupt,
    significance: def.isWildcardShock ? 4 : 2,
    ...(choices.length ? { choices } : {}),
  });
  card.lifeEventId = def.id;
  card.wildcard = def.isWildcardShock;
  if (choices.length === 0) {
    applyEffects(sim, def.effects, {}, def.id);
    scheduleCallback(sim, def, def.delayedCallback);
  }
  return card;
}

/** Resolve a choice card created by presentLifeEvent. */
export function resolveLifeEventChoice(sim: Sim, def: LifeEventDefinition, choiceId: string): string {
  const choice = def.choices?.find((entry) => entry.id === choiceId);
  if (!choice) throw new Error(`unknown life-event choice ${choiceId} for ${def.id}`);
  const blocker = choiceBlocker(sim, choice);
  if (blocker) throw new Error(blocker);
  applyEffects(sim, def.effects, {}, def.id);
  applyDeltas(sim, choiceDeltas(choice), eventCurrency(def));
  scheduleCallback(sim, def, choice.delayedCallback ?? def.delayedCallback, choice);
  const text = choice.outcome ? write(sim, choice.outcome) : write(sim, choice.label);
  log(sim, {
    kind: 'system',
    title: write(sim, lifeEventTitle(def)),
    text: `${write(sim, def.body)} — ${write(sim, choice.label)}. ${text}`,
    significance: def.isWildcardShock ? 4 : 2,
    eventId: `life_event:${def.id}`,
  });
  return text;
}

/** Settle callbacks whose day has arrived. Returns the cards to queue (one per callback). */
export function tickDelayedCallbacks(sim: Sim): Card[] {
  const s = sim.state;
  const queue = s.delayedCallbacks;
  if (!queue || queue.length === 0) return [];
  const due = queue.filter((item) => item.dueDay <= s.day);
  if (due.length === 0) return [];
  s.delayedCallbacks = queue.filter((item) => item.dueDay > s.day);
  return due.map((item) => {
    applyEffects(sim, item.effects, {}, item.eventId);
    if (item.deltas) applyDeltas(sim, item.deltas, item.currency ?? 'GBP');
    const link = item.sourceDay !== undefined
      ? `In ${yearOfDay(item.sourceDay)}, “${item.sourceTitle ?? 'a past decision'}”${item.choiceLabel ? ` — ${item.choiceLabel}` : ''}. `
      : '';
    const body = `${link}${item.body}`;
    log(sim, { kind: 'system', title: item.title, text: body, significance: 2, eventId: `life_event_callback:${item.callbackId}` });
    return systemCard(sim, 'life_event_callback', {
      title: item.title,
      body,
      category: 'family',
      significance: 2,
    });
  });
}

export function pendingCallbacks(sim: Sim): DelayedCallbackInstance[] {
  return [...(sim.state.delayedCallbacks ?? [])].sort((a, b) => a.dueDay - b.dueDay);
}

export function lifeEventYear(sim: Sim, def: LifeEventDefinition): number | undefined {
  const day = memoryOf(sim).fired[def.id];
  return day === undefined ? undefined : yearOfDay(day);
}

/** Cash needed for a choice, for tests and UI copy. */
export function choiceCashRequirement(sim: Sim, choice: LifeEventChoice): Money | undefined {
  const req = requirementsFor(choice);
  if (req.minCash === undefined) return undefined;
  return sim.economy.convert(cashAmount(req.minCash, req.cashCurrency ?? 'GBP'), sim.state.player.money.currency, sim.state.day);
}
