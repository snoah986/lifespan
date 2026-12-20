import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Clock } from './Clock';
import { Rail } from './Rail';
import { SECTIONS } from './sections';

// B-PT-03: one highlighted rail item, labelled takeover strip, no text selection in the rail,
// School not tucked under a plain Work heading, and a clock that says what is blocking it.
describe('rail and navigation (B-PT-03)', () => {
  const css = readFileSync(join(__dirname, 'frame.css'), 'utf8');

  it('highlights only the current page in the rail', () => {
    const html = renderToStaticMarkup(
      createElement(Rail, { sections: SECTIONS as never, page: 'log', onPage: () => {}, badges: {} }),
    );
    const highlighted = html.match(/class="[^"]*\bon\b[^"]*"/g) ?? [];
    expect(html).toContain('aria-current="page"');
    expect(highlighted.filter((c) => !c.includes('rail-section sec-'))).toHaveLength(1);
    expect(css).not.toMatch(/\.rail-section\.open > \.rail-section-head \{[^}]*background/);
    expect(css).toMatch(/\.rail-section-head\.on \{[^}]*background/);
  });

  it('does not let the rail text be selected', () => {
    expect(css).toMatch(/\.rail \{[^}]*user-select: none/);
  });

  it('keeps section labels visible when a path takeover folds the rail', () => {
    expect(css).not.toMatch(/\.frame\.takeover[^{]*\.rail-label[^{]*\{[^}]*display: none/);
    expect(css).toMatch(/\.frame\.takeover \.rail-label \{[^}]*display: block/);
    expect(css).toMatch(/\.frame\.takeover \.rail-section-head \{[^}]*flex-direction: column/);
  });

  it('puts school with work in the section heading', () => {
    expect(SECTIONS.find((s) => s.id === 'work')?.label).toBe('Work & school');
  });

  it('styles the Later in life row as a button, not a text input', () => {
    expect(css).toMatch(/\.rail-foot button \{[^}]*border: 1px solid/);
    expect(css).toMatch(/\.rail-foot button \{[^}]*background: var\(--bg-raised\)/);
  });

  it('tells the player where to go when the clock is blocked, without a no-entry cursor', () => {
    const html = renderToStaticMarkup(
      createElement(Clock, { date: '1 January 2026', age: 10, blocked: true, onNext: () => {}, onStep: () => true, onMonth: () => {}, onYear: () => {} }),
    );
    expect(html).not.toContain('Something needs you');
    expect(html).toMatch(/card/i);
    expect(css).toMatch(/\.clock-face:disabled \{[^}]*cursor: default/);
  });
});
