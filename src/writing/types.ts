/**
 * Procedural writing: the text-template syntax and grammar packs.
 *
 * ONE syntax everywhere (AGENTS.md §4). Every dynamic piece of text sits inside double braces:
 *
 *   {{player.firstName}}            data from the simulation (root must be one of DATA_ROOTS)
 *   {{npc.firstName:possessive}}    data + filters, chained with ':'  (e.g. {{role.mother.firstName:cap}})
 *   {{walked|wandered|drifted}}     inline alternatives, one picked by the text RNG stream (empty option allowed)
 *   {{@street_weather}}             expand a named grammar rule
 *   {{uk:pavement|us:sidewalk}}     region-specific wording (both uk: and us: required)
 *
 * Plain text outside braces is literal. Single braces are fine; stray "{{" or "}}" is an error.
 * Braces cannot nest: to vary text that contains data, put it in a grammar rule and reference it with {{@rule}}.
 */
import { z } from 'zod';
import { ConditionSchema, dataPathError } from '../engine/conditionTypes';

export const TEXT_FILTERS = [
  'cap', // Capitalise first letter
  'upper',
  'lower',
  'possessive', // James → James', Anna → Anna's
  'ordinal', // 3 → 3rd
  'plural', // naive English plural
  'money', // format integer minor units in the era's currency (£sd before 15 Feb 1971)
  'date', // era/region-appropriate date
  'year',
  'he', // pronoun forms from the subject's pronouns: he/she/they
  'him', // him/her/them
  'his', // his/her/their
] as const;
export type TextFilter = (typeof TEXT_FILTERS)[number];

export const RULE_NAME_RE = /^[a-z][a-z0-9_]*$/;
export const REGIONS = ['uk', 'us'] as const;
export type Region = (typeof REGIONS)[number];

export type TemplateSegment =
  | { type: 'text'; value: string }
  | { type: 'data'; path: string; filters: TextFilter[] }
  | { type: 'rule'; name: string }
  | { type: 'alt'; options: string[] }
  | { type: 'region'; uk: string; us: string };

export interface TemplateParseResult {
  segments: TemplateSegment[];
  errors: string[];
}

const TOKEN_RE = /\{\{([^{}]*)\}\}/g;

function classifyToken(raw: string, errors: string[]): TemplateSegment | null {
  const inner = raw.trim();
  if (inner.length === 0) {
    errors.push('empty placeholder "{{}}"');
    return null;
  }

  // Grammar rule reference
  if (inner.startsWith('@')) {
    const name = inner.slice(1);
    if (!RULE_NAME_RE.test(name)) {
      errors.push(`invalid rule name "{{${inner}}}" (rules are lower_snake_case, e.g. {{@street_weather}})`);
      return null;
    }
    return { type: 'rule', name };
  }

  const parts = inner.split('|');
  const regionParts = parts.filter((p) => /^\s*(uk|us):/.test(p));

  // Region-specific wording
  if (regionParts.length > 0) {
    if (regionParts.length !== parts.length) {
      errors.push(`"{{${inner}}}" mixes region options with plain options; use {{uk:...|us:...}}`);
      return null;
    }
    const map: Partial<Record<Region, string>> = {};
    for (const p of parts) {
      const m = /^\s*(uk|us):(.*)$/s.exec(p)!;
      const region = m[1] as Region;
      if (map[region] !== undefined) {
        errors.push(`"{{${inner}}}" repeats region "${region}"`);
        return null;
      }
      map[region] = m[2]!;
    }
    if (map.uk === undefined || map.us === undefined) {
      errors.push(`"{{${inner}}}" needs both a uk: and a us: option`);
      return null;
    }
    return { type: 'region', uk: map.uk, us: map.us };
  }

  // Inline alternatives
  if (parts.length > 1) return { type: 'alt', options: parts };

  // Data path with optional filters
  const [path, ...filters] = inner.split(':').map((s) => s.trim());
  const pathErr = dataPathError(path!);
  if (pathErr) {
    errors.push(`${pathErr} in "{{${inner}}}"`);
    return null;
  }
  for (const f of filters) {
    if (!(TEXT_FILTERS as readonly string[]).includes(f)) {
      errors.push(`unknown filter ":${f}" in "{{${inner}}}" (allowed: ${TEXT_FILTERS.join(', ')})`);
      return null;
    }
  }
  return { type: 'data', path: path!, filters: filters as TextFilter[] };
}

/** Parse a template string into segments, collecting every syntax error. */
export function parseTemplate(template: string): TemplateParseResult {
  const segments: TemplateSegment[] = [];
  const errors: string[] = [];
  let last = 0;

  const pushText = (value: string) => {
    if (value.length === 0) return;
    if (value.includes('{{') || value.includes('}}')) {
      errors.push(`unbalanced or nested braces near "${value.slice(0, 40)}"`);
    }
    segments.push({ type: 'text', value });
  };

  for (const m of template.matchAll(TOKEN_RE)) {
    pushText(template.slice(last, m.index));
    const seg = classifyToken(m[1]!, errors);
    if (seg) segments.push(seg);
    last = m.index + m[0].length;
  }
  pushText(template.slice(last));
  return { segments, errors };
}

/** Names of all grammar rules referenced by a template. */
export function referencedRules(template: string): string[] {
  return parseTemplate(template)
    .segments.filter((s): s is Extract<TemplateSegment, { type: 'rule' }> => s.type === 'rule')
    .map((s) => s.name);
}

/** A string in the template syntax. Validated at load time; errors list every problem in the string. */
export const TextTemplateSchema = z
  .string()
  .min(1, 'text cannot be empty')
  .superRefine((value, ctx) => {
    for (const message of parseTemplate(value).errors) ctx.addIssue({ code: 'custom', message });
  });
export type TextTemplate = z.infer<typeof TextTemplateSchema>;

export const YearRangeSchema = z
  .strictObject({
    from: z.int().min(1900).max(2200).optional(),
    to: z.int().min(1900).max(2200).optional(),
  })
  .refine((r) => r.from === undefined || r.to === undefined || r.from <= r.to, 'from must be <= to');
export type YearRange = z.infer<typeof YearRangeSchema>;

/** One option for a grammar rule: either a bare template, or a template with weight/conditions. */
export const GrammarVariantSchema = z.union([
  TextTemplateSchema,
  z.strictObject({
    text: TextTemplateSchema,
    /** Relative weight (default 1). */
    weight: z.number().positive().default(1),
    /** Only used when this condition holds. */
    when: ConditionSchema.optional(),
    /** Only used in these in-game years (era vocabulary). */
    years: YearRangeSchema.optional(),
    /** Only used in this region. */
    region: z.enum(REGIONS).optional(),
  }),
]);
export type GrammarVariant = z.infer<typeof GrammarVariantSchema>;

export const GrammarPackSchema = z.strictObject({
  kind: z.literal('grammar'),
  id: z.string().regex(RULE_NAME_RE, 'pack ids are lower_snake_case'),
  description: z.string().optional(),
  /** Rule name → list of variants. Rule names are global across all grammar packs and must be unique. */
  rules: z.record(z.string().regex(RULE_NAME_RE, 'rule names are lower_snake_case'), z.array(GrammarVariantSchema).min(1)),
});
export type GrammarPack = z.infer<typeof GrammarPackSchema>;
