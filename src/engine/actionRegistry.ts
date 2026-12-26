/**
 * Who answers which action. Kept apart from actions.ts, and importing nothing at runtime, because systems register
 * themselves while the modules around them are still loading: this one is always ready first.
 */
import type { ActionOutcome, ActionSystem, ParsedActionRequest } from '../contracts/actions';
import type { Day } from './calendar';
import type { RandomStream } from './rng';
import type { Sim } from './sim';

export type QueuedRequest = ParsedActionRequest & { id: string; day: Day };
export type ActionHandler = (sim: Sim, request: QueuedRequest, rng: RandomStream) => ActionOutcome;

const handlers = new Map<string, ActionHandler>();
const keyOf = (system: ActionSystem, kind: string): string => `${system}.${kind}`;

/** Register the handler for one action kind. Each system calls this once per kind at module load. */
export function registerActionHandler(system: ActionSystem, kind: string, handler: ActionHandler): void {
  handlers.set(keyOf(system, kind), handler);
}
export const hasActionHandler = (system: ActionSystem, kind: string): boolean => handlers.has(keyOf(system, kind));
export const actionHandler = (system: ActionSystem, kind: string): ActionHandler | undefined => handlers.get(keyOf(system, kind));
