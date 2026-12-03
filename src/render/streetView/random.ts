/**
 * Small private LCG for *derived* cosmetic variation (far-skyline silhouettes, cloud puffs).
 *
 * Determinism rule (AGENTS.md invariant 2): the seed always comes from a value drawn from the
 * injected seeded `RandomStream`, never from `Math.random()`. This is a derivation, not a second
 * source of entropy.
 */
export function makeRng(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) || 0x9e37_79b9;
  return () => {
    state = (state + 0x6d2b_79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
