import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';
import { NOTABLE_CAREERS } from '../systems/notableCareers';

const content = loadContentDir('content');

describe('the merged event and notable-career tree', () => {
  it('keeps every event pack in the merged deck beside all nine notable-career workspaces', () => {
    // Every event file must survive the merge exactly once: a dropped or duplicated pack fails here, which an
    // absolute count cannot survive a content pass without being edited on every pack.
    const declared = content.files
      .filter((file) => file.pack.kind === 'events')
      .reduce((total, file) => total + (file.pack.kind === 'events' ? file.pack.events.length : 0), 0);
    expect(content.events.size).toBe(declared);
    // The 2026-12 event pass took the deck to 852; it must never quietly shrink below that again.
    expect(content.events.size).toBeGreaterThanOrEqual(852);
    expect(new Set(NOTABLE_CAREERS.map((career) => career.id)).size).toBe(9);
    expect(NOTABLE_CAREERS).toHaveLength(9);
    expect(content.events.has('romance_first_meeting')).toBe(true);
    expect(content.events.has('romance_marriage_proposal')).toBe(true);
  });
});
