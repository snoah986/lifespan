/**
 * The Corridor — three waverers, one bill, and the length of a building to find the votes in. Each of them wants
 * something; you only have one of each to give. See what is under their arm, remember who was promised what, and drop
 * your voice when somebody comes up behind. At the end all three are standing together, comparing.
 */
import type { BotWarning } from '../kit/bot';
import type { MinigameAction } from '../types';
import { Pulse, THOUGHT_AT, clamp, near, newTally, shuffled, type Cue, type Dir, type Keys, type Mode, type SceneSetup, type Tally, type Thought } from './core';
import type { InterrogationConfig } from './logic';
import { COY, REMIND, THREATS, favoursFor, wantLine, type Favour } from './words';

export interface Waverer { readonly n: number; readonly wants: Favour; readonly also: Favour; got: Favour | null; /** 0 lost, 1 yours. */ warm: number; met: boolean }
export type HallPhase = 'stride' | 'join' | 'ask' | 'reply' | 'shake' | 'react' | 'hush' | 'leave' | 'bell' | 'gather' | 'file';

export class HallSim implements Mode {
  readonly id = 'corridor';
  readonly tally: Tally = newTally();
  readonly cues: Cue[] = [];
  readonly pulse: Pulse;
  ms = 0; act: 1 | 2 | 3 = 1; over = false;
  phase: HallPhase = 'stride'; at = 0; length = 500;
  /** How far down the corridor: it only ever goes one way. */
  gone = 0;
  readonly people: Waverer[];
  /** Who is walking beside you. */
  who = 0; beat: 'want' | 'coy' | 'remind' | 'threat' = 'want'; real = false;
  question = ''; thoughts: Thought[] = []; answerable = false; chosen: Thought | null = null; reply = ''; tilt = 0; doubt: number;
  /** Two of them have found out they were sold the same thing. */
  readonly doubled = new Set<number>();
  /** Who is coming up behind: 0 far, 1 at your shoulder. */
  ear = 0; earKind = 0;
  readonly favours: readonly Favour[];
  readonly durationMs: number;
  private readonly rng: SceneSetup['rng']; private readonly c: InterrogationConfig; private n = 0; private turn = 0; private readonly bellAt: number; private hushes = 0; private bag: boolean[] = []; private finals = 0; private last = '';

  constructor(setup: SceneSetup) {
    this.c = setup.config; this.rng = setup.rng; const rng = this.rng; this.durationMs = this.c.seconds * 1000; this.pulse = new Pulse(this.c.steady); this.doubt = this.c.doubt * 0.8;
    this.favours = favoursFor(this.c.context.billClauses, setup.nameSeed); const f = shuffled(this.favours, rng);
    // Two of the three want the same thing. That is the whole trouble with politics.
    this.people = [0, 1, 2].map((n) => ({ n, wants: n === 1 ? f[0]! : f[n === 0 ? 0 : 2]!, also: f[n === 1 ? 1 : 3]!, got: null, warm: 0.45, met: false }));
    this.bellAt = this.durationMs - clamp(this.durationMs * 0.29, 8800, 17000);
  }
  private cue(type: Cue['type'], x = 800, y = 420, n?: number): void { this.cues.push({ type, x, y, n }); }
  private go(phase: HallPhase, length: number): void { this.phase = phase; this.at = 0; this.length = length; }
  private get slack(): number { return clamp(this.c.seconds / 75, 0.72, 1.12) / this.c.pace; }
  private given(f: Favour): boolean { return this.people.some((p) => p.got === f); }
  get person(): Waverer { return this.people[this.who]!; }
  /** What would settle this one, given what has already gone. */
  private right(p: Waverer): Favour { return !this.given(p.wants) ? p.wants : p.also; }

  private next(): void {
    this.thoughts = []; this.chosen = null; this.question = ''; this.reply = ''; this.tilt = 0; this.answerable = false; const left = this.durationMs - this.ms;
    if (this.act < 3 && this.ms >= this.bellAt - 1400) { this.act = 3; this.cue('act'); this.cue('bell'); this.go('bell', 1250); return; }
    if (this.act === 3) {
      if (this.phase === 'bell') { this.go('gather', 550); return; }
      const todo = this.people.filter((p) => p.got); if (left < 3300 || this.finals >= Math.max(3, todo.length)) { this.go('file', Math.max(1, left)); this.cue('door'); return; }
      const p = todo.length ? todo[this.finals % todo.length]! : this.people[this.finals % 3]!; this.finals++; this.who = p.n; this.ask(p.got ? 'remind' : 'want'); return;
    }
    if (this.act === 1 && this.ms >= this.durationMs * 0.27) { this.act = 2; this.cue('act'); }
    // An ear at your shoulder, twice an act.
    if (this.act === 2 && this.last !== 'hush' && this.turn >= (this.hushes + 1) * 2) { this.hushes++; this.last = 'hush'; this.earKind = this.rng.int(0, 2); this.pulse.add(this.ms + 520, 1); this.tally.asked++; this.cue('surge', 800, 500); this.go('hush', 1750); return; }
    this.turn++; this.last = 'talk';
    const fresh = this.people.find((p) => !p.got && !p.met) ?? this.people.find((p) => !p.got); const kept = this.people.filter((p) => p.got && p.n !== this.who);
    const next = this.act === 1 ? fresh ?? kept[0] : this.turn % 3 === 0 && kept.length ? kept[this.turn % kept.length] : fresh ?? kept[this.turn % Math.max(1, kept.length)];
    const p = next ?? this.people[(this.who + 1) % 3]!; const kind = !p.got ? (p.n === 0 || this.act === 1 ? 'want' : 'coy') : this.turn % 2 ? 'threat' : 'remind';
    if (p.n !== this.who || !p.met) { this.who = p.n; p.met = true; this.beat = kind; this.cue('enter', 1180, 420); this.go('join', 620 * this.slack); } else this.ask(kind);
  }

  private ask(kind: HallSim['beat']): void {
    const p = this.person; this.beat = kind; this.n++; this.tally.asked++; const pick = (l: readonly string[]): string => l[this.rng.int(0, l.length - 1)]!;
    if (kind === 'threat') { if (!this.bag.length) this.bag = shuffled([true, false], this.rng); this.real = this.bag.pop()!; this.tally.bluffs++; }
    this.question = kind === 'want' ? wantLine(p.wants, this.n) : kind === 'coy' ? pick(COY) : kind === 'remind' ? pick(REMIND) : pick(THREATS);
    this.cue('ask', 1100, 300); this.go('ask', (this.act === 3 ? 480 : 640 + this.question.length * 5) * this.slack);
  }

  private open(): void {
    const p = this.person; const dirs = shuffled(['left', 'up', 'right'] as const, this.rng);
    if (this.beat === 'threat') this.thoughts = [{ dir: 'left', words: 'Dinner. My treat', icon: 'plate', value: 'soothe', look: 'plain' }, { dir: 'alt', words: 'No, you won’t', icon: 'hush', value: 'call', look: 'plain' }];
    else {
      const three = shuffled([...new Set([this.beat === 'remind' ? p.got! : this.right(p), p.wants, p.also, ...this.favours])].slice(0, 3), this.rng);
      this.thoughts = three.map((f, i) => ({ dir: dirs[i]!, words: f.name.replace(/^a |^more |^new /, (m) => (m === 'a ' ? 'The ' : m === 'more ' ? 'More ' : 'New ')), icon: f.icon, value: f.id, look: 'plain' }));
      if (this.beat !== 'remind') this.thoughts.push({ dir: 'down', words: 'I’ll see', icon: 'hush', value: 'vague', look: 'plain' });
    }
    this.answerable = true; this.cue('think'); this.go('reply', (this.act === 3 ? 2300 : this.beat === 'threat' ? 2800 : 3400) * Math.max(0.9, this.slack) * (0.94 + this.c.steady * 0.14));
  }

  private answer(t: Thought | null): void {
    const T = this.tally; const p = this.person; this.answerable = false; this.chosen = t; const heavy = this.act === 3 ? 1.7 : 1.3;
    if (!t || t.value === 'vague') { if (t) { T.answered++; T.storyAll += 1; T.storyGood += 0.3; T.keptAll += 0.5; T.keptGood += 0.3; } else { T.silences++; T.storyAll += 1.2; T.keptAll += 0.5; } p.warm = clamp(p.warm - (t ? 0.08 : 0.15), 0, 1); this.cue('silence'); this.tilt = -0.3; this.go('react', 700); return; }
    T.answered++; this.cue('say', ...THOUGHT_AT[t.dir]);
    if (this.beat === 'threat') {
      const right = this.real === (t.value === 'soothe'); T.storyAll += 1.4; T.keptAll += 0.7;
      if (right) { T.bluffsRead++; T.storyGood += 1.4; T.keptGood += 0.7; p.warm = clamp(p.warm + 0.2, 0, 1); this.tilt = this.real ? 0.4 : 1; this.reply = this.real ? 'Somewhere with a tablecloth.' : 'Worth a try.'; this.cue(this.real ? 'write' : 'called', 1150, 420); }
      else { p.warm = clamp(p.warm - 0.25, 0, 1); this.tilt = -1; this.doubt = clamp(this.doubt + 0.12, 0, 1); T.storyGood += t.value === 'soothe' ? 0.3 : 0; this.reply = this.real ? 'Watch me.' : 'Lobster, then.'; this.cue('penstop', 1150, 420); }
      this.go('react', 1300); return;
    }
    const f = this.favours.find((x) => x.id === t.value)!;
    if (this.beat === 'remind' && p.got) {
      T.recalls++; T.storyAll += heavy;
      if (f === p.got) { T.recallsRight++; const clean = !this.doubled.has(p.n); T.storyGood += heavy * (clean ? 1 : 0.25); if (clean && T.caught > T.mended && this.act < 3) T.mended++; if (clean && this.act === 3) T.lastCaught = false; p.warm = clamp(p.warm + 0.2, 0, 1); this.tilt = 0.7; this.cue('clean', 1150, 420); this.go('react', this.act === 3 ? 480 : 750); }
      else { T.caught++; T.lies = Math.max(1, T.lies); if (this.act === 3) T.lastCaught = true; p.warm = 0.08; this.tilt = -1; this.doubt = clamp(this.doubt + 0.22, 0, 1); this.reply = 'That’s not what we shook on.'; this.cue('caught', 1150, 420); this.go('react', this.act === 3 ? 950 : 1700); }
      return;
    }
    // A promise. One of each, and only what they came for is worth anything.
    const twice = this.given(f); const wanted = f === p.wants || f === p.also; T.promises++; T.truths += twice ? 0 : 1; p.got = f; T.storyAll += 1.2; T.keptAll += 1;
    if (twice) { T.doublePromises++; T.lies++; T.caught++; for (const q of this.people) if (q.got === f) this.doubled.add(q.n); this.doubt = clamp(this.doubt + 0.2, 0, 1); T.storyGood += 0.15; this.cue('double', 1150, 420); }
    else { T.keptGood += wanted ? 1 : 0.25; T.storyGood += wanted ? 1.2 : 0.15; }
    p.warm = clamp(p.warm + (wanted ? 0.35 : -0.15), 0, 1); this.tilt = wanted && !twice ? 0.6 : -0.4; this.cue('promise', 900, 640); this.go('shake', 900);
  }

  step(keys: Keys, dt: number): void {
    if (this.over) return; this.ms += dt; this.at += dt;
    if (this.act < 3 || this.phase === 'bell') this.gone += dt / 1000;
    const busy = this.pulse.live; const T = this.tally;
    for (const s of this.pulse.step(this.ms, dt, keys.held('confirm'))) {
      const q = s.quality; T.nerveAll++; T.nerveGood += q; T.storyAll += 1.3; T.storyGood += 1.3 * q; if (q > 0.45) { T.answered++; this.cue('held', 700, 520); this.tilt = 0.4; } else { T.headlines++; this.doubt = clamp(this.doubt + 0.12, 0, 1); this.tilt = -0.7; this.cue('leak', 800, 300); }
    }
    this.ear += ((this.phase === 'hush' ? clamp((this.at - 60) / 1000, 0, 1) : 0) - this.ear) * Math.min(1, dt / 160);
    if (keys.pressed('confirm') && !busy) T.fidgets += 0.5;
    if (keys.pressed('alt') && !(this.answerable && this.beat === 'threat')) { T.fidgets += 0.7; this.cue('fidget'); }
    if (this.ms >= this.durationMs) { this.over = true; this.cue('end'); return; }
    if (this.phase === 'reply') { const t = this.thoughts.find((x) => keys.pressed(x.dir)); if (t && this.at > 60) this.answer(t); else if (this.at >= this.length) this.answer(null); return; }
    if (this.at < this.length) return;
    if (this.phase === 'join') this.ask(this.beat); else if (this.phase === 'ask') this.open(); else this.next();
  }

  /** How each of them votes, for the last picture. */
  votes(): boolean[] { return this.people.map((p) => p.got !== null && p.warm >= 0.5 && !this.doubled.has(p.n)); }

  private wanted(): { best: Dir | 'alt'; others: MinigameAction[] } | null {
    if (!this.answerable) return null; if (this.beat === 'threat') return { best: this.real ? 'left' : 'alt', others: [this.real ? 'alt' : 'left'] };
    const p = this.person; const f = this.beat === 'remind' && p.got ? p.got : this.right(p); const t = this.thoughts.filter((x) => x.dir !== 'down'); const best = t.find((x) => x.value === f.id) ?? t[0]!;
    return { best: best.dir, others: t.filter((x) => x !== best).map((x) => x.dir as Dir) };
  }
  hit(x: number, y: number): MinigameAction | null { if (this.answerable) { for (const t of this.thoughts) if (near(x, y, THOUGHT_AT[t.dir])) return t.dir; return null; } return this.pulse.live ? 'confirm' : null; }
  warnings(): BotWarning[] { const out = this.pulse.warnings(this.ms); const w = this.wanted(); if (w) out.push({ id: `reply${this.n}`, atMs: this.ms - this.at, action: w.best, alternatives: w.others }); return out; }
  desired(): Partial<Record<MinigameAction, boolean>> { return {}; }
}
