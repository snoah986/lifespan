import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import orderJuggling, { ORDER_JUGGLING_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { charisma: 14, memory: 11, coordination: 13 } });

describe('order juggling module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(orderJuggling.id).toBe(ORDER_JUGGLING_ID);
    expect(orderJuggling.id).toBe('order_juggling');
    expect(orderJuggling.archetype).toBe('order_juggling');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof orderJuggling.mount).toBe('function');
    expect(typeof orderJuggling.autoResolve).toBe('function');

    const result = orderJuggling.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
