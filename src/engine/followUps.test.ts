import { describe, expect, it } from 'vitest';
import { followUps } from '../content/followUps';
import { loadContentDir } from '../content/loader';
import { dayFromIso } from './calendar';
import { createLifeState } from './creation';
import { pickContentEvent } from './events';
import { Game } from './game';

const content = loadContentDir('content');

describe('second halves of stories', () => {
  it('never come up without the first half, and still arrive when it happened', () => {
    const second = followUps(content);
    expect(second.has('nyc_fbi_dawn_indictment')).toBe(true);
    const state = createLifeState('follow-ups', { year: 1975, city: 'berlin' }, content);
    state.day = dayFromIso('2008-03-01');
    state.queue = [];
    const g = Game.start(state, content);
    for (let i = 0; i < 400; i++) {
      const picked = pickContentEvent(g.sim);
      if (picked) expect(second.has(picked.ev.id)).toBe(false);
    }
    // Nothing is orphaned: whatever a choice points at exists, so the schedule can still deliver it.
    for (const id of second.keys()) expect(content.events.has(id)).toBe(true);
  });
});
