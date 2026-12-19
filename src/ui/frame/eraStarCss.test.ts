import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The year stars are centred with a transform. Any hover rule that replaces it moves the star off the pointer,
// which ends the hover and snaps it back: the picker flickers and is hard to click.
describe('start screen year stars', () => {
  const css = readFileSync(join(__dirname, 'frame.css'), 'utf8');

  it('keep their centring transform while hovered', () => {
    const rule = css.split('\n').find((l) => l.includes('.era-star:hover:not(:disabled)') && l.includes('transform'));
    expect(rule).toContain('translate(-50%, -50%)');
  });

  it('cannot have their year text selected by a quick double click', () => {
    expect(css).toMatch(/\.era-star \{[^}]*user-select: none/);
  });
});
