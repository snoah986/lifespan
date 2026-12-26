import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { advanceSummary } from './frame/advanceNote';
import { sentenceCaseTitle } from './frame/textCase';
import { classAreaLabel } from './map/cityMap';

// B-PT-09: small text and status lines — routine matchday notes stay with football, titles use sentence case,
// map area classes are explained and relationship words are readable.
describe('small text and status lines (B-PT-09)', () => {
  it('keeps the routine matchday line off unrelated event cards and the plain feed header', () => {
    const base = { steps: 1, stoppedBy: 'card' } as const;
    expect(advanceSummary({ ...base, breezed: 1, turningPoint: 'A new baby at home' })).toBe('Stopped for: A new baby at home.');
    expect(advanceSummary({ ...base, breezed: 1 })).toBeUndefined();
    expect(advanceSummary({ ...base, breezed: 2, turningPoint: 'Matchday: the cup tie' })).toBe(
      '2 routine matchdays played on the way. Stopped for: Matchday: the cup tie.',
    );
  });

  it('shows event titles in sentence case and keeps proper nouns and acronyms', () => {
    expect(sentenceCaseTitle('Something Has Been Brought Home')).toBe('Something has been brought home');
    expect(sentenceCaseTitle('A Christmas GCSE Results Day')).toBe('A Christmas GCSE results day');
    expect(sentenceCaseTitle('Another Phone: Pear')).toBe('Another phone: Pear');
    expect(sentenceCaseTitle('Moving To London')).toBe('Moving to London');
    expect(sentenceCaseTitle('Queen and Mitterrand open rail link under the English Channel')).toBe('Queen and Mitterrand open rail link under the English Channel');
    expect(sentenceCaseTitle('An A-levels Surprise')).toBe('An A-levels surprise');
  });

  it('explains the map district class instead of a bare label', () => {
    expect(classAreaLabel('working')).toBe('Working-class area');
    expect(classAreaLabel('middle')).toBe('Middle-class area');
    expect(classAreaLabel('upper')).toBe('Upper-class area');
    const map = readFileSync(join(__dirname, 'map/MapMode.tsx'), 'utf8');
    expect(map).not.toMatch(/\{sel\.cls\} district/);
    expect(map).toContain('classAreaLabel(sel.cls)');
    expect(map).toContain('classed by average household income');
  });

  it('makes relationship words readable with stronger size and contrast', () => {
    const css = readFileSync(join(__dirname, 'styles.css'), 'utf8');
    const rule = css.match(/\.opinion\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/font-size:\s*0\.86rem/);
    expect(rule).toMatch(/color:\s*var\(--ink\)/);
    expect(rule).toMatch(/font-weight:\s*600/);
  });

  it('sets no text under 11 pixels on any screen size', () => {
    for (const file of ['styles.css', 'midnight.css', 'frame/frame.css']) {
      const css = readFileSync(join(__dirname, file), 'utf8');
      for (const m of css.matchAll(/(?:font-size:\s*|font:\s*\d+\s+)(0?\.\d+)rem/g)) expect(Number(m[1]), `${file}: ${m[0]} should be max(11px, ${m[1]}rem)`).toBeGreaterThanOrEqual(0.85);
    }
  });

  it('gives the volume slider room to slide', () => {
    expect(readFileSync(join(__dirname, 'styles.css'), 'utf8')).toMatch(/\.toggle input\[type='range'\] \{[^}]*width: 14rem/);
  });
});
