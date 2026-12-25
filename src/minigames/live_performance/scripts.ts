/**
 * The running orders. Each kind of performance is written fresh from the seed for the length it was given: what happens,
 * when it can first be seen coming, and which button answers it. Three acts: a cold room, something going wrong, and an
 * ending with a held silence in it.
 */
import type { RandomStream } from '../../engine/rng';
import type { MinigameAction } from '../types';
import { BLOCKS, LANES, type Cue, type Dir, type Score, type Spell, type Tuning } from './core';
import type { ModeId } from './skins';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** How the feelings lie on the stick: joy up, fear left, anger right, grief down. */
export const FEELINGS: readonly Dir[] = ['up', 'left', 'right', 'down'];
interface Extra { slot?: number; block?: number; pitch?: number; weight?: number; final?: boolean; lead?: number; alts?: readonly MinigameAction[] }

class Writer {
  readonly cues: Cue[] = []; readonly spells: Spell[] = [];
  readonly end: number; readonly d: number; private id = 0;
  constructor(readonly rng: RandomStream, readonly T: Tuning) { this.end = T.seconds * 1000; this.d = T.difficulty; }
  int(a: number, b: number): number { return this.rng.int(a, b); }
  span(a: number, b: number): number { return Math.round(lerp(a, b, this.rng.next())); }
  /** Never the same thing twice running. */
  other(n: number, last: number): number { const k = this.int(0, n - 2); return last < 0 ? this.int(0, n - 1) : k >= last ? k + 1 : k; }
  private add(kind: string, want: MinigameAction, times: Pick<Cue, 'show' | 'tell' | 'at' | 'from' | 'crisp' | 'clean' | 'to'>, x: Extra): Cue {
    const spare: readonly MinigameAction[] = want === 'confirm' || want === 'alt' ? [want === 'confirm' ? 'alt' : 'confirm', 'left', 'right'] : LANES;
    const c: Cue = { id: this.id++, kind, want, block: x.block ?? -1, slot: x.slot ?? 0, pitch: x.pitch ?? 0, weight: x.weight ?? 1, final: x.final ?? false, alts: (x.alts ?? spare).filter((a) => a !== want), state: 'wait', done: -1, ...times };
    this.cues.push(c); return c;
  }
  /** Something you can see arriving: be there when it lands. */
  beat(kind: string, at: number, want: MinigameAction, x: Extra = {}): Cue {
    const half = lerp(110, 60, this.d) * this.T.forgive;
    return this.add(kind, want, { show: at - (x.lead ?? 1500), tell: at - 240, at, from: at - half - 75, crisp: at - half, clean: at + half, to: at + half + 75 }, x);
  }
  /** Something that winds up and then opens: answer it before it shuts. */
  chance(kind: string, tell: number, want: MinigameAction, x: Extra = {}): Cue {
    const f = this.T.forgive;
    return this.add(kind, want, { show: tell - (x.lead ?? lerp(760, 460, this.d)), tell, at: tell + 220, from: tell + 115, crisp: tell + 115, clean: tell + lerp(410, 300, this.d) * f, to: tell + lerp(800, 580, this.d) * f }, x);
  }
  spell(kind: string, from: number, to: number, slot = 0, rule?: Spell['rule']): void { this.spells.push({ kind, from, to, slot, ...(rule ? { rule } : {}) }); }
  /** The room holds its breath, and then the moment itself. */
  silence(kind: string, from: number, hold: number, want: MinigameAction, x: Extra = {}): number {
    const at = from + hold; this.spell('hold', from, at - 310, 0, 'hush'); this.beat(kind, at, want, { lead: hold, ...x }); return at;
  }
  done(beatMs: number, twist: number, twistKind: string, lostLane = -1): Score {
    this.spells.push({ kind: 'intro', from: 0, to: 1300, slot: 0, rule: 'free' });
    this.cues.sort((a, b) => a.tell - b.tell || a.id - b.id); this.spells.sort((a, b) => a.from - b.from);
    return { cues: this.cues, spells: this.spells, beatMs, twist, twistKind, lostLane };
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The gig: a real tune, a room to wake, a solo that is yours, a stop, and everybody singing.

/** Sixteen steps of a tune, as places in the scale. A phrase says something, says it again, wanders off, comes home. */
function tune(w: Writer): number[] {
  const motif = Array.from({ length: 4 }, () => w.int(0, 9)); motif[1] = Math.max(0, Math.min(9, motif[0]! + (w.int(0, 1) ? 2 : -2))); motif[3] = Math.max(0, Math.min(9, motif[2]! + (w.int(0, 1) ? 1 : -3)));
  const away = motif.map((n) => (n + 3 + w.int(0, 2)) % 10); return [...motif, ...motif.map((n, i) => (i === 3 ? (n + 2) % 10 : n)), ...away, motif[0]!, motif[1]!, 4, 0];
}
const laneOf = (deg: number): number => (deg <= 1 ? 0 : deg <= 4 ? 1 : deg <= 7 ? 2 : 3);

function gig(w: Writer, bpm: number, dark: boolean): Score {
  const B = 60000 / bpm; const N = Math.floor((w.end - 900) / B); const song = tune(w); let step = 0; let last = -1; const lost = dark ? -1 : w.int(0, 3); let broken = false; let twist = 0;
  const lane = (deg: number): number => { let l = laneOf(deg); if (broken && l === lost) l = l === 3 ? 2 : l + 1; if (l === last) { const turn = (l + 1 + (step % 2)) % 4; l = broken && turn === lost ? (turn + 1) % 4 : turn; } if (l === last) l = (l + 2) % 4; if (broken && l === lost) l = (l + 1) % 4; last = l; return l; };
  const note = (b: number, x: Extra = {}): void => { const deg = song[step++ % song.length]!; const l = lane(deg); w.beat('note', b * B, LANES[l]!, { slot: l, pitch: deg, lead: Math.max(1500, B * 3.4), ...x }); };
  const phrase = (b: number, len: number, x: Extra = {}): void => {
    for (let i = 0; i < len; i++) {
      if (i % 8 === 7 && len > 8) continue;
      if (dark && broken && i % 4 === 0 && !x.final) { w.beat('stomp', (b + i) * B, 'confirm', { slot: 4, lead: Math.max(1500, B * 3.4) }); continue; }
      note(b + i, x); if (i % 2 === 1 && i % 8 !== 7 && w.rng.next() < w.d * 0.62) note(b + i + 0.5, x);
    }
  };
  /** Point at the cold ones; they clap you something; clap it back. */
  const call = (b: number): number => {
    const tell = b * B; w.spell('call', tell - 500, tell + B * 8, 0); w.chance('point', tell, 'left', { alts: BLOCKS, weight: 1.4 });
    const shape = [[0, 1, 1.5], [0, 0.5, 1], [0, 1, 2], [0, 0.5, 1.5]][w.int(0, 3)]!; const theirs = tell + B * 2;
    shape.forEach((s, i) => { w.spell('clap', theirs + s * B, theirs + s * B + 210, i); w.beat('echo', theirs + (s + 4) * B, 'confirm', { slot: i, lead: B * 4 }); });
    return 8;
  };
  /** Anything you like, as long as it is not what you just did. */
  const solo = (b: number, len: number): number => { w.spell('solo', b * B - 200, (b + len) * B); let l = w.int(0, 3); for (let i = 0; i < len; i++) { l = w.other(4, l); w.beat('solo', (b + i) * B, LANES[l]!, { slot: l, pitch: l * 2 + (i % 3), lead: B * 1.4 }); } return len; };

  // The end is written first: the stop, the chord, the song given to the room, the last chord.
  const close = Math.max(16, Math.min(40, Math.round(N * 0.26))); const hold = Math.max(4, Math.round(2100 / B)); const stop = N - close;
  let b = Math.max(3, Math.ceil(1900 / B)); const plan = stop - 1; const turn = Math.round(N * 0.4); let kind = 0;
  while (b < plan - 1) {
    const left = plan - b;
    if (!twist && b >= turn - 4) { twist = (b + 0.5) * B; broken = true; w.spell('twist', b * B - 100, (b + 2.6) * B, 0, 'free'); b += 3; kind = 0; continue; }
    if (left < 5) { phrase(b, left - 1); break; }
    const what = ['phrase', 'call', 'phrase', twist ? 'solo' : 'phrase', 'phrase', 'solo'][kind++ % 6]!;
    if (what === 'call' && left >= 9) b += call(b + 0.5) + 0.5; else if (what === 'solo' && left >= 7) b += solo(b, Math.min(8, left - 1)) + 1; else { const len = Math.min(left - 1, w.end > 60000 ? 12 : 8); phrase(b, len); b += len; }
  }
  const at = w.silence('chord', stop * B, hold * B, 'confirm', { slot: 4, weight: 2, final: true });
  const from = Math.round(at / B) + 2; const lastChord = N; phrase(from, lastChord - from - 2, { final: true, weight: 0.5 });
  w.beat('chord', lastChord * B, 'confirm', { slot: 4, weight: 3, final: true, lead: B * 3 });
  return w.done(B, twist || w.end * 0.42, dark ? 'dark' : 'string', lost);
}

// ---------------------------------------------------------------------------------------------------------------------
// The sofa: talk in the gaps, let them laugh, look the heckler in the eye.

function sofa(w: Writer): Score {
  const A3 = w.end * 0.75; const turn = w.end * 0.42; let t = 1500; let twist = 0; let seat = -1; let n = 0; const quick = lerp(1, 0.82, w.d);
  const ask = (kind: 'gap' | 'loaded'): void => { const L = w.span(1150, 1800) * quick; w.spell('host', t, t + L, kind === 'loaded' ? 1 : 0); w.chance(kind, t + L, kind === 'gap' ? 'confirm' : 'alt', { slot: n }); t += L + 420; w.spell('you', t, t + 850, kind === 'loaded' ? 1 : 0); t += 850; };
  const laugh = (): void => { const L = w.span(1250, 1700); w.spell('laugh', t - 120, t + L, n); w.beat('top', t + L, 'confirm', { slot: n, lead: L }); t += L + 260; w.spell('you', t, t + 520, 2); t += 620; };
  const heckle = (): void => { seat = w.other(3, seat); w.chance('heckle', t + 720, BLOCKS[seat]!, { slot: seat, block: seat, alts: BLOCKS, lead: 700 }); t += 1650; };
  while (t < A3 - 1500) {
    if (!twist && t > turn - 1600) { twist = t + 200; w.spell('entrance', t, w.end); w.spell('hold', t + 200, t + 2000, 1, 'hush'); w.chance('gap', t + 2350, 'confirm', { slot: 9, lead: 900, weight: 1.4 }); t += 3500; continue; }
    const r = n++ % 4; const due = (): boolean => !twist && t > turn - 1600; ask(r === 1 || (r === 3 && w.rng.next() < 0.6) ? 'loaded' : 'gap'); if (r !== 1 && t < A3 - 2300 && !due()) laugh(); if (r !== 0 && t < A3 - 2300 && !due()) heckle();
  }
  // The anecdote: two steps up, a breath, and off the edge.
  const punch = w.end - 1500; const hold = Math.min(2300, w.end * 0.075 + 200); t = Math.max(t, A3); w.spell('story', t, w.end); const steps = Math.max(3, Math.min(7, Math.floor((punch - hold - 500 - t) / 1050))); const gap = (punch - hold - 500 - t) / steps;
  for (let i = 0; i < steps; i++) { const look = i % 3 === 1; const s = look ? (seat = w.other(3, seat)) : 0; if (look) w.beat('eye', t + gap * (i + 1) - 200, BLOCKS[s]!, { slot: s, block: s, final: true, alts: BLOCKS, lead: 1100 }); else w.beat('line', t + gap * (i + 1) - 200, 'confirm', { slot: i, final: true, lead: 1100 }); }
  w.silence('punch', punch - hold, hold, 'confirm', { weight: 3, final: true }); w.spell('laugh', punch + 60, w.end + 1500, 9);
  return w.done(600, twist, 'entrance');
}

// ---------------------------------------------------------------------------------------------------------------------
// The programme: find the red light, read the rolling words, and get off the air on the second.

function floor(w: Writer): Score {
  const A3 = w.end * 0.75; const turn = w.end * 0.4; let t = 1500; let twist = 0; let cam = 1; let n = 0; const pace = lerp(1080, 860, w.d);
  const light = (x: Extra = {}): void => { cam = w.other(3, cam); w.chance('camera', t, BLOCKS[cam]!, { slot: cam, alts: BLOCKS, ...x }); t += 960; };
  const read = (k: number): void => { for (let i = 0; i < k; i++) { t += i ? pace : 480; w.beat('read', t, 'confirm', { slot: i, lead: 2100 }); } t += 560; };
  const mishap = (): void => { w.chance('mishap', t + 500, 'alt', { slot: n % 3, lead: 700, weight: 1.3 }); t += 1600; };
  const fingers = (): void => { w.spell('fingers', t, t + pace * 2.6 + 200); for (let i = 0; i < 3; i++) { t += i ? pace * 0.9 : pace * 0.8; w.beat('count', t, 'confirm', { slot: 3 - i, lead: 900 }); } t += 640; };
  while (t < A3 - 1500) {
    if (!twist && t > turn - 900) { twist = t + 100; w.spell('twist', t, t + 1100, 0, 'free'); w.spell('blank', t, A3 + 200); t += 1500; continue; }
    light(); if (t > A3 - 2600) continue; if (twist) fingers(); else read(2 + (n % 2)); if (++n % 2 === 0 && t < A3 - 2000) mishap();
  }
  t = Math.max(t, A3); const zero = w.end - 1500; const hold = Math.min(2300, w.end * 0.075 + 200); w.spell('wrap', t, w.end);
  while (t < zero - hold - 1250) { light({ final: true }); if (t < zero - hold - 1250) { t += 380; w.beat('read', t, 'confirm', { slot: 0, final: true, lead: 1500 }); t += 640; } }
  w.silence('off', zero - hold, hold, 'confirm', { weight: 3, final: true });
  return w.done(500, twist, 'autocue');
}

// ---------------------------------------------------------------------------------------------------------------------
// The livestream: a bedroom, a lens, and three thousand people who can leave with their thumbs.

function stream(w: Writer): Score {
  const A3 = w.end * 0.75; const turn = w.end * 0.42; let t = 1500; let twist = 0; let seat = -1; let n = 0; let move = -1; const B = lerp(560, 470, w.d);
  const shout = (): void => { seat = w.other(3, seat); w.chance('shout', t, BLOCKS[seat]!, { slot: seat, block: seat, alts: BLOCKS }); t += 1100; };
  const gift = (): void => { t += 820; w.beat('gift', t, 'confirm', { slot: n % 4, lead: 1500 }); t += 720; };
  const troll = (): void => { w.chance('troll', t + 350, 'alt', { slot: n % 2, lead: 800, weight: 1.2 }); t += 1500; };
  const dance = (k: number, x: Extra = {}): void => { t += B; for (let i = 0; i < k; i++) { move = w.other(4, move); w.beat('move', t, LANES[move]!, { slot: move, pitch: (move * 2 + i) % 9, lead: B * 4, ...x }); t += B; } t += 300; };
  while (t < A3 - 1300) {
    if (!twist && t > turn - 1000) { twist = t + 100; w.spell('freeze', t, t + 2200); w.silence('back', t + 150, 2050, 'confirm', { weight: 1.5 }); t += 2900; continue; }
    const r = n++ % 5; if (r === 0) shout(); else if (r === 1) gift(); else if (r === 2) dance(Math.min(6, Math.max(2, Math.floor((A3 - t) / B) - 1))); else if (r === 3) troll(); else { shout(); if (t < A3 - 1600) gift(); }
  }
  t = Math.max(t, A3); const pose = w.end - 1400; const hold = Math.min(2100, w.end * 0.06 + 250); w.spell('everybody', t, w.end); const k = Math.max(3, Math.floor((pose - hold - 500 - t) / B) - 1); dance(Math.min(k, 40), { final: true, weight: 0.8 });
  w.silence('pose', pose - hold, hold, 'confirm', { weight: 3, final: true });
  return w.done(B, twist, 'freeze');
}

// ---------------------------------------------------------------------------------------------------------------------
// The film: play the feeling the scene hands you, hit the tape, and do nothing at all in the close-up.

function film(w: Writer): Score {
  const A3 = w.end * 0.76; const turn = w.end * 0.42; let t = 1700; let twist = 0; let mood = -1; let n = 0; let mark = 0; const quick = lerp(1, 0.84, w.d);
  const feel = (x: Extra = {}): void => { mood = w.other(4, mood); w.chance('feel', t, FEELINGS[mood]!, { slot: mood, alts: FEELINGS, ...x }); t += 1330 * quick; };
  const walk = (x: Extra = {}): void => { const L = w.span(1200, 1500); w.spell('dolly', t, t + L, ++mark); w.beat('mark', t + L, 'confirm', { slot: mark, lead: L, ...x }); t += L + 560; };
  const still = (): void => { const L = w.span(1500, 1900); w.spell('close', t - 100, t + L + 300); w.spell('hold', t, t + L, 0, 'hush'); t += L + 480; };
  while (t < A3 - 1300) {
    if (!twist && t > turn - 1000) { twist = t + 100; w.spell('twist', t, t + 900, 0, 'free'); w.chance('cover', t + 1250, 'alt', { weight: 1.5, lead: 900 }); t += 2300; continue; }
    const r = n++ % 5; if (r === 1) walk(); else if (r === 3 && t < A3 - 3200) { feel(); still(); } else if (r === 4 && twist && t < A3 - 2400) { w.chance('cover', t + 350, 'alt', { lead: 800 }); t += 1500; } else feel();
  }
  t = Math.max(t, A3); const tear = w.end - 1500; const hold = Math.min(2300, w.end * 0.075 + 200); w.spell('last', t, w.end);
  while (t < tear - hold - 1300) { feel({ final: true }); if (t < tear - hold - 2400) walk({ final: true }); }
  w.spell('close', tear - hold - 150, w.end + 1500); w.silence('tear', tear - hold, hold, 'confirm', { weight: 3, final: true });
  return w.done(640, twist, 'dries');
}

// ---------------------------------------------------------------------------------------------------------------------
// The debate: answer the attack on the breath, let the bait go by, and walk to the person who asked.

function debate(w: Writer): Score {
  const A3 = w.end * 0.75; const turn = w.end * 0.44; let t = 1500; let twist = 0; let plank = -1; let n = 0; let side = -1; const quick = lerp(1, 0.84, w.d);
  /** They go for one of your three promises. The placard that carries it is held up in the hall: meet it on the comma. */
  const attack = (x: Extra = {}): void => { plank = w.other(3, plank); const L = w.span(1250, 1750) * quick; w.spell('rival', t, t + L, plank); w.chance('plank', t + L, BLOCKS[plank]!, { slot: plank, block: plank, alts: BLOCKS, lead: L * 0.7, ...x }); t += L + 380; w.spell('you', t, t + 780, plank); t += 860; };
  const cutIn = (): void => { w.chance('hand', t + 420, 'alt', { lead: 700 }); t += 1500; };
  const bait = (): void => { const L = w.span(1400, 1900); w.spell('bait', t, t + L); w.spell('hold', t + 120, t + L, 1, 'hush'); t += L + 420; };
  const voter = (): void => { side = side === -1 ? 1 : -1; const L = w.span(1600, 1900); w.spell('walk', t, t + L, side * 0.8, 'walk'); w.spell('asked', t + L, t + L + 500, side * 0.8, 'walk'); w.chance('answer', t + L, 'confirm', { slot: side, block: side < 0 ? 0 : 2, lead: L, weight: 1.4 }); w.spell('stay', t + L + 500, t + L + 1250); t += L + 1500; };
  while (t < A3 - 1500) {
    if (!twist && t > turn - 1100) { twist = t + 100; w.spell('twist', t, t + 900, 0, 'free'); w.spell('unplugged', t, w.end); t += 1000; voter(); continue; }
    const r = n++ % 5; if (r === 2) { if (t < A3 - 2600) bait(); else attack(); } else if (r === 3) cutIn(); else if (r === 4 && t < A3 - 3200) voter(); else attack();
  }
  t = Math.max(t, A3); const say = w.end - 1500; const hold = Math.min(2300, w.end * 0.075 + 200); w.spell('closing', t, w.end);
  const room = say - hold - 500 - t; const steps = Math.max(3, Math.min(9, Math.floor(room / 900))); const gap = room / steps;
  for (let i = 0; i < steps; i++) { const at = t + gap * (i + 1) - 150; if (i % 2 === 1) { plank = w.other(3, plank); w.beat('promise', at, BLOCKS[plank]!, { slot: plank, block: plank, alts: BLOCKS, final: true, lead: 1200 }); } else w.beat('thump', at, 'confirm', { slot: i, final: true, lead: 1200 }); }
  w.silence('close', say - hold, hold, 'confirm', { weight: 3, final: true });
  return w.done(620, twist, 'mic');
}

// ---------------------------------------------------------------------------------------------------------------------
// The match: one-touch passes on the beat of the terrace, ride the tackles, and one kick at the end of it.

function match(w: Writer): Score {
  const A3 = w.end * 0.76; const turn = w.end * 0.42; const B = lerp(620, 520, w.d); let t = 1700; let twist = 0; let mate = -1; let n = 0;
  const pass = (k: number, x: Extra = {}): void => { for (let i = 0; i < k; i++) { mate = w.other(3, mate); w.beat('pass', t, BLOCKS[mate]!, { slot: mate, block: mate, alts: BLOCKS, lead: B * 1.9, ...x }); t += B * 2; } };
  const tackle = (x: Extra = {}): void => { w.chance('tackle', t + 200, 'alt', { slot: n % 2 ? 1 : -1, lead: 720, ...x }); t += 1350; };
  const chant = (k: number): void => { w.spell('chant', t - 300, t + B * k); for (let i = 0; i < k; i++) { if (i % 4 !== 3) w.beat('clap', t, 'confirm', { slot: i % 4, lead: B * 2.5 }); t += B; } t += 420; };
  while (t < A3 - 1200) {
    if (!twist && t > turn - 1000) { twist = t + 100; w.spell('twist', t, t + 1500, 0, 'free'); t += 1900; chant(Math.min(8, Math.max(4, Math.floor((A3 - t) / B) - 1))); continue; }
    const r = n++ % 4; if (r === 3 && t < A3 - B * 6) chant(4); else { pass(Math.min(2 + (n % 2), Math.max(1, Math.floor((A3 - t) / (B * 2))))); if (t < A3 - 1500) tackle(); }
  }
  t = Math.max(t, A3); const kick = w.end - 1900; const hold = Math.min(2400, w.end * 0.08 + 200); w.spell('attack', t, kick - hold - 250);
  while (t < kick - hold - 1500) { pass(1, { final: true }); if (t < kick - hold - 1900) tackle({ final: true }); }
  // The keeper goes one way. Go the other.
  const dive = w.int(0, 1) ? 1 : -1; w.spell('penalty', kick - hold - 250, w.end + 1500, dive); w.spell('hold', kick - hold, kick - 60, 0, 'hush');
  w.chance('shot', kick, dive > 0 ? 'left' : 'right', { slot: dive, weight: 3, final: true, lead: hold, alts: ['left', 'right'] });
  return w.done(B, twist, 'conceded');
}

export interface ScriptOptions { readonly bpm: number; readonly dark: boolean }
export function writeScore(mode: ModeId, rng: RandomStream, tuning: Tuning, o: ScriptOptions): Score {
  const w = new Writer(rng, tuning);
  switch (mode) { case 'gig': return gig(w, o.bpm, o.dark); case 'sofa': return sofa(w); case 'floor': return floor(w); case 'stream': return stream(w); case 'film': return film(w); case 'debate': return debate(w); case 'match': return match(w); }
}
