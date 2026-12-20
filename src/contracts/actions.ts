/**
 * Shared action flow contract (docs/WORLD_SYSTEMS.md §9).
 *
 * Every meaningful action in the world — a player's choice, a story-card choice, an NPC's decision, an automatic
 * monthly change — is an ActionRequest. One resolver (src/engine/actions.ts) runs it through the handler its system
 * registered, applies the result, and files an Inbox entry: the internal destination for the result, which the UI
 * shows as the Inbox. Systems never resolve meaningful actions any other way.
 *
 * Law, Military, Spy, War, Politics, Business, Crime, Sport, Fame and ordinary life all share this flow, so a result
 * in one system (an unlawful order in a war) can create work in another (an incident → a court case) without any
 * system knowing the others' internals.
 *
 * THIS FILE IS PURE: types and Zod only. No engine state, DOM, React or Electron.
 */
import { z } from 'zod';
import { EffectSchema } from '../engine/eventTypes';
import { RNG_STREAMS } from '../engine/rng';
import { IncidentDraftSchema } from './incidents';

export const ACTION_SYSTEMS = ['life', 'law', 'military', 'spy', 'war', 'politics', 'business', 'crime', 'sport', 'fame'] as const;
export type ActionSystem = (typeof ACTION_SYSTEMS)[number];

/** Where the action came from. Every origin goes through the same resolver. */
export const ACTION_ORIGINS = ['player_choice', 'story_card', 'npc_decision', 'monthly_tick', 'follow_up'] as const;
export type ActionOrigin = (typeof ACTION_ORIGINS)[number];

/** Who acts: the player, a persistent NPC (by id), or the world itself (a monthly change, an institution). */
export const ActionActorSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('player') }),
  z.object({ type: z.literal('npc'), npcId: z.string().min(1) }),
  z.object({ type: z.literal('system'), name: z.string().min(1) }),
]);
export type ActionActor = z.infer<typeof ActionActorSchema>;

/** Plain values only, so requests save and replay exactly. Money goes in as a string of minor units. */
export const ActionInputValueSchema = z.union([z.string(), z.number(), z.boolean()]);
export const ActionInputsSchema = z.record(z.string(), ActionInputValueSchema);
export type ActionInputs = z.infer<typeof ActionInputsSchema>;

/** The people, places and records an action touches — the Inbox links to these. */
export const ActionRefsSchema = z.object({
  npcIds: z.array(z.string()).default([]),
  places: z.array(z.string()).default([]),
  incidentIds: z.array(z.string()).default([]),
  caseIds: z.array(z.string()).default([]),
  warIds: z.array(z.string()).default([]),
  businessIds: z.array(z.string()).default([]),
});
export type ActionRefs = z.infer<typeof ActionRefsSchema>;

export const ActionRequestSchema = z.object({
  /** Assigned by the resolver when absent. */
  id: z.string().optional(),
  system: z.enum(ACTION_SYSTEMS),
  /** The system's own action name, e.g. "declare_war", "take_case", "monthly_trade". */
  kind: z.string().regex(/^[a-z][a-z0-9_]*$/),
  actor: ActionActorSchema,
  origin: z.enum(ACTION_ORIGINS),
  inputs: ActionInputsSchema.default({}),
  /** The day it resolves; absent = now. A future day queues it. */
  day: z.number().int().optional(),
  /** The seeded stream its rolls come from (AGENTS.md §2.2). */
  stream: z.enum(RNG_STREAMS),
  refs: ActionRefsSchema.partial().optional(),
  /** The action that caused this one, for chains (an order → an incident → a trial). */
  causedBy: z.string().optional(),
});
export type ActionRequest = z.input<typeof ActionRequestSchema>;
export type ParsedActionRequest = z.output<typeof ActionRequestSchema>;

export const INBOX_TONES = ['good', 'bad', 'neutral', 'warning'] as const;
export type InboxTone = (typeof INBOX_TONES)[number];

/** What a handler wants the player told. Text comes from the writing engine or content packs, never hard-coded UI. */
export const InboxDraftSchema = z.object({
  title: z.string().min(1),
  text: z.string().min(1),
  tone: z.enum(INBOX_TONES).default('neutral'),
  /** 1 (texture) … 5 (life-changing): the UI sorts and badges by it. */
  importance: z.number().int().min(1).max(5).default(2),
});
export type InboxDraft = z.input<typeof InboxDraftSchema>;

/** A queued follow-up: resolves later through the same flow (a verdict date, a mission debrief, a peace talk). */
export const FollowUpSchema = z.object({
  afterDays: z.number().int().min(0),
  request: ActionRequestSchema.omit({ id: true, day: true, causedBy: true }),
});

/** What a handler returns. The resolver applies it; handlers may also change their own system's state directly. */
export const ActionOutcomeSchema = z.object({
  ok: z.boolean(),
  /** A short id for the outcome ("won", "refused", "peace_signed") — tests and story cards key off it. */
  outcome: z.string().min(1),
  /** Plain-words line for the screen that started it. */
  text: z.string().default(''),
  effects: z.array(EffectSchema).default([]),
  incidents: z.array(IncidentDraftSchema).default([]),
  followUps: z.array(FollowUpSchema).default([]),
  /** Omit for silent actions (most monthly ticks). */
  inbox: InboxDraftSchema.optional(),
  refs: ActionRefsSchema.partial().optional(),
  tags: z.array(z.string()).default([]),
  /** Plain return values for the caller (a new war's id, a refusal reason). Saved nowhere; not for display. */
  data: ActionInputsSchema.default({}),
});
export type ActionOutcome = z.input<typeof ActionOutcomeSchema>;
export type ParsedActionOutcome = z.output<typeof ActionOutcomeSchema>;

/** The Inbox: the internal destination for every action result the player should see. */
export const InboxEntrySchema = z.object({
  id: z.string(),
  day: z.number().int(),
  actionId: z.string(),
  system: z.enum(ACTION_SYSTEMS),
  title: z.string(),
  text: z.string(),
  tone: z.enum(INBOX_TONES),
  importance: z.number().int().min(1).max(5),
  refs: ActionRefsSchema,
  read: z.boolean(),
});
export type InboxEntry = z.infer<typeof InboxEntrySchema>;

/** One resolved action, kept (bounded) for the Chronicle, debugging and cross-system checks. */
export const ActionRecordSchema = z.object({
  id: z.string(),
  day: z.number().int(),
  system: z.enum(ACTION_SYSTEMS),
  kind: z.string(),
  actor: ActionActorSchema,
  origin: z.enum(ACTION_ORIGINS),
  ok: z.boolean(),
  outcome: z.string(),
  causedBy: z.string().optional(),
  incidentIds: z.array(z.string()),
});
export type ActionRecord = z.infer<typeof ActionRecordSchema>;

/** Saved state for the flow (optional in older saves). */
export interface ActionFlowState {
  /** Queued requests, resolved in (day, id) order. */
  pending: (ParsedActionRequest & { id: string; day: number })[];
  /** The latest resolved actions, newest last; capped by the resolver. */
  history: ActionRecord[];
  inbox: InboxEntry[];
}
