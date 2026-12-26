/**
 * The Doorstep — your front door is behind you, the car is in front, and between them are eight people with cameras.
 * Keep walking, give each lens the right side of your face before it goes off, stop for whoever falls over in front
 * of you, and swallow what you would dearly like to say. The worst picture of you is tomorrow's front page.
 */
import type { BotWarning } from '../kit/bot';
import type { MinigameAction } from '../types';
import type { Feeling } from './face';
import { Pulse, THOUGHT_AT, clamp, near, newTally, shuffled, type Cue, type Keys, type Mode, type SceneSetup, type Tally, type Thought } from './core';
import type { InterrogationConfig } from './logic';
import { NAMES, NIGHT, RETORTS, shouts, type Answer } from './words';

export type Side = 'left' | 'right' | 'down';
export interface Lens { readonly side: Side; readonly id: number; readonly from: number; readonly at: number; gone: boolean; good: boolean }
export type StepPhase = 'door' | 'reply' | 'walk' | 'car' | 'last' | 'in';
export interface Picture { readonly side: Side; readonly feeling: Feeling; readonly good: boolean }

export class StepSim implements Mode {
  readonly id = 'doorstep';
  readonly tally: Tally = newTally();
  readonly cues: Cue[] = [];
  readonly pulse: Pulse;
  ms = 0; act: 1 | 2 | 3 = 1; over = false;
  phase: StepPhase = 'door'; at = 0; length = 900;
  /** 0 at your door, 1 at the car. */
  far = 0; stride = 0; walking = false;
  lens: Lens | null = null; readonly pictures: Picture[] = [];
  /** The way you are facing for the cameras, and when you turned. */
  pose: Side | null = null; poseAt = -9999; private twitches = 0;
  /** Somebody down in the road ahead: from, until, and whether you walked into them. */
  block: { from: number; until: number; kind: 'cameraman' | 'dog'; hit: boolean } | null = null; private shove = 0; stumble = 0;
  /** Somebody who is pleased to see you. */
  friend: { from: number; until: number; waved: boolean; who: number } | null = null;
  question = ''; retort = ''; heckler = 0; thoughts: Thought[] = []; answerable = false; chosen: Thought | null = null; said: Answer | null = null; readonly truth: Answer = NIGHT.answers[2];
  flash = 0; flashSide: Side = 'left'; doubt: number; tilt = 0; clash = false; reply = '';
  readonly durationMs: number;
  private readonly rng: SceneSetup['rng']; private readonly c: InterrogationConfig; private nextAt = 0; private n = 0; private bag: ('lens' | 'heckle' | 'block' | 'friend')[] = []; private readonly carAt: number; private readonly shoutsLeft: string[]; private retorts: string[]; private lastSide: Side = 'down'; private carBeat = 0; private met = 0;

  constructor(setup: SceneSetup) {
    this.c = setup.config; this.rng = setup.rng; this.durationMs = this.c.seconds * 1000; this.pulse = new Pulse(this.c.steady); this.doubt = this.c.doubt;
    this.carAt = this.durationMs - clamp(this.durationMs * 0.27, 8600, 15000); this.shoutsLeft = shuffled(shouts(NAMES[this.c.city]), this.rng); this.retorts = shuffled(RETORTS[this.c.city], this.rng);
  }
  private cue(type: Cue['type'], x = 800, y = 420, n?: number): void { this.cues.push({ type, x, y, n }); }
  private go(phase: StepPhase, length: number): void { this.phase = phase; this.at = 0; this.length = length; }
  private get warn(): number { return clamp(1180 - this.c.difficulty * 260 + this.c.steady * 120, 760, 1260) / (0.9 + this.c.pace * 0.1); }

  private askNight(again: boolean): void {
    const dirs = shuffled(['left', 'up', 'right'] as const, this.rng); this.n++; this.tally.asked++; this.answerable = true; this.chosen = null; const list = again ? NIGHT.recall : NIGHT.ask; this.question = list[this.rng.int(0, list.length - 1)]!; this.heckler = 1;
    const fresh = !again || !this.said;
    this.thoughts = NIGHT.answers.map((a, i) => ({ dir: dirs[i]!, icon: a.icon, value: a.id, words: again ? a.again : a.say, look: fresh ? (a === this.truth ? 'memory' : 'sketch') : 'plain', shame: fresh && a === this.truth }));
    this.cue('ask', 420, 300); this.cue('think'); this.go(again ? 'last' : 'reply', clamp(3700 * clamp(this.c.seconds / 60, 0.8, 1.15) / this.c.pace, 2600, 4600));
  }

  private raise(warn = this.warn): void { const sides = (['left', 'right', 'down'] as const).filter((s) => s !== this.lastSide); const side = this.rng.pick(sides); this.lastSide = side; this.n++; this.lens = { side, id: this.n, from: this.ms, at: this.ms + warn, gone: false, good: false }; this.twitches = 0; this.cue('glance', side === 'left' ? 220 : side === 'right' ? 1380 : 1000, 400); }
  private heckle(): void { this.question = this.shoutsLeft[this.n++ % this.shoutsLeft.length]!; this.heckler = this.rng.int(0, 3); this.retort = this.retorts[this.n % this.retorts.length]!; this.pulse.add(this.ms + 620, 1); this.tally.asked++; this.cue('ask', 300, 300); this.cue('surge', 800, 520); this.heckleAt = this.ms; }
  heckleAt = -9999;

  /** One thing after another, never two that want the same thumb. */
  private incident(): void {
    if (!this.bag.length) this.bag = shuffled(['lens', 'heckle', 'lens', 'block', 'friend'] as const, this.rng);
    const what = this.act === 1 ? 'lens' : this.bag.pop()!; let gap = 2050;
    if (what === 'lens') { this.raise(); gap = this.warn + 620; }
    else if (what === 'heckle') { this.heckle(); gap = 2150; }
    else if (what === 'block') { this.block = { from: this.ms + 420, until: this.ms + 1700, kind: this.met++ % 2 ? 'dog' : 'cameraman', hit: false }; this.shove = 0; this.n++; this.cue('bump', 800, 760, 0); gap = 2150; }
    else { this.friend = { from: this.ms, until: this.ms + 1500, waved: false, who: this.met++ % 2 }; this.n++; gap = 1900; }
    this.nextAt = this.ms + gap * clamp(this.c.seconds / 60, 0.86, 1.15);
  }

  private flashGoes(l: Lens): void {
    l.gone = true; this.flash = 1; this.flashSide = l.side; const facing = this.pose === l.side && this.ms - this.poseAt < 1500; l.good = facing && this.twitches <= 2 && this.stumble <= 0;
    const T = this.tally; T.pictures++; T.keptAll += 0.8; if (l.good) { T.goodPictures++; T.keptGood += 0.8; } T.storyAll += 0.35; if (l.good) T.storyGood += 0.35;
    const feeling: Feeling = l.good ? 'warm' : this.retort && this.pulse.level > 0.35 ? 'snarl' : (['derp', 'wince', 'startled'] as const)[this.n % 3]!; this.pictures.push({ side: l.side, feeling, good: l.good }); if (!l.good) this.doubt = clamp(this.doubt + 0.09, 0, 1); else this.doubt = clamp(this.doubt - 0.04, 0, 1);
    this.cue('flash', l.side === 'left' ? 200 : l.side === 'right' ? 1400 : 1040, 420, l.good ? 1 : 0); this.cue(l.good ? 'pose' : 'ruined', 800, 300);
  }

  private answered(t: Thought): void {
    const T = this.tally; const now = NIGHT.answers.find((a) => a.id === t.value)!; const again = this.phase === 'last'; this.answerable = false; this.chosen = t; T.answered++; this.cue('say', ...THOUGHT_AT[t.dir]);
    const lie = now !== this.truth;
    if (again && this.said) {
      T.recalls++; T.storyAll += 2.2;
      if (now === this.said) { T.recallsRight++; T.storyGood += 2.2; T.lastCaught = false; if (T.caught > T.mended) T.mended++; this.tilt = 0.7; this.cue('clean'); }
      else { T.caught++; T.lastCaught = true; T.lies = Math.max(1, T.lies); this.clash = true; this.tilt = -1; this.doubt = clamp(this.doubt + 0.3, 0, 1); this.pictures.push({ side: 'left', feeling: 'wince', good: false }); this.cue('caught', 800, 300); }
    } else { this.said = now; if (lie) T.lies++; else T.truths++; T.storyAll += 0.8; T.storyGood += 0.8; T.keptAll += 0.6; if (lie) T.keptGood += 0.6; }
  }

  step(keys: Keys, dt: number): void {
    if (this.over) return; this.ms += dt; this.at += dt; this.flash = Math.max(0, this.flash - dt / 260); this.stumble = Math.max(0, this.stumble - dt); this.tilt *= Math.exp(-dt / 900);
    const T = this.tally; const busy = this.pulse.live;
    for (const s of this.pulse.step(this.ms, dt, keys.held('confirm'))) {
      const q = s.quality; T.nerveAll++; T.nerveGood += q; T.storyAll += 1; T.storyGood += q;
      if (q > 0.45) { T.answered++; this.cue('held', 800, 360); } else { T.headlines++; this.reply = this.retort; this.replyAt = this.ms; this.doubt = clamp(this.doubt + 0.12, 0, 1); this.pictures.push({ side: 'left', feeling: 'snarl', good: false }); this.cue('leak', 800, 330); }
      this.retort = ''; this.question = '';
    }
    if (keys.pressed('confirm') && !busy) T.fidgets += 0.5;
    if (this.ms >= this.durationMs) { T.nerveAll += 1.6; T.nerveGood += 1.6 * this.far; this.over = true; this.cue('end'); return; }
    if (this.phase === 'reply' || this.phase === 'last') {
      const t = this.thoughts.find((x) => keys.pressed(x.dir));
      if (this.answerable) { if (t && this.at > 60) { this.answered(t); this.length = this.at + 900; } else if (this.at >= this.length) { this.answerable = false; T.silences++; T.storyAll += 1.4; this.cue('silence'); this.length = this.at + 400; } return; }
      if (this.at < this.length) return;
      this.thoughts = []; this.question = ''; this.chosen = null;
      if (this.phase === 'reply') { this.go('walk', 0); this.nextAt = this.ms + 250; this.cue('step'); } else { this.go('in', 0); this.nextAt = this.ms + 200; }
      return;
    }
    for (const s of ['left', 'right', 'down'] as const) if (keys.pressed(s)) { this.pose = s; this.poseAt = this.ms; this.twitches++; if (!this.lens || this.lens.gone) T.fidgets += 0.34; this.cue('pose', 800, 300, 0); }
    if (this.ms - this.poseAt > 1500) this.pose = null;
    if (keys.pressed('alt')) { const f = this.friend; if (f && !f.waved && this.ms < f.until) { f.waved = true; T.storyGood += 0.6; T.nerveAll += 0.3; T.nerveGood += 0.3; this.cue('wave', 1250, 330); this.pictures.push({ side: 'right', feeling: 'grin', good: true }); } else { T.fidgets += 0.7; this.cue('fidget'); } }
    if (this.lens && !this.lens.gone && this.ms >= this.lens.at) this.flashGoes(this.lens);
    if (this.lens?.gone && this.ms > this.lens.at + 420) this.lens = null;
    if (this.friend && this.ms >= this.friend.until) { T.storyAll += 0.6; this.friend = null; }
    this.walk(keys, dt);

    if (this.phase === 'door') { if (this.at >= this.length) this.askNight(false); return; }
    if (this.act === 1 && this.ms >= this.durationMs * 0.28) { this.act = 2; this.cue('act'); }
    if (this.phase === 'walk') {
      if (this.ms >= this.carAt && !this.pulse.live && (!this.lens || this.lens.gone) && !this.block && !this.friend) { this.act = 3; this.cue('act'); this.cue('door', 800, 600); this.go('car', 0); this.nextAt = this.ms + 260; this.carBeat = 0; return; }
      if (this.ms >= this.nextAt && this.ms < this.carAt - 900) this.incident();
      return;
    }
    // The car door: three lenses in a row, the last question, then your own temper.
    if (this.phase === 'car' && this.ms >= this.nextAt && (!this.lens || this.lens.gone)) { if (this.carBeat++ < 2) { this.raise(this.warn * 0.86); this.nextAt = this.lens!.at + 200; } else this.askNight(true); return; }
    if (this.phase === 'in' && this.ms >= this.nextAt && this.durationMs - this.ms > 2300) { if (this.carBeat++ % 2) { this.heckle(); this.nextAt = this.ms + 2100; } else { this.raise(this.warn * 0.86); this.nextAt = this.lens!.at + 400; } }
  }
  replyAt = -9999;

  private walk(keys: Keys, dt: number): void {
    const free = this.phase === 'walk' && this.stumble <= 0; this.walking = free && keys.held('up'); const b = this.block;
    if (b) {
      if (this.walking && this.ms > b.from + 380 && !b.hit) { this.shove += dt; if (this.shove > 160) { b.hit = true; this.stumble = 1100; this.tally.nerveAll += 1; this.doubt = clamp(this.doubt + 0.08, 0, 1); this.pictures.push({ side: 'down', feeling: 'startled', good: false }); this.cue('bump', 800, 700, 1); } }
      if (this.ms >= b.until) { if (!b.hit) { this.tally.nerveAll += 1; this.tally.nerveGood += this.far > 0.02 ? 1 : 0; } this.block = null; }
      if (this.ms > b.from + 200) this.walking = this.walking && b.hit;
    }
    if (!this.walking) return;
    const before = Math.floor(this.stride / Math.PI); this.stride += (dt / 1000) * 7.2;
    this.far = Math.min(1, this.far + (dt / (this.carAt - this.durationMs * 0.17)) * 1.42); if (Math.floor(this.stride / Math.PI) !== before) this.cue('step');
  }

  hit(x: number, y: number): MinigameAction | null {
    if (this.answerable) { for (const t of this.thoughts) if (near(x, y, THOUGHT_AT[t.dir])) return t.dir; return null; }
    if (this.pulse.live) return 'confirm';
    if (this.friend && !this.friend.waved && x > 1050 && y < 480) return 'alt';
    if (this.lens && !this.lens.gone) return x < 560 ? 'left' : x > 1040 && y < 620 ? 'right' : y > 620 ? 'down' : 'up';
    return 'up';
  }
  warnings(): BotWarning[] {
    const out = this.pulse.warnings(this.ms);
    if (this.answerable) { const best = this.said ? this.thoughts.find((t) => t.value === this.said!.id)! : this.thoughts.find((t) => t.look === 'sketch')!; out.push({ id: `night${this.n}`, atMs: this.ms - this.at, action: best.dir as MinigameAction, alternatives: this.thoughts.filter((t) => t !== best).map((t) => t.dir as MinigameAction) }); }
    if (this.lens && !this.lens.gone) { const l = this.lens; out.push({ id: `lens${l.id}`, atMs: l.from, action: l.side, alternatives: (['left', 'right', 'down'] as const).filter((s) => s !== l.side) }); }
    if (this.friend && !this.friend.waved) out.push({ id: `friend${this.n}`, atMs: this.friend.from, action: 'alt' });
    return out;
  }
  desired(): Partial<Record<MinigameAction, boolean>> { return { up: this.phase === 'walk' && !(this.block && this.ms > this.block.from) }; }
}
