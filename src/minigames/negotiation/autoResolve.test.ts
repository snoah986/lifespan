import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateNegotiation } from './autoResolve';
import { sampleInput, seeded } from './testFixtures';

describe('negotiation auto-resolve', () => {
  it('is deterministic for a seed and never exceeds the cap', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(a.attributeGains).toEqual({});
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
  });

  it('reports a plausible session in its metrics', () => {
    const input = sampleInput({ intensity: 'intense', targetDurationSec: 150, difficulty: 0.6 });
    const sim = simulateNegotiation(0.55, input, seeded(4));

    expect(sim.metrics.quality!).toBeGreaterThanOrEqual(0);
    expect(sim.metrics.quality!).toBeLessThanOrEqual(1);
    expect(sim.metrics.revealedIssues!).toBeGreaterThanOrEqual(1);
    expect(sim.metrics.revealedIssues!).toBeLessThanOrEqual(4);
    expect(sim.metrics.roundsUsed!).toBeLessThanOrEqual(sim.metrics.roundsBudget!);
    expect(sim.metrics.patienceLeft!).toBeGreaterThanOrEqual(0);
    expect(sim.metrics.elapsedSeconds!).toBeLessThanOrEqual(input.targetDurationSec);
    expect(sim.state.finished).toBe(true);
    expect([0, 1]).toContain(sim.metrics.accepted);
    expect(sim.incidents).toContain('deal_closed');
  });

  it('scores stronger characters higher', () => {
    const seeds = Array.from({ length: 20 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) /
      seeds.length;
    const strong = average({
      attributes: { charisma: 19, empathy: 19, publicSpeaking: 19, intelligence: 18 },
    });
    const weak = average({
      attributes: { charisma: 3, empathy: 3, publicSpeaking: 3, intelligence: 3 },
    });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(weak).toBeGreaterThanOrEqual(0);
  });

  it('uses the resolved room', () => {
    const input = sampleInput({
      skin: { id: 'union_1970s', jobId: 'docker', label: 'Docker', palette: '1970s' },
    });
    const sim = simulateNegotiation(0.5, input, seeded(9));
    expect(sim.state.skin.id).toBe('union');
    expect(sim.state.issues.map((issue) => issue.label)).toEqual(
      Object.values(sim.state.skin.issueLabels),
    );
  });

  it('keeps a failed table out of the win column', () => {
    const input = sampleInput({ difficulty: 1, intensity: 'intense', targetDurationSec: 150 });
    const sim = simulateNegotiation(0, input, seeded(3));
    if (sim.state.accepted) {
      expect(sim.score).toBeGreaterThan(0);
    } else {
      expect(sim.incidents).not.toContain('deal_closed');
      expect(sim.score).toBeLessThanOrEqual(0.05);
    }
    expect(sim.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
