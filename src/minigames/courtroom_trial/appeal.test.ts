import { describe, expect, it } from 'vitest';
import {
  FRESH_GROUND_RELEVANCE,
  createCourtState,
  presentExhibit,
  summarizeCourt,
} from './logic';
import { COURT_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state() {
  return createCourtState(sampleInput(), COURT_SKINS.prison_appeal, seeded(1));
}

function selectExhibit(court: ReturnType<typeof state>, id: string): void {
  court.selectedPanel = 'exhibits';
  court.selectedIndex = court.exhibits.findIndex((exhibit) => exhibit.id === id);
}

describe('prison appeal', () => {
  it('treats a highly relevant document as fresh grounds', () => {
    expect(FRESH_GROUND_RELEVANCE).toBe(0.8);
    const court = state();
    selectExhibit(court, 'retest');
    const sway = court.jurySway;
    const out = presentExhibit(court);
    expect(out.ok).toBe(true);
    expect(out.message).toContain('fresh grounds');
    expect(court.stats.freshGrounds).toBe(1);
    expect(court.jurySway).toBeGreaterThan(sway);
    expect(summarizeCourt(court).metrics.freshGrounds).toBe(1);
  });

  it('does not count a weak document the trial already argued', () => {
    const court = state();
    selectExhibit(court, 'counsel');
    presentExhibit(court);
    expect(court.stats.freshGrounds).toBe(0);
    expect(summarizeCourt(court).metrics.freshGrounds).toBe(0);
  });

  it('counts each fresh exhibit once and stops at the last one', () => {
    const court = state();
    for (const id of ['retest', 'affidavit', 'disclosure']) {
      selectExhibit(court, id);
      expect(presentExhibit(court).ok).toBe(true);
    }
    expect(court.stats.freshGrounds).toBe(3);
    selectExhibit(court, 'retest');
    const again = presentExhibit(court);
    expect(again.ok).toBe(false);
    expect(court.stats.freshGrounds).toBe(3);
  });

  it('carries the appeal verdict codes', () => {
    const skin = COURT_SKINS.prison_appeal;
    expect(skin.verdictWin).toBe('acquitted');
    expect(skin.verdictLoss).toBe('denied');
    expect(skin.panelLabel).toBe('BENCH');
    expect(skin.caseLabel).toContain('APPEAL');
  });
});
