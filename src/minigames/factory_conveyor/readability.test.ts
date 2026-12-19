import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeLayout } from './layout';
import { codeKey, formatScore } from './format';
import type { EraTheme } from './skins';

const game = readFileSync(join(__dirname, 'game.ts'), 'utf8');
const fallback = readFileSync(join(__dirname, 'canvasFallback.ts'), 'utf8');
const styles = readFileSync(join(__dirname, '../../ui/styles.css'), 'utf8');
const theme = { productNames: ['CHIP', 'MODULE', 'CELL', 'BOARD', 'SENSOR'] } as unknown as EraTheme;

// B-PT-08: factory minigame readability — percentage score, larger high-contrast labels, code key,
// obvious faulty crates, one judgement message, readable shift-over stats and no black load screen.
describe('factory minigame readability (B-PT-08)', () => {
  it('shows the score as a percentage, not 0.73', () => {
    expect(formatScore(0.73)).toBe('73%');
    expect(formatScore(1)).toBe('100%');
    expect(formatScore(0)).toBe('0%');
    expect(game).not.toMatch(/scoreValue\.text = computeScore\([^)]*\)[^;]*toFixed/);
    expect(game).toContain('formatScore(this.finalScore)');
    expect(fallback).toContain('formatScore(computeScore(summarize(state)))');
    expect(fallback).toContain('formatScore(finalScore)');
  });

  it('keeps HUD labels large enough to read at 1920×1080', () => {
    for (const [w, h] of [[1920, 1080], [2560, 1440]] as const) {
      const { fonts } = computeLayout(w, h);
      expect(fonts.tiny).toBeGreaterThanOrEqual(14);
      expect(fonts.small).toBeGreaterThanOrEqual(17);
      expect(fonts.body).toBeGreaterThanOrEqual(20);
      expect(fonts.heading).toBeGreaterThanOrEqual(26);
    }
    // HUD labels use full-contrast text rather than the dim tone.
    expect(game).toMatch(/makeText\('SCORE %', fonts\.tiny, th\.text/);
    expect(game).toMatch(/makeText\('ENERGY', fonts\.tiny, th\.text/);
    expect(game).toMatch(/makeText\('FOCUS', fonts\.tiny, th\.text/);
  });

  it('explains the three-letter item codes with a key drawn in both renderers', () => {
    const key = codeKey(theme);
    expect(key).toContain('CEL = CELL');
    expect(key).toContain('MOD = MODULE');
    expect(game).toContain('codeKey(th)');
    expect(fallback).toContain('codeKey(th)');
  });

  it('makes faulty crates clearly different from good ones straight away', () => {
    expect(game).toMatch(/kind === 'faulty' \? th\.bad : base/);
    expect(game).toContain("text: 'FAULTY'");
    expect(fallback).toContain("'FAULTY'");
  });

  it('draws a judgement message only once, not centre and belt together', () => {
    expect(game).not.toMatch(/this\.flash\s*=/);
    expect(fallback).not.toMatch(/this\.flash\s*=/);
    expect(game).toContain('this.spawnPopup(judgement)');
  });

  it('shows readable shift-over stats on separate lines at full contrast', () => {
    expect(game).toMatch(/Units sorted: .*Mistakes:/);
    expect(game).toMatch(/Misfires: .*Best run:/);
    expect(fallback).toMatch(/Units sorted: .*Mistakes:/);
    expect(fallback).toMatch(/Misfires: .*Best run:/);
  });

  it('paints the factory wall at once instead of a black screen while loading', () => {
    expect(game).toContain('this.canvas.style.background');
    expect(styles).not.toMatch(/\.minigame-overlay\s*\{[^}]*background:\s*#000/);
  });

  it('does not draw the sign information twice in the fallback HUD', () => {
    const hud = fallback.slice(fallback.indexOf('private drawHud'));
    expect(hud.slice(0, hud.indexOf('private drawGauge'))).not.toContain('th.lineName');
  });
});
