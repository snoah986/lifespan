import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';
import { NOTABLE_CAREERS } from '../systems/notableCareers';

const content = loadContentDir('content');

describe('the merged event and notable-career tree', () => {
  it('keeps the full 714-event deck beside all nine notable-career workspaces', () => {
    expect(content.events.size).toBe(714);
    expect(new Set(NOTABLE_CAREERS.map((career) => career.id)).size).toBe(9);
    expect(NOTABLE_CAREERS).toHaveLength(9);
    expect(content.events.has('romance_first_meeting')).toBe(true);
    expect(content.events.has('romance_marriage_proposal')).toBe(true);
  });
});
