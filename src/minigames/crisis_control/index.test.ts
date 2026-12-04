import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MINIGAME_ARCHETYPES, MinigameResultSchema } from '../types';
import crisisControl, { CRISIS_CONTROL_ID } from './index';
import { findMinigame } from '../../ui/minigames';
import { sampleInput, seeded } from './testFixtures';

describe('crisis control module contract', () => {
  it('exposes an archetype the shared contract knows', () => {
    expect(crisisControl.id).toBe(CRISIS_CONTROL_ID);
    expect(crisisControl.id).toBe('crisis_control');
    expect(crisisControl.archetype).toBe('crisis_control');
    expect(MINIGAME_ARCHETYPES).toContain('crisis_control');
  });

  it('is picked up by the UI registry', async () => {
    const found = await findMinigame('crisis_control');
    expect(found?.id).toBe('crisis_control');
    expect(found?.archetype).toBe('crisis_control');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof crisisControl.mount).toBe('function');
    const input = sampleInput();
    const result = crisisControl.autoResolve(input, seeded(5));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.sessionId).toBe(input.sessionId);
    expect(result.archetype).toBe('crisis_control');
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
