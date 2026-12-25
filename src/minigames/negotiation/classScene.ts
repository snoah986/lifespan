/** The classroom: fifteen faces, one football, and a look that has to be in five places at once. */
import type { RandomStream } from '../../engine/rng';
import { pupil, you } from './cast';
import type { Cue } from './core';
import { Living, drawPerson, type Hold, type Mood, type Person } from './folk';
import type { NegotiationConfig } from './logic';
import { INK, Pen, clamp01, ease, glow, lerp, rect, type Ctx } from './pen';
import { good, shine } from './props';
import { clock, floor, pane, plant, wall } from './rooms';
import type { ClassSim } from './sims';
import { Talk, prompt, type Scene, type View } from './stage';
import { CLASS } from './words';

const ROWS = [{ y: 452, s: 33, gap: 200, x: 580 }, { y: 612, s: 41, gap: 220, x: 560 }, { y: 806, s: 50, gap: 232, x: 556 }] as const;
type Twist = 'snow' | 'van' | 'wasp';
export class ClassScene implements Scene {
  private readonly me: Person; private readonly mine = new Living(3); private readonly kids: readonly (readonly Person[])[]; private readonly live: readonly (readonly Living[])[]; private readonly talk = new Talk(); private readonly twist: Twist; private t = 0; private ball = 0; private speaker: -1 | number = -1; private laugh = 0; private dart = -1; private dartFrom: readonly [number, number] = [0, 0]; private give = 0; private pick = 0;
  spot: readonly [number, number] = [900, 420];
  constructor(private readonly sim: ClassSim, private readonly c: NegotiationConfig, cast: RandomStream) {
    this.me = you('classroom', c.year, cast); this.kids = ROWS.map((_, r) => [0, 1, 2, 3, 4].map((i) => pupil(c.year, cast, r * 5 + i + r))); this.live = ROWS.map((_, r) => [0, 1, 2, 3, 4].map((i) => new Living(r * 5 + i + 1))); this.twist = (['snow', 'van', 'wasp'] as const)[cast.int(0, 2)]!; this.talk.say(CLASS.start, 0, 0, true);
  }
  /** The child with the dart. */
  private get rogue(): readonly [number, number] { const k = this.sim.spell.look; return [1 + (k % 2), Math.floor(k / 7) % 5]; }
  cue(e: Cue): void {
    const s = this.sim; const say = (who: number, l: readonly string[], f = true): void => { if (f || !this.talk.said) this.speaker = who; this.talk.say(l, 0, 0, f); };
    if (e.type === 'spell' && (s.spell.kind === 'hush' || s.spell.kind === 'ask')) this.talk.said = null;
    if (e.type === 'good') { const a = s.lastAsk; if (a?.action === 'alt') { say(-1, CLASS.joke); this.laugh = 2400; } else if (a?.action === 'confirm') say(-1, CLASS.caught); }
    if (e.type === 'bluff') { say(-1, CLASS.ball); this.pick = 2600; } if (e.type === 'twist') say(7, CLASS.twist[this.twist]); if (e.type === 'eager') say(-1, CLASS.nag, false);
    if ((e.type === 'missed' || e.type === 'wrong' || e.type === 'early') && s.lastAsk?.action === 'confirm' && !s.lastAsk.last) { const [r, i] = this.rogue; this.dart = 0; this.dartFrom = this.seat(r, i); } if (e.type === 'shake') say(12, CLASS.hand); if (e.type === 'gone') say(7, CLASS.gone);
  }
  private seat(r: number, i: number): readonly [number, number] { const R = ROWS[r]!; return [R.x + i * R.gap, R.y]; }
  step(dt: number): void {
    const s = this.sim; this.t += dt / 1000; this.talk.step(dt); this.laugh = Math.max(0, this.laugh - dt); this.pick = Math.max(0, this.pick - dt); this.ball = ease(this.ball, this.pick > 0 ? 1 : 0, dt, 180); this.give = ease(this.give, s.tally.deal && !s.tally.snubbed ? 1 : 0, dt, 260); if (this.dart >= 0) { this.dart += dt / 700; if (this.dart > 1.6) this.dart = -1; }
    const a = s.ask; const turn = lerp(0.35, 0.95, 1 - s.gaze / 4) - 0.1; this.mine.set(s.tally.deal === true ? 'beaming' : s.tally.deal === false ? 'pained' : this.laugh > 0 ? 'warm' : s.since.bad < 700 ? 'wince' : s.since.eager < 700 ? 'furious' : s.hush ? 'cold' : s.spell.kind === 'twist' ? 'shocked' : s.desired().left || s.desired().right ? 'hard' : 'cold', { turn: Math.max(0.35, turn), gx: 0.7, gy: lerp(0.5, -0.05, s.gaze / 4) }, this.talk.speaking && this.speaker === -1); this.mine.step(dt);
    const [rr, ri] = this.rogue;
    ROWS.forEach((_, r) => { for (let i = 0; i < 5; i++) { const f = s.fidget[i]!; const n = r * 5 + i; const l = this.live[r]![i]!; let mood: Mood = f < 0.25 ? 'listening' : f < 0.55 ? 'cheeky' : n % 3 === 0 ? 'laughing' : n % 3 === 1 ? 'cheeky' : 'beaming'; let turn2 = -0.45; let gx = -0.6;
      if (f > 0.4) { turn2 = n % 2 ? -0.75 : 0.75; gx = turn2; }
      if (this.laugh > 0) mood = 'laughing'; else if (s.spell.kind === 'twist' || (s.twisted && f > 0.6 && n % 2 === 0)) { mood = 'shocked'; turn2 = 0.85; gx = 1; } else if (this.pick > 0) { mood = 'shocked'; turn2 = -0.5; } else if (a?.action === 'alt' || (s.spell.kind === 'ask' && s.spell.ask?.action === 'alt')) mood = n % 4 === 1 ? 'asleep' : 'bored'; else if (s.spell.kind === 'ask' && s.spell.ask?.action === 'back') mood = 'hard'; else if (s.spell.kind === 'ask' && r === rr && i === ri && !a?.last) mood = 'cheeky'; else if (s.spell.kind === 'hand') mood = s.tally.deal === true ? 'beaming' : 'pleading'; else if (s.since.bad < 900) mood = 'laughing'; else if (Math.abs(s.gaze - i) < 0.55 && f < 0.3) { mood = n % 4 === 0 ? 'sorry' : 'listening'; }
      l.set(mood, { turn: turn2, gx }, f > 0.5 && this.laugh <= 0); l.step(dt); } });
  }
  draw(c: Ctx, v: View): void {
    const s = this.sim; const t = this.t; const y = v.year; const p = new Pen(c); const a = s.ask; const old = y < 1970; const Y = 470;
    wall(c, v, Y, old ? '#e4d6a8' : y < 1995 ? '#c9d8c0' : '#f0ead8', old ? '#5f7f6a' : '#7fa0a8', old ? '#4a5f4c' : '#e2a03f', 'plain');
    // The world outside, which is winning.
    for (const x of [520, 1130]) { pane(c, v, x, 40, 400, 210, { cols: 4, frame: '#f4ecd8' }); c.save(); c.beginPath(); c.rect(x, 40, 400, 210); c.clip(); rect(c, this.twist === 'snow' && s.twisted ? '#eef3f6' : '#7fa86a', x, 206, 400, 50); p.line([x + 140, 236], [[x + 140, 168], [x + 236, 168], [x + 236, 236]], '#fff', 5); if (s.twisted) { if (this.twist === 'snow') for (let i = 0; i < 46; i++) p.oval(x + ((i * 53 + Math.sin(t + i) * 12) % 400), 40 + ((t * 60 + i * 41) % 214), 5, 5, '#ffffff'); if (this.twist === 'van' && x > 600) { const vx = Math.min(1290, 960 + clamp01(s.since.twist / 1600) * 340); const q = new Pen(c, vx, 240, 1); q.box(-90, -100, 160, 84, 8, '#fbf3e2', INK, 4).box(-90, -54, 160, 14, 0, '#e58aa0').box(-60, -90, 84, 32, 3, '#8fc0cc', INK, 3).poly([[70, -72], [104, -40], [104, -16], [70, -16]], '#e58aa0', INK, 4).oval(-50, -10, 17, 17, INK).oval(64, -10, 17, 17, INK).poly([[-20, -100], [4, -100], [-8, -128]], '#d9a04a', INK, 3).oval(-8, -132, 15, 13, '#fff6ea', INK, 3); } } c.restore(); }
    clock(c, 1020, 104, 44, t, s.ms / s.end); for (let i = 0; i < 6; i++) { const x = 60 + i * 66; p.box(x, 262 + (i % 2) * 14, 54, 66, 1, ['#fbf6e6', '#f4e2b0', '#dfeae6'][i % 3]!, INK, 2.5); if (i % 3 === 0) p.oval(x + 27, 288 + (i % 2) * 14, 12, 12, '#e2a03f').line([x + 10, 318 + (i % 2) * 14], [[x + 44, 318 + (i % 2) * 14]], '#6faa5e', 6); else if (i % 3 === 1) p.poly([[x + 10, 316 + 14], [x + 10, 296 + 14], [x + 27, 280 + 14], [x + 44, 296 + 14], [x + 44, 316 + 14]], '#c2503f'); else p.oval(x + 22, 300, 13, 9, '#5a7f9e').poly([[x + 34, 300], [x + 45, 292], [x + 45, 308]], '#5a7f9e'); }
    // A globe, coats, a plant that has seen worse.
    p.box(60, 392, 210, 14, 0, '#8a5a32', INK, 3); p.oval(112, 352, 32, 32, '#6fa0b8', INK, 4).shape([92, 346], [[104, 326, 122, 338], [120, 360, 104, 368]], '#7fa86a').line([80, 330], [[100, 396, 148, 376]], '#c99a3f', 5); plant(c, 222, 392, 34, t);
    floor(c, v, Y, old ? '#a87c4e' : '#b9a88a', old ? 'boards' : 'lino');
    // Where you are looking.
    const gx = (r: number): number => ROWS[r]!.x + s.gaze * ROWS[r]!.gap; p.faint(0.2 + s.doing * 0.1, () => p.poly([[186, 330], [gx(0) - 56, 330], [gx(0) + 84, 330], [gx(2) + 130, 880], [gx(2) - 130, 880]], '#fff6cf')); for (const r of [0, 1, 2]) glow(c, gx(r), ROWS[r]!.y - 40, 150 + r * 34, '#fff3c0', 0.3);
    ROWS.forEach((R, r) => { for (let i = 0; i < 5; i++) this.child(c, r, i, a?.last ?? false); void R; });
    this.teacher(c, v); if (this.dart >= 0) { const q = this.dart; const [x, yy] = this.dartFrom; const q1 = Math.min(1, q); const px = lerp(x, 210, q1); const py = lerp(yy - 150, 380, q1) - Math.sin(q1 * Math.PI) * 170 + Math.max(0, q - 1) * 600; new Pen(c, px, py, 1, Math.PI + 0.2 - Math.sin(q * 8) * 0.2).poly([[-34, -5], [36, 0], [-34, 14], [-24, 3]], '#fffaf0', INK, 3.5); }
    if (this.twist === 'wasp' && s.twisted) { const x = 1010 + Math.sin(t * 0.9) * 420 + Math.sin(t * 7) * 24; const yy = 350 + Math.sin(t * 1.7) * 90 + Math.cos(t * 9) * 12; const q = new Pen(c, x, yy, 1); q.oval(-7, -13, 9, 14, 'rgba(255,255,255,0.8)', INK, 2).oval(6, -13, 9, 14, 'rgba(255,255,255,0.8)', INK, 2).oval(0, 0, 17, 9, '#f4c22f', INK, 3).line([-5, -8], [[-5, 8]], INK, 4).line([4, -8], [[4, 8]], INK, 4); }
    const spk = this.speaker < 0 ? null : this.seat(Math.floor(this.speaker / 5), this.speaker % 5); if (spk) this.talk.draw(c, spk[0], spk[1] - 190, 1, v); else this.talk.draw(c, 214, 336, 1, v);
  }
  private child(c: Ctx, r: number, i: number, last: boolean): void {
    const s = this.sim; const R = ROWS[r]!; const [x, y] = this.seat(r, i); const S = R.s; const l = this.live[r]![i]!; const kid = this.kids[r]![i]!; const f = s.fidget[i]!; const n = r * 5 + i; const t = this.t; const [rr, ri] = this.rogue; const asked = s.spell.kind === 'ask' ? s.spell.ask! : null; const rogue = asked?.action === 'confirm' && r === rr && i === ri; const p = new Pen(c, x, y, S);
    const wild = f > 0.6 && asked === null; const bob = wild ? Math.abs(Math.sin(t * 7 + n)) * 0.22 : 0; const top = y - 0.1 * S; const slump = asked?.action === 'alt'; const arms = asked?.action === 'back'; let near: { x: number; y: number; hold: Hold } = n % 3 === 0 ? { x: x + 0.2 * S, y: top, hold: 'flat' } : n % 3 === 1 ? { x: x - 0.7 * S, y: top, hold: 'flat' } : { x: x - 0.5 * S, y: y - 1.5 * S, hold: 'fist' }; let far: typeof near = { x: x + (n % 3 === 0 ? 0.35 : 0.8) * S, y: top, hold: 'flat' };
    if (rogue && asked!.verdict === 'open') { far = { x: x + 1.5 * S, y: y - 4.6 * S + Math.sin(t * 11) * 4, hold: 'pinch' }; } else if (rogue && s.since.good < 900) far = { x: x + 0.3 * S, y: top + 4, hold: 'fist' };
    else if (wild) { if (n % 4 === 0) far = { x: x + 1.7 * S, y: y - 3.6 * S - Math.sin(t * 9 + n) * 10, hold: 'open' }; else if (n % 4 === 1) near = { x: x - 1.6 * S, y: y - 3.1 * S + Math.sin(t * 8 + n) * 8, hold: 'point' }; else if (n % 4 === 2) { near = { x: x - 1.5 * S, y: y - 4.2 * S, hold: 'open' }; far = { x: x + 1.5 * S, y: y - 4.2 * S + Math.sin(t * 10) * 8, hold: 'open' }; } }
    else if (slump) near = { x: x - 0.35 * S, y: y - 1.7 * S, hold: 'fist' }; else if (arms) { near = { x: x + 0.7 * S, y: y - 1.5 * S, hold: 'fist' }; far = { x: x - 0.7 * S, y: y - 1.3 * S, hold: 'fist' }; } else if (last && n === 10 && s.tally.deal !== true) near = { x: x - 1.7 * S, y: y - 2.2 * S, hold: 'open' }; else if (s.tally.deal === true) far = { x: x + 1.1 * S, y: y - 4.7 * S, hold: 'open' };
    p.box(-0.9, -2.3, 1.8, 2.3, 0.1, '#8a5a32', INK, 0.09);
    drawPerson(c, kid, l.f, { x, y: y + 0.4 * S - bob * S * 1.4 + (slump ? 0.35 * S : 0), s: S, dir: 1, lean: wild ? Math.sin(t * 5 + n) * 0.1 : 0, breath: l.breath, near, far });
    p.poly([[-1.75, -0.12], [1.75, -0.12], [2.0, 0.42], [-2.0, 0.42]], '#c08a52', INK, 0.09).box(-1.95, 0.42, 3.9, 0.5, 0.03, '#a06f3e', INK, 0.09).box(-1.7, 0.92, 0.22, 1.7, 0, '#4a4d4c', INK, 0.07).box(1.5, 0.92, 0.22, 1.7, 0, '#4a4d4c', INK, 0.07); if (n % 3 !== 1) p.poly([[-0.5, 0.0], [0.45, 0.0], [0.55, 0.3], [-0.55, 0.3]], ['#d9e4e0', '#c2503f', '#f4e2b0'][n % 3]!, INK, 0.05); else p.oval(1.15, 0.1, 0.13, 0.08, '#2a3a5a', INK, 0.04);
    if (s.tally.deal !== true && this.laugh <= 0 && f > 0.5 && !asked) for (let k = 0; k < 2; k++) { const q = (t * 1.6 + k * 0.5 + n * 0.21) % 1; p.faint(Math.sin(q * Math.PI) * 0.95, () => p.line([(n % 2 ? -1 : 1) * 1.15 + k * 0.4 - 0.2, -5.0 - q * 0.8], [[(n % 2 ? -1 : 1) * 1.15 + k * 0.4, -5.3 - q * 0.8, (n % 2 ? -1 : 1) * 1.3 + k * 0.4, -5.0 - q * 0.8], [(n % 2 ? -1 : 1) * 1.45 + k * 0.4, -4.7 - q * 0.8, (n % 2 ? -1 : 1) * 1.6 + k * 0.4, -5.05 - q * 0.8]], '#fffaf0', 0.13)); }
    if (rogue && asked!.verdict === 'open') { new Pen(c, x + 1.62 * S, y - 4.85 * S, S * 0.036, -0.35).poly([[-30, -4], [36, 0], [-30, 14], [-22, 3]], '#fffaf0', INK, 3.4); if (s.ask) { shine(c, x + 1.7 * S, y - 5.0 * S, 26 + Math.sin(t * 13) * 7, 0.95); prompt(c, s, x + 3.0 * S, y - 5.6 * S); } }
    if (last && n === 10 && s.ask) { shine(c, x - 1.9 * S, y - 2.6 * S, 34, 1); prompt(c, s, x - 1.6 * S, y - 5.4 * S); }
  }
  private teacher(c: Ctx, v: View): void {
    const s = this.sim; const t = this.t; const a = s.ask; const l = this.mine; const quiet = s.hush && s.doing > 0.5; const S = 70; const hip = 690; const p = new Pen(c); const poke = s.since.press < 200 ? 10 : 0; const caught = s.since.good < 800 && s.lastAsk?.action === 'confirm'; const b = Math.max(this.ball, this.give); const g = this.give;
    const near: { x: number; y: number; hold: Hold } = b > 0.3 ? { x: 262 + g * 70, y: 560, hold: 'open' } : quiet ? { x: 232, y: 540, hold: 'fist' } : { x: 268 + poke, y: 662, hold: 'flat' }; const far: { x: number; y: number; hold: Hold } = b > 0.3 ? { x: 310 + g * 70, y: 540, hold: 'open' } : caught || s.since.eager < 500 ? { x: 350, y: 380, hold: 'point' } : quiet ? { x: 96, y: 520, hold: 'fist' } : s.spell.way ? { x: 300 + poke, y: 640 - poke, hold: 'flat' } : { x: 320, y: 655 - poke, hold: 'flat' };
    drawPerson(c, this.me, l.f, { x: 156, y: hip, s: S, dir: 1, lean: s.hush ? 0 : 0.05 + s.doing * 0.05, breath: l.breath, legs: 'stand', near, far, crossed: quiet });
    p.poly([[196, 672], [430, 672], [462, 716], [178, 716]], '#a8713f', INK, 5).box(178, 716, 284, 230, 0, '#7a4e2c', INK, 5).box(200, 744, 106, 60, 2, '#8f5f38', INK, 3).oval(253, 774, 7, 7, '#d9b356', INK, 2).box(200, 816, 106, 80, 2, '#8f5f38', INK, 3).oval(253, 856, 7, 7, '#d9b356', INK, 2);
    // The bargain itself, sitting there where they can all see it.
    const bx = lerp(396, 290 + g * 96, b); const by = lerp(702, 566, b); glow(c, bx, by - 34, 110, '#fff0b8', 0.35); good(c, 'ball', bx, by, 92, v.year); new Pen(c, 226, 704, 1).poly([[-24, 0], [24, 0], [18, -12], [-18, -12]], '#6b4226', INK, 3).shape([-18, -12], [[-18, -40, 0, -40], [18, -40, 18, -12]], '#e0bc55', INK, 3).oval(0, -44, 5, 5, '#e0bc55', INK, 2);
    // The class's half of it: a marble in the jar for every bit of quiet. When it is full, they have earned the field.
    const jx = 296; const jy = 706; const m = Math.round(s.tally.line * 24); const q = new Pen(c, jx, jy, 1); q.shape([-28, 0], [[-33, -70], [33, -70], [28, 0], [0, 7, -28, 0]], 'rgba(214,234,238,0.55)', INK, 4); for (let i = 0; i < m; i++) { const r = Math.floor(i / 4); const drop = i === m - 1 && s.since.good < 300 ? (1 - s.since.good / 300) * 90 : 0; q.oval(-20 + (i % 4) * 12.5 + (r % 2) * 3, -7 - r * 10.5 - drop, 6.4, 6.4, ['#c2503f', '#3f7a9a', '#e2a03f', '#5a8a55', '#8a5a9a'][(i * 3) % 5]!, INK, 1.8); } q.box(-34, -78, 68, 10, 3, '#c9cdc4', INK, 3).line([-21, -58], [[-18, -14]], 'rgba(255,255,255,0.8)', 4);
    if (a?.action === 'alt') { shine(c, 214, 300, 34, 1); prompt(c, s, 300, 250); } if (a?.action === 'back') { shine(c, 396, 600, 40 + Math.sin(t * 12) * 9, 1); prompt(c, s, 372, 500); }
  }
}
