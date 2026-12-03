/**
 * Procedural writing engine v1: renders `{{...}}` templates (syntax in ./types.ts) against simulation data.
 *
 * - Data:         {{player.firstName}}         resolved through `ctx.resolve`
 * - Filters:      {{npc.firstName:possessive}}  see applyFilter
 * - Alternatives: {{walked|wandered}}          picked with the text RNG stream
 * - Region:       {{uk:pavement|us:sidewalk}}  by ctx.region
 * - Rules:        {{@street_weather}}          weighted pick among eligible variants, with anti-repetition
 *
 * Uses only the `text` RNG stream, so wording never affects gameplay (AGENTS.md invariant 2).
 */
import { formatDate, yearOfDay, type Day } from '../engine/calendar';
import { evalCondition } from '../engine/conditions';
import type { RandomStream } from '../engine/rng';
import { formatMoney, type Money } from '../engine/money';
import { parseTemplate, type GrammarVariant, type Region, type TemplateSegment, type TextFilter } from './types';

/** Something a pronoun filter can be applied to. */
export interface PersonLike {
  pronouns: 'he' | 'she' | 'they';
  displayName?: string;
  fullName?: string;
  firstName?: string;
}

export interface TextContext {
  region: Region;
  date: Day;
  rng: RandomStream;
  resolve(path: string): unknown;
  hasFlag(flag: string): boolean;
  rules: ReadonlyMap<string, readonly GrammarVariant[]>;
  /** Optional anti-repetition memory, shared across a save. */
  memory?: RepetitionMemory;
}

export interface RenderResult {
  text: string;
  /** Data paths or rules that could not be resolved (rendered as "…"). */
  missing: string[];
}

const MAX_DEPTH = 12;

/** Remembers recently used grammar variants so the same sentence doesn't appear twice in a row. */
export class RepetitionMemory {
  private readonly recent = new Map<string, number[]>();
  constructor(private readonly window = 3) {}

  penalty(rule: string, index: number): number {
    const list = this.recent.get(rule);
    if (!list) return 1;
    const pos = list.lastIndexOf(index);
    if (pos === -1) return 1;
    return list.length - pos <= 1 ? 0.05 : 0.25;
  }

  note(rule: string, index: number): void {
    const list = this.recent.get(rule) ?? [];
    list.push(index);
    if (list.length > this.window) list.shift();
    this.recent.set(rule, list);
  }

  toJSON(): Record<string, number[]> {
    return Object.fromEntries(this.recent);
  }

  static fromJSON(data: Record<string, number[]>, window = 3): RepetitionMemory {
    const m = new RepetitionMemory(window);
    for (const [k, v] of Object.entries(data)) m.recent.set(k, [...v]);
    return m;
  }
}

const isMoney = (v: unknown): v is Money =>
  typeof v === 'object' && v !== null && 'currency' in v && 'units' in v && typeof (v as Money).units === 'bigint';

const isPerson = (v: unknown): v is PersonLike => typeof v === 'object' && v !== null && 'pronouns' in v;

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

function plural(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

const PRONOUNS = {
  he: { he: 'he', him: 'him', his: 'his' },
  she: { he: 'she', him: 'her', his: 'her' },
  they: { he: 'they', him: 'them', his: 'their' },
} as const;

function valueToString(v: unknown, ctx: TextContext): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean') return String(v);
  if (isMoney(v)) return formatMoney(v, { date: ctx.date });
  if (isPerson(v)) return v.displayName ?? v.fullName ?? v.firstName ?? '';
  return String(v);
}

function applyFilter(value: unknown, filter: TextFilter, ctx: TextContext): unknown {
  switch (filter) {
    case 'he':
    case 'him':
    case 'his':
      return isPerson(value) ? PRONOUNS[value.pronouns][filter] : value;
    case 'money':
      return isMoney(value) ? formatMoney(value, { date: ctx.date }) : value;
    case 'date':
      return typeof value === 'number' ? formatDate(value, ctx.region) : value;
    case 'year':
      return typeof value === 'number' ? String(yearOfDay(value)) : value;
    case 'ordinal':
      return typeof value === 'number' ? ordinal(value) : value;
    default: {
      const s = valueToString(value, ctx);
      switch (filter) {
        case 'cap':
          return s.charAt(0).toUpperCase() + s.slice(1);
        case 'upper':
          return s.toUpperCase();
        case 'lower':
          return s.toLowerCase();
        case 'possessive':
          return s.length === 0 ? s : /s$/i.test(s) ? `${s}'` : `${s}'s`;
        case 'plural':
          return plural(s);
      }
    }
  }
}

function variantText(v: GrammarVariant): string {
  return typeof v === 'string' ? v : v.text;
}

function pickVariant(name: string, ctx: TextContext): string | undefined {
  const variants = ctx.rules.get(name);
  if (!variants) return undefined;
  const year = yearOfDay(ctx.date);
  const eligible: { item: number; weight: number }[] = [];
  variants.forEach((v, i) => {
    if (typeof v !== 'string') {
      if (v.region && v.region !== ctx.region) return;
      if (v.years?.from !== undefined && year < v.years.from) return;
      if (v.years?.to !== undefined && year > v.years.to) return;
      if (!evalCondition(v.when, ctx)) return;
    }
    const base = typeof v === 'string' ? 1 : v.weight;
    eligible.push({ item: i, weight: base * (ctx.memory?.penalty(name, i) ?? 1) });
  });
  if (eligible.length === 0) return undefined;
  const index = ctx.rng.weighted(eligible);
  ctx.memory?.note(name, index);
  return variantText(variants[index]!);
}

function renderSegments(segments: TemplateSegment[], ctx: TextContext, depth: number, missing: string[]): string {
  let out = '';
  for (const seg of segments) {
    switch (seg.type) {
      case 'text':
        out += seg.value;
        break;
      case 'alt':
        out += ctx.rng.pick(seg.options);
        break;
      case 'region':
        out += seg[ctx.region];
        break;
      case 'data': {
        let value = ctx.resolve(seg.path);
        if (value === undefined) {
          missing.push(seg.path);
          out += '…';
          break;
        }
        for (const f of seg.filters) value = applyFilter(value, f, ctx);
        out += valueToString(value, ctx);
        break;
      }
      case 'rule': {
        if (depth >= MAX_DEPTH) {
          missing.push(`@${seg.name} (too deep)`);
          break;
        }
        const chosen = pickVariant(seg.name, ctx);
        if (chosen === undefined) {
          missing.push(`@${seg.name}`);
          break;
        }
        out += renderSegments(parseTemplate(chosen).segments, ctx, depth + 1, missing);
        break;
      }
    }
  }
  return out;
}

/** Tidy whitespace left by empty alternatives/rules: collapse doubles, fix space before punctuation. */
function tidy(s: string): string {
  return s
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.;:!?])/g, '$1')
    .trim();
}

export function renderTemplate(template: string, ctx: TextContext): RenderResult {
  const missing: string[] = [];
  const text = tidy(renderSegments(parseTemplate(template).segments, ctx, 0, missing));
  return { text, missing };
}

/** Convenience: render and return just the text. */
export function render(template: string, ctx: TextContext): string {
  return renderTemplate(template, ctx).text;
}
