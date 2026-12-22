import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import nodeLogic, { NODE_LOGIC_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { analytical: 14, coordination: 12, resilience: 13 } });

describe('node logic module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(nodeLogic.id).toBe(NODE_LOGIC_ID);
    expect(nodeLogic.id).toBe('node_logic');
    expect(nodeLogic.archetype).toBe('node_logic');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof nodeLogic.mount).toBe('function');
    expect(typeof nodeLogic.autoResolve).toBe('function');

    const result = nodeLogic.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
