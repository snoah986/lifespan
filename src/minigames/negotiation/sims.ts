/** The Table — the five games. The bargain is in core.ts; here is what your hands and feet do in each. */
import type { MinigameAction } from '../types';
import { Bargain, inBox, type Keys, type Setup, type Way } from './core';
import { clamp } from './pen';

/** Two people and a table. Push the rule towards them with Right; take your hand off when they go quiet or reach for a coat. */
export class DealSim extends Bargain {
  readonly id = 'deal' as const;
  constructor(s: Setup) { super(s, { ways: ['right'], mix: { push: 1, shove: 1, hush: 1, edge: 0.55, ask: 1 }, cards: s.config.seconds > 100 ? 3 : 2 }); }
  hit(x: number, y: number): MinigameAction | null { if (inBox(x, y, 40, 700, 420, 900)) return 'alt'; if (inBox(x, y, 0, 60, 520, 560)) return 'back'; if (inBox(x, y, 560, 540, 1130, 760)) return 'right'; if (x > 860 && y < 540) return 'confirm'; return null; }
}

/** One house, two rooms, two people who have not met. Run to whoever is losing heart. */
export class HouseSim extends Bargain {
  readonly id = 'house' as const;
  /** −1 with the seller, 1 with the buyer. */
  pos = 0; facing: 1 | -1 = -1; walking = 0; stride = 0;
  constructor(s: Setup) { super(s, { ways: ['left', 'right'], mix: { push: 1.3, shove: 1.2, hush: 0.4, edge: 0, ask: 1.2 }, cards: s.config.seconds > 100 ? 4 : 2 }); }
  /** The one who wants you: on your left the seller, on your right the buyer. */
  get wants(): -1 | 0 | 1 { const w = this.spell.way; if (w) return w === 'left' ? -1 : 1; return 0; }
  protected override move(keys: Keys, dt: number): void {
    const d = (keys.held('right') ? 1 : 0) - (keys.held('left') ? 1 : 0); const before = this.pos; this.pos = clamp(this.pos + d * dt * 0.0024, -1, 1); this.walking = this.pos !== before ? 1 : Math.max(0, this.walking - dt / 90);
    if (d !== 0) this.facing = d as 1 | -1; if (this.pos !== before) { const s0 = Math.floor(this.stride * 2); this.stride += dt * 0.0021; if (Math.floor(this.stride * 2) !== s0) this.cue('step'); }
  }
  protected override holding(): boolean { return this.wants !== 0 && Math.abs(this.pos - this.wants) < 0.3; }
  override desired(): Partial<Record<MinigameAction, boolean>> { const s = this.spell; if (s.kind !== 'push' && s.kind !== 'shove') return {}; const d = this.wants - this.pos; return Math.abs(d) < 0.05 ? {} : { [d < 0 ? 'left' : 'right']: true }; }
  hit(x: number, y: number): MinigameAction | null { if (inBox(x, y, 690, 560, 910, 800)) return 'confirm'; if (inBox(x, y, 690, 120, 910, 555)) return 'back'; if (inBox(x, y, 1010, 780, 1560, 900)) return 'alt'; if (x < 690) return 'left'; if (x > 910) return 'right'; return null; }
}

export const COLUMNS = 5;
/** Fifteen children and one ball. Look at whoever is about to start; when they all go off at once, say nothing and wait. */
export class ClassSim extends Bargain {
  readonly id = 'classroom' as const;
  /** Where your eye rests, in desks from the left. */
  gaze = 2; readonly fidget = [0.2, 0.2, 0.2, 0.2, 0.2]; private readonly spots: number[];
  constructor(s: Setup) {
    super(s, { ways: ['left', 'right'], mix: { push: 1.4, shove: 1.1, hush: 0.9, edge: 0, ask: 1.1 }, cards: s.config.seconds > 100 ? 3 : 2 });
    let at = 2; this.spots = this.spells.map((p) => { if (p.way) { const go = p.way === 'left' ? [0, 1, 2, 3, 4].filter((c) => c < at) : [0, 1, 2, 3, 4].filter((c) => c > at); const pool = go.length ? go : [0, 1, 2, 3, 4].filter((c) => c !== at); at = pool[p.look % pool.length]!; return at; } return p.look % COLUMNS; });
  }
  /** The desk where it is starting. */
  get spot(): number { return this.spots[this.index]!; }
  protected override move(keys: Keys, dt: number): void {
    const d = (keys.held('right') ? 1 : 0) - (keys.held('left') ? 1 : 0); this.gaze = clamp(this.gaze + d * dt * 0.0062, 0, COLUMNS - 1); const s = this.spell; const live = (s.kind === 'push' || s.kind === 'shove') && this.into > 60;
    for (let i = 0; i < COLUMNS; i++) { const seen = Math.abs(this.gaze - i) < 0.55; const want = s.kind === 'hush' ? (this.doing > 0.5 ? Math.max(0.12, 0.95 - this.into / 1400) : 1) : s.kind === 'twist' ? 0.9 : live && i === this.spot ? (seen ? 0.05 : 1) : seen ? 0.05 : 0.14 + (1 - this.tally.line) * 0.38 + (live && Math.abs(i - this.spot) === 1 && !this.holding() ? 0.3 : 0); this.fidget[i]! += (want - this.fidget[i]!) * Math.min(1, dt / 260); }
  }
  protected override holding(): boolean { return Math.abs(this.gaze - this.spot) < 0.55; }
  override desired(): Partial<Record<MinigameAction, boolean>> { const s = this.spell; if (s.kind !== 'push' && s.kind !== 'shove') return {}; const d = this.spot - this.gaze; return Math.abs(d) < 0.12 ? {} : { [d < 0 ? 'left' : 'right']: true }; }
  hit(x: number, y: number): MinigameAction | null { if (inBox(x, y, 0, 640, 200, 900)) return 'back'; if (inBox(x, y, 200, 640, 440, 900)) return 'alt'; if (x < 440) return 'confirm'; const d = (x - 520) / 236 - this.gaze; if (y > 780) return 'confirm'; return d < -0.3 ? 'left' : d > 0.3 ? 'right' : 'confirm'; }
}

/** You are the thing on the table. Play to whoever is drifting, and stop dead when all three stop writing. */
export class AuditionSim extends Bargain {
  readonly id = 'audition' as const;
  constructor(s: Setup) { super(s, { ways: ['up', 'left', 'right'], mix: { push: 1.4, shove: 0.9, hush: 1.05, edge: 0.4, ask: 1 }, cards: s.config.seconds > 100 ? 3 : 2 }); }
  /** Which of the three you are losing: 0, 1, 2 from the left. */
  get losing(): number { const w: Way | undefined = this.spell.way; return w === 'left' ? 0 : w === 'up' ? 1 : w === 'right' ? 2 : -1; }
  hit(x: number, y: number): MinigameAction | null { if (y > 560) { if (inBox(x, y, 640, 560, 960, 900)) return 'confirm'; if (x < 420) return 'alt'; if (x > 1180) return 'back'; return null; } return x < 590 ? 'left' : x > 1010 ? 'right' : 'up'; }
}

export const NOTE_MS = 560;
/** One lamp, one pile, one sock. Keep hold of what is yours, sit still when it goes quiet, and look at every note. */
export class BackRoomSim extends Bargain {
  readonly id = 'back_room' as const;
  constructor(s: Setup) { super(s, { ways: ['down'], mix: { push: 0.8, shove: 1.1, hush: 1.1, edge: 0.6, ask: 1.3 }, cards: s.config.seconds > 100 ? 3 : 1 }); }
  /** Notes go down one at a time until the bad one, which lies there as long as you let it. */
  get counting(): boolean { const s = this.spell; return s.kind === 'push' || (s.kind === 'ask' && s.ask!.action === 'confirm'); }
  hit(x: number, y: number): MinigameAction | null { if (inBox(x, y, 60, 640, 380, 900)) return 'down'; if (inBox(x, y, 1240, 660, 1600, 900)) return 'alt'; if (inBox(x, y, 480, 560, 1160, 900)) return 'confirm'; if (x < 330 && y < 560) return 'back'; return null; }
}
export function simFor(s: Setup): DealSim | HouseSim | ClassSim | AuditionSim | BackRoomSim {
  switch (s.config.skin.mode) { case 'house': return new HouseSim(s); case 'classroom': return new ClassSim(s); case 'audition': return new AuditionSim(s); case 'back_room': return new BackRoomSim(s); default: return new DealSim(s); }
}
