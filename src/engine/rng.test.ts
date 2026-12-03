import { describe, expect, it } from 'vitest';
import { createRng, createRngSet } from './rng';

describe('rng', () => {
  it('is deterministic for the same seed and stream', () => {
    const a = createRng('save-1', 'karma');
    const b = createRng('save-1', 'karma');
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
  });

  it('keeps streams independent: using one never shifts another', () => {
    const one = createRngSet('save-1');
    const two = createRngSet('save-1');
    for (let i = 0; i < 100; i++) one.text.next(); // cosmetic randomness consumed
    expect(one.karma.next()).toBe(two.karma.next());
  });

  it('differs between seeds and between streams', () => {
    expect(createRng('a', 'world').next()).not.toBe(createRng('b', 'world').next());
    expect(createRng('a', 'world').next()).not.toBe(createRng('a', 'health').next());
  });

  it('round-trips state for saves', () => {
    const r = createRng('s', 'events');
    r.next();
    const state = r.getState();
    const expected = r.next();
    r.setState(state);
    expect(r.next()).toBe(expected);
  });

  it('int, pick and weighted stay in range', () => {
    const r = createRng('s', 'world');
    for (let i = 0; i < 1000; i++) {
      const n = r.int(3, 7);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
    }
    expect(['x']).toContain(r.pick(['x']));
    for (let i = 0; i < 200; i++) {
      expect(r.weighted([{ item: 'a', weight: 0 }, { item: 'b', weight: 1 }])).toBe('b');
    }
    expect(() => r.pick([])).toThrow();
    expect(() => r.weighted([{ item: 'a', weight: 0 }])).toThrow();
  });
});
