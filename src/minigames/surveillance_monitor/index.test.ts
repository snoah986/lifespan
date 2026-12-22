import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import surveillanceMonitor, { SURVEILLANCE_MONITOR_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { analytical: 14, memory: 12, stressTolerance: 13 } });

describe('surveillance monitor module contract', () => {
  it('exposes the surveillance_monitor archetype', () => {
    expect(surveillanceMonitor.id).toBe(SURVEILLANCE_MONITOR_ID);
    expect(surveillanceMonitor.id).toBe('surveillance_monitor');
    expect(surveillanceMonitor.archetype).toBe('surveillance_monitor');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof surveillanceMonitor.mount).toBe('function');
    expect(typeof surveillanceMonitor.autoResolve).toBe('function');

    const result = surveillanceMonitor.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
