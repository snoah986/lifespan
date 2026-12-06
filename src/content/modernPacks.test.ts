import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';
import { EventPackSchema } from '../engine/eventTypes';

/** The eight 2020s domain packs: file, id prefix, minimum size. */
const PACKS = [
  { file: 'daily_pulse_2020s', prefix: 'daily_', min: 40 },
  { file: 'syndicate_2020s', prefix: 'syn_', min: 30 },
  { file: 'fraud_2020s', prefix: 'fin_', min: 30 },
  { file: 'statecraft_2020s', prefix: 'pol_', min: 30 },
  { file: 'football_2020s', prefix: 'fb_', min: 30 },
  { file: 'royalty_2020s', prefix: 'roy_', min: 25 },
  { file: 'tech_hustle_2020s', prefix: 'tech_', min: 30 },
  { file: 'life_streets_2020s', prefix: 'life_', min: 35 },
] as const;

const content = loadContentDir('content');

describe('2020s domain packs', () => {
  for (const pack of PACKS) {
    it(`${pack.file}: valid, modern, prefixed and loaded`, () => {
      const raw = JSON.parse(readFileSync(`content/events/${pack.file}.json`, 'utf8'));
      const parsed = EventPackSchema.parse(raw);
      expect(parsed.id).toBe(pack.file);
      expect(parsed.events.length).toBeGreaterThanOrEqual(pack.min);
      for (const ev of parsed.events) {
        expect(ev.id.startsWith(pack.prefix), ev.id).toBe(true);
        expect(ev.years?.from, ev.id).toBeGreaterThanOrEqual(2020);
        expect(content.events.get(ev.id), ev.id).toBeDefined();
        // Daily beats belong to the pulse; nothing else may hide in that category.
        expect(ev.category === 'daily', ev.id).toBe(pack.prefix === 'daily_');
      }
    });
  }

  it('the daily pack mixes log-only beats with micro-dilemmas', () => {
    const daily = [...content.events.values()].filter((e) => e.category === 'daily');
    expect(daily.filter((e) => e.choices.length === 0).length).toBeGreaterThanOrEqual(20);
    expect(daily.filter((e) => e.choices.length > 0).length).toBeGreaterThanOrEqual(8);
  });

  it('domain packs actually reach into their systems with stat effects', () => {
    const statsIn = (prefix: string) => [...content.events.values()].filter((e) => e.id.startsWith(prefix)).flatMap((e) => [...e.immediate, ...e.choices.flatMap((c) => c.outcomes.flatMap((o) => o.effects))]).filter((fx) => fx.type === 'stat').map((fx) => (fx as { target: string }).target);
    expect(statsIn('syn_').some((t) => t.startsWith('syndicate.'))).toBe(true);
    expect(statsIn('fin_').some((t) => t.startsWith('fraud.'))).toBe(true);
    expect(statsIn('pol_').some((t) => t.startsWith('politics.'))).toBe(true);
    expect(statsIn('pol_').some((t) => t.startsWith('forces.'))).toBe(true);
    expect(statsIn('fb_').some((t) => t.startsWith('football.'))).toBe(true);
    expect(statsIn('roy_').some((t) => t.startsWith('royalty.'))).toBe(true);
    expect(statsIn('tech_').some((t) => t.startsWith('business.'))).toBe(true);
  });
});
