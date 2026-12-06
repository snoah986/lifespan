/**
 * Deterministic, seeded random-number streams.
 *
 * Every subsystem gets its own independent stream (AGENTS.md invariant 2), so consuming randomness in one place
 * (e.g. picking a text variant) can never shift a roll somewhere else (e.g. whether an NPC reappears).
 *
 * Algorithm: sfc32, seeded from a cyrb128 hash of `${seed}:${stream}`. Fast, good quality, 128-bit state that is
 * trivially serialisable into a save file.
 *
 * Never use Math.random() in game code.
 */

export const RNG_STREAMS = [
  'creation', // character creation / rolled babies
  'world', // history, neighbourhoods, future simulation
  'events', // event selection
  'karma', // reappearance engine, consequence resolver, Nemesis
  'npc', // background NPC lives
  'health', // illness, injury, death
  'minigame', // minigame sessions and auto-resolve
  'political', // elections, reshuffles, coups, wars and the yearly political weather (isolated from events)
  'royalty', // succession, palace intrigue and the crown's yearly weather
  'legal', // case rolls, juries, settlements and disbarment
  'venture', // product launches, funding rounds, outages and boardroom fights
  'showbiz', // label and studio releases, charts, box office and scandals
  'service', // deployments, operations, intelligence and leaks
  'career', // notable-career selection, training load and scout/recruiter checks
  'macro', // the economic cycle and background market checks
  'pulse', // passive daily life texture (modern event packs) — never shares a roll with event selection
  'notable', // notable-career scouting, injury/burnout and scenario rolls — isolated from every other stream
  'text', // procedural writing variation (cosmetic only)
] as const;

export type RngStreamName = (typeof RNG_STREAMS)[number];

/** Serialisable state of one stream (four unsigned 32-bit ints). */
export type RngState = readonly [number, number, number, number];

export interface RandomStream {
  readonly name: string;
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** True with probability p (0..1). */
  chance(p: number): boolean;
  /** Uniformly pick one element. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
  /** Pick by weight. Items with weight <= 0 are never picked. Throws if nothing is pickable. */
  weighted<T>(items: readonly { item: T; weight: number }[]): T;
  getState(): RngState;
  setState(state: RngState): void;
}

export type RngSet = Readonly<Record<RngStreamName, RandomStream>>;

/** cyrb128 string hash → four 32-bit seeds. */
function cyrb128(str: string): RngState {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

class Sfc32 implements RandomStream {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(
    readonly name: string,
    state: RngState,
  ) {
    [this.a, this.b, this.c, this.d] = state;
  }

  private nextUint32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  next(): number {
    return this.nextUint32() / 4294967296;
  }

  int(min: number, max: number): number {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new RangeError(`rng(${this.name}).int: invalid range [${min}, ${max}]`);
    }
    return min + Math.floor(this.next() * (max - min + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError(`rng(${this.name}).pick: empty array`);
    return items[Math.floor(this.next() * items.length)] as T;
  }

  weighted<T>(items: readonly { item: T; weight: number }[]): T {
    let total = 0;
    for (const { weight } of items) if (weight > 0) total += weight;
    if (total <= 0) throw new RangeError(`rng(${this.name}).weighted: no positive weights`);
    let roll = this.next() * total;
    for (const { item, weight } of items) {
      if (weight <= 0) continue;
      roll -= weight;
      if (roll < 0) return item;
    }
    // Floating-point edge: return the last pickable item.
    for (let i = items.length - 1; i >= 0; i--) {
      const entry = items[i]!;
      if (entry.weight > 0) return entry.item;
    }
    throw new RangeError('unreachable');
  }

  getState(): RngState {
    return [this.a >>> 0, this.b >>> 0, this.c >>> 0, this.d >>> 0];
  }

  setState(state: RngState): void {
    [this.a, this.b, this.c, this.d] = state;
  }
}

/** Create a single named stream. Warm-up discards the first outputs to decorrelate similar seeds. */
export function createRng(seed: string, stream: string): RandomStream {
  const rng = new Sfc32(stream, cyrb128(`${seed}:${stream}`));
  for (let i = 0; i < 15; i++) rng.next();
  return rng;
}

/** Create the full set of independent streams for one save. */
export function createRngSet(seed: string): RngSet {
  const set = {} as Record<RngStreamName, RandomStream>;
  for (const name of RNG_STREAMS) set[name] = createRng(seed, name);
  return set;
}
