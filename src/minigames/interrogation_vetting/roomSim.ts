/**
 * The Room — an interview across a table, one step at a time. Tea and pleasantries quietly collect facts; a folder
 * comes out; and the last question is asked at the door, with your coat on. What you said is kept, and comes back.
 */
import type { BotWarning } from '../kit/bot';
import type { MinigameAction } from '../types';
import { Pulse, THOUGHT_AT, clamp, near, newTally, shuffled, type Cue, type Dir, type Keys, type Mode, type SceneSetup, type Surge, type Tally, type Thought } from './core';
import type { InterrogationConfig } from './logic';
import { CALLED, CAUGHT, OPENED, SHIELD, claimsFor, coatLines, fileTopics, heldTongue, smallTalk, type Answer, type Topic } from './words';

export type RoomPhase = 'greet' | 'ask' | 'reply' | 'speak' | 'react' | 'caught' | 'enter' | 'coat' | 'stare';
type Beat = { kind: 'ask' | 'recall'; topic: Known } | { kind: 'claim'; real: boolean };
/** A thing they have asked about, what happened, and what you told them. */
export interface Known { readonly topic: Topic; readonly truth: Answer; readonly secret: boolean; readonly small: boolean; said?: Answer; lied: boolean; recalls: number; order: number; passed: boolean }

const LATER = 4;

export class RoomSim implements Mode {
  readonly id = 'room';
  readonly tally: Tally = newTally();
  readonly cues: Cue[] = [];
  readonly pulse: Pulse;
  ms = 0;
  act: 1 | 2 | 3 = 1;
  over = false;

  phase: RoomPhase = 'greet';
  /** Milliseconds into this phase, and how long it lasts. */
  at = 0;
  length = 1000;
  beat: Beat | null = null;
  question = '';
  /** Who is asking: 0 the first of them, 1 the second. */
  asker = 0;
  /** Whether the second one is in the room yet. */
  second = false;
  thoughts: Thought[] = [];
  chosen: Thought | null = null;
  answerable = false;
  /** 0 they like you, 1 they are certain. */
  doubt: number;
  /** After a slip: what you said before and what you say now, side by side in their notebook. */
  clash: { was: Answer; now: Answer } | null = null;
  reply = '';
  /** What the last beat did to the room: +1 it tilted your way, −1 it did not. */
  tilt = 0;
  counsel = false;
  shield = false;
  folderOpen = false;
  /** Looking away: −1 the window, 1 the clock. */
  away = 0;
  readonly known: Known[] = [];
  readonly durationMs: number;
  private readonly rng: SceneSetup['rng'];
  private readonly c: InterrogationConfig;
  private readonly small: Known[];
  private readonly file: Known[];
  private readonly claims: string[];
  private readonly doorAt: number;
  private readonly entersAt: number;
  private extra = 0;
  private looks = 0;
  private asked = 0;
  private turn = 0;
  private claimBag: boolean[] = [];
  private finals = 0;
  private n = 0;

  constructor(setup: SceneSetup) {
    this.c = setup.config; this.rng = setup.rng; const rng = this.rng;
    this.durationMs = this.c.seconds * 1000; this.pulse = new Pulse(this.c.steady); this.doubt = this.c.doubt;
    this.doorAt = this.durationMs - clamp(this.durationMs * 0.27, 8300, 19000);
    this.entersAt = this.durationMs * 0.46;
    const know = (topic: Topic, small: boolean, secret: boolean): Known => ({ topic, small, secret, truth: topic.answers[secret ? 2 : rng.int(0, small ? 2 : 1)]!, lied: false, recalls: 0, order: -1, passed: false });
    this.small = shuffled(smallTalk(this.c.city), rng).map((t) => know(t, true, false));
    this.file = shuffled(fileTopics(this.c.skin.venue), rng).map((t, i) => know(t, false, i % 2 === 0));
    this.claims = shuffled(claimsFor(this.c.skin.venue), rng);
    if (this.c.skin.venue === 'parole') this.second = true;
  }

  private cue(type: Cue['type'], x = 800, y = 420, n?: number): void { this.cues.push({ type, x, y, n }); }
  private go(phase: RoomPhase, length: number): void { this.phase = phase; this.at = 0; this.length = length; }
  /** Seconds are shorter in a short session and with a sharper interviewer. */
  private get slack(): number { return clamp(this.c.seconds / 75, 0.72, 1.12) / this.c.pace; }

  // -------------------------------------------------------------------------------------------------------------------
  // What to ask next

  private next(): void {
    this.thoughts = []; this.chosen = null; this.clash = null; this.reply = ''; this.folderOpen = false; this.answerable = false;
    const left = this.durationMs - this.ms;
    if (this.act !== 3 && this.ms >= this.doorAt - 1500) { this.act = 3; this.cue('act'); this.cue('coat'); this.go('coat', 1500); this.question = this.pickLine(coatLines(this.c.skin.venue)); return; }
    if (this.act === 3) {
      if (left < 4300 || this.finals >= 4) { this.question = ''; this.go('stare', Math.max(1, left)); this.plan(this.ms + 250, Math.max(1, Math.floor((left - 300) / 1350)), 0.85, 1350); return; }
      this.finals++; const old = [...this.known].filter((k) => k.said).sort((a, b) => Number(b.small) - Number(a.small) || a.order - b.order); const pick = old[(this.finals - 1) % Math.max(1, old.length)];
      this.start(pick ? { kind: 'recall', topic: pick } : { kind: 'ask', topic: this.small.find((k) => !k.said) ?? this.small[0]! }); return;
    }
    if (this.act === 1 && this.ms >= this.durationMs * 0.25) { this.act = 2; this.cue('act'); this.cue('folder'); }
    if (!this.second && this.ms >= this.entersAt) { this.second = true; this.asker = 1; this.question = ''; this.cue('enter', 1250, 300); this.go('enter', 1300 * this.slack); return; }
    if (this.second) this.asker = this.turn % 2;
    this.start(this.choose());
  }

  private choose(): Beat {
    const due = this.known.filter((k) => (k.said || k.passed) && this.asked - k.order >= 1 + k.recalls * LATER).sort((a, b) => a.recalls - b.recalls || Number(b.lied) - Number(a.lied) || a.order - b.order);
    if (this.act === 1) { const fresh = this.small.find((k) => k.order < 0); if (fresh && this.known.length < 4) return { kind: 'ask', topic: fresh }; const old = due[0]; if (old && this.turn % 2) return { kind: 'recall', topic: old }; if (fresh) return { kind: 'ask', topic: fresh }; }
    // The folder comes out with a question you would rather not have; then a claim; then something you said before.
    const step = this.turn++ % 5; const fresh = this.file.find((k) => k.order < 0);
    if ((step === 0 || step === 3) && fresh) return { kind: 'ask', topic: fresh };
    if (step === 1 || step === 4 || !due.length) { if (!this.claimBag.length) this.claimBag = shuffled([true, false], this.rng); return { kind: 'claim', real: this.claimBag.pop()! }; }
    return { kind: 'recall', topic: due[0]! };
  }

  private pickLine(lines: readonly string[]): string { return lines[this.rng.int(0, lines.length - 1)]!; }

  private start(beat: Beat): void {
    this.beat = beat; this.asked++; this.n++; this.extra = 0;
    this.tally.asked++;
    if (beat.kind === 'claim') this.question = this.claims[this.tally.bluffs % this.claims.length]!;
    else { const t = beat.topic.topic; this.question = this.pickLine(beat.kind === 'ask' ? t.ask : t.recall); }
    this.cue('ask', this.asker ? 1200 : 800, 300);
    this.go('ask', (620 + this.question.length * 6) * this.slack);
  }

  private open(): void {
    const b = this.beat!; const dirs = shuffled(['left', 'up', 'right'] as const, this.rng);
    if (b.kind === 'claim') this.thoughts = [{ dir: 'left', words: 'All right. Yes.', icon: 'nod', value: 'own', look: 'plain' }, { dir: 'alt', words: 'Show me', icon: 'folder', value: 'call', look: 'plain' }];
    else {
      const k = b.topic; const fresh = b.kind === 'ask' || !k.said;
      this.thoughts = k.topic.answers.map((a, i): Thought => ({ dir: dirs[i]!, icon: a.icon, value: a.id, words: b.kind === 'ask' ? a.say : a.again, look: fresh ? (a === k.truth ? 'memory' : 'sketch') : 'plain', shame: fresh && k.secret && a === k.truth }));
    }
    const hush = heldTongue(this.c.skin.venue, this.c.city, this.c.skin.beside);
    this.thoughts.push(this.tally.counsel ? { dir: 'down', words: 'Say nothing', icon: 'hush', value: 'silence', look: 'plain' } : { dir: 'down', words: hush.say, icon: hush.icon, value: 'counsel', look: 'plain' });
    this.answerable = true; this.cue('think');
    this.go('reply', ((b.kind === 'claim' ? 2700 : 3300) + (this.act === 1 ? 500 : 0)) * Math.max(0.9, this.slack) * (0.94 + this.c.steady * 0.14) + this.extra);
  }

  /** The button a sensible person would press now, and the others that look possible. */
  private wanted(): { best: Dir | 'alt'; others: MinigameAction[] } | null {
    const b = this.beat; if (!b || !this.answerable) return null;
    if (b.kind === 'claim') return { best: b.real ? 'left' : 'alt', others: [b.real ? 'alt' : 'left'] };
    const k = b.topic; const t = this.thoughts.filter((x) => x.dir !== 'down');
    const best = k.said ? t.find((x) => x.value === k.said!.id)! : k.secret ? t.find((x) => x.look === 'sketch')! : t.find((x) => x.look === 'memory')!;
    return { best: best.dir, others: t.filter((x) => x !== best).map((x) => x.dir as Dir) };
  }

  // -------------------------------------------------------------------------------------------------------------------
  // What you do about it

  private answer(t: Thought | null): void {
    this.answerable = false; this.chosen = t; const b = this.beat!; const T = this.tally;
    if (!t || t.value === 'silence') { this.silent(); return; }
    if (t.value === 'counsel') {
      T.counsel++; this.counsel = true; this.shield = this.c.skin.venue === 'police'; T.answered++; T.storyAll += 0.6; T.storyGood += 0.42; T.keptAll += 0.6; T.keptGood += 0.42; this.doubt = clamp(this.doubt + 0.03, 0, 1);
      if (b.kind !== 'claim') { b.topic.passed = true; b.topic.order = this.asked; if (!this.known.includes(b.topic)) this.known.push(b.topic); }
      this.cue('say', 800, 800); if (this.shield) this.cue('enter', 200, 500); this.settle(0, 'write'); return;
    }
    T.answered++; this.cue('say', ...THOUGHT_AT[t.dir]);
    if (b.kind === 'claim') { this.claim(b.real, t.value === 'call'); return; }
    const k = b.topic; const now = k.topic.answers.find((a) => a.id === t.value)!; const lie = now !== k.truth;
    if (b.kind === 'recall' && k.said && k.said !== now) { this.slip(k, now); return; }
    const first = !k.said;
    if (first) { k.said = now; k.lied = lie; if (lie) T.lies++; else T.truths++; if (!this.known.includes(k)) this.known.push(k); } else { T.recalls++; T.recallsRight++; k.recalls++; }
    k.order = this.asked;
    // A lie has to be carried: two climbs, the second quicker on the heels of the first.
    this.plan(this.ms + 330, lie ? 2 : 1, lie ? 1 : 0.62, 1020);
    if (lie) this.cue('lie', 700, 780);
    this.go('speak', lie ? 2500 : 1480);
  }

  private plan(at: number, count: number, strength: number, gap: number): void { for (let i = 0; i < count; i++) { this.pulse.add(at + i * gap, strength + i * 0.12); } this.cue('surge', 700, 780); this.held = []; }
  private held: number[] = [];

  private silent(): void {
    const T = this.tally; T.silences++; const b = this.beat!; T.storyAll += b.kind === 'ask' ? 0.7 : 1.3; T.keptAll += 0.5; T.keptGood += 0.12; this.doubt = clamp(this.doubt + 0.07, 0, 1);
    if (b.kind !== 'claim') { b.topic.order = this.asked; b.topic.recalls++; if (!this.known.includes(b.topic)) { b.topic.passed = true; this.known.push(b.topic); } } else T.bluffs++;
    this.cue('silence'); this.settle(-1, 'glance');
  }

  private claim(real: boolean, called: boolean): void {
    const T = this.tally; T.bluffs++; T.storyAll += 1.1; T.keptAll += 0.7;
    if (!real && called) { T.bluffsRead++; T.storyGood += 1.1; T.keptGood += 0.7; this.doubt = clamp(this.doubt - 0.2, 0, 1); if (T.caught > T.mended) T.mended++; this.reply = this.pickLine(CALLED); this.cue('called', 1010, 640); this.settle(1, 'glance', 1500); return; }
    if (real && !called) { T.bluffsRead++; T.storyGood += 0.95; T.keptGood += 0.4; this.doubt = clamp(this.doubt - 0.04, 0, 1); this.folderOpen = true; this.cue('folder', 1010, 640); this.settle(0, 'write', 1050); return; }
    if (real) { this.folderOpen = true; this.reply = this.pickLine(OPENED); this.doubt = clamp(this.doubt + 0.18, 0, 1); this.cue('folder', 1010, 640); this.cue('penstop'); this.settle(-1, 'glance', 1600); return; }
    // You owned up to something they were only fishing for.
    T.storyGood += 0.25; this.doubt = clamp(this.doubt + 0.1, 0, 1); this.settle(-1, 'write', 1200);
  }

  private slip(k: Known, now: Answer): void {
    const T = this.tally; T.recalls++; k.recalls++; const heavy = this.act === 3 ? 2.2 : 1.5; T.storyAll += heavy; k.order = this.asked;
    this.clash = { was: k.said!, now };
    if (this.shield) { this.shield = false; T.storyGood += heavy * 0.55; this.reply = this.pickLine(SHIELD); this.asker = 2; this.cue('mended', 220, 520); this.go('caught', 1500); return; }
    T.caught++; if (this.act === 3) T.lastCaught = true;
    if (k.lied && k.secret) { T.keptGood = Math.max(0, T.keptGood - 0.7); }
    this.doubt = clamp(this.doubt + 0.24, 0, 1); this.reply = this.pickLine(CAUGHT); this.cue('penstop'); this.cue('caught', 640, 640); this.go('caught', this.act === 3 ? 1700 : 2100);
  }

  private settle(tilt: number, cue: Cue['type'], length = 760): void { this.tilt = tilt; this.cue(cue, 640, 660); this.go('react', length * (this.c.seconds < 45 ? 0.85 : 1)); }

  /** The words are out: how steadily they came decides how much of them is believed. */
  private spoken(): void {
    const b = this.beat!; if (b.kind === 'claim') return; const T = this.tally; const q = this.held.length ? this.held.reduce((a, v) => a + v, 0) / this.held.length : 0;
    const k = b.topic; const lie = k.said !== k.truth; const weight = b.kind === 'ask' ? 0.7 : this.act === 3 ? 2.2 : 1.5;
    T.storyAll += weight; T.storyGood += weight * (lie ? 0.42 + 0.58 * q : 0.9 + 0.1 * q);
    if (lie && q > 0.55) T.liesHeld++;
    if (k.secret && b.kind === 'ask') { T.keptAll += 1; T.keptGood += lie ? 0.45 + 0.55 * q : 0; }
    if (this.act === 3 && b.kind === 'recall') T.lastCaught = false;
    this.doubt = clamp(this.doubt + (lie ? 0.07 - 0.13 * q : -0.05 * q), 0, 1);
    this.settle(q > 0.55 ? 0.3 : -0.3, q > 0.35 || !lie ? 'write' : 'glance');
  }

  // -------------------------------------------------------------------------------------------------------------------

  step(keys: Keys, dt: number): void {
    if (this.over) return;
    this.ms += dt; this.at += dt;
    const speaking = this.pulse.live;
    for (const s of this.pulse.step(this.ms, dt, keys.held('confirm'))) this.surged(s);
    if (keys.pressed('confirm') && !speaking) this.tally.fidgets += 0.5;
    if (this.phase === 'ask' || this.phase === 'greet') {
      // Look away to buy a moment. Twice is thinking; after that it is a tell.
      for (const [k, side] of [['left', -1], ['right', 1]] as const) if (keys.pressed(k)) { this.away = side; this.looks++; this.cue('glance', 800, 300); if (this.looks > 3) { this.tally.fidgets += 0.5; this.doubt = clamp(this.doubt + 0.015, 0, 1); } else this.extra = Math.min(900, this.extra + 450); }
    } else if (this.phase !== 'reply' && this.phase !== 'speak' && (keys.pressed('left') || keys.pressed('right'))) this.away = keys.pressed('left') ? -1 : 1;
    this.away *= Math.exp(-dt / 420); if (Math.abs(this.away) < 0.02) this.away = 0;
    if (keys.pressed('alt') && !(this.phase === 'reply' && this.beat?.kind === 'claim')) { this.tally.fidgets += 1; this.doubt = clamp(this.doubt + 0.02, 0, 1); this.cue('fidget', 800, 300); }

    if (this.ms >= this.durationMs) { this.over = true; this.cue('end'); return; }
    if (this.phase === 'reply') {
      const t = this.thoughts.find((x) => keys.pressed(x.dir));
      if (t && this.at > 60) { this.answer(t); return; }
      if (this.at >= this.length) this.answer(null);
      return;
    }
    if (this.at < this.length || (this.phase === 'speak' && this.pulse.live)) return;
    switch (this.phase) {
      case 'ask': this.open(); break;
      case 'speak': this.spoken(); break;
      case 'stare': break;
      case 'enter': case 'greet': case 'react': case 'caught': case 'coat': this.tilt = 0; this.next(); break;
    }
  }

  private surged(s: Surge): void {
    const q = s.quality; this.held.push(q); this.tally.nerveAll++; this.tally.nerveGood += q;
    if (q > 0.5) this.cue('held', 700, 780); else { this.cue('leak', 700, 780); this.doubt = clamp(this.doubt + 0.025, 0, 1); }
  }

  hit(x: number, y: number): MinigameAction | null {
    if (this.phase === 'reply') {
      for (const t of this.thoughts) if (near(x, y, THOUGHT_AT[t.dir])) return t.dir;
      return x > 850 && x < 1200 && y > 590 && this.beat?.kind === 'claim' ? 'alt' : null;
    }
    if (this.pulse.live) return 'confirm';
    return x < 420 ? 'left' : x > 1180 ? 'right' : null;
  }

  warnings(): BotWarning[] {
    const out = this.pulse.warnings(this.ms);
    const w = this.phase === 'reply' ? this.wanted() : null;
    if (w) out.push({ id: `reply${this.n}`, atMs: this.ms - this.at, action: w.best, alternatives: w.others });
    return out;
  }
  desired(): Partial<Record<MinigameAction, boolean>> { return {}; }
}
