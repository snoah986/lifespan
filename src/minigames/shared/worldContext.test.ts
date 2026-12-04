import { describe, expect, it } from 'vitest';
import { MinigameInputSchema, type MinigameInput } from '../types';
import { readWorldContext } from './worldContext';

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
    expect(first.witnessIds.length).toBeGreaterThan(0);
    expect(first.forensicClues.length).toBeGreaterThan(0);
    expect(first.city).toBe('london');
    expect(first.year).toBe(1958);
    expect(first.clout).toBeGreaterThanOrEqual(0);
    expect(first.clout).toBeLessThanOrEqual(100);
    expect(first.reputation).toBeGreaterThanOrEqual(0);
    expect(first.pressHeat).toBeGreaterThanOrEqual(0);
    expect(first.billClauses.length).toBeGreaterThan(0);
    expect(first.policyPlanks.length).toBeGreaterThan(0);
    expect(first.constituency.length).toBeGreaterThan(0);
    expect(first.crew.length).toBeGreaterThan(0);
  });

  it('reads a full context from input.context and merges seedPayload over params', () => {
    const context = readWorldContext(
      input({
        context: {
          caseId: 'CASE-77',
          suspectId: 'suspect_kestrel',
          witnessIds: ['w1', 'w2'],
          forensicClues: ['burned ledger'],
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
        },
      }),
    );
    expect(context.caseId).toBe('CASE-77');
    expect(context.suspectId).toBe('suspect_kestrel');
    expect(context.witnessIds).toEqual(['w1', 'w2']);
    expect(context.forensicClues).toEqual(['burned ledger']);
    expect(context.city).toBe('new_york');
    expect(context.year).toBe(1974);
    expect(context.clout).toBe(81);
    expect(context.reputation).toBe(22);
    expect(context.pressHeat).toBe(64);
    expect(context.billClauses).toEqual(['clause nine: the licensing carve-out']);
    expect(context.policyPlanks).toEqual(['homes before speculation']);
    expect(context.constituency).toBe('Bermondsey North');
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
});
