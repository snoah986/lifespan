import { describe, expect, it } from 'vitest';
import { MinigameInputSchema, type MinigameInput } from '../types';
import {
  BUSINESS_SECTORS,
  WORLD_MARKET_REGIMES,
  coerceMarketRegime,
  coerceSector,
  readWorldContext,
} from './worldContext';

function input(overrides: Record<string, unknown> = {}): MinigameInput {
  const base = MinigameInputSchema.parse({
    sessionId: 'context-test',
    archetype: 'courtroom_trial',
    skin: { id: 'criminal_trial_1950s', jobId: 'barrister', label: 'Defence counsel', palette: '1950s' },
    intensity: 'standard',
    difficulty: 0.5,
    year: 1958,
    city: 'london',
    attributes: {},
    mastery: 0,
    targetDurationSec: 90,
    params: {},
  });
  return { ...base, ...(overrides as Partial<MinigameInput>) };
}

describe('world context payload', () => {
  it('falls back deterministically when the simulation sends nothing', () => {
    const first = readWorldContext(input());
    const second = readWorldContext(input());
    expect(first).toEqual(second);
    expect(first.caseId).toMatch(/^CASE-1958-[0-9A-Z]+$/);
    expect(first.suspectId).toMatch(/^suspect_/);
    expect(first.alibi.length).toBeGreaterThan(10);
    expect(first.counterpart.length).toBeGreaterThan(5);
    expect(first.witnessIds.length).toBeGreaterThan(0);
    expect(first.forensicClues.length).toBeGreaterThan(0);
    expect(first.evidenceFacts.length).toBeGreaterThan(0);
    expect(first.city).toBe('london');
    expect(first.year).toBe(1958);
    expect(first.clout).toBeGreaterThanOrEqual(0);
    expect(first.clout).toBeLessThanOrEqual(100);
    expect(first.reputation).toBeGreaterThanOrEqual(0);
    expect(first.pressHeat).toBeGreaterThanOrEqual(0);
    expect(first.billClauses.length).toBeGreaterThan(0);
    expect(first.policyPlanks.length).toBeGreaterThan(0);
    expect(first.constituency.length).toBeGreaterThan(0);
    expect(first.constituencyVotes).toBeGreaterThan(0);
    expect(first.crew.length).toBeGreaterThan(0);
  });

  it('reads a full context from input.context and merges seedPayload over params', () => {
    const context = readWorldContext(
      input({
        context: {
          caseId: 'CASE-77',
          suspectId: 'suspect_kestrel',
          alibi: 'a booked taxi and a signed visitor log',
          counterpart: 'Inspector Vale',
          witnessIds: ['w1', 'w2'],
          forensicClues: ['burned ledger'],
          evidenceFacts: ['the visitor log agrees'],
          city: 'new_york',
          year: 1974,
          clout: 81,
          reputation: 22,
          pressHeat: 64,
          crew: ['Mara Voss'],
          rivals: ['Mister Glass'],
          districts: ['Soho'],
        },
        seedPayload: {
          billClauses: ['clause nine: the licensing carve-out'],
          policyPlanks: ['homes before speculation'],
          constituency: 'Bermondsey North',
          constituencyVotes: 9120,
        },
      }),
    );
    expect(context.caseId).toBe('CASE-77');
    expect(context.suspectId).toBe('suspect_kestrel');
    expect(context.alibi).toBe('a booked taxi and a signed visitor log');
    expect(context.counterpart).toBe('Inspector Vale');
    expect(context.witnessIds).toEqual(['w1', 'w2']);
    expect(context.forensicClues).toEqual(['burned ledger']);
    expect(context.evidenceFacts).toEqual(['the visitor log agrees']);
    expect(context.city).toBe('new_york');
    expect(context.year).toBe(1974);
    expect(context.clout).toBe(81);
    expect(context.reputation).toBe(22);
    expect(context.pressHeat).toBe(64);
    expect(context.billClauses).toEqual(['clause nine: the licensing carve-out']);
    expect(context.policyPlanks).toEqual(['homes before speculation']);
    expect(context.constituency).toBe('Bermondsey North');
    expect(context.constituencyVotes).toBe(9120);
    expect(context.crew).toEqual(['Mara Voss']);
    expect(context.rivals).toEqual(['Mister Glass']);
  });

  it('clamps out-of-range percentages and accepts numeric strings', () => {
    const context = readWorldContext(
      input({ context: { clout: 900, reputation: -40, pressHeat: '55' } }),
    );
    expect(context.clout).toBe(100);
    expect(context.reputation).toBe(0);
    expect(context.pressHeat).toBe(55);
  });

  it('accepts named objects in list fields', () => {
    const context = readWorldContext(
      input({ context: { witnesses: [{ name: 'Iris Bell' }, { name: '  ' }, 'Rook Adeyemi'] } }),
    );
    expect(context.witnessIds).toEqual(['Iris Bell', 'Rook Adeyemi']);
  });

  it('falls back to a coherent business ledger', () => {
    const trade = readWorldContext(input());
    expect(trade.businessId).toMatch(/^BIZ-1958-[0-9A-Z]+$/);
    expect(trade.companyName.length).toBeGreaterThan(2);
    expect(BUSINESS_SECTORS).toContain(trade.sector);
    expect(trade.valuation).toBeGreaterThan(0);
    expect(trade.revenue).toBeGreaterThan(0);
    expect(trade.debt).toBeGreaterThanOrEqual(0);
    expect(trade.partnerTrust).toBeGreaterThanOrEqual(0);
    expect(trade.partnerTrust).toBeLessThanOrEqual(100);
    expect(trade.dueDiligenceClues.length).toBeGreaterThan(0);
    expect(trade.ticker).toMatch(/^[A-Z0-9]{2,6}$/);
    expect(WORLD_MARKET_REGIMES).toContain(trade.marketRegime);
    expect(readWorldContext(input())).toEqual(trade);
  });

  it('reads a full business and market payload from the simulation', () => {
    const trade = readWorldContext(
      input({
        context: {
          listingId: 'LIST-9',
          companyName: 'Harbour & Finch',
          sector: 'Banking',
          valuation: 2_400_000,
          revenue: 900_000,
          debt: 600_000,
          partnerTrust: 31,
          dueDiligence: ['a soft quarter was booked as a one-off'],
          ticker: 'hfn',
          regime: 'credit crunch: forced sellers',
        },
      }),
    );
    expect(trade.businessId).toBe('LIST-9');
    expect(trade.companyName).toBe('Harbour & Finch');
    expect(trade.sector).toBe('finance');
    expect(trade.valuation).toBe(2_400_000);
    expect(trade.revenue).toBe(900_000);
    expect(trade.debt).toBe(600_000);
    expect(trade.partnerTrust).toBe(31);
    expect(trade.dueDiligenceClues).toEqual(['a soft quarter was booked as a one-off']);
    expect(trade.ticker).toBe('HFN');
    expect(trade.marketRegime).toBe('bear');
  });

  it('maps free-text sectors and regimes onto the fixed vocabularies', () => {
    const cases: ReadonlyArray<[string, string]> = [
      ['Hospitality', 'hospitality'],
      ['Food & drink', 'hospitality'],
      ['Banking', 'finance'],
      ['Technology', 'tech'],
      ['Property', 'property'],
      ['Freight and haulage', 'logistics'],
      ['Talent agency', 'fame_brand'],
      ['Subscription software', 'tech'],
      ['franchise', 'franchise'],
      ['media', 'media'],
    ];
    for (const [raw, expected] of cases) {
      expect(coerceSector(raw, 5)).toBe(expected);
    }
    expect(BUSINESS_SECTORS).toContain(coerceSector('unknown trade', 3));

    const regimes: ReadonlyArray<[string, string]> = [
      ['dot-com boom', 'bubble'],
      ['credit crunch', 'bear'],
      ['lockdown', 'bear'],
      ['bond sell-off panic', 'volatile'],
      ['bull run', 'bull'],
      ['stagnant high street', 'stagnant'],
      ['bubble', 'bubble'],
    ];
    for (const [raw, expected] of regimes) {
      expect(coerceMarketRegime(raw, 2)).toBe(expected);
    }
    expect(WORLD_MARKET_REGIMES).toContain(coerceMarketRegime(undefined, 4));
  });

  it('clamps business percentages and keeps revenue and debt non-negative', () => {
    const trade = readWorldContext(
      input({ context: { partnerTrust: 400, revenue: -50, debt: -10, valuation: -1 } }),
    );
    expect(trade.partnerTrust).toBe(100);
    expect(trade.revenue).toBe(0);
    expect(trade.debt).toBe(0);
    expect(trade.valuation).toBe(0);
  });
});
