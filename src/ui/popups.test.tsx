import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Card } from '../engine/state';
import { PriorityTransmission } from './shell/Shell';
import { isPriorityTransmission } from './shell/domains';
import { entryOutlook, resultText } from './notable/Overlays';

// B-PT-04: one opaque presentation per event, plain words instead of raw scout and board scores.
describe('pop-ups and transmissions (B-PT-04)', () => {
  const midnight = readFileSync(join(__dirname, 'midnight.css'), 'utf8');

  it('keeps a crisis card as a priority transmission through its outcome, so it is not shown twice', () => {
    const card: Card = {
      id: 'case', day: 1, source: 'content', eventId: 'case_against_you', category: 'crime',
      interrupt: 'danger', title: 'The case against you', body: 'They have papers.', choices: [], roles: {},
    };
    expect(isPriorityTransmission(card)).toBe(true);
    expect(isPriorityTransmission({ ...card, outcome: { text: 'You are charged.', effects: [] } as never })).toBe(true);
  });

  it('makes the transmission and its panel opaque and immediate', () => {
    const layer = midnight.match(/\.priority-layer\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(layer).not.toMatch(/animation\s*:/);
    expect(layer).not.toMatch(/background:[^;]*rgba\([^)]*,\s*0\.9/);
    const panel = midnight.match(/\.transmission\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(panel).not.toMatch(/background:[^;]*rgba\(/);
  });

  it('explains a playable choice instead of tagging it PLAYED', () => {
    const card: Card = {
      id: 'case', day: 1, source: 'content', eventId: 'case_against_you', category: 'crime',
      interrupt: 'danger', title: 'The case against you', body: 'They have papers.',
      choices: [{ id: 'trial', label: 'Take the trial' }], roles: {},
    };
    const html = renderToStaticMarkup(
      createElement(PriorityTransmission, { card, playable: () => true, onChoose: () => {}, onContinue: () => {} }),
    );
    expect(html).toContain('You play this');
    expect(html).not.toContain('>Played<');
  });

  it('turns a scout projection into words and keeps the figures in the tooltip', () => {
    const low = entryOutlook(65, 62, 74, 88);
    const mid = entryOutlook(78, 62, 74, 88);
    const high = entryOutlook(90, 62, 74, 88);
    expect(entryOutlook(40, 62, 74, 88).word).toBe('a long shot this time');
    expect(low.word).toBe('likely to get through the door');
    expect(mid.word).toBe('a strong case for the fast track');
    expect(high.word).toBe('a real chance at the top rung');
    expect(high.exact).toBe('Projected 90 · pass 62 · fast track 74 · elite 88');
  });

  it('strips the raw (Score N.) tail from result text', () => {
    expect(resultText('You are through to the next round. (Score 88.)')).toBe('You are through to the next round.');
  });
});
