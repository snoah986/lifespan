import { describe, expect, it } from 'vitest';
import { SECTIONS, sectionOf, visiblePages } from './sections';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';

const content = loadContentDir('content');

describe('left menu groups', () => {
  it('removes the catch-all Paths group and puts pages in their working areas', () => {
    expect((SECTIONS as readonly { id: string }[]).some((section) => section.id === 'paths')).toBe(false);
    expect(sectionOf('football')).toBe('work');
    expect(sectionOf('crime')).toBe('crime');
    expect(sectionOf('crown')).toBe('public');
    expect(sectionOf('law')).toBe('government');
    expect(sectionOf('business')).toBe('money');
    expect(sectionOf('shop')).toBe('money');
    expect(sectionOf('phone')).toBe('public');
    expect(sectionOf('social')).toBe('public');
  });

  it('opens Phone and Social after the player gets a device, while Shop stays available', () => {
    const game = Game.start(createLifeState('phone-menu', { year: 2026 }, content), content);
    const before = visiblePages(game.state, { later: [], imprisoned: false });
    expect(before.has('shop')).toBe(true);
    expect(before.has('phone')).toBe(false);
    expect(before.has('social')).toBe(false);
    game.state.phone = { deviceId: 'smartphone', boughtDay: game.state.day, condition: 100, notifications: [] };
    const after = visiblePages(game.state, { later: [], imprisoned: false });
    expect(after.has('phone')).toBe(true);
    expect(after.has('social')).toBe(true);
  });
});
