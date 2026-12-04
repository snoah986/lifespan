/**
 * Context-filtered life events (LifeEventDefinition): trigger conditions, weighted selection that avoids repeating the
 * previous life's sequence, and a delayed-callback queue for consequences that land later.
 *
 * Content lives in `kind: life_events` packs. This module validates the definitions, decides which ones the current
 * life qualifies for, presents one as a card, and settles callbacks when their day arrives.
 */
import { z } from 'zod';
import { yearOfDay, yearsBetween, type Day } from './calendar';
import { applyEffects, log, stageForAge, systemCard } from './events';
import { ConditionSchema } from './conditionTypes';
import { CitySchema, IdSchema } from '../world/historyTypes';
import { TextTemplateSchema } from '../writing/types';
import { check, playerAge, write, type Sim } from './sim';
import type { Card } from './state';
import { EVENT_CATEGORIES, INTERRUPT_CATEGORIES, LIFE_STAGES, EffectSchema } from './eventTypes';

const TriggerSchema = z
  .strictObject({
    stages: z.array(z.enum(LIFE_STAGES)).optional(),
    age: z.strictObject({ min: z.int().min(0).max(130), max: z.int().min(0).max(130) }).optional(),
    cities: z.array(CitySchema).optional(),
    /** Every condition must hold. */
    all: z.array(ConditionSchema).default([]),
    /** At least one must hold (empty = no requirement). */
    any: z.array(ConditionSchema).default([]),
    /** Player cash, in weeks of average earnings. */
    minMoneyWeeks: z.number().nonnegative().optional(),
    maxMoneyWeeks: z.number().nonnegative().optional(),
  })
  .superRefine((t, ctx) => {
    if (t.age && t.age.min > t.age.max) ctx.addIssue({ code: 'custom', message: 'age.min must be <= age.max', path: ['age'] });
  });

const DelayedCallbackSchema = z.strictObject({
  /** Stable id for the callback, unique within the event (and the pack, by convention). */
  id: IdSchema,
  afterDays: z.int().min(1).max(3650),
  title: TextTemplateSchema,
  body: TextTemplateSchema,
  effects: z.array(EffectSchema).default([]),
});

export const LifeEventDefinitionSchema = z.strictObject({
  id: IdSchema,
  category: z.enum(EVENT_CATEGORIES),
  title: TextTemplateSchema,
  body: TextTemplateSchema,
  /** Relative frequency among the events this life qualifies for. */
  weight: z.number().positive().default(1),
  /** Minimum years before it can fire again in the same life. */
  cooldownYears: z.number().nonnegative().optional(),
  oncePerLife: z.boolean().default(false),
  interrupt: z.enum(INTERRUPT_CATEGORIES).default('none'),
  triggers: TriggerSchema,
  /** Applied when the event is presented. */
  effects: z.array(EffectSchema).default([]),
  /** A consequence that lands after a delay, queued in the save. */
  delayedCallback: DelayedCallbackSchema.optional(),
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

export interface DelayedCallbackInstance {
  id: string;
  eventId: string;
  callbackId: string;
  dueDay: Day;
  title: string;
  body: string;
  effects: DelayedCallback['effects'];
}

export interface LifeEventMemory {
  /** Event id → day it last fired (kept for cooldowns and the observer). */
  fired: Record<string, Day>;
  /** The last few ids fired, most recent last. */
  recent: string[];
}

function memoryOf(sim: Sim): LifeEventMemory {
  return (sim.state.lifeEvents ??= { fired: {}, recent: [] });
}

function weeksOfCash(sim: Sim): number {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (awe.units <= 0n) return 0;
  return Number(sim.state.player.money.units) / Number(awe.units);
}

/** Does the current life meet this definition's triggers right now? */
export function lifeEventEligible(sim: Sim, def: LifeEventDefinition): boolean {
  const s = sim.state;
  const { triggers } = def;
  const age = playerAge(sim);
  if (triggers.stages && !triggers.stages.includes(stageForAge(age))) return false;
  if (triggers.age && (age < triggers.age.min || age > triggers.age.max)) return false;
  if (triggers.cities && !triggers.cities.includes(s.city)) return false;
  const weeks = weeksOfCash(sim);
  if (triggers.minMoneyWeeks !== undefined && weeks < triggers.minMoneyWeeks) return false;
  if (triggers.maxMoneyWeeks !== undefined && weeks > triggers.maxMoneyWeeks) return false;
  if (!triggers.all.every((cond) => check(sim, cond))) return false;
  if (triggers.any.length > 0 && !triggers.any.some((cond) => check(sim, cond))) return false;
  const fired = memoryOf(sim).fired[def.id];
  if (fired !== undefined) {
    if (def.oncePerLife) return false;
    if (def.cooldownYears !== undefined && yearsBetween(fired, s.day) < def.cooldownYears) return false;
  }
  return true;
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

export function pickLifeEvent(sim: Sim, defs: readonly LifeEventDefinition[], recentLives: readonly string[] = []): LifeEventDefinition | undefined {
  const candidates = lifeEventCandidates(sim, defs, recentLives);
  if (candidates.length === 0) return undefined;
  const total = candidates.reduce((sum, c) => sum + c.weight, 0);
  let roll = sim.rng.events.next() * total;
  for (const candidate of candidates) {
    roll -= candidate.weight;
    if (roll <= 0) return candidate.def;
  }
  return candidates[candidates.length - 1]!.def;
}

/** Present a definition: record it, apply immediate effects and schedule its delayed callback. */
export function presentLifeEvent(sim: Sim, def: LifeEventDefinition): Card {
  const s = sim.state;
  const memory = memoryOf(sim);
  memory.fired[def.id] = s.day;
  memory.recent = [...memory.recent, def.id].slice(-16);
  applyEffects(sim, def.effects, {}, def.id);
  if (def.delayedCallback) {
    (s.delayedCallbacks ??= []).push({
      id: def.delayedCallback.id,
      eventId: def.id,
      callbackId: def.delayedCallback.id,
      dueDay: s.day + def.delayedCallback.afterDays,
      title: write(sim, def.delayedCallback.title),
      body: write(sim, def.delayedCallback.body),
      effects: def.delayedCallback.effects,
    });
  }
  log(sim, { kind: 'system', title: def.title, text: write(sim, def.body), significance: 2, eventId: `life_event:${def.id}` });
  return systemCard(sim, 'life_event', {
    title: write(sim, def.title),
    body: write(sim, def.body),
    category: def.category,
    interrupt: def.interrupt,
    significance: 2,
  });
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
    log(sim, { kind: 'system', title: item.title, text: item.body, significance: 2, eventId: `life_event_callback:${item.callbackId}` });
    return systemCard(sim, 'life_event_callback', {
      title: item.title,
      body: item.body,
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
