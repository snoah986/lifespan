import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import negotiation, { NEGOTIATION_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

describe('negotiation module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(negotiation.id).toBe(NEGOTIATION_ID);
    expect(negotiation.id).toBe('negotiation');
    expect(negotiation.archetype).toBe('negotiation');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof negotiation.mount).toBe('function');
    const input = sampleInput();
    const result = negotiation.autoResolve(input, seeded(5));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.sessionId).toBe(input.sessionId);
    expect(result.archetype).toBe('negotiation');
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
