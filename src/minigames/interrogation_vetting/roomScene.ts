/** The Room — across the table: two of them, a folder, a notebook, your wrists. Drawn from what the simulation says. */
import type { RandomStream } from '../../engine/rng';
import { Living, castPerson, drawChest, drawHead, inShade, otherSkin, type Clothes, type Feeling, type Person } from './face';
import { drawHand, drawSleeve } from './hands';
import { drawIcon } from './icons';
import type { InterrogationConfig } from './logic';
import type { RoomSim } from './roomSim';
import { drawRoom, drawStreet } from './rooms';
import { balloon, closeIn, drawPulse, drawThought, fade, glow, holdTag, line, oval, poly, rect, round, shadeColor, tapeReel, withAlpha, type Ctx, type Scene, type View } from './stage';
import type { Cue, Thought } from './core';
import { partingFor } from './words';

const DRESS: Readonly<Record<string, readonly [readonly Clothes[], readonly Clothes[]]>> = { police: [['suit', 'mac'], ['uniform']], vetting: [['tweed', 'suit'], ['blouse', 'twinset', 'knit']], intel: [['suit', 'tweed'], ['knit', 'mac', 'twinset']], board: [['brass'], ['brass']], parole: [['twinset', 'blouse', 'tweed'], ['suit', 'knit']] };
const ease = (now: number, want: number, dt: number, ms: number): number => now + (want - now) * Math.min(1, dt / ms);

export class RoomScene implements Scene {
  private readonly them: Person[]; private readonly shade: Person[]; private readonly live: Living[]; private readonly you: Person; private readonly client: Person; private readonly clientLive = new Living(9);
  /** Eased places for everything that moves. */
  private slide = 0; private stand = 0; private loom = 0; private tap = 0; private lift = 0; private book = 0; private grip = 0; private warm = 0; private side = 0; private picked: { t: Thought; at: number } | null = null; private others: Thought[] = [];
  private pen = 0; private scribble = 0; private helper = 0; private jolt = 0; private counselT = 0;

  constructor(private readonly s: RoomSim, private readonly c: InterrogationConfig, rng: RandomStream) {
    const [a, b] = DRESS[c.skin.venue] ?? DRESS.police!; const y = c.year; const mixed = y < 1965 ? 0.04 : y < 1990 ? 0.18 : 0.38;
    const women = c.skin.venue === 'parole' ? 0.75 : c.skin.venue === 'board' ? (y > 1995 ? 0.35 : 0) : c.skin.venue === 'police' ? (y < 1975 ? 0.06 : 0.4) : y < 1970 ? 0.2 : 0.5;
    const first = castPerson(rng, { year: y, woman: women, age: [0.45, 0.85], clothes: a, mixed });
    // The second is as unlike the first as can be arranged: the other build, another age.
    const second = castPerson(rng, { year: y, woman: first.woman ? 0.1 : c.skin.venue === 'board' ? 0.1 : y < 1960 ? 0.35 : 0.7, age: first.age > 0.62 ? [0.12, 0.4] : [0.6, 0.95], clothes: b, mixed: mixed + 0.12 }, [first]);
    this.them = [first, second]; this.live = [new Living(3), new Living(7)];
    this.you = castPerson(rng, { year: y, age: [0.2, 0.5], clothes: c.skin.beside ? ['suit'] : ['open', 'knit'], mixed: 0.3 }, [first, second]);
    this.shade = this.them.map((p) => inShade(p));
    this.client = otherSkin(castPerson(rng, { year: y, age: [0.1, 0.6], clothes: c.skin.beside ? (c.skin.venue === 'parole' ? ['prison'] : ['open', 'leather']) : ['suit'], woman: c.skin.beside ? 0.15 : 0.4, mixed: 0.35 }, [first, second]), this.you);
  }

  cue(q: Cue): void {
    if (q.type === 'write') this.scribble = 1000; if (q.type === 'caught' || q.type === 'penstop') { this.scribble = 0; this.jolt = 1; } if (q.type === 'mended') this.helper = 1;
    if (q.type === 'think') { this.picked = null; }
    if (q.type === 'say') { const t = this.s.chosen; if (t) { this.picked = { t, at: 0 }; } }
  }

  /** What each face is doing about it. */
  private feel(): void {
    const s = this.s; const claim = s.beat?.kind === 'claim' && (s.phase === 'reply' || (s.phase === 'ask' && s.at > s.length * 0.35)); const real = s.beat?.kind === 'claim' && s.beat.real;
    for (const i of [0, 1]) {
      const L = this.live[i]!; const main = i === s.asker; let f: Feeling = s.doubt > 0.66 ? 'hard' : s.doubt > 0.42 ? 'doubtful' : i ? 'bored' : 'waiting'; const extra: Living['extra'] = {}; L.talking = false;
      if (!main) { f = s.phase === 'caught' ? 'smug' : s.doubt > 0.6 ? 'doubtful' : i ? 'bored' : 'waiting'; extra.turn = i ? -0.35 : 0.3; extra.gazeX = i ? -0.7 : 0.6; }
      else switch (s.phase) {
        case 'greet': f = 'warm'; break;
        case 'ask': L.talking = true; f = s.act === 1 ? 'warm' : s.beat?.kind === 'recall' ? 'doubtful' : i ? 'warm' : 'hard'; break;
        case 'reply': f = s.act === 1 ? 'warm' : s.beat?.kind === 'recall' ? 'doubtful' : 'waiting'; break;
        case 'speak': f = s.pulse.level > 0.5 ? 'doubtful' : 'waiting'; break;
        case 'react': f = s.tilt >= 0.9 ? 'shaken' : s.tilt > 0 ? 'warm' : s.tilt < -0.8 ? 'smug' : s.tilt < 0 ? 'doubtful' : 'writing'; if (this.scribble > 0 && s.tilt < 0.9) { f = 'writing'; } if (s.reply && s.at < 900) L.talking = true; break;
        case 'caught': f = 'stopped'; extra.turn = 0; L.talking = s.at > 420 && s.at < 1300; break;
        case 'coat': f = 'warm'; L.talking = s.at > 200; break;
        case 'stare': f = s.pulse.level > 0.45 ? 'hard' : 'stopped'; break;
        case 'enter': f = 'waiting'; extra.gazeX = 0.8; extra.turn = 0.4; break;
      }
      // The tell: somebody with a real paper looks at it. Somebody without one looks at you.
      if (claim && main) { if (real) { extra.gazeY = 0.95; extra.nod = 0.3; extra.gazeX = 0.55; extra.sweat = 0; f = 'waiting'; } else { extra.gazeY = 0; extra.gazeX = 0; extra.open = 1.02; extra.inner = 0.25; extra.outer = 0.45; extra.sweat = 0.25 + this.c.insight * 0.55; f = 'smug'; } }
      L.feeling = f; L.extra = extra;
    }
    this.clientLive.feeling = s.phase === 'caught' ? 'wince' : s.pulse.level > 0.45 ? 'shaken' : 'waiting'; this.clientLive.extra = { turn: 0.85, gazeX: 0.8 }; this.clientLive.talking = s.phase === 'speak' && s.at < 900;
    if (!this.c.skin.beside) { this.clientLive.talking = s.phase === 'caught' && s.asker === 2; this.clientLive.feeling = s.asker === 2 && s.phase === 'caught' ? 'hard' : 'waiting'; }
  }

  step(dt: number): void {
    const s = this.s; this.feel(); for (const l of this.live) l.step(dt); this.clientLive.step(dt);
    const claim = s.beat?.kind === 'claim' && (s.phase === 'reply' || s.phase === 'ask'); const real = s.beat?.kind === 'claim' && s.beat.real;
    this.slide = ease(this.slide, s.second ? 1 : 0, dt, 260); this.stand = ease(this.stand, s.act === 3 ? 1 : 0, dt, 300); this.loom = ease(this.loom, s.phase === 'stare' ? 1 : s.phase === 'reply' ? 0.3 : 0, dt, 700);
    this.tap = claim && !real ? this.tap + dt / 1000 : 0; this.lift = ease(this.lift, s.folderOpen ? 1 : claim && real ? 0.34 + 0.05 * Math.sin(s.ms / 300) : 0, dt, 130); this.book = ease(this.book, s.phase === 'caught' && s.clash ? 1 : 0, dt, 110);
    this.grip = ease(this.grip, s.pulse.live ? 1 : 0, dt, 110); this.warm = ease(this.warm, s.tilt, dt, 260); this.side = ease(this.side, s.away, dt, 90); this.helper = ease(this.helper, s.counsel || this.c.skin.beside ? 1 : 0, dt, 300); this.jolt *= Math.exp(-dt / 200);
    this.scribble = Math.max(0, this.scribble - dt); if (this.scribble > 0) this.pen += dt / 1000;
    if (s.phase === 'reply') this.others = s.thoughts; if (this.picked) { this.picked.at += dt; if (this.picked.at > 420) this.picked = null; }
    if (s.counsel) this.counselT += dt;
  }

  draw(c: Ctx, v: View): void {
    const s = this.s; if (v.ending > 320) { this.last(c, v); return; }
    const cam = this.side * 70; c.save(); if (Math.abs(this.warm) > 0.02) { c.translate(800, 450); c.rotate(this.warm * 0.014); c.scale(1.012, 1.012); c.translate(-800, -450); }
    c.save(); c.translate(-cam * 0.4 - this.slide * 20, 0); const L = drawRoom(c, { ...v, x0: v.x0 - 80, x1: v.x1 + 80 }, this.c.skin.venue, this.stand); c.restore();
    const lampX = 800 - cam * 0.5 + Math.sin(v.t * 0.9) * 7;
    if (this.c.skin.venue === 'police' && this.stand < 0.6) { line(c, '#1d1a18', 5, [800 - cam * 0.5, v.y0], [lampX, 34]); poly(c, '#2d4a3a', [lampX - 26, 22], [lampX + 26, 22], [lampX + 92, 74], [lampX - 92, 74]); oval(c, L.lamp, lampX, 74, 84, 10); }
    glow(c, lampX, 300, 620, L.lamp, 0.34 + this.warm * 0.12); poly(c, withAlpha(L.lamp, 0.07), [lampX - 84, 76], [lampX + 84, 76], [lampX + 430, 640], [lampX - 430, 640]);
    // Motes in the light.
    for (let i = 0; i < 18; i++) oval(c, withAlpha(L.lamp, 0.35), 520 + ((i * 97 + v.t * (9 + (i % 4) * 6)) % 560) - cam, 130 + ((i * 71 + v.t * (5 + (i % 3) * 4)) % 420), 2 + (i % 3));

    const up = this.stand * 26; const mainX = 800 - this.slide * 200 - cam; const secondX = v.x1 + 330 - this.slide * (v.x1 + 330 - 1050) - cam; const big = 1 + this.loom * (s.asker ? 0.03 : 0.09); const jolt = this.jolt * 10;
    this.person(c, 1, secondX, 285 - up, 122 * (s.asker === 1 ? 1 + this.loom * 0.09 : 1), s.asker === 1); this.person(c, 0, mainX, 268 - up - jolt, 144 * big, s.asker !== 1);
    this.table(c, v, L.table, mainX, secondX, cam);
    if (this.helper > 0.02) this.beside(c, v);
    this.mine(c, v);
    c.restore();
    closeIn(c, v, s.phase === 'stare' ? 0.5 : s.phase === 'caught' ? 0.75 : Math.max(0, s.doubt - 0.15) * 0.75, s.asker === 1 ? secondX : mainX, 330);
    if (this.warm > 0.05) { c.fillStyle = `rgba(255,205,110,${(this.warm * 0.13).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
    if (this.book > 0.02) this.turned(c, v);
    this.speech(c, v, mainX, secondX);
    if (s.phase === 'reply') for (const t of s.thoughts) drawThought(c, t, s.at, Math.min(1, s.at / s.length), v.t, -1);
    else if (this.picked) for (const t of this.others) { const k = this.picked.at / 420; c.save(); if (t.value !== this.picked.t.value) c.globalAlpha = Math.max(0, 1 - k * 3); else c.globalAlpha = 1 - k * k; drawThought(c, t, 999, 0, v.t, t.value === this.picked.t.value ? k : -1); c.restore(); }
    if (this.grip > 0.15) { drawPulse(c, s.pulse, v.t, 470, 792, 640); if (s.pulse.live) holdTag(c, 800, 690, v.t, s.pulse.grip > 0.5); }
    if (s.phase === 'reply' && s.beat?.kind === 'recall' && s.act < 3) this.pins(c, v);
    if (v.ending >= 0) { c.fillStyle = `rgba(10,8,8,${Math.min(1, v.ending / 300).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
  }

  private person(c: Ctx, i: number, x: number, y: number, r: number, lit: boolean): void {
    if (x > 1800 && this.slide < 0.02) return; const p = (lit ? this.them : this.shade)[i]!; const m = this.live[i]!.m; const breath = Math.sin(this.s.ms / 900 + i * 2) * 3; drawChest(c, p, x, y + breath, r, m, 5); drawHead(c, p, x, y + breath * 0.6, r, m);
    if (p.clothes === 'brass' || p.clothes === 'uniform') return;
    // A cigarette, while that was still thought good manners.
    if (this.c.year < 1978 && i === 0 && this.stand < 0.3) { const sx = x + r * 1.25; const sy = 610; for (let k = 0; k < 7; k++) { const q = (this.s.ms / 3600 + k / 7) % 1; oval(c, `rgba(230,228,220,${(0.2 * (1 - q)).toFixed(3)})`, sx + Math.sin(q * 7 + k) * 22 * q, sy - q * 330, 8 + q * 30, 7 + q * 22); } }
  }

  private table(c: Ctx, v: View, wood: string, mx: number, sx: number, cam: number): void {
    const s = this.s; const y = 612 + this.stand * 210; const venue = this.c.skin.venue; const W = v.x1 - v.x0;
    c.fillStyle = fade(c, 0, y, 0, v.y1, shadeColor(wood, 1.12), wood, shadeColor(wood, 0.55)); c.beginPath(); c.moveTo(v.x0, y + 14); c.lineTo(v.x0, v.y1 + 20); c.lineTo(v.x1, v.y1 + 20); c.lineTo(v.x1, y + 14); c.quadraticCurveTo(800, y - 12, v.x0, y + 14); c.fill();
    rect(c, 'rgba(255,255,255,0.14)', v.x0, y + 12, W, 4); for (let i = 0; i < 7; i++) line(c, 'rgba(0,0,0,0.09)', 3, [v.x0, y + 50 + i * 38], [800, y + 42 + i * 40], [v.x1, y + 52 + i * 38]);
    glow(c, 800 - cam, y + 90, 420, '#ffefc0', 0.2);
    c.save(); c.translate(-cam * 0.9, y - 612);
    this.props(c, v);
    // The folder. Everybody can see the folder.
    if (s.act >= 2) {
      const fx = 1020; const fy = 652; const skin = this.them[s.asker === 1 ? 1 : 0]!; const col = venue === 'police' ? '#c9a468' : venue === 'board' ? '#8a3a34' : venue === 'parole' ? '#7f9db5' : '#b9834e';
      poly(c, 'rgba(0,0,0,0.3)', [fx - 112, fy + 62], [fx + 138, fy + 58], [fx + 160, fy + 148], [fx - 128, fy + 152]); poly(c, shadeColor(col, 0.8), [fx - 110, fy + 52], [fx + 130, fy + 48], [fx + 152, fy + 136], [fx - 126, fy + 140]);
      if (this.lift > 0.03) { poly(c, '#f7f1e0', [fx - 100, fy + 56], [fx + 122, fy + 52], [fx + 142, fy + 130], [fx - 114, fy + 134]); if (this.lift > 0.2) { rect(c, '#4a4038', fx - 66, fy + 66, 74, 56); drawIcon(c, this.iconOfClaim(), fx - 28, fy + 94, 50); for (let i = 0; i < 4; i++) rect(c, '#8d8474', fx + 22, fy + 70 + i * 14, 86 - (i % 2) * 22, 5); } }
      const h = this.lift * 118; poly(c, col, [fx - 110, fy + 52], [fx + 130, fy + 48], [fx + 152 - h * 0.1, fy + 136 - h], [fx - 126 + h * 0.18, fy + 140 - h * 0.86]); c.strokeStyle = shadeColor(col, 0.5); c.lineWidth = 3; c.stroke(); if (this.lift < 0.5) { rect(c, withAlpha('#f4ead0', 0.9), fx - 40, fy + 74 - h * 0.6, 90, 30); rect(c, '#8a2f28', fx - 34, fy + 86 - h * 0.6, 66, 5); }
      // Tapping it, or lifting a corner to look: that is the whole of the art.
      const px = s.asker === 1 ? sx + cam * 0.9 + 60 : mx + cam * 0.9 + 190; const tapping = this.tap > 0; const down = tapping ? Math.max(0, Math.sin(this.tap * 15)) * 15 : 0; const wx = tapping ? fx + 14 : this.lift > 0.1 ? fx + 96 : fx + 52; const wy = tapping ? fy + 4 : fy + 30 - this.lift * 60;
      if (s.beat?.kind === 'claim' && (s.phase === 'ask' || s.phase === 'reply' || s.phase === 'react')) { drawSleeve(c, [px, 520], [px + 70, 590], [wx + 12, wy - 6], 58, skin.cloth, skin.shirt); drawHand(c, wx, wy, tapping ? 1.75 : 1.35, 92, skin.skin, tapping ? { curl: 0.85, point: 1 - down * 0.028, thumb: 0.5 } : { curl: 0.35, spread: 0.12, thumb: 0.7 }); if (tapping && down < 2) { line(c, 'rgba(255,246,220,0.8)', 4, [wx - 46, wy + 88], [wx - 64, wy + 80]); line(c, 'rgba(255,246,220,0.8)', 4, [wx + 26, wy + 92], [wx + 46, wy + 86]); } }
    }
    // The notebook, and the pen that stops.
    if (this.stand < 0.7) {
      const nx = mx + cam * 0.9 - 205; const ny = 668; const p = this.them[0]!; poly(c, 'rgba(0,0,0,0.28)', [nx - 78, ny + 6], [nx + 84, ny + 2], [nx + 104, ny + 96], [nx - 88, ny + 100]); poly(c, '#f5efdc', [nx - 78, ny - 4], [nx + 80, ny - 8], [nx + 98, ny + 86], [nx - 90, ny + 90]); for (let i = 0; i < 6; i++) oval(c, '#55504a', nx - 66 + i * 28, ny - 5, 4, 7);
      const rows = Math.min(5, Math.floor(this.pen * 1.4) % 6); for (let i = 0; i <= rows; i++) line(c, '#3c4658', 3, [nx - 66 - i * 2, ny + 14 + i * 14], [nx + (i === rows ? -60 + ((this.pen * 1.4) % 1) * 120 : 58 - (i % 2) * 20), ny + 13 + i * 14]);
      const w = this.scribble > 0 ? Math.sin(this.pen * 31) * 6 : 0; const tipX = nx - 60 + ((this.pen * 1.4) % 1) * 120 + w; const tipY = ny + 12 + rows * 14 + (this.scribble > 0 ? Math.cos(this.pen * 27) * 3 : -14 * (this.jolt > 0.1 ? 1 : 0.4)); drawSleeve(c, [mx + cam * 0.9 - 215, 510], [nx - 60, 570], [tipX + 6, tipY - 78], 58, p.cloth, p.shirt); drawHand(c, tipX + 4, tipY - 76, 1.35, 78, p.skin, { curl: 0.7, thumb: 0.75 }, true); line(c, '#1b2a4a', 9, [tipX, tipY], [tipX + 26, tipY - 66]); line(c, '#d9b45a', 5, [tipX, tipY], [tipX + 5, tipY - 13]);
    }
    c.restore();
  }
  private iconOfClaim(): 'letter' | 'bottle' | 'key' | 'cab' { const s = this.s; return (['letter', 'bottle', 'key', 'cab'] as const)[s.tally.bluffs % 4]!; }

  /** What the year and the building put on the table. */
  private props(c: Ctx, v: View): void {
    const y = this.c.year; const venue = this.c.skin.venue; const x = 232;
    if (venue === 'police' && y >= 1984 && y < 2012) { round(c, x - 96, 640, 210, 100, 10); c.fillStyle = '#2a2d30'; c.fill(); rect(c, '#15181a', x - 80, 654, 178, 56); tapeReel(c, x - 40, 682, 24, -v.t * 2.2); tapeReel(c, x + 56, 682, 24, -v.t * 2.2); oval(c, Math.floor(v.t * 1.6) % 2 ? '#ff4a3a' : '#7a221c', x + 96, 726, 6); }
    else if (venue === 'police' && y >= 2012) { round(c, x - 60, 670, 130, 44, 10); c.fillStyle = '#1c2024'; c.fill(); for (let i = 0; i < 9; i++) rect(c, '#63d08a', x - 46 + i * 11, 692 - 9 * Math.abs(Math.sin(v.t * 6 + i)), 6, 18 * Math.abs(Math.sin(v.t * 6 + i)) + 3); oval(c, Math.floor(v.t * 1.6) % 2 ? '#ff4a3a' : '#7a221c', x + 58, 682, 5); }
    else if (venue === 'parole') { c.fillStyle = 'rgba(205,228,236,0.55)'; round(c, x - 40, 610, 74, 112, 14); c.fill(); rect(c, 'rgba(160,205,222,0.7)', x - 36, 656 + Math.sin(v.t * 2) * 1.5, 66, 60); c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 3; round(c, x - 40, 610, 74, 112, 14); c.stroke(); for (const k of [60, 104]) { c.fillStyle = 'rgba(220,238,244,0.55)'; c.fillRect(x + k, 676, 32, 46); } }
    else if ((venue === 'vetting' || venue === 'board') && y >= 2000) { poly(c, '#3a3f45', [x - 96, 724], [x + 96, 724], [x + 80, 610], [x - 80, 610]); oval(c, '#7a838a', x, 668, 12); }
    else if (venue === 'intel') { round(c, x - 60, 660, 130, 60, 14); c.fillStyle = '#1b1817'; c.fill(); round(c, x - 78, 636, 166, 28, 14); c.fillStyle = '#2b2725'; c.fill(); oval(c, '#d9cfb8', x + 4, 692, 21); oval(c, '#1b1817', x + 4, 692, 8); }
    else { oval(c, '#d8cfb8', x, 714, 78, 17); oval(c, '#b9ae94', x, 712, 60, 12); round(c, x - 40, 640, 80, 72, 14); c.fillStyle = venue === 'police' ? '#e8e2cf' : '#dfe8ee'; c.fill(); c.strokeStyle = '#8d8470'; c.lineWidth = 3; c.stroke(); c.lineWidth = 9; c.strokeStyle = '#dcd5c0'; c.beginPath(); c.arc(x + 46, 674, 17, -1.4, 1.4); c.stroke(); oval(c, '#7a4a28', x, 644, 34, 7); for (let i = 0; i < 3; i++) { const q = (v.t * 0.5 + i / 3) % 1; oval(c, `rgba(245,240,230,${(0.34 * (1 - q)).toFixed(3)})`, x - 12 + i * 12 + Math.sin(q * 6 + i) * 9, 630 - q * 90, 7 + q * 9, 10 + q * 12); } }
    if (y < 1978 && venue !== 'parole') { const ax = 1330; oval(c, '#5f7f86', ax, 706, 58, 17); oval(c, '#324a50', ax, 702, 44, 11); line(c, '#f4efe2', 8, [ax - 8, 700], [ax + 42, 690]); oval(c, Math.sin(v.t * 3) > 0 ? '#ff8a3c' : '#c9502a', ax + 44, 690, 5); }
    else if (y >= 1978) { const ax = 1350; poly(c, '#f4f4ee', [ax - 26, 650], [ax + 26, 650], [ax + 19, 720], [ax - 19, 720]); oval(c, '#5a3a24', ax, 651, 25, 6); }
  }

  /** Whoever is next to you: your client, or the solicitor you were wise enough to ask for. */
  private beside(c: Ctx, v: View): void {
    const x = Math.max(v.x0 + 70, 40) - (1 - this.helper) * 330; const y = 610; c.save(); drawChest(c, this.client, x, y, 104, this.clientLive.m, 7); drawHead(c, this.client, x, y, 104, this.clientLive.m); c.restore();
    if (this.s.counsel && !this.c.skin.beside) { rect(c, '#4a2f1c', x + 96, 800, 150, 110); rect(c, '#d9b45a', x + 160, 812, 22, 14); }
  }

  /** Your own hands. The left one is flat on the table telling everybody how you are. */
  private mine(c: Ctx, v: View): void {
    const s = this.s; const beside = this.c.skin.beside; const g = this.grip; const shake = s.pulse.level * (1 - s.pulse.grip) * 6; const jx = Math.sin(v.t * 47) * shake; const b = v.y1 + 40; const fid = s.phase === 'reply' ? Math.sin(v.t * 5) * 3 : 0;
    const wrist = beside ? this.client : this.you; const cuff = beside ? this.client.cloth : '#f1ece0'; const cloth = beside ? this.client.cloth : s.act === 3 ? '#4a4d55' : this.you.cloth;
    const lx = 372 + g * 40 + jx; const ly = 838 - g * 20; drawSleeve(c, [130, b + 60], [230, 900], [lx - 24, ly + 8], 92, cloth, cuff); drawHand(c, lx, ly, -0.12 + fid * 0.003, 178, wrist.skin, { curl: s.phase === 'caught' ? 0.9 : 0.1 + g * 0.25 - 0.06 * Math.sin(v.t * 2), spread: 0.16, thumb: 0.5 });
    // The vein in the wrist, for those who know where to look.
    const beat = Math.max(0, Math.sin(v.t * (6 + s.pulse.level * 14))); if (g > 0.1) glow(c, lx + 18, ly, 70 + beat * 26, s.pulse.level > 0.4 ? '#ff5a3c' : '#9fd6b0', 0.4 * g);
    const p = s.pulse.grip; const rx = 1235 - g * 545 - p * 40 - jx * 0.4; const ry = 842 - g * 30 + p * 8; drawSleeve(c, [1480, b + 60], [1390 - g * 260, 912], [rx + 26, ry + 6], 92, s.act === 3 ? '#4a4d55' : this.you.cloth, '#f1ece0'); drawHand(c, rx, ry, Math.PI + 0.1 - g * 0.06, 178, this.you.skin, { curl: s.phase === 'caught' ? 0.85 : 0.18 + g * 0.35 + p * 0.3, spread: 0.12, thumb: 0.5 + g * 0.4 }, true);
    if (s.act === 3 && g < 0.5) { /* Your hat, or your keys: you were nearly out of here. */ c.save(); c.globalAlpha *= 1 - g * 2; if (this.c.year < 1966) { oval(c, '#3a322a', 1110, 860, 120, 24); round(c, 1040, 786, 140, 74, 30); c.fillStyle = '#4a4036'; c.fill(); rect(c, '#1f1a16', 1040, 838, 140, 14); } else drawIcon(c, 'key', 1090, 846, 84); c.restore(); }
  }

  /** Last answers, scribbled on the cuff, for people with a good memory. */
  private pins(c: Ctx, v: View): void {
    const said = this.s.known.filter((k) => k.said).sort((a, b) => b.order - a.order).slice(0, this.c.pins); said.forEach((k, i) => { const x = 180 + i * 64; const y = Math.min(v.y1 - 40, 872); c.save(); c.translate(x, y); c.rotate(-0.16 + i * 0.08); rect(c, 'rgba(0,0,0,0.3)', -25, -25, 56, 56); rect(c, '#fff2a8', -28, -28, 56, 56); drawIcon(c, k.said!.icon, 0, 0, 44, true); c.restore(); });
  }

  /** The notebook comes round to face you. Two pictures. They are not the same picture. */
  private turned(c: Ctx, v: View): void {
    const s = this.s; if (!s.clash) return; const k = this.book; c.save(); c.translate(800, 640 + (1 - k) * 160); c.rotate((1 - k) * 2.2 - 0.03); c.scale(0.4 + k * 0.6, 0.4 + k * 0.6); c.globalAlpha *= Math.min(1, k * 1.6);
    rect(c, 'rgba(0,0,0,0.45)', -262, -128, 544, 284); rect(c, '#f8f2df', -272, -140, 544, 280); for (let i = 0; i < 9; i++) line(c, 'rgba(90,120,160,0.25)', 2, [-262, -108 + i * 29], [262, -108 + i * 29]); line(c, 'rgba(190,60,50,0.4)', 3, [0, -140], [0, 140]); for (let i = 0; i < 13; i++) oval(c, '#4a4642', -250 + i * 42, -138, 6, 11);
    drawIcon(c, s.clash.was.icon, -134, 0, 150); drawIcon(c, s.clash.now.icon, 134, 0, 150);
    const ring = Math.min(1, Math.max(0, (s.at - 260) / 260)); c.strokeStyle = '#c02a22'; c.lineWidth = 11; c.lineCap = 'round'; for (const [x, a] of [[-134, ring * 2], [134, ring * 2 - 1]] as const) if (a > 0) { c.beginPath(); c.ellipse(x, 0, 108, 98, 0.1, 0.4, 0.4 + Math.min(1, a) * 6.5); c.stroke(); } c.restore();
  }

  private speech(c: Ctx, v: View, mx: number, sx: number): void {
    const s = this.s; const pop = Math.min(1, 0.6 + s.at / 260); let text = ''; let who = s.asker;
    if (s.phase === 'ask' || s.phase === 'reply' || s.phase === 'coat') text = s.question; else if (s.reply && (s.phase === 'react' || s.phase === 'caught')) { if (s.phase !== 'caught' || s.at > 380) text = s.reply; } if (!text) return;
    const y = Math.max(v.y0 + 18, 24) + (v.t < 6.4 ? 96 : 0); if (who === 2) { balloon(c, text, 330, 330, [170, 560], { pop, size: 34, max: 360 }); return; } if (who === 1) balloon(c, text, 1385, y, [sx + 108, 225], { pop, max: 390 }); else balloon(c, text, Math.max(v.x0 + 246, mx - 440), y, [mx - 125, 240], { pop, max: 430 });
  }

  /** How it ended. */
  private last(c: Ctx, v: View): void {
    const a = Math.min(1, (v.ending - 320) / 260); const t = v.ending / 1000; const venue = this.c.skin.venue; const say = partingFor(venue)[v.end]; const p = this.them[0]!; const L = this.live[0]!;
    if (v.end === 'caught') {
      // Back in the chair.
      drawRoom(c, v, venue, 0); L.feeling = 'hard'; L.extra = {}; drawChest(c, p, 800, 260, 190, L.m, 5); drawHead(c, p, 800, 260, 190, L.m); rect(c, 'rgba(10,6,6,0.35)', v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); const olds = this.s.known.filter((k) => k.said); const clash = this.s.clash; const was = clash?.was ?? olds[0]?.said; const now = clash?.now ?? olds[0]?.topic.answers.find((x) => x !== olds[0]!.said);
      c.save(); c.translate(800, 690); c.rotate(-0.03); rect(c, '#f8f2df', -330, -170, 660, 360); if (was && now) { drawIcon(c, was.icon, -165, 0, 210); drawIcon(c, now.icon, 165, 0, 210); } c.strokeStyle = '#c02a22'; c.lineWidth = 15; c.lineCap = 'round'; for (const x of [-165, 165]) { c.beginPath(); c.ellipse(x, 0, 142, 130, 0.1, 0.4, 0.4 + 6.4 * Math.min(1, t * 1.6)); c.stroke(); } c.restore();
    } else if (v.end === 'clear') {
      drawStreet(c, v, false); const walk = t * 5; const y = 760 - t * 34; const k = 1 - t * 0.07; this.back(c, 800 + Math.sin(walk * 0.5) * 6, y, 190 * k, walk, false);
      if (venue === 'parole' || this.c.skin.beside) this.back(c, 930, y - 8, 178 * k, walk + 1.4, true); for (let i = 0; i < 5; i++) { const px = 520 + i * 120 + t * 90; const py = 180 + Math.sin(t * 9 + i) * 14 + i * 12; line(c, '#3f4650', 5, [px - 16, py - 8 * Math.sin(t * 16 + i)], [px, py], [px + 16, py - 8 * Math.sin(t * 16 + i)]); }
    } else if (venue === 'parole') {
      // Nobody is going anywhere. The bed, the window, the bars.
      const who = this.c.skin.beside ? this.client : this.you; const M = this.clientLive; M.feeling = 'sorry'; M.extra = { gazeY: 0.5 }; rect(c, '#59635f', v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); rect(c, '#414a47', v.x0, 560, v.x1 - v.x0, v.y1 - 560); for (let y = 0; y < 14; y++) line(c, 'rgba(0,0,0,0.14)', 3, [v.x0, v.y0 + y * 46], [v.x1, v.y0 + y * 46]);
      rect(c, '#1b2138', 1070, 110, 210, 150); oval(c, '#f3edd2', 1200, 170, 26); for (let i = 1; i < 4; i++) rect(c, '#2d3234', 1070 + i * 52, 110, 9, 150); poly(c, 'rgba(210,222,240,0.12)', [1070, 260], [1280, 260], [980, 900], [480, 900]); drawChest(c, who, 760, 430, 128, M.m, 5); drawHead(c, who, 760, 430, 128, M.m);
      const shut = Math.max(0, 1 - t * 3) * 900; for (let i = 0; i < 12; i++) { const x = v.x0 + 40 + i * ((v.x1 - v.x0) / 11.5) - shut; rect(c, '#1d2224', x, v.y0, 30, v.y1 - v.y0); rect(c, 'rgba(255,255,255,0.16)', x + 5, v.y0, 6, v.y1 - v.y0); } rect(c, '#1d2224', v.x0 - shut, 640, v.x1 - v.x0, 34);
    } else {
      drawStreet(c, v, true); const lx = 1130; rect(c, '#0c0c12', lx - 6, 210, 12, 440); poly(c, '#0c0c12', [lx - 26, 212], [lx + 26, 212], [lx + 14, 170], [lx - 14, 170]); glow(c, lx, 220, 330, '#ffd98a', 0.62); poly(c, 'rgba(255,217,138,0.13)', [lx - 22, 214], [lx + 22, 214], [lx + 190, 690], [lx - 190, 690]);
      this.back(c, 640, 790 - t * 26, 190, t * 5, false); // Somebody has not gone home.
      c.save(); const hx = 1130; oval(c, '#08080c', hx, 420, 40, 48); oval(c, '#08080c', hx, 392, 66, 11); round(c, hx - 34, 352, 68, 42, 14); c.fillStyle = '#08080c'; c.fill(); poly(c, '#08080c', [hx - 60, 480], [hx + 60, 480], [hx + 76, 690], [hx - 76, 690]); const ember = 0.6 + 0.4 * Math.sin(t * 6); oval(c, `rgba(255,120,50,${ember.toFixed(2)})`, hx - 40, 446, 5); c.restore();
    }
    const cell = v.end === 'doubt' && venue === 'parole'; balloon(c, say, v.end === 'caught' ? 1300 : cell ? 420 : 800, v.end === 'caught' ? 40 : 70, v.end === 'caught' ? [980, 250] : cell ? [v.x0 + 10, 330] : v.end === 'doubt' ? [1105, 400] : [800, 190], { size: 44, max: v.end === 'caught' ? 480 : 720, pop: Math.min(1, 0.6 + a * 0.4) });
    if (a < 1) { c.fillStyle = `rgba(10,8,8,${(1 - a).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
  }
  /** Somebody walking away from us, coat on. */
  private back(c: Ctx, x: number, y: number, h: number, walk: number, other: boolean): void {
    const p = other ? this.client : this.you; const coat = other ? '#6a5a44' : '#4a4d55'; const sw = Math.sin(walk); const u = h / 100; for (const k of [-1, 1]) { line(c, '#23222a', 20 * u, [x + k * 13 * u, y - 80 * u], [x + k * 13 * u, y - 6 * u - Math.max(0, k * sw) * 16 * u]); oval(c, '#17151a', x + k * 13 * u, y - 4 * u - Math.max(0, k * sw) * 16 * u, 13 * u, 7 * u); }
    c.beginPath(); c.moveTo(x - 34 * u, y - 176 * u); c.quadraticCurveTo(x, y - 196 * u, x + 34 * u, y - 176 * u); c.lineTo(x + 44 * u, y - 62 * u); c.lineTo(x - 44 * u, y - 62 * u); c.closePath(); c.fillStyle = coat; c.fill(); c.strokeStyle = shadeColor(coat, 0.5); c.lineWidth = 3; c.stroke(); line(c, shadeColor(coat, 0.6), 3, [x, y - 120 * u], [x, y - 62 * u]);
    for (const k of [-1, 1]) { line(c, shadeColor(coat, 0.85), 17 * u, [x + k * 36 * u, y - 168 * u], [x + k * 46 * u, y - 118 * u + k * sw * 7 * u], [x + k * 42 * u, y - 82 * u + k * sw * 14 * u]); oval(c, p.skin, x + k * 42 * u, y - 74 * u + k * sw * 14 * u, 8 * u); }
    rect(c, shadeColor(p.skin, 0.85), x - 9 * u, y - 200 * u, 18 * u, 18 * u); oval(c, p.hairColor, x, y - 214 * u, 20 * u, 24 * u); if (this.c.year < 1966 && !p.woman) { oval(c, '#3a322a', x, y - 222 * u, 34 * u, 7 * u); round(c, x - 20 * u, y - 246 * u, 40 * u, 24 * u, 8 * u); c.fillStyle = '#4a4036'; c.fill(); } else oval(c, shadeColor(p.skin, 0.9), x, y - 196 * u, 11 * u, 6 * u);
  }
}
