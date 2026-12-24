/** The whole picture: the room, everybody in it in the right order, what they are thinking, and how the night ended. */
import { drawSpeechBubble, mixColor, shadeColor } from '../kit';
import type { CityKey } from '../kit';
import { actorLook, directorLook, personLook, playerLook, setOf } from './cast';
import { drawFolk, type Face, type FolkLook, type Pose } from './folk';
import { drawGood, drawWish } from './goods';
import { clamp01 } from './logic';
import { Pen, dab } from './pen';
import { ROOMS, type Thing } from './rooms';
import { INK, depth, streakLights, type Env } from './roomkit';
import { focusOf, isDrink, locked, type Focus, type Held, type Person, type Sim } from './sim';
import { LOOK_RANGE, type Actor } from './trouble';
import type { GoodId } from './venues';

export interface Said { readonly text: string; readonly who: number; readonly x: number; readonly y: number; readonly t: number }
export interface SceneExtras {
  readonly said: Said | null;
  /** 0 to 1 just after any button, so that every press is felt. */
  readonly poke: number;
  /** Lights stuttering. */
  readonly flicker: number;
  /** Set once the doors are shut. */
  readonly ending: { readonly t: number; readonly score: number } | null;
}
export const SAY_MS = 1900;
const HEIGHT = 198;

const SPLASH: Partial<Record<GoodId, string>> = { tea: '#a8622c', bitter: '#c4812f', stout: '#3a2018', medicine: '#c25a7c', water: '#8cc4de', flask: '#5bc47c', cocoa: '#6b3a20', squash: '#f0963a', perfume: '#d9b05a', fryup: '#c98a4a', bottle: '#a9d3e4' };

/** Looks are worked out once each; nobody changes their coat halfway through. */
export class Wardrobe {
  private readonly made = new Map<string, FolkLook>();
  constructor(private readonly year: number, private readonly city: CityKey, private readonly sim: Sim) {}
  private get(key: string, make: () => FolkLook): FolkLook { let look = this.made.get(key); if (!look) { look = make(); this.made.set(key, look); } return look; }
  you(): FolkLook { return this.get('you', () => playerLook(this.sim.venue.id, this.year, this.sim.regularSeed + 7)); }
  person(p: Person): FolkLook { const take = this.sim.venue.flow === 'takes' ? this.sim.take.n : 0; return this.get(`p${p.id}:${p.spot === 3 ? 3 : 0}:${setOf(take)}`, () => personLook(this.sim.venue.id, p, this.year, take)); }
  actor(a: Actor): FolkLook { return this.get(`a${a.kind}${a.seed}`, () => actorLook(a, this.year, this.city)); }
  director(): FolkLook { return this.get('director', () => directorLook(this.year)); }
}

const carry = (h: Held | null) => (h ? (p: Pen, x: number, y: number) => drawGood(p, h.good, x, y + (h.good === 'empties' ? 0.09 : 0.13), 0.31, { full: h.quality < 0.8 ? 0.55 : 1, bow: h.bow }, h.count) : undefined);
const gift = (g: GoodId | undefined) => (g ? (p: Pen, x: number, y: number) => drawGood(p, g, x, y + 0.11, 0.27) : undefined);

/** What waiting does to a person. Never angry: bored, then worried, then sad. */
function manner(sim: Sim, p: Person): { pose: Pose; face: Face; tapping: boolean } {
  const left = clamp01(p.patience / p.patienceMax); const sit = sim.spots[p.spot]?.pose !== 'stand' && p.state !== 'coming' && p.state !== 'leaving' && p.state !== 'paying';
  const s = p.seed % 4; const near = Math.hypot(sim.player.x - p.x, sim.player.y - p.y) < 190;
  let pose: Pose = 'stand'; let face: Face = 'ok'; let tapping = false;
  switch (p.state) {
    case 'waiting': case 'paying':
      if (p.t < 700) { pose = 'wave'; face = 'happy'; } else if (left > 0.62) { pose = s === 0 ? 'think' : s === 1 ? 'hips' : 'stand'; face = near ? 'happy' : 'ok'; } else if (left > 0.36) { pose = (['check_watch', 'arms_folded', 'hips', 'check_watch'] as const)[s]!; face = near ? 'ok' : 'bored'; tapping = true; } else if (left > 0.16) { pose = (['wave', 'arms_folded', 'wave', 'think'] as const)[s]!; face = 'worried'; tapping = true; } else { pose = 'slump'; face = 'sad'; }
      if (p.state === 'paying') { pose = 'hold'; tapping = left < 0.4; }
      break;
    case 'happy': pose = p.t < 700 ? 'cheer' : 'hold'; face = 'joy'; if (p.walking) { pose = 'hips'; face = 'smug'; } break;
    case 'leaving': pose = p.sad ? 'slump' : 'hold'; face = p.sad ? 'sad' : 'joy'; break;
    case 'coming': pose = 'stand'; face = p.kind === 'party' ? 'joy' : 'ok'; break;
    default: face = p.sad ? 'sad' : 'ok';
      if (sim.venue.id === 'ward') face = p.sad ? 'sad' : 'asleep';
      else if (sim.venue.id === 'library') { pose = 'think'; face = p.sad ? 'sad' : 'effort'; } else if (sim.venue.flow === 'takes' && sim.take.phase === 'rolling') { pose = (['point', 'sing', 'hug'] as const)[(p.spot + sim.take.n) % 3]!; face = sim.take.good ? 'joy' : 'shock'; }
  }
  if (sit && pose !== 'cheer' && pose !== 'wave') pose = 'sit';
  if (sit && (pose === 'cheer' || pose === 'wave') && p.state !== 'happy') pose = 'sit';
  return { pose: sit ? 'sit' : pose, face, tapping };
}

function drawPerson(p: Pen, e: Env, w: Wardrobe, q: Person): void {
  const sim = e.sim;
  if (q.kind === 'shot') return;
  const m = manner(sim, q); const spot = sim.spots[q.spot]; const kid = sim.venue.kids ? 0.76 : 1; const bed = spot?.pose === 'bed' && q.state !== 'coming';
  const look = w.person(q); const h = HEIGHT * depth(q.y) * kid; const behind = q.kind === 'star' && q.spot === 3 && q.state !== 'happy';
  const held = q.state !== 'waiting' || q.given.length ? q.given : [];
  const settle = q.state === 'waiting' ? Math.min(1, q.t / 220) : 1;
  drawFolk(p.ctx, {
    x: p.X(q.x), y: p.Y(behind ? 366 : q.y + (bed ? 6 : 0) - (1 - settle) * 7), h: (behind ? 176 : h) * p.s, look, pose: behind ? 'arms_folded' : m.pose, face: behind ? (q.wants.some((x) => x.done) ? 'ok' : 'stern') : m.face,
    turn: behind ? 0.2 : bed ? Math.sin(e.t * 0.5 + q.id) * 0.3 : q.facing * (q.walking ? 1 : 0.55), t: e.t + q.id * 1.7, seed: q.seed, stride: q.stride, moving: q.walking ? 1 : 0, tapping: m.tapping, shadow: !bed,
    ...(held[0] && !bed ? { right: gift(held[0])! } : {}), ...(held[1] && !bed ? { left: gift(held[1])! } : {}),
  });
  if (bed && m.face === 'asleep') for (let i = 0; i < 2; i++) { const k = (e.t * 0.4 + i / 2 + q.id * 0.3) % 1; p.fade(1 - k, () => p.line([[q.x + 34 + k * 20, q.y - 130 - k * 36], [q.x + 46 + k * 22, q.y - 130 - k * 36], [q.x + 34 + k * 20, q.y - 118 - k * 36], [q.x + 46 + k * 22, q.y - 118 - k * 36]], '#5a7a9a', 3)); }
}

function drawActor(p: Pen, e: Env, w: Wardrobe, a: Actor): void {
  if (a.kind === 'dog') return hound(p, e, a);
  const looking = a.mode === 'look'; const turning = a.mode === 'turn';
  let pose: Pose = 'stand'; let face: Face = 'ok'; let turn = a.facing * (a.walking ? 1 : 0.7);
  if (a.kind === 'thief') { face = a.mode === 'caught' ? 'shock' : 'shifty'; pose = a.mode === 'take' ? 'reach' : a.mode === 'sneak' ? 'hug' : a.mode === 'caught' ? 'cheer' : 'think'; if (a.mode === 'leave') { pose = 'slump'; face = 'worried'; } } else if (a.kind === 'matron' || a.kind === 'copper') { pose = looking ? (a.kind === 'matron' ? 'hips' : 'point') : 'hips'; face = 'stern'; if (turning) turn = Math.sin(a.t * 0.012) * 0.8; } else if (a.kind === 'fan') { pose = a.mode === 'cling' ? 'hug' : a.mode === 'leave' ? 'wave' : 'cheer'; face = 'joy'; } else { pose = a.mode === 'shooed' ? 'wave' : 'push'; face = 'happy'; }
  const h = HEIGHT * depth(a.y) * (a.kind === 'fan' ? 0.86 : a.kind === 'copper' ? 1.06 : 1);
  if (a.kind === 'mum') hoover(p, e, a);
  drawFolk(p.ctx, {
    x: p.X(a.x), y: p.Y(a.y), h: h * p.s, look: w.actor(a), pose, face, turn, t: e.t + a.seed, seed: a.seed, stride: a.stride, moving: a.walking ? 1 : 0, lean: a.mode === 'sneak' ? a.facing * 0.13 : 0,
    ...(a.item ? { right: (q: Pen, x: number, y: number) => drawGood(q, a.item!.good, x, y + 0.12, 0.3) } : {}),
  });
}
function hoover(p: Pen, e: Env, a: Actor): void {
  const f = a.facing; const buzz = a.mode === 'work' ? Math.sin(e.t * 60) * 1.5 : 0;
  p.bend([a.x + f * 84, a.y - 4], [a.x + f * 60, a.y - 60], [a.x + f * 30, a.y - 96], '#8f979b', 7).rect(a.x + f * 84 - 32, a.y - 20 + buzz, 64, 22, '#c5352c', 9).rect(a.x + f * 84 - 28, a.y - 4 + buzz, 56, 7, INK, 3).ell(a.x + f * 74, a.y - 44, 17, 30, '#5a7a9a', f * 0.5);
  if (a.mode === 'work') for (let i = 0; i < 4; i++) { const k = (e.t * 2.4 + i / 4) % 1; p.fade(0.6 * (1 - k), () => p.ring(a.x + f * 84, a.y - 8, 34 + 60 * k, 13 + 22 * k, '#ffffff', 3)); }
}
function hound(p: Pen, e: Env, a: Actor): void {
  const k = depth(a.y); const run = a.walking ? 1 : 0; const q = p.at(a.x, a.y - Math.abs(Math.sin(a.stride)) * 9 * run, k, a.facing); const coat = '#c98f4e'; const dark = '#8a5a2c';
  p.fade(0.22, () => p.ell(a.x, a.y, 52 * k, 10 * k, '#120c08'));
  for (const [x, o] of [[-34, 0], [-22, 1.6], [26, 2.6], [36, 0.8]] as const) { const s = Math.sin(a.stride * 1.4 + o) * 17 * run; q.line([[x, -34], [x + s * 0.5, -16], [x + s, 0]], o > 1.2 ? dark : coat, 10); }
  q.bend([-46, -52], [-72, -66], [-68 + Math.sin(e.t * 22) * 12, -88], coat, 11).blob([[-56, -64], [0, -72], [48, -70], [50, -26], [0, -24], [-56, -28]], coat).ell(8, -30, 30, 9, '#f2e4cc');
  q.ell(56, -80, 25, 22, coat).ell(76, -72, 16, 11, '#f2e4cc').ell(89, -76, 6, 5, INK).ell(60, -86, 4, 5, INK).ell(40, -80, 10, 21, dark, 0.35 + Math.sin(a.stride) * 0.3 * run).line([[36, -62], [54, -56]], '#c5352c', 7);
  if (a.item) drawGood(q, a.item.good, 86, -44, 46, { bow: a.item.bow }, a.item.count); else q.ell(76 + Math.sin(e.t * 12) * 2, -58, 5, 9, '#d8596b');
}

/** Where somebody on patrol can see, painted on the floor. */
function gaze(p: Pen, e: Env, a: Actor): void {
  if (a.kind !== 'matron' && a.kind !== 'copper') return;
  if (a.mode === 'stroll' || a.mode === 'leave') return;
  const look = a.mode === 'look'; const f = a.facing; const reach = LOOK_RANGE * (look ? 1 : 0.35);
  p.fade(look ? 0.34 + 0.06 * Math.sin(e.t * 9) : 0.18, () => p.poly([[a.x, a.y - 14], [a.x + f * reach, a.y - 190 * (reach / LOOK_RANGE)], [a.x + f * reach * 1.04, a.y], [a.x + f * reach, a.y + 150 * (reach / LOOK_RANGE)], [a.x, a.y + 10]], look ? '#ffd45e' : '#fff3c4'));
}

function drawYou(p: Pen, e: Env, w: Wardrobe, x: SceneExtras): void {
  const sim = e.sim; const you = sim.player; const speed = Math.hypot(you.vx, you.vy); const moving = Math.min(1, speed / 260);
  const def = you.fill ? sim.venue.stations[you.fill.station]! : null; const climb = def?.good === 'bear' ? you.fill!.level * 112 : 0;
  let pose: Pose = you.hands[0] || you.hands[1] ? 'hold' : 'stand'; let face: Face = 'ok'; let lean = 0;
  if (you.downMs > 0) { pose = 'fall'; face = 'shock'; } else if (you.scoldedMs > 0) { pose = 'slump'; face = 'worried'; } else if (climb) { pose = 'reach'; face = 'effort'; } else if (you.fill || you.busyMs > 0) { if (pose === 'stand') pose = 'work'; face = 'effort'; } else if (you.dashMs > 0) { face = 'effort'; lean = Math.sign(you.vx || you.facing) * 0.24; } else if (you.skidMs > 0) { face = 'shock'; lean = Math.sin(e.t * 30) * 0.16; } else if (you.clingMs > 0) face = 'worried';
  else if (sim.act === 3) face = 'effort'; else if (sim.tally.streak >= 5) face = 'happy';
  if (face === 'effort' && !you.fill && you.dashMs <= 0) face = sim.act === 3 ? 'worried' : 'ok';
  if (sim.shot.phase === 'count' && Math.hypot(you.x - 860, you.y - 570) < 130) { pose = 'cheer'; face = 'joy'; }
  lean += moving * 0.045 * Math.sign(you.vx);
  const h = HEIGHT * 1.05 * depth(you.y) * (1 - x.poke * 0.05);
  // A light on the floor: this one is you.
  p.fade(0.5, () => p.ell(you.x, you.y + 2, 50, 15, '#fff6cf')).ring(you.x, you.y + 2, 50 + x.poke * 16, 15 + x.poke * 5, '#fff6cf', 3.5);
  drawFolk(p.ctx, {
    x: p.X(climb ? 334 : you.x), y: p.Y(you.y - climb), h: h * p.s, look: w.you(), pose, face, turn: you.facing * (moving > 0.2 ? 1 : 0.45), t: e.t, seed: 5, stride: you.stride, moving, lean, talking: false,
    ...(you.downMs > 0 ? {} : { left: carry(you.hands[0]), right: carry(you.hands[1]) }) as object,
  });
  if (you.downMs > 0) for (let i = 0; i < 4; i++) { const a = e.t * 6 + i * 1.57; p.ell(you.x - you.facing * 74 + Math.cos(a) * 34, you.y - 62 + Math.sin(a) * 10, 5, 5, '#ffe07a'); }
}

/** Close up on what is in your hands while the button is down: where it is, and where to stop. */
function closeUp(p: Pen, e: Env): void {
  const fill = e.sim.player.fill; if (!fill) return;
  const def = e.sim.venue.stations[fill.station]!; const good = def.good!; const slack = e.sim.config.pourSlack; const now = fill.level >= 1 - slack * 1.6; const over = fill.level > 1 + slack;
  const x = def.x + (def.x > 1300 ? -150 : 150); const y = def.y - 120; const r = 84; const shake = over ? Math.sin(e.t * 60) * 3 : 0;
  p.poly([[def.x + (x > def.x ? 24 : -24), def.y - 104], [x, y - 24], [x, y + 24]], INK).ell(x + shake, y, r + 6, r + 6, INK).ell(x + shake, y, r, r, over ? '#ffd2b8' : now ? '#dff5cf' : '#fdf8ea');
  const liquid = isDrink(good);
  if (good === 'guitar') { p.ring(x, y + 26, 56, 56, INK, 5, Math.PI, Math.PI * 2).ring(x, y + 26, 56, 56, '#4fae5a', 13, Math.PI * 1.43, Math.PI * 1.62); const a = Math.PI + fill.level * Math.PI * 0.5; p.line([[x, y + 26], [x + Math.cos(a) * 52, y + 26 + Math.sin(a) * 52]], '#c5352c', 7).ell(x, y + 26, 9, 9, INK); drawGood(p, 'guitar', x, y + 76, 44); } else if (good === 'bear') { drawGood(p, 'bear', x + 6, y - 6, 66); const hy = y + 66 - fill.level * 58; p.line([[x - 10, y + 84], [x - 4, hy + 10]], '#a9835a', 24).ell(x - 4, hy, 16, 14, e.sim.player ? '#d9a27a' : INK); for (const o of [-10, -3, 4]) p.line([[x - 4 + o, hy - 4], [x - 4 + o * 1.3, hy - 20]], '#d9a27a', 6); } else if (liquid) {
    const S = 128; const H = ({ bitter: 0.98, stout: 1, medicine: 0.66, squash: 0.8 } as Partial<Record<GoodId, number>>)[good] ?? 0.8;
    if (good === 'tea' || good === 'perfume' || good === 'flask') { // a plain glass-sided view, so the level can be read
      const c = SPLASH[good]!; const top = y - 46; const bot = y + 54; const f = Math.min(1.12, fill.level); const ly = bot - 82 * f; p.poly([[x - 40, top], [x + 40, top], [x + 30, bot], [x - 30, bot]], good === 'tea' ? '#f3ead6' : '#e6f0f4'); const k = 30 + 10 * ((bot - ly) / 100); p.poly([[x - k, ly], [x + k, ly], [x + 30, bot], [x - 30, bot]], c).ell(x, ly, k, 6, shadeColor(c, 1.2)).line([[x - 40, top], [x - 30, bot], [x + 30, bot], [x + 40, top]], INK, 5); if (good === 'tea') p.ring(x + 46, y, 15, 19, INK, 5, -1.5, 1.5);
      band(p, x, bot - 82, 82 * slack, 48);
    } else { drawGood(p, good, x, y + 64, S, { full: fill.level }); band(p, x, y + 64 - S * 0.04 - S * (H - 0.16), S * (H - 0.16) * slack, 48); }
    p.line([[x, y - 78], [x, y - 40]], SPLASH[good]!, 8);
  } else { drawGood(p, good, x, y + 60, 118, { full: fill.level }); const R = good === 'ball' ? 0.44 : 0.4; const cy = good === 'ball' ? y + 60 - 118 * R : y + 60 - 59 + 118 * (0.12 - 0.4); p.ring(x, cy, 118 * R * (good === 'ball' ? 1 : 0.9), 118 * R * (good === 'ball' ? 1 : 1.1), now && !over ? '#3f9a4a' : '#8a8172', 6); }
}
function band(p: Pen, x: number, y: number, half: number, w: number): void { p.fade(0.45, () => p.rect(x - w, y - half * 1.7, w * 2, half * 3.3, '#4fae5a')).line([[x - w - 6, y], [x + w + 6, y]], '#c5352c', 3.5); }

const MOODS = ['#c94a33', '#f0a83c', '#fffaf0'] as const;
/** What they want, over their heads. Cream when they are easy, amber, then red and shaking. */
function thought(p: Pen, e: Env, x: number, y: number, goods: readonly { good: GoodId; bow: boolean }[], left: number, lit: boolean, faint = false): Box | null {
  if (!goods.length) return null;
  const colour = left > 0.5 ? mixColor(MOODS[1], MOODS[2], (left - 0.5) / 0.3) : mixColor(MOODS[0], MOODS[1], left / 0.36);
  const S = lit ? 62 : 56; const w = goods.length * (S + 8) + 22; const h = S + 24; const shake = left < 0.22 ? Math.sin(e.t * 42) * 3 : 0; const cx = Math.max(e.x0 + w / 2 + 6, Math.min(e.x1 - w / 2 - 6, x)) + shake; const cy = Math.max(e.y0 + h / 2 + 8, y - h / 2 - 20);
  p.fade(faint ? 0.55 : 1, () => {
    const edge = lit ? '#1f7a3a' : INK; const g = lit ? 6 : 4;
    p.ell(x, y + 2, 5 + g / 2, 5 + g / 2, edge).ell(x, y + 2, 5, 5, colour).ell(x + 3, y - 12, 8 + g / 2, 7 + g / 2, edge).ell(x + 3, y - 12, 8, 7, colour);
    p.rect(cx - w / 2 - g, cy - h / 2 - g, w + g * 2, h + g * 2, edge, 30).rect(cx - w / 2, cy - h / 2, w, h, colour, 27);
    goods.forEach((g2, i) => drawWish(p, g2.good, cx + (i - (goods.length - 1) / 2) * (S + 8), cy + S / 2, S, g2.bow));
  });
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

function arrow(p: Pen, e: Env, x: number, y: number, colour = '#ffe07a'): void { const b = Math.abs(Math.sin(e.t * 5)) * 9; p.poly([[x - 19, y - 34 - b], [x + 19, y - 34 - b], [x, y - 6 - b]], INK).poly([[x - 13, y - 31 - b], [x + 13, y - 31 - b], [x, y - 12 - b]], colour); }

export function drawScene(ctx: CanvasRenderingContext2D, e: Env, w: Wardrobe, x: SceneExtras, effects: () => void): void {
  const p = new Pen(ctx); const sim = e.sim; const room = ROOMS[sim.venue.id];
  room.back(p, e);
  streakLights(p, e);
  for (const q of sim.puddles) { if (q.t > 90000) continue; const k = Math.min(1, q.t / 220) * Math.min(1, (8000 - q.t) / 900); const c = SPLASH[q.good] ?? '#8cc4de'; p.blob([[q.x - q.r * 1.3 * k, q.y - 12 * k], [q.x - 10, q.y - 27 * k], [q.x + q.r * 1.35 * k, q.y - 15 * k], [q.x + q.r * 1.05 * k, q.y + 17 * k], [q.x - 6, q.y + 25 * k], [q.x - q.r * 1.15 * k, q.y + 13 * k]], c).ell(q.x - 14 * k, q.y - 6 * k, 18 * k, 4 * k, 'rgba(255,255,255,0.55)'); }
  for (const a of sim.trouble.actors) gaze(p, e, a);

  const focus: Focus | null = e.ending || sim.player.fill ? null : focusOf(sim);
  const things: Thing[] = [...room.things(e)];
  if (!e.ending) for (const q of sim.people) things.push({ y: q.y + (q.state === 'waiting' || q.state === 'happy' ? 0 : 0.2), draw: (pen) => drawPerson(pen, e, w, q) });
  if (!e.ending) for (const a of sim.trouble.actors) things.push({ y: a.y + 0.1, draw: (pen) => drawActor(pen, e, w, a) });
  if (!e.ending) things.push({ y: sim.player.y + 0.3, draw: (pen) => drawYou(pen, e, w, x) });
  if (sim.venue.flow === 'takes') things.push({ y: 847, draw: (pen) => director(pen, e, w) });
  if (sim.venue.flow === 'shots') things.push({ y: 566, draw: (pen) => { const shot = sim.people.find((q) => q.kind === 'shot'); shot?.given.forEach((g, i) => drawGood(pen, g, 936 - i * 158, 574, 88)); } });
  things.sort((a, b) => a.y - b.y).forEach((t) => t.draw(p));
  for (const s of sim.slides) { drawGood(p, s.good, s.x, 324, 58); p.fade(0.35, () => p.line([[s.x - 90, 312], [s.x - 34, 312]], '#ffffff', 6).line([[s.x - 70, 298], [s.x - 34, 298]], '#ffffff', 4)); }

  effects();
  room.front?.(p, e);
  if (x.flicker > 0) p.fade(x.flicker * 0.5 * (Math.sin(e.t * 50) > 0 ? 1 : 0.2), () => p.rect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0, '#060814'));

  const taken: Box[] = [];
  // Above everything: what people are thinking, because that is what you are working from.
  if (!e.ending) {
    for (const q of [...sim.people].sort((a, b) => a.y - b.y)) {
      const early = q.state === 'coming' && q.kind === 'regular' && sim.config.knowsRegular;
      if (q.state !== 'waiting' && !early) continue;
      const wants = q.wants.filter((g) => !g.done); const kid = sim.venue.kids ? 0.76 : 1; const pose = sim.spots[q.spot]?.pose;
      const top = q.kind === 'shot' ? q.y - 158 : locked(q) ? 178 : q.y - HEIGHT * depth(q.y) * kid * (pose === 'stand' || early ? 1.06 : 0.92);
      const box = thought(p, e, q.x, top, wants, early ? 1 : clamp01(q.patience / q.patienceMax), focus?.kind === 'give' && focus.person === q, early);
      if (box) taken.push(box);
    }
    if (focus?.kind === 'station') { const s = sim.venue.stations[focus.station]!; arrow(p, e, s.x, s.y - HEIGHT * depth(s.y) * 1.05); } else if (focus?.kind === 'clear') { const s = sim.spots[focus.spot]!; arrow(p, e, s.x + 66, s.y - 78); } else if (focus?.kind === 'shoo') { const mum = sim.trouble.actors.find((a) => a.kind === 'mum'); if (mum) arrow(p, e, mum.x, mum.y - 190); }
    if (sim.trouble.actors.some((a) => a.kind === 'thief' && (a.mode === 'take' || a.mode === 'sneak'))) { const d = sim.venue.door; p.ring(d.x - 4, d.y + 36, 66 + Math.sin(e.t * 9) * 6, 20, '#ff7a4a', 6); arrow(p, e, d.x, d.y - 30, '#ff7a4a'); }
    if (sim.dark) arrow(p, e, 1370, 172, '#ff7a4a');
    if (sim.shot.phase === 'count' && Math.hypot(sim.player.x - 860, sim.player.y - 570) >= 130) { p.ring(860, 584, 74, 22, '#ec4b8c', 6); arrow(p, e, 860, 420, '#ec4b8c'); }
    for (const go of sim.errands) p.ring(go.x, go.y, 24 + Math.sin(e.t * 9) * 3, 8, '#ffffff', 3.5);
    closeUp(p, e);
  }
  if (sim.act === 3 && !e.ending) { const k = 0.16 + 0.07 * Math.sin(e.t * 9); for (const [a, b, c, d] of [[e.x0, e.y0, 40, e.y1 - e.y0], [e.x1 - 40, e.y0, 40, e.y1 - e.y0], [e.x0, e.y1 - 24, e.x1 - e.x0, 24]] as const) p.fade(k, () => p.rect(a, b, c, d, '#ff8a3c')); }
  if (sim.shot.phase === 'after' && sim.shot.t < 160 && sim.shot.last === 'good' || sim.shot.phase === 'ready' && sim.shot.t < 160 && sim.shot.last !== 'none') p.fade(0.8 * (1 - sim.shot.t / 160), () => p.rect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0, '#ffffff'));
  if (x.said && !e.ending) speech(ctx, e, x.said, taken);
  if (x.ending) finale(p, e, w, x.ending);
}

/** Next to whoever is speaking, on whichever side hides least of what other people want. */
function speech(ctx: CanvasRenderingContext2D, e: Env, s: Said, taken: readonly Box[]): void {
  const person = e.sim.people.find((q) => q.id === s.who); const actor = s.who < 0 ? e.sim.trouble.actors.find((a) => a.kind !== 'dog' && a.kind !== 'fan') : undefined; const at0 = person ?? actor ?? s; const x = Math.max(60, Math.min(1540, at0.x)); const y = at0.y; const k = depth(y) * (e.sim.venue.kids && person ? 0.76 : 1);
  const headY = y - HEIGHT * k * (person && e.sim.spots[person.spot]?.pose !== 'stand' ? 0.72 : 0.84); const font = 24; const w = Math.min(270, s.text.length * 13.5 + 36); const h = s.text.length * 13.5 + 36 > 270 ? 88 : 58;
  let best = { x: x + 58, y: headY - 26 }; let least = Infinity;
  for (const [ox, oy, cost] of [[58, -26, 0], [-58 - w, -26, 1], [58, 44, 300], [-58 - w, 44, 301], [-w / 2, -h - 62, 200], [40, -h - 70, 210], [-w - 40, -h - 70, 211]] as const) {
    const at = { x: Math.max(e.x0 + 20, Math.min(e.x1 - w - 20, x + ox)), y: Math.max(e.y0 + 60, headY + oy) }; const mine = { x: at.x, y: at.y, w, h };
    const hidden = taken.reduce((sum, b) => sum + overlap(mine, b), 0) + cost + (at.x < x && at.x + w > x && at.y + h > headY - 30 && at.y < headY + 60 ? 6000 : 0);
    if (hidden < least) { least = hidden; best = at; }
  }
  const above = best.y + h < headY - 20;
  drawSpeechBubble(ctx, { x: best.x, y: best.y, text: s.text, fontSize: font, maxWidth: 270, tailX: above ? x : x + (best.x > x ? 34 : -34), tailY: above ? headY - 34 : headY + 6, alpha: Math.min(1, (SAY_MS - s.t) / 220), pop: 0.6 + 0.4 * Math.min(1, s.t / 120) });
}
interface Box { x: number; y: number; w: number; h: number }
const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

function director(p: Pen, e: Env, w: Wardrobe): void {
  const rolling = e.sim.take.phase === 'rolling'; const worst = Math.min(1, ...e.sim.people.filter((q) => q.state === 'waiting' && !locked(q)).map((q) => q.patience / q.patienceMax));
  drawFolk(p.ctx, { x: p.X(613), y: p.Y(844), h: 178 * p.s, look: w.director(), pose: 'sit', face: rolling ? (e.sim.take.good ? 'joy' : 'shock') : worst < 0.35 ? 'worried' : worst < 0.6 ? 'bored' : 'ok', turn: 0.8, t: e.t, seed: 3, shadow: false, tapping: worst < 0.6, talking: rolling && e.sim.take.t < 500, right: (q, x, y) => q.poly([[x, y - 0.05], [x + 0.2, y - 0.14], [x + 0.2, y + 0.07], [x, y + 0.02]], '#c5352c').ell(x + 0.2, y - 0.035, 0.03, 0.105, '#f4eedc') });
}

// ---------------------------------------------------------------------------------------------------------------------
// The door shuts

export const endingOf = (score: number): 'triumph' | 'survived' | 'shambles' => (score >= 0.7 ? 'triumph' : score >= 0.4 ? 'survived' : 'shambles');
const LAST_WORDS = { triumph: 'Same time tomorrow?', survived: 'Well. We’re still standing.', shambles: 'We never speak of this.' } as const;

function finale(p: Pen, e: Env, w: Wardrobe, end: { t: number; score: number }): void {
  const kind = endingOf(end.score); const sim = e.sim; const k = clamp01(end.t / 260); const rise = (1 - (1 - k) * (1 - k)); const floor = 868 + (1 - rise) * 60; const t = e.t;
  // The lights go down on the room and come up on you.
  p.fade(0.7 * rise, () => p.rect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0, kind === 'shambles' ? '#141826' : '#2a1a12'));
  p.fade(0.4 * rise, () => p.poly([[720, e.y0], [880, e.y0], [1220, 890], [380, 890]], kind === 'shambles' ? '#8fa3c4' : '#ffd98a')).fade(0.5 * rise, () => p.ell(800, 868, 460, 50, kind === 'shambles' ? '#6b7a9a' : '#ffd98a'));
  const you = w.you(); const goods = sim.venue.stations.flatMap((s) => (s.good ? [s.good] : [])); const kid = sim.venue.kids ? 0.72 : 1;
  const crowd = sim.people.filter((q) => q.kind !== 'shot').slice(0, 6); const cast = (n: number, spread: number, pose: (i: number) => Pose, face: Face): void => {
    for (let i = 0; i < n; i++) { const q = crowd[i]; const side = i % 2 ? 1 : -1; const at = 800 + side * (spread + Math.floor(i / 2) * 170); const look = q ? w.person(q) : null; if (!look) continue; drawFolk(p.ctx, { x: p.X(at), y: p.Y(floor - 26 + Math.floor(i / 2) * 10), h: 350 * kid * p.s, look, pose: pose(i), face, turn: -side * 0.6, t: t + i, seed: i * 31, ...(pose(i) === 'hold' ? { right: gift(goods[i % goods.length])! } : {}) }); }
  };
  if (kind === 'triumph') {
    cast(6, 215, (i) => (i % 3 === 0 ? 'cheer' : 'clap'), 'joy');
    if (!crowd.length) sim.shot.photos.slice(-6).forEach((_, i) => p.turned(430 + i * 150, 250 + (i % 2) * 46, Math.sin(i * 3) * 0.15, (q) => { q.rect(-56, 0, 112, 136, '#ffffff', 3).rect(-46, 10, 92, 90, '#f7c0d4').ell(0, 58, 24, 27, you.skin).ring(0, 60, 12, 10, INK, 4, 0.3, 2.84); }));
    drawFolk(p.ctx, { x: p.X(800), y: p.Y(floor - Math.abs(Math.sin(t * 6)) * 26), h: 440 * p.s, look: you, pose: 'cheer', face: 'joy', turn: 0.1, t, seed: 5, left: gift(goods[0])!, right: gift(goods[1])! });
    for (let i = 0; i < 46; i++) { const y = e.y0 + ((dab(i, 1) * 900 + end.t * (0.3 + 0.3 * dab(i, 2))) % (e.y1 - e.y0)); p.turned(e.x0 + dab(i, 3) * (e.x1 - e.x0), y, t * 4 + i, (q) => q.rect(-8, -5, 16, 10, ['#ff5a7a', '#ffd45e', '#5bd0d4', '#9be27a', '#ffffff'][i % 5]!)); }
  } else if (kind === 'survived') {
    // Feet up on a crate, cup of tea, one long breath out.
    p.rect(700, floor - 118, 200, 118, '#7a5230', 6).rect(708, floor - 110, 184, 46, '#94683e', 4).rect(708, floor - 56, 184, 46, '#94683e', 4);
    const breath = Math.sin(end.t / 330); drawFolk(p.ctx, { x: p.X(800), y: p.Y(floor), h: 430 * p.s, look: you, pose: 'sit', face: end.t < 800 ? 'effort' : 'happy', turn: 0.35, t: t * 0.6, seed: 5, right: (q, x, y) => drawGood(q, 'tea', x + 0.05, y + 0.06, 0.2) });
    for (let i = 0; i < 4; i++) { const b = (end.t / 900 + i / 4) % 1; p.fade((1 - b) * 0.6, () => p.ell(890 + b * 110, floor - 300 - b * 24 + breath * 3, 12 + 22 * b, 9 + 15 * b, '#ffffff')); }
    cast(2, 300, () => 'wave', 'happy'); p.poly([[1010, floor + 6], [1060, floor - 8], [1120, floor + 8], [1070, floor + 20]], '#e8dcc0').line([[984, floor], [968, floor - 210]], '#a9743f', 9).poly([[950, floor], [1002, floor], [996, floor - 44], [962, floor - 44]], '#e2c25a');
  } else {
    // Everything that could go over has gone over.
    p.blob([[470, floor], [640, floor - 22], [860, floor - 14], [1120, floor - 20], [1140, floor + 18], [800, floor + 34], [480, floor + 22]], SPLASH[goods.find((g) => isDrink(g)) ?? 'tea'] ?? '#8cc4de');
    for (let i = 0; i < 9; i++) p.turned(500 + i * 78, floor - 8 + (i % 3) * 9, (dab(i, 5) - 0.5) * 3.4, (q) => drawGood(q, goods[i % goods.length]!, 0, 34, 74));
    p.turned(790, floor - 58, 0.05, (q) => q.rect(-88, -58, 176, 112, '#5e4630', 6).rect(-80, -50, 160, 44, '#7a5c3e', 4).rect(-80, 2, 160, 44, '#7a5c3e', 4));
    drawFolk(p.ctx, { x: p.X(800), y: p.Y(floor - 6), h: 430 * p.s, look: you, pose: 'sit', face: end.t < 500 ? 'shock' : 'sad', turn: -0.2, t: t * 0.6, seed: 6 });
    drawGood(p, goods[0]!, 795, floor - 372 + Math.min(1, end.t / 420) * 44, 84);
    // The one who always forgives you.
    const pal = crowd[0]; if (pal) drawFolk(p.ctx, { x: p.X(1010), y: p.Y(floor - 10), h: 350 * kid * p.s, look: w.person(pal), pose: 'hug', face: 'happy', turn: -0.8, t, seed: 9 });
  }
  const c = p.ctx; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 58px Georgia, "Times New Roman", serif'; c.lineJoin = 'round'; c.lineWidth = 12; c.strokeStyle = '#1a120c'; c.fillStyle = '#fff3d6';
  p.fade(rise, () => { c.strokeText(LAST_WORDS[kind], 800, 168); c.fillText(LAST_WORDS[kind], 800, 168); });
}
