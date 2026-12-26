/**
 * The Press Room — a lectern, a bank of microphones and a crowd with its hands up. You take a line at the start and
 * have to live with it. You choose who asks; then your own mouth runs on, a few words at a time, and the only way to
 * keep a headline out of it is to bite it back before it reaches the microphones.
 */
import type { BotWarning } from '../kit/bot';
import type { MinigameAction } from '../types';
import { THOUGHT_AT, clamp, near, newTally, shuffled, type Cue, type Keys, type Mode, type SceneSetup, type Tally, type Thought } from './core';
import type { InterrogationConfig } from './logic';
import { AGAINST, JUICY, LAST_SHOUT, LINES, PAPER_CLAIMS, SPEECH, pressOpener, pressQuestions, pressVenue, type LineId, type PressVenue } from './words';

/** What sort of reporter this is. The smiling one with something behind their back is the one to watch. */
export type Manner = 'fair' | 'shark' | 'smiler';
export interface Reporter { readonly seat: number; readonly x: number; readonly y: number; readonly s: number; manner: Manner; hand: number; /** How sour they are. */ sour: number }
export type PressPhase = 'walk' | 'line' | 'hands' | 'ask' | 'speech' | 'react' | 'paper' | 'leave' | 'last' | 'final' | 'out';
export interface Mouthful { readonly words: string; readonly hot: boolean; swallowed: boolean; said: boolean }

const SEATS: readonly (readonly [number, number, number])[] = [[210, 400, 1.02], [500, 372, 0.96], [800, 392, 1], [1100, 370, 0.96], [1390, 402, 1.02], [350, 250, 0.72], [650, 238, 0.7], [950, 240, 0.7], [1250, 252, 0.72]];
export const FRONT = 5;
/** Past this much of its journey a word is on your lips, and too late to stop. */
export const LIPS = 0.74;

export class PressSim implements Mode {
  readonly id = 'press';
  readonly tally: Tally = newTally();
  readonly cues: Cue[] = [];
  ms = 0; act: 1 | 2 | 3 = 1; over = false;
  phase: PressPhase = 'walk'; at = 0; length = 700;
  readonly venue: PressVenue;
  readonly crowd: Reporter[];
  /** Seats with a hand up, left to right, and which one your finger is on. */
  up: number[] = []; finger = 1;
  asker = -1;
  question = ''; thoughts: Thought[] = []; answerable = false; chosen: Thought | null = null;
  line: LineId | null = null;
  speech: Mouthful[] = []; word = 0; wordAt = 0; wordMs = 800;
  /** Words you let out that somebody wrote down. */
  readonly headlines: string[] = [];
  /** The last thing out of your mouth, for the balloon. */
  spoken = ''; gulp = 0; paper: { real: boolean } | null = null; tilt = 0; doubt: number;
  readonly durationMs: number;
  private readonly rng: SceneSetup['rng']; private readonly c: InterrogationConfig;
  private readonly questions: string[]; private juicy: string[]; private n = 0; private rounds = 0; private readonly doorAt: number; private movedAt = 0; private paperBag: boolean[] = []; private speeches: Record<LineId, number>; private finals = 0; private stumbles = 0;

  constructor(setup: SceneSetup) {
    this.c = setup.config; this.rng = setup.rng; const rng = this.rng; this.durationMs = this.c.seconds * 1000; this.doubt = this.c.doubt;
    this.venue = pressVenue(this.c.skin.venue); this.doorAt = this.durationMs - clamp(this.durationMs * 0.26, 8200, 18000);
    this.crowd = SEATS.map(([x, y, s], seat) => ({ seat, x, y, s, manner: 'fair', hand: 0, sour: 0 }));
    this.questions = shuffled(pressQuestions(this.venue), rng); this.juicy = shuffled(JUICY, rng);
    this.speeches = { never: rng.int(0, 3), sorry: rng.int(0, 3), private: rng.int(0, 3) };
  }
  private cue(type: Cue['type'], x = 800, y = 420, n?: number): void { this.cues.push({ type, x, y, n }); }
  private go(phase: PressPhase, length: number): void { this.phase = phase; this.at = 0; this.length = length; }
  private get slack(): number { return clamp(this.c.seconds / 75, 0.76, 1.1) / this.c.pace; }

  private askLine(text: string, final: boolean): void {
    const dirs = shuffled(['left', 'up', 'right'] as const, this.rng); this.question = text; this.tally.asked++; this.n++; this.chosen = null;
    this.thoughts = LINES.map((l, i) => ({ dir: dirs[i]!, words: final ? l.again : l.say[this.venue], icon: l.icon, value: l.id, look: 'plain' }));
    this.answerable = true; this.cue('ask', 800, 300); this.cue('think'); this.go(final ? 'last' : 'line', (final ? 3000 : 3600) * this.slack);
  }

  private hands(): void {
    this.rounds++; this.asker = -1; this.question = ''; this.spoken = '';
    const seats = shuffled([0, 1, 2, 3, 4], this.rng).slice(0, 3).sort((a, b) => a - b);
    const kinds: Manner[] = shuffled(this.act === 1 && this.rounds < 2 ? ['fair', 'shark', 'shark'] : ['fair', 'smiler', 'shark'], this.rng);
    seats.forEach((s, i) => { this.crowd[s]!.manner = kinds[i]!; });
    // Your finger starts somewhere wrong, so somebody always has to be chosen.
    this.up = seats; const good = kinds.indexOf('fair'); this.finger = good === 1 ? this.rng.pick([0, 2]) : 1; this.movedAt = this.ms;
    this.cue('point'); this.go('hands', 2900 * this.slack);
  }

  private picked(seat: number, chosen: boolean): void {
    const r = this.crowd[seat]!; this.asker = seat; this.tally.nerveAll++; if (chosen && r.manner === 'fair') this.tally.nerveGood++;
    this.up = []; this.question = this.questions[this.rounds % this.questions.length]!; this.tally.asked++; this.cue('pick', r.x, r.y); this.cue('ask', r.x, r.y);
    this.go('ask', (780 + this.question.length * 5) * this.slack);
  }

  /** What you mean to say with what your mouth would like to add. The wrong reporter gets more out of you, faster. */
  private open(extra = 0): void {
    const line = this.line ?? 'private'; const base = SPEECH[line][this.speeches[line]++ % SPEECH[line].length]!; const m = this.asker >= 0 ? this.crowd[this.asker]!.manner : 'shark';
    const hot = (m === 'fair' ? 1 : 2) + extra; const words: Mouthful[] = base.map((w) => ({ words: w, hot: false, swallowed: false, said: false }));
    for (let i = 0; i < hot; i++) {
      if (!this.juicy.length) this.juicy = shuffled(JUICY, this.rng);
      // Half of what ruins you is ruinous only because of the line you took.
      const w = (this.n + i) % 2 ? this.juicy.pop()! : this.rng.pick(AGAINST[line]); const at = 1 + Math.floor(((i + 0.25 + this.rng.next() * 0.5) * (words.length - 1)) / hot);
      words.splice(Math.min(words.length, Math.max(1, at)), 0, { words: w, hot: true, swallowed: false, said: false });
    }
    this.n++; this.speech = words; this.word = 0; this.wordAt = 0; this.spoken = ''; this.stumbles = 0;
    this.wordMs = clamp((m === 'fair' ? 820 : 720) * (0.9 + this.slack * 0.12) * (0.95 + this.c.steady * 0.12), 600, 980); this.cue('say', 800, 700); this.go('speech', this.wordMs * words.length + 40);
  }

  private mouthfulDone(w: Mouthful): void {
    if (w.swallowed) return; w.said = true; this.spoken = w.words; this.tally.keptAll += w.hot ? 1 : 0;
    if (w.hot) { this.headlines.push(w.words); this.tally.headlines++; this.doubt = clamp(this.doubt + 0.16, 0, 1); this.crowd.forEach((r) => { r.sour = Math.min(1, r.sour + 0.3); }); this.cue('headline', 800, 420); if (this.line && AGAINST[this.line].includes(w.words)) { this.tally.caught++; this.tally.lies = Math.max(1, this.tally.lies); } } else this.cue('word', 800, 640);
  }

  private speechDone(): void {
    const T = this.tally; const plain = this.speech.filter((w) => !w.hot); const said = plain.filter((w) => w.said).length / plain.length; const out = this.speech.filter((w) => w.hot && w.said).length; const final = this.phase === 'final'; const weight = final ? 2 : 1.4;
    const whole = clamp((said - 0.35) / 0.5, 0, 1);
    T.storyAll += weight; T.storyGood += weight * whole * (out === 0 ? 1 : 0.28); T.answered += whole > 0.4 ? 1 : 0; T.nerveAll += 0.8; T.nerveGood += 0.8 * whole * (out ? 0.4 : 1);
    if (whole > 0.4 && !out) { T.recalls++; T.recallsRight++; if (T.caught > T.mended) T.mended++; this.doubt = clamp(this.doubt - 0.1, 0, 1); this.tilt = 0.6; this.cue('clean'); } else { this.tilt = -0.5; this.cue(out ? 'penstop' : 'silence'); }
    if (final) this.go('out', 500); else this.go('react', 720 * this.slack);
  }

  private next(): void {
    this.tilt = 0; this.speech = []; this.paper = null; this.thoughts = []; this.chosen = null; const left = this.durationMs - this.ms;
    if (this.act < 3 && this.ms >= this.doorAt - 900) { this.act = 3; this.cue('act'); this.cue('coat'); this.question = ''; this.asker = -1; this.up = []; this.go('leave', 1150); return; }
    if (this.act === 3) { if (left > 7200 && this.finals < 3) { this.finals++; this.askLine(LAST_SHOUT[this.finals % LAST_SHOUT.length]!, true); } else if (left > 4700) { /* Still talking, all the way to the car. */ this.question = ''; this.asker = -1; this.open(0); this.phase = 'final'; } else { this.question = ''; this.go('out', Math.max(1, left)); } return; }
    if (this.act === 1 && this.ms >= this.durationMs * 0.28) { this.act = 2; this.cue('act'); }
    if (this.act === 2 && this.rounds % 2 === 1 && this.lastPaper !== this.rounds) {
      this.lastPaper = this.rounds; if (!this.paperBag.length) this.paperBag = shuffled([true, false], this.rng);
      const real = this.paperBag.pop()!; this.paper = { real }; this.asker = this.rng.int(0, FRONT - 1); this.question = PAPER_CLAIMS[this.tally.bluffs % PAPER_CLAIMS.length]!; this.tally.asked++; this.tally.bluffs++; this.n++; this.answerable = false;
      this.thoughts = [{ dir: 'left', words: 'You have me there', icon: 'nod', value: 'own', look: 'plain' }, { dir: 'alt', words: 'Read it out, then', icon: 'letter', value: 'call', look: 'plain' }];
      this.cue('ask', this.crowd[this.asker]!.x, 300); this.go('paper', 3500 * this.slack); return;
    }
    this.hands();
  }
  private lastPaper = 0;

  private paperAnswer(value: string | null): void {
    const T = this.tally; const real = this.paper!.real; T.storyAll += 1.1; T.keptAll += 0.7; this.answerable = false; this.chosen = this.thoughts.find((t) => t.value === value) ?? null; const x = this.crowd[this.asker]!.x;
    if (value) T.answered++; else { T.silences++; this.doubt = clamp(this.doubt + 0.06, 0, 1); this.tilt = -0.5; this.cue('silence'); this.go('react', 700); return; }
    const right = real === (value === 'own');
    if (right) { T.bluffsRead++; T.storyGood += real ? 0.95 : 1.1; T.keptGood += real ? 0.4 : 0.7; this.tilt = real ? 0.2 : 1; if (!real) this.doubt = clamp(this.doubt - 0.18, 0, 1); this.spoken = real ? 'Yes. That’s mine.' : ''; this.cue(real ? 'write' : 'called', x, 420); this.go('react', real ? 900 : 1500); }
    else { this.tilt = -1; this.doubt = clamp(this.doubt + 0.18, 0, 1); if (real) { this.headlines.push('it’s your signature'); T.headlines++; } else T.storyGood += 0.2; this.cue(real ? 'headline' : 'penstop', x, 420); this.go('react', 1300); }
  }

  step(keys: Keys, dt: number): void {
    if (this.over) return; this.ms += dt; this.at += dt; this.gulp = Math.max(0, this.gulp - dt / 420);
    for (const r of this.crowd) { r.hand += ((this.up.includes(r.seat) ? 1 : 0) - r.hand) * Math.min(1, dt / 110); r.sour = Math.max(0, r.sour - dt / 14000); }
    if (this.ms >= this.durationMs) { this.over = true; this.cue('end'); return; }
    if (this.phase === 'line' || this.phase === 'last') {
      const t = this.thoughts.find((x) => keys.pressed(x.dir)); const T = this.tally; const final = this.phase === 'last';
      if (t && this.at > 60) {
        this.answerable = false; this.chosen = t; T.answered++; this.cue('say', ...THOUGHT_AT[t.dir]);
        if (!final || !this.line) { this.line = t.value as LineId; T.truths++; T.storyAll += 0.5; T.storyGood += 0.5; if (final) { this.asker = -1; this.thoughts = []; this.question = ''; this.open(0); this.phase = 'final'; } else this.go('react', 850); return; }
        T.recalls++; T.storyAll += 1.8;
        if (t.value === this.line) { T.recallsRight++; T.storyGood += 1.8; T.lastCaught = false; if (T.caught > T.mended) T.mended++; this.asker = -1; this.thoughts = []; this.question = ''; this.open(1); this.phase = 'final'; }
        else { T.caught++; T.lastCaught = true; T.lies = Math.max(1, T.lies); this.doubt = clamp(this.doubt + 0.25, 0, 1); this.headlines.push(t.words.toLowerCase()); T.headlines++; this.cue('caught', 800, 420); this.tilt = -1; this.go('react', 1300); }
      } else if (this.at >= this.length) { T.silences++; T.storyAll += 1; this.answerable = false; this.cue('silence'); this.go('react', 800); }
      return;
    }
    if (this.phase === 'hands') {
      const move = keys.pressed('left') ? -1 : keys.pressed('right') ? 1 : 0;
      if (move) { this.finger = clamp(this.finger + move, 0, this.up.length - 1); this.movedAt = this.ms; this.cue('point', this.crowd[this.up[this.finger]!]!.x, 300); }
      if (this.at > 220 && keys.pressed('confirm')) this.picked(this.up[this.finger]!, true);
      // Dither, and the rudest one simply starts.
      else if (this.at >= this.length) this.picked(this.up.find((s) => this.crowd[s]!.manner === 'shark') ?? this.up[0]!, false);
      return;
    }
    if (this.phase === 'speech' || this.phase === 'final') {
      this.wordAt += dt; const w = this.speech[this.word]!;
      if (keys.pressed('confirm') && this.wordAt > 40 && this.wordAt < this.wordMs * LIPS && !w.swallowed) {
        w.swallowed = true; this.gulp = 1; this.tally.keptAll += w.hot ? 1 : 0; this.tally.keptGood += w.hot ? 1 : 0; if (!w.hot) this.stumbles++; this.cue(w.hot ? 'swallow' : 'stumble', 800, 720);
      }
      if (this.wordAt >= this.wordMs) { this.mouthfulDone(w); this.word++; this.wordAt = 0; if (this.word >= this.speech.length) { this.word = this.speech.length - 1; this.speechDone(); } }
      return;
    }
    if (this.phase === 'paper') {
      this.answerable = this.at > 520; if (!this.answerable) return;
      if (keys.pressed('alt')) this.paperAnswer('call'); else if (keys.pressed('left')) this.paperAnswer('own'); else if (this.at >= this.length) this.paperAnswer(null); return;
    }
    if (keys.pressed('confirm') || keys.pressed('alt')) this.tally.fidgets += 0.5;
    if (this.at < this.length) return;
    if (this.phase === 'walk') this.askLine(pressOpener(this.venue), false); else if (this.phase === 'ask') this.open(); else this.next();
  }

  hit(x: number, y: number): MinigameAction | null {
    if (this.phase === 'line' || this.phase === 'last' || this.phase === 'paper') { for (const t of this.thoughts) if (near(x, y, THOUGHT_AT[t.dir])) return t.dir; return null; }
    if (this.phase === 'hands') { let best = 0; this.up.forEach((s, i) => { if (Math.abs(this.crowd[s]!.x - x) < Math.abs(this.crowd[this.up[best]!]!.x - x)) best = i; }); return best < this.finger ? 'left' : best > this.finger ? 'right' : 'confirm'; }
    return 'confirm';
  }
  warnings(): BotWarning[] {
    if (this.phase === 'line') return [{ id: `line${this.n}`, atMs: this.ms - this.at, action: this.thoughts[0]!.dir as MinigameAction, alternatives: [this.thoughts[1]!.dir as MinigameAction] }];
    if (this.phase === 'last') { const good = this.thoughts.find((t) => t.value === this.line) ?? this.thoughts[0]!; return [{ id: `line${this.n}`, atMs: this.ms - this.at, action: good.dir as MinigameAction, alternatives: this.thoughts.filter((t) => t !== good).map((t) => t.dir as MinigameAction) }]; }
    if (this.phase === 'hands') { const want = this.up.findIndex((s) => this.crowd[s]!.manner === 'fair'); const d = want - this.finger; return [{ id: `hand${this.rounds}-${this.finger}`, atMs: Math.max(this.movedAt, this.ms - this.at + 60), action: d < 0 ? 'left' : d > 0 ? 'right' : 'confirm', alternatives: [d === 0 ? 'left' : 'confirm'] }]; }
    if ((this.phase === 'speech' || this.phase === 'final') && this.speech[this.word]?.hot && !this.speech[this.word]!.swallowed) return [{ id: `word${this.n}-${this.word}`, atMs: this.ms - this.wordAt, action: 'confirm' }];
    if (this.phase === 'paper' && this.answerable) return [{ id: `paper${this.n}`, atMs: this.ms - this.at + 520, action: this.paper!.real ? 'left' : 'alt', alternatives: [this.paper!.real ? 'alt' : 'left'] }];
    return [];
  }
  desired(): Partial<Record<MinigameAction, boolean>> { return {}; }
}
