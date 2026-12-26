/** The deal: two people, a table, and a brass rule you push across it with the flat of your hand. */
import type { RandomStream } from '../../engine/rng';
import type { NegotiationConfig } from './logic';
import { character, extra, you } from './cast';
import type { Cue } from './core';
import { Living, drawArms, drawPerson, type Person } from './folk';
import { INK, Pen, clamp01, ease, glow, lerp, type Ctx } from './pen';
import { card, chair, cup, good, noteColours, shine, stake, telephone, type Good, type Stake } from './props';
import { dealRoom, door } from './rooms';
import type { DealSim } from './sims';
import type { PlaceId } from './skins';
import { Talk, prompt, reading, type Scene, type View } from './stage';
import { linesFor, type Lines } from './words';
import { shadeColor } from '../kit/palette';

const GOODS: Partial<Record<PlaceId, Good>> = { transfer: 'boots', brand: 'can', label: 'guitar', settlement: 'model', union: 'packets', embassy: 'map', study: 'ball', campus: 'megaphone', startup: 'robot', appeal: 'file', feud: 'trophy', office: 'deed' };
const STAKES: Partial<Record<PlaceId, Stake>> = { embassy: 'flags', study: 'biscuits', campus: 'badges', appeal: 'months' };
const WARD: Partial<Record<PlaceId, Partial<Person>>> = { transfer: { hat: 'trilby', dress: 'coat', cloth: '#a8855a' }, union: { dress: 'waistcoat' }, study: { dress: 'robe', cloth: '#26262e' }, campus: { dress: 'robe', cloth: '#5a2430' }, startup: { dress: 'polo', cloth: '#2b2d33' }, appeal: { dress: 'brass', cloth: '#2f3a4a' }, embassy: { dress: 'suit' } };
const RIVAL: Partial<Record<PlaceId, Partial<Person>>> = { union: { hat: 'cap', dress: 'jacket' }, embassy: { dress: 'brass' }, appeal: { dress: 'brass' }, brand: { age: 0.1, style: 'quiff' }, label: { dress: 'leather' }, campus: { dress: 'brass', cloth: '#26324a' }, study: { woman: true, dress: 'pinafore', style: 'bun', age: 0.7 }, transfer: { hat: 'homburg', dress: 'fur' } };

export class DealScene implements Scene {
  private readonly me: Person; private readonly they: Person; private readonly rival: Person; private readonly mine = new Living(2); private readonly live = new Living(5); private readonly third = new Living(8); private readonly talk = new Talk(); private readonly lines: Lines; private readonly goods: Good;
  private rule = 0.34; private lean = 0; private theirLean = 0; private stand = 0; private leave = 0; private back = 0; private open = 0; private slide = 0; private shake = 0; private t = 0; private look = 0; private handOut = 0;
  spot: readonly [number, number] = [800, 600];
  constructor(private readonly sim: DealSim, private readonly c: NegotiationConfig, cast: RandomStream) {
    const place = c.skin.id; const o: Partial<Person> = { ...(WARD[place] ?? {}) }; this.me = you(place, c.year, cast); const woman = sim.them.id === 'friend' || sim.them.id === 'pro' ? place !== 'transfer' : false;
    this.they = character(sim.them.id, c.year, cast, { ...o, woman }); this.rival = extra(c.year, cast, RIVAL[place] ?? { dress: 'suit' }); this.lines = linesFor(place, sim.them.id); this.goods = GOODS[place] ?? 'deed'; this.look = cast.int(0, 2);
    this.talk.say(this.lines.open, 0, 0, true);
  }
  cue(e: Cue): void {
    const s = this.sim; const say = (l: readonly string[], f = false): void => this.talk.say(l, 0, 0, f);
    switch (e.type) {
      case 'spell': if (s.spell.kind === 'shove' && s.spell.look % 2 === 0) say(this.lines.shove); if (s.spell.ask && !s.spell.ask.last) { if (s.spell.ask.action === 'alt') say(this.lines.doubt, true); if (s.spell.ask.action === 'back') say(this.lines.dare, true); } if (s.spell.kind === 'hush') this.talk.said = null; break;
      case 'twist': say(this.lines.twist, true); break; case 'eager': say(this.lines.eager); break; case 'offended': say(this.lines.offended, true); break; case 'good': case 'card': case 'bluff': say(this.lines.good); break;
      case 'shake': say(this.lines.hand, true); break; case 'gone': say(this.lines.gone, true); break; default: break;
    }
  }
  step(dt: number): void {
    const s = this.sim; this.t += dt / 1000; this.talk.step(dt); const k = s.spell.kind; const a = s.ask; const pushing = s.desired().right === true; const held = s.doing > 0.5;
    this.rule = ease(this.rule, s.tally.line, dt, 130); const push = (pushing && held) || (s.hush && s.doing < 0.5);
    this.lean = ease(this.lean, s.since.bluff < 1100 && s.tally.deal === null ? -0.12 : s.tally.deal ? 0.22 : push ? 0.2 + this.rule * 0.26 : s.hush ? -0.05 : 0.08, dt, 110);
    this.theirLean = ease(this.theirLean, s.tally.deal ? 0.22 : k === 'shove' ? 0.42 : k === 'hush' ? -0.2 : a?.action === 'back' ? -0.3 : a?.action === 'confirm' ? 0.26 : a?.action === 'alt' ? -0.1 : 0.06, dt, 170);
    const up = s.since.bluff < 1500 && s.tally.bluffed ? 1 : 0; this.stand = ease(this.stand, up, dt, 130); this.leave = ease(this.leave, s.tally.deal === false || (s.tally.snubbed && s.ms > s.end - 300) ? 1 : k === 'edge' ? 0.2 + Math.min(1, s.wrongMs / 430) * 0.3 : 0, dt, s.tally.deal === false ? 420 : 200);
    this.open = ease(this.open, s.twisted ? 1 : 0, dt, 260); this.back = ease(this.back, s.since.card < 9000 ? 1 : 0, dt, 200); this.slide = s.since.card; this.handOut = ease(this.handOut, k === 'hand' && s.tally.deal !== false && !s.tally.snubbed && s.into > 700 ? clamp01((s.into - 700) / 1700) : 0, dt, 160); this.shake = s.tally.deal && !s.tally.snubbed ? this.shake + dt : 0;
    reading(s, this.live, this.lines, -1, this.talk.speaking); this.mine.set(s.tally.deal === true ? 'beaming' : s.tally.deal === false ? 'pained' : s.since.bad < 700 ? 'wince' : s.since.good < 900 ? 'warm' : s.since.eager < 600 ? 'sorry' : push ? (k === 'shove' ? 'straining' : 'hard') : k === 'hush' || k === 'edge' ? 'cold' : 'listening', { turn: 0.68, gx: 0.4 });
    this.third.set(s.into > 0 && s.twisted ? 'smug' : 'listening', { turn: 0.2, gx: 0.5 }); for (const l of [this.live, this.mine, this.third]) l.step(dt);
  }
  draw(c: Ctx, v: View): void {
    const s = this.sim; const cfg = this.c; const t = this.t; const frac = s.ms / s.end; const D = dealRoom(c, v, cfg.skin.id, frac); const colours = noteColours(cfg.city, cfg.year); const a = s.ask; const TY = 618;
    door(c, 800, 716, 470, shadeColor(D.wood, 0.95), this.open, () => { drawPerson(c, this.rival, this.third.f, { x: 812 + (1 - this.open) * 120, y: 540, s: 45, dir: -1, breath: this.third.breath, legs: 'stand', near: { x: 770, y: 505, hold: 'grip' }, far: { x: 850, y: 520, hold: 'grip' } }); new Pen(c, 760, 512, 1).box(-34, 0, 68, 48, 5, '#6b3f22', INK, 4); });
    // Their chair, them; your chair, you.
    const up = this.leave; const tx = 1216 + up * 90; const ty = 690 - up * 105; const mx = 384 - this.stand * 40; const my = 690 - this.stand * 105;
    chair(c, 1232, 690, 872, 78, -1, D.wood); chair(c, 368, 690, 872, 78, 1, D.wood);
    const rx = lerp(668, 936, this.rule); const k = s.spell.kind; const hold = k === 'shove'; const quake = hold ? Math.sin(t * 38) * 2.5 : 0; const card1 = a?.action === 'alt'; const out = this.handOut; const shaking = this.shake > 0 ? Math.sin(Math.min(this.shake, 1300) / 75) * 15 : 0; const meet: [number, number] = [800, 548 + shaking];
    const gone = s.tally.deal === false; const theirHead = gone && up > 0.8;
    // Beneath the table.
    this.person(c, this.they, this.live, { x: tx, y: ty, dir: -1, lean: this.theirLean - up * 0.1, up }, this.theirHands(rx + quake, out, meet));
    this.person(c, this.me, this.mine, { x: mx, y: my, dir: 1, lean: this.lean, up: this.stand }, null);
    this.table(c, D.top, D.wood, TY);
    // What it is all about, and how it is being shared.
    glow(c, 800, TY - 40, 190, '#fff0c0', 0.22); good(c, this.goods, 800, TY + 6, this.goods === 'guitar' ? 100 : this.goods === 'map' ? 128 : 92, cfg.year, t); if (cfg.skin.id === 'appeal') good(c, 'keys', 1060, TY + 32, 62, cfg.year);
    stake(c, STAKES[cfg.skin.id] ?? 'notes', 566, TY + 66, this.rule * 1.5, colours, true); stake(c, STAKES[cfg.skin.id] ?? 'notes', 1040, TY + 66, (1 - this.rule) * 1.5, colours, false);
    if (cfg.skin.id === 'office' || cfg.skin.id === 'settlement' || cfg.skin.id === 'transfer') telephone(c, 1136, TY + 30, 46, cfg.year, k === 'twist' ? clamp01(1 - s.into / 900) * t : 0); else cup(c, 1130, TY + 30, 46, t); cup(c, 482, TY + 40, 46, t + 1);
    // The line.
    const p = new Pen(c, rx + quake, TY, 1); p.poly([[30, -34], [48, -34], [-2, 92], [-26, 92]], 'rgba(40,20,10,0.28)'); p.poly([[20, -40], [38, -40], [-8, 84], [-32, 84]], '#d9b04a', INK, 4).line([26, -34], [[-22, 78]], '#fff0b8', 3); for (let i = 0; i < 7; i++) p.line([32 - i * 6, -26 + i * 16], [[22 - i * 6, -26 + i * 16]], '#7a5a1e', 2.5);
    if (s.desired().right && s.doing > 0.5) for (let i = 0; i < 3; i++) p.faint(((t * 2.6 + i / 3) % 1), () => p.line([48 + i * 22, 6], [[62 + i * 22, 22], [40 + i * 22, 40]], '#fff3c0', 6));
    // Cards: in your breast pocket until they doubt you, then face up under their nose.
    const played = s.tally.cards; for (let i = 0; i < Math.max(1, 2 - played); i++) if (played < 2 || card1) card(c, 250 + i * 46, 830 - (card1 ? 56 + Math.sin(t * 9) * 7 : 0) - i * 6, 84, -0.15 + i * 0.2, i + this.look, false);
    if (played > 0) { const q = clamp01(this.slide / 330); card(c, lerp(380, 1010, 1 - (1 - q) ** 3), lerp(760, TY + 28, 1 - (1 - q) ** 3), 58, 0.16 + (1 - q) * 3, played - 1 + this.look); }
    // Your own arms go over everything.
    this.hands(c, rx + quake, meet, mx, my, TY);
    if (a?.action === 'confirm') { shine(c, a.last ? 800 : 1040, a.last ? 520 : TY - 34, 38 + Math.sin(t * 12) * 9, 1); prompt(c, s, a.last ? 800 : 1040, 392); } else if (card1) { shine(c, 330, 742, 32, 1); prompt(c, s, 285, 668); } else if (a) prompt(c, s, 250, 250);
    if (k === 'edge') { const q = new Pen(c, tx, ty, 78, 0, -1); q.faint(0.9, () => { for (const i of [0, 1]) q.line([1.5 + i * 0.22, -4.9 + i * 0.1], [[1.75 + i * 0.22, -4.55, 1.6 + i * 0.2, -4.2]], '#fff3c0', 0.07); }); }
    this.talk.draw(c, theirHead ? tx - 30 : tx - 62 - this.theirLean * 220, 330 - up * 90, -1, v, 0);
  }
  private table(c: Ctx, top: string, wood: string, y: number): void {
    const p = new Pen(c); p.poly([[452, 710], [1148, 710], [1148, 880], [452, 880]], shadeColor(wood, 0.66), INK, 5); for (const x of [470, 700, 930]) p.box(x, 728, 200, 130, 3, shadeColor(wood, 0.78), INK, 3); p.poly([[470, y - 40], [1130, y - 40], [1196, 710], [404, 710]], top, INK, 5).poly([[480, y - 34], [900, y - 34], [760, 704], [416, 704]], 'rgba(255,255,255,0.09)').box(400, 704, 800, 26, 5, shadeColor(top, 0.8), INK, 5);
  }
  private theirHands(rx: number, out: number, meet: readonly [number, number]): { near?: readonly [number, number, 'flat' | 'fist' | 'grip' | 'open' | 'point' | 'pinch']; far?: readonly [number, number, 'flat' | 'fist' | 'grip' | 'open' | 'point' | 'pinch'] } {
    const s = this.sim; const k = s.spell.kind; const a = s.ask; const t = this.t; const id = s.tally.deal === false;
    if (id) return { near: [1330, 560, 'grip'], far: [1250, 480, 'grip'] };
    if (out > 0.02) return { far: [lerp(1100, meet[0] + 34, out), lerp(600, meet[1], out), s.tally.deal ? 'grip' : 'open'], near: [1120, 640, 'flat'] };
    if (k === 'shove') return { far: [rx + 26, 612, 'flat'], near: [rx + 20, 655, 'flat'] }; if (k === 'edge') return { near: [1330, 540, 'grip'], far: [1130, 610, 'fist'] }; if (k === 'hush') return { far: [1104, 612 - Math.max(0, Math.sin(t * 7)) * 8, 'flat'], near: [1140, 640, 'flat'] };
    if (a?.action === 'confirm') return { far: [1070, 590 + Math.sin(t * 9) * 3, 'open'], near: [1130, 640, 'flat'] }; if (a?.action === 'alt') return { near: [1080, 500, 'open'], far: [1110, 560, 'open'] }; if (a?.action === 'back') return { near: [1336, 630, 'fist'], far: [1010, 470, 'point'] };
    return { far: [1096, 606, 'flat'], near: [1130, 642, 'flat'] };
  }
  private person(c: Ctx, p: Person, l: Living, o: { x: number; y: number; dir: 1 | -1; lean: number; up: number }, h: ReturnType<DealScene['theirHands']> | null): void {
    drawPerson(c, p, l.f, { x: o.x, y: o.y, s: 78, dir: o.dir, lean: o.lean, breath: l.breath, legs: o.up > 0.5 ? 'stand' : 'sit', ...(h?.near ? { near: { x: h.near[0], y: h.near[1], hold: h.near[2] } } : {}), ...(h?.far ? { far: { x: h.far[0], y: h.far[1], hold: h.far[2] }, crossed: true } : {}) });
  }
  private hands(c: Ctx, rx: number, meet: readonly [number, number], mx: number, my: number, TY: number): void {
    const s = this.sim; const l = this.mine; const deal = s.tally.deal === true && !s.tally.snubbed; const push = this.lean > 0.12 && !deal; const poked = s.since.press < 170 ? 8 : 0; const card1 = s.since.card < 360;
    const far = deal ? { x: meet[0] - 34, y: meet[1], hold: 'grip' as const } : card1 ? { x: 640, y: TY + 20, hold: 'point' as const } : push ? { x: rx - 30, y: TY + 2, hold: 'flat' as const, angle: 0 } : { x: 520 + poked, y: TY + 6 - poked, hold: 'flat' as const, angle: 0.1 };
    const near = this.stand > 0.3 ? { x: mx + 90, y: my - 30, hold: 'grip' as const } : push ? { x: rx - 46, y: TY + 52, hold: 'flat' as const, angle: 0 } : { x: 498 - poked, y: TY + 56 - poked, hold: 'flat' as const, angle: 0.05 };
    // Only the arms: the rest of you went on before the table did.
    c.save(); c.beginPath(); c.rect(-400, -400, 2400, 1600); drawArms(c, this.me, { x: mx, y: my, lean: this.lean, breath: l.breath }, near, far); c.restore();
  }
}
