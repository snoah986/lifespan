/** The house, cut open like a doll's: the seller in the front room, the buyers in the dining room, and you in between with the key. */
import type { RandomStream } from '../../engine/rng';
import { byCity } from '../../world/countries';
import { shadeColor } from '../kit/palette';
import { character, extra, you } from './cast';
import type { Cue } from './core';
import { Living, drawPerson, type Mood, type Person } from './folk';
import type { NegotiationConfig } from './logic';
import { INK, Pen, clamp01, ease, fade, glow, lerp, rect, type Ctx } from './pen';
import { good, noteColours, pile, shine } from './props';
import { door, frame, landscape, pane, plant, town } from './rooms';
import type { HouseSim } from './sims';
import { Talk, prompt, type Scene, type View } from './stage';
import { HOUSE } from './words';

const FLOOR = 806; const S = 60; const HIP = FLOOR - 3.3 * S;
export class HouseScene implements Scene {
  private readonly me: Person; private readonly seller: Person; private readonly buyer: Person; private readonly spouse: Person; private readonly late: readonly Person[]; private readonly l = [1, 4, 7, 9, 11].map((n) => new Living(n)); private readonly talk = new Talk(); private t = 0; private line = 0.34; private stood = 0; private roam = 0; private open = 0; private covered = 0; private damp = 0; private meet = 0; private who: 0 | 1 = 0; private bluff = 0; private speaker: 0 | 1 | 2 = 0;
  spot: readonly [number, number] = [800, 620];
  constructor(private readonly sim: HouseSim, private readonly c: NegotiationConfig, cast: RandomStream) {
    this.me = you('house', c.year, cast); const theirs = sim.them.id; this.seller = character(theirs, c.year, cast, { age: 0.72, ...(theirs === 'pro' || theirs === 'friend' ? {} : { dress: 'cardigan', bow: false }) }); this.buyer = extra(c.year, cast, { woman: false, age: 0.3, build: 0.92, dress: 'coat', cloth: '#7a6a4a' }); this.spouse = extra(c.year, cast, { woman: true, age: 0.28, build: 0.95, dress: 'frock', cloth: '#c98a2f', tie: '#fbf3e2' });
    this.late = [extra(c.year, cast, { woman: true, dress: 'fur' }), extra(c.year, cast, { woman: false, hat: 'trilby', dress: 'coat' })]; this.speaker = 1; this.talk.say(['Is this the one with the key?'], 0, 0, true);
  }
  private asker(): 0 | 1 { return (this.sim.spell.look % 2) as 0 | 1; }
  cue(e: Cue): void {
    const s = this.sim; const say = (who: 0 | 1 | 2, l: readonly string[], f = false): void => { if (f || !this.talk.said) this.speaker = who; this.talk.say(l, 0, 0, f); };
    switch (e.type) {
      case 'spell': { const a = s.spell.ask; this.who = this.asker(); if (a && !a.last) { if (a.action === 'confirm') say(this.who, this.who === 0 ? HOUSE.seller : HOUSE.buyer, true); else if (a.action === 'alt') say(1, HOUSE.flaw, true); else say(0, HOUSE.stuck, true); } else if (s.spell.kind === 'hush') this.talk.said = null; break; }
      case 'good': say(this.who, HOUSE.answered, true); break; case 'bluff': say(1, HOUSE.came, true); break; case 'card': this.covered = 1; break; case 'twist': say(2, HOUSE.twist, true); break; case 'eager': say(s.pos < 0 ? 0 : 1, HOUSE.eager); break; case 'shake': say(1, HOUSE.hand, true); break; case 'gone': say(1, HOUSE.gone, true); break; default: break;
    }
    if (e.type === 'good' && s.lastAsk?.action === 'alt') this.covered = 1;
  }
  step(dt: number): void {
    const s = this.sim; this.t += dt / 1000; this.talk.step(dt); const a = s.ask; const w = s.wants; const near = (k: number): boolean => Math.abs(s.pos - k) < 0.4; const done = s.tally.deal; this.line = ease(this.line, s.tally.line, dt, 160);
    this.stood = ease(this.stood, w === -1 && !near(-1) ? 1 : 0, dt, 220); this.roam = ease(this.roam, done === false ? 1.6 : w === 1 && !near(1) ? 1 : 0, dt, 260); this.open = ease(this.open, s.twisted ? 1 : 0, dt, 250); this.meet = ease(this.meet, s.spell.kind === 'hand' && done !== false ? 1 : 0, dt, 420); this.bluff = ease(this.bluff, s.since.bluff < 1300 ? 1 : 0, dt, 130);
    if (s.spell.kind === 'ask' && s.spell.ask!.action === 'alt' && s.into < 60) this.covered = 0; this.damp = ease(this.damp, this.covered > 0 ? 0.3 : s.spell.kind === 'ask' && s.spell.ask!.action === 'alt' ? 1 : 0.35, dt, 300);
    const toMe = (from: number): number => (from < 0 ? 0.6 : -0.6); const good = s.since.good < 900; const bad = s.since.bad < 900; const speak = this.talk.speaking;
    const sellerMood: Mood = done === true ? 'moved' : done === false ? 'hard' : a?.action === 'back' || (s.spell.kind === 'ask' && s.spell.ask?.action === 'back') ? 'furious' : w === -1 ? (near(-1) ? 'warm' : 'worried') : a?.action === 'confirm' && this.who === 0 ? 'pleading' : s.spell.kind === 'twist' ? 'shocked' : bad ? 'hard' : good ? 'beaming' : s.hush ? 'ceiling' : 'listening';
    const buyerMood: Mood = done === true ? 'beaming' : done === false ? 'cold' : a?.action === 'alt' ? 'shocked' : a?.action === 'back' ? 'hard' : w === 1 ? (near(1) ? 'warm' : 'bored') : a?.action === 'confirm' && this.who === 1 ? 'pleading' : s.spell.kind === 'twist' ? 'worried' : bad ? 'smug' : good ? 'warm' : s.hush ? 'ceiling' : 'listening';
    const [me, sel, buy, sp, lt] = this.l as [Living, Living, Living, Living, Living]; me.set(done === true ? 'beaming' : done === false ? 'pained' : bad ? 'wince' : good ? 'beaming' : s.walking > 0.3 ? 'straining' : 'warm', { turn: 0.7 * s.facing, sweat: s.act === 3 ? 0.7 : 0 });
    sel.set(sellerMood, { turn: w === -1 && !near(-1) ? -0.5 : toMe(-1) }, speak && this.speaker === 0); buy.set(buyerMood, a?.action === 'alt' ? { turn: -0.6, gy: -0.6 } : { turn: w === 1 && !near(1) ? 0.7 : -0.6 }, speak && this.speaker === 1); sp.set(w === 1 && !near(1) ? 'cold' : a?.action === 'alt' ? 'shocked' : done ? 'beaming' : 'listening', { turn: -0.5 }); lt.set('beaming', { turn: 0.1 }, speak && this.speaker === 2); for (const l of this.l) l.step(dt);
  }
  draw(c: Ctx, v: View): void {
    const s = this.sim; const t = this.t; const y = v.year; const a = s.ask; const p = new Pen(c); const old = y < 1965; const mod = y >= 1995;
    // Outside: sky, neighbours, the roof.
    town(c, v, v.x0, v.y0, v.x1 - v.x0, 900 - v.y0); rect(c, '#7f9a62', v.x0, FLOOR + 20, v.x1 - v.x0, v.y1 - FLOOR); const brick = byCity(v.city, { london: '#a8573c', new_york: '#8a4a38', berlin: '#c9b48a' });
    p.poly([[24, 212], [150, v.y0 + 30], [1450, v.y0 + 30], [1576, 212]], '#5a4a48', INK, 6); for (let r = 0; r < 5; r++) for (let i = 0; i < 25; i++) { const yy = v.y0 + 44 + r * ((200 - v.y0) / 5); p.line([165 + i * 50 + (r % 2) * 25, yy], [[177 + i * 50 + (r % 2) * 25, yy + 12, 191 + i * 50 + (r % 2) * 25, yy]], '#453735', 3); } p.box(1180, v.y0 - 6, 90, 90, 0, brick, INK, 5); p.box(20, 204, 1560, 26, 0, '#e9e0cc', INK, 5); p.box(20, 228, 1560, FLOOR - 200, 0, brick, INK, 6);
    // Three rooms.
    const room = (x: number, w: number, paper: string, rail: string, kind: number): void => { c.fillStyle = fade(c, 0, 240, 0, FLOOR, shadeColor(paper, 1.06), shadeColor(paper, 0.88)); c.fillRect(x, 244, w, FLOOR - 244); c.save(); c.beginPath(); c.rect(x, 244, w, FLOOR - 244); c.clip(); if (kind === 1) for (let i = 0; i < w / 46; i++) p.box(x + i * 46, 244, 20, 460, 0, 'rgba(255,255,255,0.16)'); if (kind === 2) for (let i = 0; i < 60; i++) p.oval(x + (i % 10) * 62 + (Math.floor(i / 10) % 2) * 31, 280 + Math.floor(i / 10) * 72, 11, 15, 'rgba(255,240,200,0.28)').oval(x + (i % 10) * 62 + (Math.floor(i / 10) % 2) * 31, 296 + Math.floor(i / 10) * 72, 15, 5, 'rgba(60,90,60,0.2)'); c.restore(); rect(c, rail, x, FLOOR - 40, w, 40); rect(c, 'rgba(0,0,0,0.25)', x, FLOOR - 42, w, 3); rect(c, '#8f6238', x, FLOOR, w, 20); };
    room(38, 590, mod ? '#d9d4c6' : old ? '#a8b08a' : '#d08a4a', '#efe6d2', mod ? 0 : old ? 2 : 1); room(646, 308, mod ? '#ecebe4' : '#d9c08a', '#efe6d2', 0); room(972, 590, mod ? '#b9cfd0' : old ? '#c99a86' : '#8fa86a', '#efe6d2', mod ? 0 : 2);
    // Front room.
    pane(c, v, 74, 300, 150, 200, { curtain: mod ? '#8a8f98' : '#7a3a34' }); frame(c, 330, 290, 150, 120, '#c99a3f', landscape); p.box(430, 610, 170, 150, 2, '#d9cdb4', INK, 5).box(460, 650, 110, 156, 0, '#2a1c16', INK, 4); for (let i = 0; i < 5; i++) { const f = 26 + Math.sin(t * 8 + i * 2) * 12; p.shape([472 + i * 18, 800], [[478 + i * 18, 800 - f * 1.5, 486 + i * 18, 800]], i % 2 ? '#ffb03a' : '#ff7a3a'); } glow(c, 515, 770, 170, '#ff9a4a', 0.22); p.box(416, 596, 198, 18, 3, '#efe6d2', INK, 4); p.oval(515, 566, 28, 30, '#8a5a34', INK, 4).oval(515, 566, 20, 21, '#fbf6e6').line([515, 566], [[515, 552]], INK, 3).line([515, 566], [[524, 570]], INK, 3); for (const x of [446, 580]) p.shape([x - 9, 596], [[x - 18, 570, x, 560], [x + 18, 570, x + 9, 596]], '#4f7f9e', INK, 3);
    // Hall: stairs, the front door, the key on its hook.
    for (let i = 0; i < 7; i++) p.box(850 + i * 16, 560 - i * 44, 110 - i * 16, 44, 0, i % 2 ? '#b98a54' : '#a87a48', INK, 3); p.line([842, 560], [[948, 250]], '#6b4226', 9);
    door(c, 742, FLOOR, 430, byCity(v.city, { london: '#2f5a4a', new_york: '#8a2f2a', berlin: '#5a4a3a' }), Math.max(this.open, this.bluff), () => { if (s.twisted) { for (const i of [0, 1]) drawPerson(c, this.late[i]!, this.l[4]!.f, { x: 716 + i * 76, y: 655, s: 46, dir: 1, legs: 'stand', near: { x: 720 + i * 76, y: 560, hold: 'open' } }); for (let i = 0; i < 12; i++) p.line([640 + i * 18, 400 + ((t * 500 + i * 67) % 380)], [[634 + i * 18, 430 + ((t * 500 + i * 67) % 380)]], 'rgba(120,150,190,0.7)', 3); } });
    // Dining room, and what is wrong with it.
    pane(c, v, 1390, 300, 140, 190, { curtain: mod ? '#d9c9a0' : '#4f6a7a' }); const d = this.damp; p.faint(0.72, () => { p.shape([1060, 300], [[1060 + 130 * d, 270, 1090 + 130 * d, 340], [1100 + 170 * d, 420, 1080 + 60 * d, 450], [1050 - 20 * d, 480, 1050, 400]], '#7a7048').shape([1070, 320], [[1070 + 90 * d, 300, 1080 + 90 * d, 350], [1070 + 90 * d, 420, 1064, 400]], '#5a5a3a'); }); if (d > 0.7) for (const i of [0, 1, 2]) { const q = (t * 0.9 + i / 3) % 1; p.shape([1090 + i * 34, 420 + q * 260], [[1098 + i * 34, 436 + q * 260, 1090 + i * 34, 440 + q * 260], [1082 + i * 34, 436 + q * 260, 1090 + i * 34, 420 + q * 260]], '#8fb9c9', INK, 1.5); }
    if (this.covered) { const k = clamp01(s.since.card / 260); frame(c, 1044, lerp(100, 286, k), 190, 170, '#c99a3f', landscape); }
    p.oval(1290, 690, 210, 24, '#8a5a32', INK, 5).box(1276, 700, 28, 100, 0, '#6b4226', INK, 4); plant(c, 1230, 680, 34, t); new Pen(c, 1330, 676, 1).box(-28, -22, 56, 22, 4, '#f7f1e2', INK, 3);
    // Whoever is losing heart, and whoever is not.
    const m = this.meet; const sx = lerp(240 - this.stood * 60, 636, m); const sy = lerp(HIP + 14 * (1 - this.stood), HIP, m); p.shape([110, 800], [[96, 560, 140, 520], [250, 500, 270, 560], [262, 700], [380, 700], [384, 800]], shadeColor('#8a4f5a', 1), INK, 6).shape([96, 800], [[90, 660, 150, 660], [170, 680, 166, 800]], '#7a4450', INK, 5);
    const sh = s.tally.deal === true; const doing = a?.action === 'confirm' && this.who === 0; const [me, sel, buy, sp] = this.l as [Living, Living, Living, Living]; const q = 6 * Math.sin(t * 30) * (sh && s.since.good < 1200 ? 1 : 0);
    // You, at a trot.
    const ax = lerp(800 + s.pos * 320 - this.bluff * 60, 800, m); const f = s.facing; const walk = s.walking > 0.2; const hide = s.since.card < 500 && s.tally.cards > 0; const talkTo = s.since.good < 500; const agent = (): void => {
    if (m < 0.95) drawPerson(c, this.me, me.f, { x: ax, y: HIP - (walk ? Math.abs(Math.sin(s.stride * Math.PI * 2)) * 7 : 0) + m * 16, s: S, dir: f, lean: walk ? 0.13 : 0, breath: me.breath, legs: walk ? 'walk' : 'stand', stride: s.stride, near: hide ? { x: 1100, y: 420, hold: 'open' } : { x: ax + f * (talkTo ? 110 : 56), y: talkTo ? 500 : 590, hold: 'open' }, far: { x: ax + f * 74, y: 560, hold: 'grip' } }); else { drawPerson(c, this.me, me.f, { x: 800, y: HIP - 20, s: S * 1.04, dir: 1, breath: me.breath, legs: 'stand', near: { x: 690, y: 400, hold: 'open' }, far: { x: 905, y: 330 + Math.sin(t * 9) * 8, hold: 'fist' } }); good(c, 'keys', 912, 400 + Math.sin(t * 9) * 8, 62, y); }
    if (m < 0.95) { const kx = ax + f * 88; good(c, 'keys', kx, 640, 46, y); } };
    if (m >= 0.95) agent();
    drawPerson(c, this.seller, sel.f, { x: sx, y: sy, s: S, dir: m > 0.5 ? 1 : this.stood > 0.5 ? -1 : 1, lean: this.stood > 0.5 ? 0.12 : -0.06, breath: sel.breath, legs: this.stood > 0.4 || m > 0.4 ? 'stand' : 'sit', near: this.stood > 0.4 ? { x: sx - 44, y: 500, hold: 'grip' } : doing ? { x: sx + 120, y: 470, hold: 'open' } : m > 0.5 ? { x: sx - 20, y: 640 } : { x: sx + 92, y: 580 }, far: m > 0.5 ? { x: 778, y: 520 + q, hold: s.tally.deal === true ? 'grip' : 'open' } : this.stood > 0.4 ? { x: sx - 70, y: 520, hold: 'grip' } : { x: sx + 112, y: 566 }, crossed: this.stood > 0.4 || m > 0.5 });
    if (this.stood > 0.4 && m < 0.5) new Pen(c, sx - 62, 520, 1).shape([-22, 0], [[-50, -50, -14, -78], [-20, -96], [20, -96], [14, -78], [50, -50, 22, 0]], '#4f7f9e', INK, 5).oval(0, -40, 14, 14, '#fbf3e2');
    const bx = lerp(1330 + this.roam * 90, 974, m); const off = s.tally.deal === false ? this.roam * 60 : 0; const asks = a?.action === 'confirm' && this.who === 1; const look = a?.action === 'alt'; const dirB: 1 | -1 = (this.roam > 0.5 && m < 0.5) || off ? 1 : -1;
    drawPerson(c, this.spouse, sp.f, { x: bx + 118 + off, y: HIP, s: S * 0.96, dir: dirB, breath: sp.breath, legs: this.roam > 0.1 && this.roam < 0.9 ? 'walk' : 'stand', stride: t * 1.4, near: { x: bx + 118 + off + dirB * 34, y: 640, hold: 'grip' }, far: look ? { x: bx, y: 420, hold: 'point' } : { x: bx + 118 + off + dirB * 60, y: 620 } }); new Pen(c, bx + 118 + off + dirB * 36, 650, 1).box(-26, 0, 52, 42, 8, '#8a2f35', INK, 4);
    drawPerson(c, this.buyer, buy.f, { x: bx + off, y: HIP, s: S, dir: dirB, lean: this.roam * 0.05, breath: buy.breath, legs: this.roam > 0.1 && this.roam < 0.9 ? 'walk' : 'stand', stride: t * 1.4, near: asks ? { x: bx - 128, y: 480, hold: 'open' } : { x: bx - dirB * -70, y: 610 }, far: m > 0.5 ? { x: 826, y: 520 + q, hold: s.tally.deal === true ? 'grip' : 'open' } : look ? { x: bx - 130, y: 420, hold: 'point' } : { x: bx + dirB * 96, y: 590 } });
    if (m < 0.95) agent();
    // The two piles on the hall table: what is wanted and what is offered. When they are level, there is a sale.
    const cols = noteColours(v.city, y); p.poly([[640, 806], [960, 806], [984, 836], [616, 836]], '#8f6238', INK, 5).box(628, 836, 344, 90, 0, '#6b4226', INK, 5); const gap = 1 - this.line; const hi = 0.62 + gap * 0.75; const lo = 0.62 - gap * 0.42; pile(c, 712, 822, hi, cols, 46); pile(c, 888, 822, lo, cols, 46);
    const yOf = (k: number): number => 816 - Math.ceil((k * 14) / 3) * 15; const [hx, lx] = [yOf(hi), yOf(lo)]; p.line([650, hx], [[776, hx]], '#fff3c0', 3).line([824, lx], [[950, lx]], '#fff3c0', 3).line([800, hx], [[800, lx]], '#c2452f', 6); for (const [yy, k] of [[hx, 1], [lx, -1]] as const) if (Math.abs(hx - lx) > 24) p.poly([[790, yy + k * 14], [810, yy + k * 14], [800, yy]], '#c2452f');
    // Trembling: who needs you.
    for (const [on, x] of [[s.wants === -1 && s.doing < 0.5, sx], [s.wants === 1 && s.doing < 0.5, bx]] as const) if (on) p.faint(0.6 + Math.sin(t * 9) * 0.4, () => { for (const k of [-1, 1]) for (const i of [0, 1]) p.line([x + k * (76 + i * 18), 300 - i * 4], [[x + k * (88 + i * 18), 326, x + k * (76 + i * 18), 352]], '#fff3c0', 6); });
    if (a) { const x = a.last ? 800 : a.action === 'alt' ? 1140 : a.action === 'back' ? 742 : this.who === 0 ? sx + 130 : bx - 140; const yy = a.last ? 560 : a.action === 'alt' ? 380 : a.action === 'back' ? 590 : 450; shine(c, x, yy, 32 + Math.sin(t * 12) * 8, 1); prompt(c, s, x, yy - 110); }
    const at = this.speaker === 0 ? sx : this.speaker === 1 ? bx : 742; this.talk.draw(c, at + (this.speaker === 0 ? 40 : -40), 330, this.speaker === 1 ? -1 : 1, v, 0);
  }
}
