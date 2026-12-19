import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { rollBabies } from '../../engine/creation';
import { portraitSvg } from '../../render/portrait';
import { babyPortrait, householdLine } from './descentModel';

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
