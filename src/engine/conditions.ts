/** Evaluate data-only Condition objects (see conditionTypes.ts) against the simulation. Pure. */
import type { Condition } from './conditionTypes';

export interface ConditionScope {
  /** Resolve a dotted data path, e.g. "player.age". Undefined if it doesn't exist. */
  resolve(path: string): unknown;
  hasFlag(flag: string): boolean;
}

function asComparable(v: unknown): number | string | boolean | undefined {
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'bigint') return Number(v);
  return undefined;
}

export function evalCondition(cond: Condition | undefined, scope: ConditionScope): boolean {
  if (cond === undefined) return true;
  if ('all' in cond) return cond.all.every((c) => evalCondition(c, scope));
  if ('any' in cond) return cond.any.some((c) => evalCondition(c, scope));
  if ('not' in cond) return !evalCondition(cond.not, scope);
  if ('flag' in cond) return scope.hasFlag(cond.flag);
  if ('notFlag' in cond) return !scope.hasFlag(cond.notFlag);

  const actual = asComparable(scope.resolve(cond.path));
  if (cond.op === 'in' || cond.op === 'not_in') {
    const found = actual !== undefined && (cond.value as (string | number)[]).includes(actual as string | number);
    return cond.op === 'in' ? found : !found;
  }
  if (actual === undefined) return cond.op === '!=';
  const expected = cond.value;
  switch (cond.op) {
    case '==':
      return actual === expected;
    case '!=':
      return actual !== expected;
    case '<':
      return actual < expected;
    case '<=':
      return actual <= expected;
    case '>':
      return actual > expected;
    case '>=':
      return actual >= expected;
  }
}
