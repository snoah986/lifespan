import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { START_ORIGINS, rollBabies } from '../../engine/creation';
import { portraitSvg } from '../../render/portrait';
import { babyPortrait, bornLine, householdLine, originGroups, pastEraLabel } from './descentModel';

const content = loadContentDir('content');

// B-PT-07: start and family picker polish — no blurred/see-through chips, visible labels, steady Find them button,
// no black wait before the babies, distinct faces and card text on the same lines.
describe('start screen and family picker (B-PT-07)', () => {
  const css = readFileSync(join(__dirname, 'frame.css'), 'utf8');
  const rule = (selector: string): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return css.match(new RegExp(`(?:^|\\n)\\s*${escaped}(?:\\s*,[^{]*)?\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  };

  it('does not let a click select the option text or leave the Find them button shifting', () => {
    expect(css).toMatch(/\.descent button[^{]*\{[^}]*user-select: none/);
    expect(rule('.descent-go')).toContain('translateX(-50%)');
    expect(css).toMatch(/\.descent-go:hover:not\(:disabled\)[^{]*\{[^}]*translateX\(-50%\)/);
  });

  it('makes the option chips and cards opaque so stars and windows cannot show through', () => {
    for (const sel of ['.who-card', '.who-card.chosen', '.who-row button', '.city-choices button', '.baby-card']) {
      const body = rule(sel);
      expect(body, sel).not.toMatch(/rgba\(/);
      expect(body, sel).toMatch(/background:/);
    }
  });

  it('makes FAMILY and CHILD labels readable', () => {
    const label = rule('.who-label');
    expect(label).toContain('var(--ink-dim)');
    expect(label).not.toContain('var(--ink-faint)');
  });

  it('shows the babies without a black wait or delayed card animation', () => {
    expect(rule('.descent-stage')).not.toMatch(/animation\s*:/);
    expect(rule('.baby-card')).not.toMatch(/animation\s*:/);
    const descent = readFileSync(join(__dirname, 'Descent.tsx'), 'utf8');
    expect(descent).not.toContain('animationDelay');
  });

  it('gives each of the four babies a different face', () => {
    const babies = rollBabies('b-pt-07', { year: 1990, city: 'london', background: 'affluent', socialClass: 'upper' }, content);
    const faces = babies.map((b) => portraitSvg(babyPortrait(b)));
    expect(new Set(faces).size).toBe(babies.length);
    expect(new Set(babies.map(babyPortrait).map((p) => p.id)).size).toBe(babies.length);
  });

  it('describes each household from that baby’s own family, not one repeated label', () => {
    const babies = rollBabies('b-pt-07', { year: 1990, city: 'london', background: 'affluent', socialClass: 'upper' }, content);
    const lines = babies.map(householdLine);
    expect(lines.every((l) => l.startsWith('Upper-class family'))).toBe(true);
    expect(new Set(lines).size).toBeGreaterThan(1);
  });
});

// Modern starts first on the "When" step, with past eras behind an optional switch. Every life still starts at birth.
describe('modern start options on the year step', () => {
  const descent = readFileSync(join(__dirname, 'Descent.tsx'), 'utf8');
  const groups = originGroups(START_ORIGINS);

  it('puts the modern years first, newest first, with Present at the front', () => {
    expect(groups.modern[0]!.year).toBe(2026);
    expect(groups.modern.map((o) => o.year)).toEqual([...groups.modern.map((o) => o.year)].sort((a, b) => b - a));
    expect(groups.modern.every((o) => o.year >= 2000)).toBe(true);
    expect(groups.past.every((o) => o.year < 2000)).toBe(true);
    expect(groups.past.map((o) => o.year)).toEqual(expect.arrayContaining([1990, 1970, 1950]));
    expect(new Set([...groups.modern, ...groups.past].map((o) => o.id)).size).toBe(START_ORIGINS.length);
  });

  it('keeps past eras optional, collapsed by default, and lists them after the modern choices', () => {
    expect(descent).toContain('originGroups(START_ORIGINS)');
    expect(descent).toContain('const [pastOpen, setPastOpen] = useState(false)');
    expect(descent).toContain('aria-expanded={pastOpen}');
    expect(descent).toContain('{pastOpen && (');
    expect(descent).toContain('pastEraLabel(past)');
    expect(descent.indexOf('className="era-modern"')).toBeLessThan(descent.indexOf('className="era-past-toggle"'));
    expect(pastEraLabel(groups.past)).toBe('Past eras · 1950–1990');
  });

  it('shows the birth year plainly and never suggests an adult start or fast-forward', () => {
    expect(bornLine({ year: 2026 })).toBe('Born 2026');
    expect(bornLine({ year: 1990 })).toBe('Born 1990');
    expect(descent).toContain('Every life starts at birth. Pick the year you are born.');
    expect(descent).toContain('{bornLine(o)}');
    expect(descent).not.toMatch(/adult|fast.?forward|continue from today/i);
    const css = readFileSync(join(__dirname, 'frame.css'), 'utf8');
    const pick = css.match(/\.era-pick \{([^}]*)\}/)?.[1] ?? '';
    expect(pick).toMatch(/background:/);
    expect(pick).not.toMatch(/rgba\(/);
  });

  it('gives every year button and the past-era switch a data-nav reach for keyboard and gamepad', () => {
    const buttons = descent.match(/<button/g)?.length ?? 0;
    const navs = descent.match(/data-nav/g)?.length ?? 0;
    expect(buttons).toBeGreaterThanOrEqual(5);
    expect(navs).toBeGreaterThanOrEqual(buttons);
    // The chosen option keeps the initial focus on the "When" step.
    expect(descent).toContain('data-autofocus={o.id === origin.id ? true : undefined}');
  });
});
