import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve } from './autoResolve';
import { JOBS, sampleInput, seeded } from './testFixtures';

describe('a drive nobody played', () => {
  it('is the same every time for a seed, capped, and teaches nothing by itself', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    expect(autoResolve(input, seeded(11))).toEqual(a);
    expect(a.autoResolved).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(a.attributeGains).toEqual({});
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
  });

  it('keeps its story straight in every job', () => {
    for (const [name, job] of Object.entries(JOBS)) for (let i = 0; i < 30; i++) {
      const r = autoResolve(sampleInput(job), seeded(`${name}${i}`)); const m = r.metrics;
      expect(m.delivered! + m.missed!).toBe(m.jobs);
      expect(r.incidents.includes('all_jobs_delivered')).toBe(m.delivered === m.jobs);
      expect(r.incidents.includes('spotted_by_patrol')).toBe(m.spotted! > 0);
      if (name !== 'getaway' && name !== 'smuggling') expect(r.incidents).not.toContain('spotted_by_patrol');
      expect(r.incidents).not.toContain('crash_injury');
    }
  });

  it('goes better for a better driver', () => {
    const mean = (coordination: number, mastery: number): number => { let n = 0; for (let i = 0; i < 40; i++) n += autoResolve(sampleInput({ attributes: { coordination, stressTolerance: coordination, charisma: coordination }, mastery }), seeded(i)).score; return n / 40; };
    expect(mean(18, 15)).toBeGreaterThan(mean(5, 0) + 0.1);
  });
});
