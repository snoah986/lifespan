import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StreetBackdrop } from './StreetBackdrop';

// B-PT-01: pages, the street banner, feed cards and decision events must be readable at once.
// No entry animation may start their opacity at 0, or a screenshot 100 ms after navigation is blank or dim.
describe('pages and events render immediately (B-PT-01)', () => {
  const css = readFileSync(join(__dirname, 'frame.css'), 'utf8');
  const rule = (selector: string): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    return match?.[1] ?? '';
  };

  it('does not fade the page in from transparent', () => {
    expect(rule('.frame-page')).not.toMatch(/animation\s*:/);
  });

  it('does not fade feed cards in from transparent or delay them', () => {
    expect(rule('.feed-item')).not.toMatch(/animation\s*:/);
    const feed = readFileSync(join(__dirname, 'Feed.tsx'), 'utf8');
    expect(feed).not.toContain('animationDelay');
  });

  it('keeps a decision opaque and its choices visible on the first frame', () => {
    expect(rule('.decision')).not.toMatch(/animation\s*:/);
    expect(rule('.decision-inner')).not.toMatch(/animation\s*:/);
    expect(rule('.decision-choices li')).not.toMatch(/animation\s*:/);
    expect(rule('.decision-after')).not.toMatch(/animation\s*:/);
    expect(rule('.decision-deltas li')).not.toMatch(/animation\s*:/);
    const decision = readFileSync(join(__dirname, 'Decision.tsx'), 'utf8');
    expect(decision).not.toContain('animationDelay');
  });

  it('does not zoom path takeover pages in from transparent', () => {
    expect(rule('.takeover-body')).not.toMatch(/animation\s*:/);
  });

  it('draws a street fallback before the canvas loads', () => {
    const html = renderToStaticMarkup(
      createElement(StreetBackdrop, {
        seed: 'b-pt-01',
        day: 0,
        socialClass: 'working',
        neighbourhood: 'Blackheath',
        happiness: 60,
        health: 80,
        city: 'london',
      }),
    );
    const fallback = html.indexOf('street-backdrop-fallback');
    const canvas = html.indexOf('street-backdrop-canvas');
    expect(fallback).toBeGreaterThan(-1);
    expect(canvas).toBeGreaterThan(fallback);
  });
});
