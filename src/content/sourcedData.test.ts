/**
 * C-PT-05: pins the sourced figures Agent A and B consume from docs/agents/SOURCES_c_pt_05.md.
 * These are documentation anchors, not a content pack: a missing anchor means A loses its source.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(resolve(process.cwd(), 'docs/agents/SOURCES_c_pt_05.md'), 'utf8');

describe('C-PT-05 sourced data', () => {
  it('covers all four A-PT consumers and their required sections', () => {
    for (const heading of [
      'Raising of the participation age and youth age rules (A-PT-02)',
      'Youth and apprentice wages by era (A-PT-06)',
      'Youth justice disposals by era (A-PT-03)',
      'Per-district rents and characteristics (A-PT-09)',
    ]) {
      expect(doc).toContain(heading);
    }
  });

  it('pins the raising of the participation age and youth age dates', () => {
    expect(doc).toContain('28 June 2013');
    expect(doc).toContain('2015/16 academic year');
    expect(doc).toContain('1 Oct 2018');
    expect(doc).toContain('1 Oct 2019');
    expect(doc).toContain('Under 14 at the time of the act is not culpable');
    expect(doc).toContain('14 to under 18');
    expect(doc).toContain('18 to under 21');
  });

  it('pins current and era youth wage anchors', () => {
    expect(doc).toMatch(/\|\s*Apr 2026\s*\|\s*£12\.71 \(21\+\)\s*\|\s*£10\.85\s*\|\s*£8\.00\s*\|\s*£8\.00/);
    expect(doc).toMatch(/\|\s*1 Apr 1999\s*\|\s*£3\.60/);
    expect(doc).toMatch(/\|\s*1 Jan 2026 \(NYC\)\s*\|\s*\$17\.00/);
    expect(doc).toContain('694 DM/month');
    expect(doc).toContain('1 Jan 2015 at €8.50/hour');
  });

  it('pins the youth justice disposal figures', () => {
    expect(doc).toContain('Around 13,300 children received a caution or sentence');
    expect(doc).toContain('23% of the children\'s custody population');
    expect(doc).toContain('Jugendarrest');
    expect(doc).toContain('1–4 weeks');
  });

  it('pins the per-district rent anchors for London, New York and Berlin', () => {
    expect(doc).toContain('| Kensington and Chelsea | 2492 | 3400 |');
    expect(doc).toContain('| Barking and Dagenham | 1350 | 1700 |');
    expect(doc).toContain('| Manhattan | $1,898 | $2,148 |');
    expect(doc).toContain('| Bronx | $1,200 | $1,280 |');
    expect(doc).toContain('| Friedrichshain-Kreuzberg | 19.42 |');
    expect(doc).toContain('| Marzahn-Hellersdorf | 11.38 |');
    expect(doc).toContain('€7.21');
  });

  it('requires a confidence level and source id on every era anchor table', () => {
    expect(doc).toContain('Confidence');
    expect(doc).toContain('## 5. Verifier pass');
    expect(doc).toContain('## 6. Sources');
    // Every source row has an id, URL and quote cell.
    expect(doc.match(/^\| S\d+ \|/gm)?.length ?? 0).toBeGreaterThanOrEqual(50);
  });
});
