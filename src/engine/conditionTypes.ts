/**
 * Conditions: a small, data-only predicate language used by events, choices, outcomes, grammar variants and history.
 * Content authors write them as plain YAML/JSON objects, e.g.
 *
 *   when:
 *     all:
 *       - { path: player.age, op: '>=', value: 13 }
 *       - { path: player.attributes.courage, op: '>', value: 12 }
 *       - { notFlag: ran_away_once }
 */
import { z } from 'zod';

/** Allowed root names for data paths (in conditions and `{{...}}` placeholders). Catches typos at load time. */
export const DATA_ROOTS = [
  'player', // the playable character
  'npc', // the event's first role (shorthand)
  'role', // named roles: role.<roleId>.<field>
  'family', // family-level data (surname, reputation, generation)
  'household',
  'job',
  'school',
  'neighbourhood',
  'city',
  'country',
  'world', // world/economy state
  'politics', // campaigns, offices, standing and bills (state.politics)
  'date', // in-game date pieces
  'year',
  'age',
  'event', // the current event
  'choice', // the chosen option
  'ancestor', // a previous generation
  'heirloom',
  'minigame',
] as const;
export type DataRoot = (typeof DATA_ROOTS)[number];

export const DATA_PATH_RE = /^[a-z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)*$/;

export function dataPathError(path: string): string | null {
  if (!DATA_PATH_RE.test(path)) return `invalid data path "${path}" (use dotted names like player.firstName)`;
  const root = path.split('.')[0]!;
  if (!(DATA_ROOTS as readonly string[]).includes(root)) {
    return `unknown data root "${root}" in "${path}" (allowed: ${DATA_ROOTS.join(', ')})`;
  }
  return null;
}

export const DataPathSchema = z.string().superRefine((path, ctx) => {
  const err = dataPathError(path);
  if (err) ctx.addIssue({ code: 'custom', message: err });
});

export const FlagNameSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/, 'flag names are lower_snake_case');

const Scalar = z.union([z.number(), z.string(), z.boolean()]);

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { path: string; op: '==' | '!=' | '<' | '<=' | '>' | '>='; value: number | string | boolean }
  | { path: string; op: 'in' | 'not_in'; value: (number | string)[] }
  | { flag: string }
  | { notFlag: string };

export const ConditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.strictObject({ all: z.array(ConditionSchema).min(1) }),
    z.strictObject({ any: z.array(ConditionSchema).min(1) }),
    z.strictObject({ not: ConditionSchema }),
    z.strictObject({
      path: DataPathSchema,
      op: z.enum(['==', '!=', '<', '<=', '>', '>=']),
      value: Scalar,
    }),
    z.strictObject({
      path: DataPathSchema,
      op: z.enum(['in', 'not_in']),
      value: z.array(z.union([z.number(), z.string()])).min(1),
    }),
    z.strictObject({ flag: FlagNameSchema }),
    z.strictObject({ notFlag: FlagNameSchema }),
  ]),
);
