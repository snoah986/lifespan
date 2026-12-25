import { describe, expect, it } from 'vitest';
import { feltMood } from '../../engine/stateWords';
import { ATTRIBUTE, HAPPINESS, HEALTH, HEAT, LEVEL, OPINION, STRESS, bandsFor, statWord, type Band } from './words';

const ALL: [string, readonly Band[]][] = [['health', HEALTH], ['happiness', HAPPINESS], ['stress', STRESS], ['opinion', OPINION], ['attribute', ATTRIBUTE], ['level', LEVEL], ['heat', HEAT]];

describe('stat words', () => {
  it('lists every band low to high with distinct words', () => {
    for (const [name, bands] of ALL) {
      for (let i = 1; i < bands.length; i++) expect(bands[i]!.from, name).toBeGreaterThan(bands[i - 1]!.from);
      expect(new Set(bands.map((b) => b.word)).size, name).toBe(bands.length);
    }
  });

  it('never calls somebody elated, thriving or happy while they are in crisis (playtest bug 26)', () => {
    for (let happiness = 0; happiness <= 100; happiness += 5) {
      expect(['content', 'happy', 'thriving', 'elated']).not.toContain(statWord('happiness', feltMood({ happiness, stress: 95 })).word);
      expect(feltMood({ happiness, stress: 50 })).toBe(happiness);
    }
  });

  it('maps band edges to the right word', () => {
    expect(statWord('health', 69).word).toBe('fair');
    expect(statWord('health', 70).word).toBe('in good health');
    expect(statWord('stress', 81).word).toBe('stretched thin');
    expect(statWord('opinion', -100).word).toBe('hostile');
    expect(statWord('opinion', 100).word).toBe('devoted');
    expect(statWord('attribute', 1).word).toBe('very poor');
    expect(statWord('attribute', 20).word).toBe('exceptional');
  });

  it('clamps out-of-range values and keeps the exact number for hover', () => {
    const s = statWord('health', 140, 'Health');
    expect(s.word).toBe('in peak condition');
    expect(s.fill).toBe(100);
    expect(s.exact).toBe('Health 100/100');
    expect(statWord('opinion', 0).fill).toBe(50);
    expect(statWord('attribute', 14, 'Smarts').exact).toBe('Smarts 14/20');
  });

  it('reads stress and heat as low-is-good', () => {
    expect(statWord('stress', 5).tone).toBe('good');
    expect(statWord('stress', 90).tone).toBe('bad');
    expect(statWord('heat', 90).tone).toBe('bad');
    expect(bandsFor('heat')).toBe(HEAT);
  });
});
