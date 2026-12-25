/**
 * The Show — the engine under every kind of performance. A show is a score of cues on a clock and a room of people in
 * three blocks. Answer a cue in its moment and its block warms; miss, fumble or talk over it and they cool, and people who
 * stay cold go to the bar. Nothing here knows what a guitar is: the scripts write the cues, the scenes draw them.
 * Pure: no clock, no page, no dice of its own.
 */
import type { MinigameAction } from '../types';
import type { BotWarning } from '../kit/bot';

export type Dir = 'left' | 'up' | 'down' | 'right';
export const LANES: readonly Dir[] = ['left', 'down', 'up', 'right'];
/** The three blocks of the room, and the way you look at each. */
export const BLOCKS: readonly Dir[] = ['left', 'up', 'right'];
export type Judged = 'clean' | 'loose' | 'miss' | 'wrong' | 'early';

export interface Cue {
  readonly id: number;
  readonly kind: string;
  /** When it first comes into sight, when it says "now", and the best moment to answer. */
  readonly show: number; readonly tell: number; readonly at: number;
  /** Answers count from here, are clean between these two, and are too late after the last. */
  readonly from: number; readonly crisp: number; readonly clean: number; readonly to: number;
  want: MinigameAction;
  /** Which block of the room it is played to; -1 is all of them. */
  block: number;
  /** Whatever the scene needs to draw it: a lane, a teammate, a feeling. */
  slot: number;
  readonly pitch: number;
  readonly weight: number;
  readonly final: boolean;
  readonly alts: readonly MinigameAction[];
  state: 'wait' | 'skipped' | Judged;
  done: number;
}
/** A stretch of the show with something going on in it: a host talking, a held breath, a walk to the front row. */
export interface Spell { readonly kind: string; readonly from: number; readonly to: number; readonly slot: number; /** free: noise costs nothing. hush: any noise is a disaster. walk: left and right are for walking. */ readonly rule?: 'free' | 'hush' | 'walk' }

export interface Score { readonly cues: Cue[]; readonly spells: Spell[]; readonly beatMs: number; readonly twist: number; readonly twistKind: string; readonly lostLane: number }
export interface ShowEvent { readonly type: 'beat' | 'good' | 'bad' | 'stray' | 'gasp' | 'twist' | 'spell' | 'join' | 'cut' | 'tell' | 'over'; readonly kind: string; readonly slot: number; readonly pitch: number; readonly grade?: Judged; readonly final?: boolean; readonly n: number }

export interface Tally { clean: number; loose: number; missed: number; spoiled: number; strays: number; gasps: number; finalWon: number; finalOf: number; streak: number; best: number; takes: number; planks: number; woken: number }
export interface Tuning { readonly seconds: number; readonly difficulty: number; readonly forgive: number; readonly opening: number; readonly wake: number; readonly steady: number }

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
export const mean3 = (v: readonly number[]): number => (v[0]! + v[1]! + v[2]!) / 3;
const WORTH: Readonly<Record<Judged, number>> = { clean: 1, loose: 0.62, miss: 0, wrong: 0, early: 0 };

export class Show {
  ms = 0;
  readonly end: number;
  readonly mood: [number, number, number];
  /** How much of each block is still in it. */
  readonly full: [number, number, number];
  /** What just happened, felt: 1 is a roar, -1 a wince. Fades in a second. */
  readonly jolt: [number, number, number] = [0, 0, 0];
  readonly tally: Tally = { clean: 0, loose: 0, missed: 0, spoiled: 0, strays: 0, gasps: 0, finalWon: 0, finalOf: 0, streak: 0, best: 0, takes: 0, planks: 0, woken: 0 };
  readonly events: ShowEvent[] = [];
  /** Where you are standing, -1 to 1, in the shows where you can walk. */
  x = 0;
  twisted = false; joined = false; over = false;
  lastPress: { action: MinigameAction; ms: number; good: boolean } = { action: 'pause', ms: -9999, good: true };
  /** The lanes you played when you could play anything. The crowd sings them back at the end. */
  readonly solo: number[] = [];
  private readonly pull: number;
  private cutUntil = -1; private failRun = 0; private beatN = -1; private spellN = -1;

  constructor(readonly score: Score, readonly tuning: Tuning, readonly takesMode = false) {
    this.end = tuning.seconds * 1000;
    const o = tuning.opening;
    // A room is never evenly cold: the scripts call on whichever block is coldest.
    this.mood = [o, o * 1.06, o * 0.94]; this.full = [0.72 + o * 0.6, 0.76 + o * 0.6, 0.72 + o * 0.6].map(clamp01) as [number, number, number];
    this.pull = Math.max(0.075, Math.min(0.24, 6 / Math.max(1, score.cues.length)));
    for (const c of score.cues) if (c.final) this.tally.finalOf += c.weight;
  }

  get act(): 1 | 2 | 3 { const p = this.ms / this.end; return p < 0.25 ? 1 : p < 0.74 ? 2 : 3; }
  /** The spell of this kind that is on now. */
  spell(kind: string): Spell | undefined { return this.score.spells.find((s) => s.kind === kind && this.ms >= s.from && this.ms < s.to); }
  get rule(): 'free' | 'hush' | 'walk' | undefined { let r: 'free' | 'hush' | 'walk' | undefined; for (const s of this.score.spells) if (s.rule && this.ms >= s.from && this.ms < s.to) r = s.rule; return this.ms < this.cutUntil ? 'free' : r; }
  get cutting(): number { return Math.max(0, this.cutUntil - this.ms); }
  /** Cues worth drawing: in sight, or answered moments ago. */
  near(after = 500): Cue[] { return this.score.cues.filter((c) => c.state !== 'skipped' && this.ms >= c.show && this.ms <= Math.max(c.to, c.done) + after); }
  live(kind?: string): Cue | undefined { return this.score.cues.find((c) => c.state === 'wait' && (!kind || c.kind === kind) && this.ms >= c.show && this.ms <= c.to); }
  /** Whether this is what a click would be answering: the thing being asked for now, or failing that the thing in sight. */
  wants(kind: string): boolean { const now = this.score.cues.find((c) => c.state === 'wait' && this.ms >= c.tell && this.ms <= c.to); return now ? now.kind === kind : this.live(kind) !== undefined; }
  get lively(): number { return clamp01(mean3(this.mood)); }
  get fullness(): number { return clamp01(mean3(this.full)); }

  private say(type: ShowEvent['type'], kind = '', slot = 0, pitch = 0, grade?: Judged, final = false): void { this.events.push({ type, kind, slot, pitch, n: this.beatN, final, ...(grade ? { grade } : {}) }); }

  step(ms: number, pressed: readonly MinigameAction[], held: (a: MinigameAction) => boolean): void {
    if (this.over) return;
    this.ms += ms; const now = this.ms; const S = this.score;
    const beat = Math.floor(now / S.beatMs); if (beat !== this.beatN) { this.beatN = beat; this.say('beat', '', beat % 4); }
    const n = S.spells.reduce((k, s, i) => (now >= s.from ? Math.max(k, i) : k), -1); if (n > this.spellN) { for (let i = this.spellN + 1; i <= n; i++) this.say('spell', S.spells[i]!.kind, S.spells[i]!.slot); this.spellN = n; }
    if (!this.twisted && now >= S.twist) { this.twisted = true; for (let i = 0; i < 3; i++) { this.mood[i]! -= this.mood[i]! * 0.14; this.jolt[i] = -0.7; } this.say('twist', S.twistKind, S.lostLane); }
    if (!this.joined && now >= this.end * 0.76) { this.joined = true; this.say('join'); }
    if (this.spell('walk') || this.spell('asked')) { const v = (held('right') ? 1 : 0) - (held('left') ? 1 : 0); this.x = Math.max(-1, Math.min(1, this.x + v * ms * 0.00115)); } else if (!this.spell('stay')) this.x += (0 - this.x) * Math.min(1, ms / 520);

    for (const c of S.cues) {
      if (c.state !== 'wait' || now < c.tell - ms) continue;
      if (now >= c.tell && now - ms < c.tell) { if (c.kind === 'point') this.aim(c); this.say('tell', c.kind, c.slot, c.pitch); }
      if (now > c.to) this.judge(c, 'miss');
    }
    for (const a of pressed) this.press(a);
    // Slowly: a cold block thins out, a warm one fills up. The rest of the room catches a mood from its neighbours.
    const m = this.mood; const avg = mean3(m); const drift = ms / this.end;
    for (let i = 0; i < 3; i++) {
      m[i] = clamp01(m[i]! + (avg - m[i]!) * drift * 1.6); this.jolt[i]! *= Math.exp(-ms / 420);
      const want = clamp01((m[i]! - 0.08) * 3.2); this.full[i] = clamp01(this.full[i]! + (want - this.full[i]!) * drift * (want > this.full[i]! ? 5 : 3.4));
    }
    if (now >= this.end) { this.over = true; this.say('over'); }
  }

  /** Point at the coldest block in the house, wherever that is by now. */
  private aim(c: Cue): void { let k = 0; for (let i = 1; i < 3; i++) if (this.mood[i]! < this.mood[k]! - 1e-6) k = i; c.block = k; c.slot = k; c.want = BLOCKS[k]!; for (const e of this.score.cues) if (e.kind === 'echo' && e.show >= c.tell && e.show < c.tell + this.score.beatMs * 9) e.block = k; }

  private press(a: MinigameAction): void {
    if (a === 'back' || a === 'pause' || a === 'tab_prev' || a === 'tab_next') return;
    const now = this.ms; const waiting = this.score.cues.filter((c) => c.state === 'wait' && now >= c.tell && now <= c.to);
    const fits = (c: Cue): boolean => (c.kind === 'solo' ? LANES.includes(a as Dir) && LANES.indexOf(a as Dir) !== this.solo.at(-1) : c.want === a);
    const hit = waiting.find((c) => fits(c) && now >= c.from);
    if (hit) { if (hit.kind === 'solo') { hit.slot = LANES.indexOf(a as Dir); this.solo.push(hit.slot); } this.lastPress = { action: a, ms: now, good: true }; this.judge(hit, now >= hit.crisp && now <= hit.clean ? 'clean' : 'loose'); return; }
    this.lastPress = { action: a, ms: now, good: false };
    const rule = this.rule; if (rule === 'hush') { this.gasp(); return; }
    const soon = waiting.find(fits); if (soon) { this.judge(soon, 'early'); return; }
    const wrong = waiting.find((c) => now >= c.from); if (wrong) { this.judge(wrong, 'wrong'); return; }
    if (rule === 'free' || (rule === 'walk' && (a === 'left' || a === 'right'))) return;
    this.tally.strays++; const cost = 0.024 / this.tuning.steady; for (let i = 0; i < 3; i++) { this.mood[i] = clamp01(this.mood[i]! - cost); this.jolt[i] = Math.min(this.jolt[i]!, -0.35); }
    this.say('stray', a, LANES.indexOf(a as Dir));
  }
  /** You made a noise when the whole room was holding its breath. */
  private gasp(): void {
    this.tally.gasps++; for (let i = 0; i < 3; i++) { this.mood[i]! *= 0.8; this.jolt[i] = -1; }
    this.say('gasp');
  }

  private judge(c: Cue, g: Judged): void {
    c.state = g; c.done = this.ms; const v = WORTH[g]; const t = this.tally; const T = this.tuning; const k = this.pull * Math.min(1.6, c.weight) * (v > 0 ? T.wake : 1 / T.steady);
    if (g === 'clean') t.clean++; else if (g === 'loose') t.loose++; else if (g === 'miss') t.missed++; else t.spoiled++;
    if (v > 0) { t.streak++; t.best = Math.max(t.best, t.streak); this.failRun = 0; if (c.final) t.finalWon += c.weight * v; if (c.kind === 'plank') t.planks++; if (c.kind === 'point') t.woken++; } else { t.streak = 0; this.failRun++; }
    for (let i = 0; i < 3; i++) { const near = c.block < 0 ? 0.85 : c.block === i ? 1.3 : 0.62; this.mood[i] = clamp01(this.mood[i]! + (v - this.mood[i]!) * Math.min(0.6, k * near)); this.jolt[i] = v > 0 ? Math.max(this.jolt[i]!, (g === 'clean' ? 0.75 : 0.4) * near) : Math.min(this.jolt[i]!, -0.6 * near); }
    this.say(v > 0 ? 'good' : 'bad', c.kind, c.slot, c.pitch, g, c.final);
    // On a film set two bad moments running is a cut. You get three takes; after that they make do.
    if (this.takesMode && this.failRun >= 2 && t.takes < 2 && !c.final && this.ms < this.end * 0.7) { t.takes++; this.failRun = 0; this.cutUntil = this.ms + 1500; for (const x of this.score.cues) if (x.state === 'wait' && x.tell < this.cutUntil + 200) x.state = 'skipped'; this.say('cut', '', t.takes); }
  }

  /** What a player can see and should be answering now. */
  warnings(): BotWarning[] {
    return this.score.cues.filter((c) => c.state === 'wait' && this.ms >= c.tell && this.ms <= c.to).map((c) => {
      const action = c.kind === 'solo' && LANES.indexOf(c.want as Dir) === this.solo.at(-1) ? LANES[(LANES.indexOf(c.want as Dir) + 1) % 4]! : c.want;
      return { id: c.id, atMs: c.tell, action, alternatives: c.alts.filter((x) => x !== action) };
    });
  }
  /** Which way a sensible person would be walking. */
  desired(): Partial<Record<MinigameAction, boolean>> { const w = this.spell('walk') ?? this.spell('asked'); if (!w) return {}; const d = w.slot - this.x; return { left: d < -0.05, right: d > 0.05 }; }
}
