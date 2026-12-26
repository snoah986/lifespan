/**
 * The shared action flow (contracts/actions.ts, docs/WORLD_SYSTEMS.md §9).
 *
 * Every meaningful action — player choice, story-card choice, NPC decision, automatic monthly change — goes through
 * resolveAction(). Systems register one handler per action kind. The resolver:
 *   1. validates the request and gives it an id and a day (a future day queues it);
 *   2. runs the handler with the request's own seeded stream;
 *   3. applies the outcome's effects, records its incidents, queues its follow-ups;
 *   4. files an Inbox entry (the internal destination for results) when the outcome asks for one;
 *   5. keeps a bounded history record.
 * Queued actions resolve in (day, id) order from Game.advance via runDueActions().
 */
import {
  ActionOutcomeSchema,
  ActionRequestSchema,
  type ActionFlowState,
  type ActionRecord,
  type ActionRefs,
  type ActionRequest,
  type ActionSystem,
  type InboxEntry,
  type ParsedActionOutcome,
  type ParsedActionRequest,
} from '../contracts/actions';
import type { Incident } from '../contracts/incidents';
import type { Day } from './calendar';
import { applyEffects } from './events';
import type { RandomStream } from './rng';
import { newId, type Sim } from './sim';

/** History kept in the save; older records drop off (the Chronicle reads the log, not this). */
export const ACTION_HISTORY_CAP = 2000;
/** Safety valve: never resolve more than this many queued actions in one advance. */
export const MAX_DUE_PER_ADVANCE = 500;

export type QueuedRequest = ParsedActionRequest & { id: string; day: Day };
export type ActionHandler = (sim: Sim, request: QueuedRequest, rng: RandomStream) => import('../contracts/actions').ActionOutcome;

export interface ActionResolution {
  id: string;
  /** True when the request was for a future day and is waiting in the queue. */
  queued: boolean;
  outcome?: ParsedActionOutcome;
  inbox?: InboxEntry;
  incidents: Incident[];
}

// `events`, `economy` and `lawmaking` register handlers while the engine's import graph is still
// resolving. `var` is intentional here: module bindings for it exist before dependency evaluation,
// so registrations in that cycle cannot hit a temporal-dead-zone error.
var handlers: Map<string, ActionHandler> | undefined;
function handlerStore(): Map<string, ActionHandler> {
  handlers ??= new Map<string, ActionHandler>();
  return handlers;
}
function keyOf(system: ActionSystem, kind: string): string {
  return `${system}.${kind}`;
}

/** Register the handler for one action kind. Each system calls this once per kind at module load. */
export function registerActionHandler(system: ActionSystem, kind: string, handler: ActionHandler): void {
  handlerStore().set(keyOf(system, kind), handler);
}

export function hasActionHandler(system: ActionSystem, kind: string): boolean {
  return handlers?.has(keyOf(system, kind)) ?? false;
}

/** The flow's saved state, created on first use (older saves have none). */
export function actionFlow(sim: Pick<Sim, 'state'>): ActionFlowState {
  const s = sim.state;
  s.actions ??= { pending: [], history: [], inbox: [] };
  return s.actions;
}

function mergeRefs(...parts: (Partial<ActionRefs> | undefined)[]): ActionRefs {
  const out: ActionRefs = { npcIds: [], places: [], incidentIds: [], caseIds: [], warIds: [], businessIds: [] };
  for (const part of parts) {
    if (!part) continue;
    for (const key of Object.keys(out) as (keyof ActionRefs)[]) {
      for (const value of part[key] ?? []) if (!out[key].includes(value)) out[key].push(value);
    }
  }
  return out;
}

function queue(sim: Sim, request: QueuedRequest): void {
  const flow = actionFlow(sim);
  flow.pending.push(request);
  flow.pending.sort((a, b) => a.day - b.day || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function resolveNow(sim: Sim, request: QueuedRequest): ActionResolution {
  const handler = handlers?.get(keyOf(request.system, request.kind));
  if (!handler) throw new Error(`No action handler registered for ${request.system}.${request.kind}`);
  const s = sim.state;
  const flow = actionFlow(sim);
  const written = s.log.length;
  const outcome = ActionOutcomeSchema.parse(handler(sim, request, sim.rng[request.stream]));

  if (outcome.effects.length) applyEffects(sim, outcome.effects, {}, undefined);

  const incidents: Incident[] = outcome.incidents.map((draft) => ({
    ...draft,
    id: newId(sim, 'inc'),
    day: request.day,
    actionId: request.id,
    status: draft.evidence.length ? 'reported' : 'unreported',
    evidence: draft.evidence.map((e) => ({ ...e, id: newId(sim, 'ev') })),
  }));
  if (incidents.length) {
    (s.incidents ??= []).push(...incidents);
    // What the handler wrote in the life story is about what it put on file.
    for (const entry of s.log.slice(written)) entry.threads = [...new Set([...(entry.threads ?? []), ...incidents.map((i) => i.id)])];
  }

  for (const follow of outcome.followUps) {
    queue(sim, { ...follow.request, id: newId(sim, 'act'), day: request.day + follow.afterDays, causedBy: request.id, origin: 'follow_up' });
  }

  const refs = mergeRefs(request.refs, outcome.refs, { incidentIds: incidents.map((i) => i.id) });
  let inbox: InboxEntry | undefined;
  if (outcome.inbox) {
    inbox = {
      id: newId(sim, 'inbox'),
      day: request.day,
      actionId: request.id,
      system: request.system,
      title: outcome.inbox.title,
      text: outcome.inbox.text,
      tone: outcome.inbox.tone,
      importance: outcome.inbox.importance,
      refs,
      read: false,
    };
    flow.inbox.push(inbox);
  }

  const record: ActionRecord = {
    id: request.id,
    day: request.day,
    system: request.system,
    kind: request.kind,
    actor: request.actor,
    origin: request.origin,
    ok: outcome.ok,
    outcome: outcome.outcome,
    ...(request.causedBy ? { causedBy: request.causedBy } : {}),
    incidentIds: incidents.map((i) => i.id),
  };
  flow.history.push(record);
  if (flow.history.length > ACTION_HISTORY_CAP) flow.history.splice(0, flow.history.length - ACTION_HISTORY_CAP);

  return { id: request.id, queued: false, outcome, ...(inbox ? { inbox } : {}), incidents };
}

/** Resolve one action now, or queue it if its day is in the future. Throws on an invalid request or unknown kind. */
export function resolveAction(sim: Sim, request: ActionRequest): ActionResolution {
  const parsed = ActionRequestSchema.parse(request);
  const full: QueuedRequest = { ...parsed, id: parsed.id ?? newId(sim, 'act'), day: parsed.day ?? sim.state.day };
  if (!hasActionHandler(full.system, full.kind)) throw new Error(`No action handler registered for ${full.system}.${full.kind}`);
  if (full.day > sim.state.day) {
    queue(sim, full);
    return { id: full.id, queued: true, incidents: [] };
  }
  return resolveNow(sim, full);
}

/** Resolve every queued action due on or before `upTo`, oldest first. Follow-ups that fall due in the window run too. */
export function runDueActions(sim: Sim, upTo: Day = sim.state.day): ActionResolution[] {
  const flow = actionFlow(sim);
  const out: ActionResolution[] = [];
  while (out.length < MAX_DUE_PER_ADVANCE && flow.pending.length && flow.pending[0]!.day <= upTo) {
    const next = flow.pending.shift()!;
    // A kind with no handler (an older save after a system was renamed) is dropped rather than crashing the life.
    if (!hasActionHandler(next.system, next.kind)) continue;
    out.push(resolveNow(sim, next));
  }
  return out;
}

/** Inbox helpers: the engine owns the read flag; the UI only calls these. */
export function actionInbox(sim: Pick<Sim, 'state'>): InboxEntry[] {
  return sim.state.actions?.inbox ?? [];
}

export function markActionInboxRead(sim: Pick<Sim, 'state'>, read: boolean, id?: string): void {
  for (const entry of actionFlow(sim).inbox) if (id === undefined || entry.id === id) entry.read = read;
}

export function unreadActionInboxCount(sim: Pick<Sim, 'state'>): number {
  return actionInbox(sim).reduce((n, entry) => n + (entry.read ? 0 : 1), 0);
}
