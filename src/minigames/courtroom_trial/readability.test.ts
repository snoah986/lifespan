import { describe, expect, it } from 'vitest';
import {
  createCourtState,
  crossWitness,
  objectionBand,
  objectionSway,
  objectToClaim,
  presentExhibit,
  selectCourtItem,
  selectPanel,
  selectedWitness,
  summarizeCourt,
  witnessTell,
  type CourtClaimState,
} from './logic';
import { computeCourtLayout } from './game';
import { COURT_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state() {
  return createCourtState(sampleInput(), COURT_SKINS.criminal_defense, seeded(1));
}

function claim(overrides: Partial<CourtClaimState> = {}): CourtClaimState {
  return {
    id: 1,
    text: 'The Crown says the CCTV clock was accurate.',
    impact: -8,
    objectionable: true,
    kind: 'timeline',
    windowTotalMs: 2000,
    windowMs: 1900,
    resolved: false,
    ...overrides,
  };
}

describe('courtroom readability', () => {
  it('marks the witness slipping exactly when the contradiction window opens', () => {
    const court = state();
    const witness = court.witnesses[0]!;
    witness.pressure = witness.resistance * 0.59;
    expect(witnessTell(witness)).toMatchObject({ state: 'none', label: 'STEADY' });
    witness.pressure = witness.resistance * 0.6;
    expect(witnessTell(witness).state).toBe('slipping');
    expect(witnessTell(witness).label).toContain('SLIPPING');
    witness.broken = true;
    expect(witnessTell(witness).state).toBe('cracked');
    expect(witnessTell(witness).label).toBe('CONCEDED');
  });

  it('bands the objection window from gold down to closed', () => {
    expect(objectionBand(claim({ windowMs: 1900 }))).toBe('gold');
    expect(objectionBand(claim({ windowMs: 900 }))).toBe('clean');
    expect(objectionBand(claim({ windowMs: 200 }))).toBe('late');
    expect(objectionBand(claim({ windowMs: 0 }))).toBe('closed');
    expect(objectionBand(claim({ resolved: true }))).toBe('closed');
    expect(objectionBand(null)).toBe('closed');
    expect(objectionSway('gold')).toBeGreaterThan(objectionSway('clean'));
    expect(objectionSway('clean')).toBeGreaterThan(objectionSway('late'));
    expect(objectionSway('closed')).toBe(0);
  });

  it('pays more for an objection in the gold band and records it', () => {
    const gold = state();
    gold.activeClaim = claim({ windowMs: 1900 });
    const late = state();
    late.activeClaim = claim({ windowMs: 200 });

    const goldBefore = gold.jurySway;
    expect(objectToClaim(gold).ok).toBe(true);
    const lateBefore = late.jurySway;
    expect(objectToClaim(late).ok).toBe(true);

    expect(gold.jurySway - goldBefore).toBe(9);
    expect(late.jurySway - lateBefore).toBe(3);
    expect(gold.stats.goldObjections).toBe(1);
    expect(late.stats.goldObjections).toBe(0);
    expect(gold.lastSwayDelta).toBe(9);
    expect(summarizeCourt(gold).metrics.goldObjections).toBe(1);
  });

  it('lands an exhibit harder when the witness is already slipping', () => {
    const slipped = state();
    const control = state();
    const target = slipped.witnesses[0]!;
    target.pressure = target.resistance * 0.7;
    expect(witnessTell(target).state).toBe('slipping');

    const slippedBefore = slipped.jurySway;
    const controlBefore = control.jurySway;
    expect(presentExhibit(slipped).ok).toBe(true);
    expect(presentExhibit(control).ok).toBe(true);

    expect(slipped.jurySway - slippedBefore).toBeGreaterThan(control.jurySway - controlBefore);
    expect(slipped.stats.tellPunished).toBe(1);
    expect(control.stats.tellPunished).toBe(0);
    expect(slipped.lastSwayDelta).toBeGreaterThan(control.lastSwayDelta);
    expect(summarizeCourt(slipped).metrics.tellPunished).toBe(1);
  });

  it('builds the slip by cross-examining before presenting', () => {
    const court = state();
    selectPanel(court, 'witnesses');
    selectCourtItem(court, 0);
    const witness = selectedWitness(court);
    let crosses = 0;
    while (witnessTell(witness).state === 'none' && crosses < 12) {
      crossWitness(court);
      crosses += 1;
    }
    expect(crosses).toBeGreaterThan(0);
    expect(['slipping', 'cracked']).toContain(witnessTell(witness).state);
  });

  it('keeps court, witness, deck and action rails inside the canvas from 360px to 4K', () => {
    for (const [w, h] of [[360, 280], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
      const layout = computeCourtLayout(w, h);
      expect(layout.court.w).toBeGreaterThan(0);
      expect(layout.witness.w).toBeGreaterThan(0);
      expect(layout.cards).toHaveLength(6);
      expect(layout.actions).toHaveLength(5);
      expect(layout.court.y + layout.court.h).toBeLessThanOrEqual(layout.deck.y + 0.01);
      expect(layout.deck.y + layout.deck.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      for (const card of layout.cards) {
        expect(card.x).toBeGreaterThanOrEqual(layout.deck.x);
        expect(card.x + card.w).toBeLessThanOrEqual(layout.deck.x + layout.deck.w + 0.01);
        expect(card.h).toBeGreaterThan(0);
      }
      for (const action of layout.actions) {
        expect(action.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(action.x + action.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
      }
      // The witness meters and the slip caption share the panel without crossing its edges.
      const barX = layout.witness.x + 11;
      const barW = layout.witness.w - 22;
      expect(barW).toBeGreaterThan(20);
      expect(barX + barW).toBeLessThanOrEqual(layout.witness.x + layout.witness.w - 10.99);
    }
  });
});
