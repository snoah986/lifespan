/**
 * Research rows (C-CR-01/02/03, C-SP-01, C-FM-01): pins that the research briefs exist,
 * carry sources + confidence, and do not cite real gangs/criminals or leave placeholders.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const crimeFiles = [
  'london_area_history.md',
  'new_york_area_history.md',
  'berlin_area_history.md',
  'london_turf_cells.md',
  'new_york_turf_cells.md',
  'berlin_turf_cells.md',
  'uk_justice_extensions.md',
  'us_ny_justice_extensions.md',
  'germany_justice_extensions.md',
];

const sportFiles = ['sport_packs.md'];

const fameFiles = ['phones_platforms.md', 'press_by_era.md', 'item_prices_by_era.md'];

const forbidden = /Kray|Peaky Blinders|Gambino|Genovese|Lucchese|Bonanno|Colombo|Hells Angels|Bandidos|Cosa Nostra/i;

function checkResearchDoc(folder: string, name: string, minSources: number) {
  const path = resolve(process.cwd(), 'docs/research', folder, name);
  expect(existsSync(path), `missing ${folder}/${name}`).toBe(true);
  const text = readFileSync(path, 'utf8');
  expect(text).toMatch(/confidence/i);
  expect(text).toMatch(/^## .*sources/im);
  expect(text.match(/^\| S\d+ \|/gm)?.length ?? 0).toBeGreaterThanOrEqual(minSources);
  expect(text).not.toMatch(/placeholder|TODO|TBD/i);
  expect(text).not.toMatch(forbidden);
}

describe('crime research docs (C-CR-01/02/03)', () => {
  for (const name of crimeFiles) {
    it(`${name} exists with sources, confidence and no placeholders`, () => {
      checkResearchDoc('crime', name, 5);
    });
  }
});

describe('sport research docs (C-SP-01)', () => {
  for (const name of sportFiles) {
    it(`${name} exists with sources, confidence and no placeholders`, () => {
      checkResearchDoc('sport', name, 20);
    });
  }
});

describe('fame research docs (C-FM-01)', () => {
  for (const name of fameFiles) {
    it(`${name} exists with sources, confidence and no placeholders`, () => {
      checkResearchDoc('fame', name, 15);
    });
  }
});
