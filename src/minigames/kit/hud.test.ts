import { describe, expect, it } from 'vitest';
import { DEFAULT_HUD_COLORS, drawClockRing, drawKeyCap, drawPrompt, drawSpeechBubble, drawStaminaArc, hudColorsFrom, wrapText } from './hud';
import { makeFakeCtx } from './testCtx';

describe('kit hud', () => {
  it('wraps text to the pixel width', () => {
    const fake = makeFakeCtx();
    const lines = wrapText(fake.ctx, 'the quick brown fox jumps over the lazy dog', 120, '20px Arial');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('the quick brown fox jumps over the lazy dog');
    expect(wrapText(fake.ctx, 'short', 400, '20px Arial')).toEqual(['short']);
    expect(wrapText(fake.ctx, '', 400)).toEqual([]);
  });

  it('draws a clock ring with its label', () => {
    const fake = makeFakeCtx();
    drawClockRing(fake.ctx, { cx: 60, cy: 60, radius: 30, progress: 0.4, label: '12', sublabel: 'left' });
    expect(fake.texts).toContain('12');
    expect(fake.texts).toContain('left');
    const arcs = fake.calls.filter((call) => call.name === 'arc');
    expect(arcs.length).toBeGreaterThanOrEqual(2);
  });

  it('draws a stamina arc scaled by value', () => {
    const fake = makeFakeCtx();
    drawStaminaArc(fake.ctx, { cx: 40, cy: 40, radius: 20, value: 0.5, label: '50' });
    expect(fake.texts).toContain('50');
    expect(fake.ops).toContain('arc');
    drawStaminaArc(fake.ctx, { cx: 40, cy: 40, radius: 20, value: 0 });
    expect(fake.ops.filter((op) => op === 'arc').length).toBeGreaterThanOrEqual(3);
  });

  it('draws a one-line prompt with key and pad icons', () => {
    const fake = makeFakeCtx();
    const size = drawPrompt(fake.ctx, { x: 100, y: 50, text: 'Jump', keys: ['Enter'], pad: ['A'], align: 'center' });
    expect(size.width).toBeGreaterThan(100);
    expect(size.height).toBeGreaterThan(10);
    expect(fake.texts).toContain('Enter');
    expect(fake.texts).toContain('A');
    expect(fake.texts).toContain('Jump');

    const hidden = drawPrompt(fake.ctx, { x: 100, y: 50, text: 'Faded', keys: ['X'], alpha: 0 });
    expect(hidden).toEqual({ width: 0, height: 0 });
  });

  it('draws key caps with a stable width', () => {
    const fake = makeFakeCtx();
    const w1 = drawKeyCap(fake.ctx, 'A', 10, 10, 24);
    const w2 = drawKeyCap(fake.ctx, 'Shift', 40, 10, 24);
    expect(w1).toBeGreaterThanOrEqual(24);
    expect(w2).toBeGreaterThan(w1);
  });

  it('draws a speech bubble that wraps and returns its box', () => {
    const fake = makeFakeCtx();
    const box = drawSpeechBubble(fake.ctx, {
      x: 120,
      y: 80,
      text: 'You said you were alone. Who bought the second coffee?',
      maxWidth: 260,
      tailX: 90,
      tailY: 160,
    });
    expect(box.width).toBeGreaterThan(100);
    expect(box.width).toBeLessThanOrEqual(260);
    expect(box.height).toBeGreaterThan(30);
    const joined = fake.texts.join(' ');
    expect(joined).toContain('alone');
    expect(joined).toContain('coffee');
    expect(fake.ops).toContain('quadraticCurveTo');

    const hidden = drawSpeechBubble(fake.ctx, { x: 0, y: 0, text: 'quiet', alpha: 0 });
    expect(hidden.width).toBe(0);
  });

  it('builds hud colours from a palette shape', () => {
    const colours = hudColorsFrom({
      text: '#fff',
      textDim: '#aaa',
      accent: '#f00',
      panel: '#111',
      good: '#0f0',
      warn: '#ff0',
      bad: '#f00',
      outline: '#000',
    });
    expect(colours).toEqual({ text: '#fff', dim: '#aaa', accent: '#f00', panel: '#111', good: '#0f0', warn: '#ff0', bad: '#f00', outline: '#000' });
    expect(DEFAULT_HUD_COLORS.dim).toBeTruthy();
  });
});
