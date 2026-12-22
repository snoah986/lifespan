/**
 * C-LP-01: grammar packs for Life pages exist, cover every career door and era,
 * provide chapter titles/summaries and health words without numeric stats.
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

  it('has chapter titles and summaries for the main life stages', () => {
    const stages = ['childhood', 'school', 'first_job', 'family', 'football', 'fame', 'crime', 'later', 'closing'];
    for (const stage of stages) {
      expect(chapters.rules[`chapter_title_${stage}`]?.length ?? 0, `missing title ${stage}`).toBeGreaterThanOrEqual(2);
      expect(chapters.rules[`chapter_summary_${stage}`]?.length ?? 0, `missing summary ${stage}`).toBeGreaterThanOrEqual(2);
    }
    // Chapter prose should be real sentences, not stubs.
    for (const [name, rule] of Object.entries(chapters.rules)) {
      if (!name.startsWith('chapter_summary_')) continue;
      for (const v of rule) expect(variantText(v).length).toBeGreaterThan(40);
    }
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
