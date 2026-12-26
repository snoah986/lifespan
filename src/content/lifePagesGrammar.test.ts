/**
 * C-LP-01: grammar packs for Life pages exist, cover every career door and era,
 * provide chapter titles and health words without numeric stats.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { CAREERS } from '../data/careers';

type Variant = string | { text: string; years?: { from?: number; to?: number }; region?: string };
type GrammarFile = { kind: string; id: string; rules: Record<string, Variant[]> };

function loadGrammar(name: string): GrammarFile {
  const path = resolve(process.cwd(), 'content/grammar', name);
  return parse(readFileSync(path, 'utf8')) as GrammarFile;
}

const doors = loadGrammar('life_pages_doors.yaml');
const chapters = loadGrammar('life_pages_chapters.yaml');
const health = loadGrammar('life_pages_health.yaml');

const requiredCareerIds = new Set<string>([
  ...CAREERS.map((c) => c.id),
  'footballer', 'service', 'politician', 'lawyer', 'founder', 'studio', 'royalty', 'syndicate', 'finance',
]);

function variantText(v: Variant): string {
  return typeof v === 'string' ? v : v.text;
}

describe('life pages grammars (C-LP-01)', () => {
  it('has a non-empty door offer rule per career with era coverage', () => {
    for (const id of requiredCareerIds) {
      const rule = doors.rules[`door_offer_${id}`];
      expect(rule, `missing door_offer_${id}`).toBeDefined();
      expect(rule!.length).toBeGreaterThanOrEqual(1);
      for (const v of rule!) {
        expect(variantText(v).trim().length).toBeGreaterThan(15);
      }
    }
    // Across all doors, the pack must cover both the early and late game eras.
    const all = Object.values(doors.rules).flat();
    const hasEarly = all.some((v) => typeof v === 'object' && v.years && (v.years.from ?? 1900) <= 1945 && (v.years.to ?? 2200) >= 1950);
    const hasLate = all.some((v) => typeof v === 'object' && v.years && (v.years.from ?? 1900) >= 2000);
    expect(hasEarly).toBe(true);
    expect(hasLate).toBe(true);
  });

  it('has something to say in every country for every year the door can open', () => {
    const opens = new Map(CAREERS.map((c) => [`door_offer_${c.id}`, c.years?.from ?? 1945]));
    for (const [name, rule] of Object.entries(doors.rules)) {
      if (!name.startsWith('door_offer_')) continue;
      for (const region of ['uk', 'us'] as const) {
        for (let year = opens.get(name) ?? 1945; year <= 2060; year++) {
          const said = rule.some((v) => typeof v === 'string' || ((v.region ?? region) === region && (v.years?.from ?? 0) <= year && (v.years?.to ?? 9999) >= year));
          expect(said, `${name} is silent in ${region} ${year}`).toBe(true);
        }
      }
    }
  });

  it('does not claim a career door before the career existed', () => {
    for (const c of CAREERS) {
      if (!c.years?.from) continue;
      const rule = doors.rules[`door_offer_${c.id}`] ?? [];
      const earliest = Math.min(
        ...rule.map((v) => (typeof v === 'object' && v.years?.from !== undefined ? v.years.from : 1900)),
      );
      expect(earliest, `door_offer_${c.id} opens too early`).toBeGreaterThanOrEqual(c.years.from);
    }
  });

  it('has at least two titles for every kind of chapter', () => {
    const kinds = ['childhood', 'school', 'study', 'first_job', 'work', 'between', 'football', 'service', 'fame', 'crime', 'prison', 'politics', 'business', 'law', 'family', 'later'];
    for (const kind of kinds) expect(chapters.rules[`chapter_title_${kind}`]?.length ?? 0, `missing title ${kind}`).toBeGreaterThanOrEqual(2);
  });

  it('has health words and lines with no numeric stats', () => {
    const words = ['body_word', 'mind_word', 'stress_line', 'sleep_line', 'appetite_line', 'paranoia_word', 'addiction_word', 'vice_line', 'doctor_line', 'therapy_line', 'fitness_line', 'recovery_line'];
    for (const key of words) {
      const rule = health.rules[`health_${key}`];
      expect(rule?.length ?? 0, `missing health_${key}`).toBeGreaterThanOrEqual(3);
      for (const v of rule!) {
        const text = variantText(v);
        expect(text).not.toMatch(/\d/);
        expect(text.trim().length).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('all grammar packs are well formed', () => {
    for (const pack of [doors, chapters, health]) {
      expect(pack.kind).toBe('grammar');
      expect(pack.id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(Object.keys(pack.rules).length).toBeGreaterThan(0);
    }
  });
});
