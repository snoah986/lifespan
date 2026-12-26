/** The street at night: a terrace, broken lamps, a warm window here and there, and somebody walking home. */
import { drawKeyCap, shadeColor as sh } from '../kit';
import { byCity } from '../../world/countries';
import type { EndPicture } from './ending';
import { bustFor, drawFolk, dressFor, dressThief, type Dress } from './folk';
import { paintFloor } from './ground';
import type { JobConfig, Report } from './logic';
import { Pen, dab, type Ctx } from './pen';
import type { Prop, PropKind, WatcherKind } from './plan';
import { PROPS } from './plan';
import { paintProp, type Look } from './props';
import { drawFace, speak, type Item } from './scene';
import { endKind, type DrawOptions, type Show } from './shows';
import { FRONT, KERB, binsIn, inDark, reachMark, type TailPlay, type TailSim } from './tail';

const CHUNK = 620; const LOW = 0.34; const TOP = 30;
const LAMP = 310;
const thing = (kind: PropKind, x: number, base: number, seed: number, tone?: string): Prop => { const [w, h, tall] = PROPS[kind]; return { kind, x: x - w / 2, y: base - h, w, h, tall, seed, ...(tone ? { tone } : {}) }; };
interface House { wall: string; trim: string; door: string; brick: boolean; stoop: boolean; escape: boolean; shop: boolean }

export class TailShow implements Show {
  readonly width: number; readonly hubbub = 0; readonly waking = 'The whole street’s up!';
  readonly caps = [['Arrows', 'follow'], ['X', 'look ordinary'], ['Enter', 'grab, hide']] as const;
  private readonly chunks = new Map<number, HTMLCanvasElement>(); private readonly dark: HTMLCanvasElement; private readonly wardrobe = new Map<string, Dress>();
  constructor(private readonly play: TailPlay, private readonly job: JobConfig, private readonly city: string) { this.width = play.s.width; this.dark = document.createElement('canvas'); this.dark.width = Math.round(2000 * LOW); this.dark.height = Math.round(1000 * LOW); }
  centre(): number { return this.play.s.cam; }
  strain(): number { const { mark, law, you } = this.play.s; const near = law.on ? 1 - Math.min(1, Math.abs(law.x - you.x) / 600) : 0; return Math.max(mark.mood === 'look' ? 0.6 : mark.fear * 0.7, law.mode === 'chase' ? 1 : near * 0.7); }
  kindOf(who: number | undefined): WatcherKind | undefined { return who === 1 ? 'police' : undefined; }
  private look(year: number): Look { return { year, city: this.city, lit: false }; }
  private wear(key: string, make: () => Dress): Dress { let d = this.wardrobe.get(key); if (!d) this.wardrobe.set(key, (d = make())); return d; }
  private house(i: number, year: number): House {
    return byCity<House>(this.city as never, {
      london: { wall: ['#8f5a44', '#a5714e', '#7d4c3c', '#cfc4ae'][Math.floor(dab(i, 1) * 4)]!, trim: '#e6dcc4', door: ['#2f5a48', '#8a2f34', '#2c3f6a', '#c9a24a'][Math.floor(dab(i, 2) * 4)]!, brick: true, stoop: false, escape: false, shop: dab(i, 3) > 0.62 },
      new_york: { wall: ['#7a4436', '#6a3a30', '#8f5a40', '#5f4a44'][Math.floor(dab(i, 1) * 4)]!, trim: '#c9a888', door: ['#3a2a20', '#5a2f28', '#2f3a34'][Math.floor(dab(i, 2) * 3)]!, brick: true, stoop: true, escape: dab(i, 4) > 0.45, shop: dab(i, 3) > 0.66 },
      berlin: { wall: (year < 1990 ? ['#9a9484', '#a89c82', '#8a8478', '#b0a284'] : ['#d8b878', '#c99a84', '#a8b8a0', '#d8d0bc'])[Math.floor(dab(i, 1) * 4)]!, trim: '#e8e0cc', door: ['#4a5a44', '#5a4634', '#3f4a58'][Math.floor(dab(i, 2) * 3)]!, brick: false, stoop: false, escape: false, shop: dab(i, 3) > 0.7 },
    });
  }
  private paintChunk(c: Ctx, n: number, year: number): void {
    const x0 = n * CHUNK; const s = this.play.s; const g = new Pen(c); const look = this.look(year);
    for (let i = 0; i < 12; i++) g.rect(x0, i * 10, CHUNK, 11, sh('#2a3358', 0.8 + i * 0.05)); for (let i = 0; i < 9; i++) g.ell(x0 + dab(n * 9 + i) * CHUNK, dab(n * 9 + i, 5) * 26, 1.4, 1.4, '#dfe6ff');
    paintFloor(c, 'pavement', { x: x0, y: FRONT, w: CHUNK, h: KERB - FRONT }, year < 1975 ? '#9d9684' : undefined); g.rect(x0, KERB, CHUNK, 12, '#c2bdae').rect(x0, KERB + 12, CHUNK, 5, '#3a3a3e'); paintFloor(c, 'road', { x: x0, y: KERB + 17, w: CHUNK, h: 900 - KERB - 17 }); g.rect(x0, KERB + 20, CHUNK, 3, byCity(this.city as never, { london: year > 1960 ? '#d8b84a' : '#4c4d50', new_york: '#4c4d50', berlin: '#5c5d60' }));
    paintFloor(c, 'pavement', { x: x0, y: 840, w: CHUNK, h: 60 }); g.rect(x0, 832, CHUNK, 9, '#c2bdae').rect(x0, 828, CHUNK, 4, '#3a3a3e'); for (let q = 0; q < CHUNK / 120 + 1; q++) paintProp(c, thing('hedge', x0 + q * 120, 906, n * 9 + q), look); paintProp(c, thing('fence', x0 + 80, 884, 1), look); for (let q = 0; q < 4; q++) paintProp(c, thing('fence', x0 + 80 + q * 160, 884, q), look);
    for (let i = Math.floor(x0 / LAMP) - 1; i <= Math.ceil((x0 + CHUNK) / LAMP); i++) this.paintHouse(c, i, i * LAMP, year);
    for (const a of s.alleys) if (Math.abs(a - x0 - CHUNK / 2) < CHUNK) this.court(c, a, look);
    g.rect(x0, FRONT, CHUNK, 9, 'rgba(0,0,0,0.25)');
  }
  /** One house wide, with its own front door for standing in. */
  private paintHouse(c: Ctx, i: number, x: number, year: number): void {
    const h = this.house(i, year); const g = new Pen(c); const top = TOP + Math.floor(dab(i, 7) * 3) * 16; const W = LAMP; g.rect(x, top, W, FRONT - top, h.wall);
    if (h.brick) for (let r = 0; r * 9 < FRONT - top; r++) for (let q = 0; q < W; q += 22) g.rect(x + Math.max(0, q + (r % 2 ? 11 : 0) - 11), top + r * 9, Math.min(20.6, W - q), 7.8, sh(h.wall, 0.88 + dab(i * 700 + r * 31 + q) * 0.2)); else { for (let r = 0; r < 5; r++) g.ell(x + dab(i, r + 20) * W, top + dab(i, r + 30) * 300, 30 + dab(i, r) * 30, 10, sh(h.wall, 0.94)); g.rect(x, FRONT - 172, W, 7, h.trim); for (let r = 0; r < 9; r++) g.rect(x, FRONT - 160 + r * 18, W, 2, sh(h.wall, 0.82)); }
    g.rect(x - 4, top - 10, W + 8, 14, sh(h.trim, 0.8)).rect(x, top + 4, W, 4, 'rgba(0,0,0,0.3)').rect(x, top, 3, FRONT - top, 'rgba(0,0,0,0.28)').line([[x + 8, top + 8], [x + 8, FRONT]], sh(h.wall, 0.55), 5);
    if (dab(i, 9) > 0.4) { g.rect(x + 210, top - 34, 40, 26, sh(h.wall, 0.8)); for (const q of [216, 234]) g.rect(x + q, top - 44, 10, 12, '#b0603f'); }
    const win = (wx: number, wy: number, w: number, hh: number, k: number): void => { const lit = dab(i, k) > 0.66; g.rect(wx - 5, wy - 6, w + 10, hh + 12, h.trim).rect(wx, wy, w, hh, lit ? '#f4c870' : '#26324a'); if (lit) { g.rect(wx, wy, 9, hh, '#c9584a').rect(wx + w - 9, wy, 9, hh, '#c9584a'); if (dab(i, k + 40) > 0.4) g.ell(wx + w * 0.55, wy + hh - 14, 7, 8, '#6a3f2a').rect(wx + w * 0.55 - 11, wy + hh - 8, 22, 9, '#6a3f2a', 3); else g.rect(wx + w * 0.4, wy + hh - 16, 12, 16, '#7f9a5a', 2); } else g.poly([[wx + 5, wy + hh], [wx + 20, wy], [wx + 28, wy], [wx + 13, wy + hh]], 'rgba(180,200,240,0.16)'); g.rect(wx + w / 2 - 1.5, wy, 3, hh, h.trim).rect(wx, wy + hh / 2 - 1.5, w, 3, h.trim).rect(wx - 8, wy + hh + 5, w + 16, 5, sh(h.trim, 0.8)); };
    for (const [wx, k] of [[24, 11], [126, 12], [228, 13]] as const) { win(x + wx, top + 34, 52, 74, k); win(x + wx, top + 156, 52, 78, k + 5); }
    if (h.escape) { for (const y of [top + 128, top + 252]) { g.rect(x + 14, y, 178, 5, '#2a2422'); for (let q = 0; q < 180; q += 12) g.rect(x + 14 + q, y - 24, 2, 24, '#2a2422'); g.rect(x + 14, y - 26, 178, 3, '#2a2422'); } g.line([[x + 40, top + 252], [x + 150, top + 128]], '#2a2422', 4).line([[x + 58, top + 252], [x + 168, top + 128]], '#2a2422', 4); }
    // Doorway, deep enough to stand in.
    const dx = x + 155; const dt = FRONT - 112; g.rect(dx - 44, dt - 10, 88, 122, h.trim).rect(dx - 36, dt, 72, 112, '#1a1720').rect(dx - 25, dt + 12, 50, 94, h.door).rect(dx - 19, dt + 20, 16, 34, sh(h.door, 0.75)).rect(dx + 3, dt + 20, 16, 34, sh(h.door, 0.75)).rect(dx - 19, dt + 62, 16, 34, sh(h.door, 0.75)).rect(dx + 3, dt + 62, 16, 34, sh(h.door, 0.75)).ell(dx + 19, dt + 60, 2.6, 2.6, '#e8c860').rect(dx - 13, dt + 57, 12, 3, '#d8b85a').ring(dx, dt, 30, 14, '#b8c8d8', 3, Math.PI, Math.PI * 2);
    if (h.stoop) for (let q = 0; q < 3; q++) g.rect(dx - 44 - q * 5, FRONT - 14 + q * 7, 88 + q * 10, 8, sh('#a08a78', 1 - q * 0.12)); else g.rect(dx - 42, FRONT - 6, 84, 8, '#cfc8b6');
    // Ground floor either side.
    if (h.shop) { const c1 = ['#2f5a48', '#8a2f34', '#2c3f6a', '#6a4a2a'][Math.floor(dab(i, 15) * 4)]!; for (const wx of [16, 212]) { g.rect(x + wx, FRONT - 118, 84, 112, c1).rect(x + wx + 6, FRONT - 92, 72, 66, '#33425c'); for (let q = 0; q < 6; q++) g.rect(x + wx + 10 + q * 11, FRONT - 44 - dab(i, q + wx) * 22, 8, 18 + dab(i, q + wx) * 22, ['#c9584a', '#d8b14a', '#6f9fae', '#e6dcc4'][q % 4]!); g.poly([[x + wx - 4, FRONT - 118], [x + wx + 88, FRONT - 118], [x + wx + 94, FRONT - 98], [x + wx - 10, FRONT - 98]], sh(c1, 1.3)); for (let q = 0; q < 5; q++) g.rect(x + wx - 6 + q * 20, FRONT - 116, 9, 18, '#e8dfc8'); } }
    else { win(x + 28, FRONT - 104, 62, 66, 21); win(x + 226, FRONT - 104, 62, 66, 22); }
  }
  /** A yard off the street: washing, bins and nowhere else to go. */
  private court(c: Ctx, a: number, look: Look): void {
    const g = new Pen(c); const l = a - 236; paintFloor(c, 'cobbles', { x: l, y: 190, w: 472, h: FRONT - 190 + 4 }); g.rect(l, TOP - 20, 472, 170, '#141a2e').rect(l, 78, 472, 116, '#5a4238'); for (let r = 0; r < 13; r++) for (let q = 0; q < 472; q += 24) g.rect(l + Math.max(0, q + (r % 2 ? 12 : 0) - 12), 80 + r * 8.8, 22, 7.6, sh('#6a4c3e', 0.84 + dab(r * 41 + q) * 0.26)); g.rect(l, 188, 472, 8, 'rgba(0,0,0,0.35)');
    for (const x of [l, l + 460]) g.rect(x, 60, 12, FRONT - 60, '#3a2e2a'); g.poly([[l + 12, 190], [l + 60, 190], [l + 12, FRONT]], 'rgba(0,0,0,0.28)'); paintProp(c, thing('line', a + 60, 222, 9), look); paintProp(c, thing('ladder', a - 190, 214, 3), look); g.ell(a - 40, 398, 44, 9, 'rgba(120,150,190,0.25)');
    for (const b of binsIn(a)) paintProp(c, thing(b.i === 1 ? 'crates' : 'bin', b.x, b.y + 12, b.i), look);
  }
  private background(ctx: Ctx, x0: number, x1: number, year: number): void { for (let n = Math.floor(x0 / CHUNK); n * CHUNK < x1; n++) { let k = this.chunks.get(n); if (!k) { k = document.createElement('canvas'); k.width = CHUNK; k.height = 900; const c = k.getContext('2d'); if (c) { c.translate(-n * CHUNK, 0); this.paintChunk(c, n, year); } this.chunks.set(n, k); if (this.chunks.size > 9) this.chunks.delete(this.chunks.keys().next().value!); } ctx.drawImage(k, n * CHUNK, 0, CHUNK + 0.6, 900); } }

  draw(ctx: Ctx, t: number, o: DrawOptions, over: () => void): void {
    const s = this.play.s; const { view: v, year } = o; const g = new Pen(ctx); const look = this.look(year); const y = s.you; const m = s.mark; const l = s.law;
    g.rect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0, '#141a2e'); this.background(ctx, v.x0, v.x1, year);
    const items: Item[] = []; const add = (base: number, draw: () => void): void => { items.push({ base, draw }); }; const on = (x: number): boolean => x > v.x0 - 160 && x < v.x1 + 160;
    for (const q of s.litter) if (on(q.x)) add(q.y + 14, () => paintProp(ctx, thing(q.kind === 'pram' && year > 1990 ? 'crate' : q.kind, q.x, q.y + 14, Math.round(q.x)), look));
    for (let i = Math.floor(v.x0 / LAMP); i * LAMP < v.x1; i++) add(KERB - 2, () => paintProp(ctx, thing('lamppost', i * LAMP + 8, KERB - 2, i), look));
    s.walkers.forEach((w, i) => { if (on(w.x)) add(w.y, () => drawFolk(ctx, w.x, w.y, this.wear(`w${i}`, () => dressFor('extra', w.seed, year, this.city)), { dir: w.dir, stride: w.stride, moving: w.hero && s.robbedAt >= 0 && s.crowdHot <= 0 ? 0 : w.hero && s.crowdHot > 0 ? 1 : 0.7, t: t + i, arms: w.hero && s.crowdHot > 0 ? 'up' : i % 2 ? 'hold' : 'swing', mood: w.hero && s.crowdHot > 0 ? 'angry' : 'calm', mouth: w.hero && s.crowdHot > 0 ? 0.8 : 0 })); });
    if (m.mood !== 'home') add(m.y, () => { const d = this.wear('mark', () => ({ ...dressFor('extra', m.seed, year, this.city), coat: '#b8584a' })); const r = m.mood === 'robbed'; drawFolk(ctx, m.x, m.y, d, { dir: m.dir + (m.mood === 'tell' ? Math.sin(m.t / 90) * 0.25 : m.mood === 'look' ? Math.sin(m.t / 260) * 0.4 : 0), stride: m.stride, moving: m.mood === 'walk' ? 0.75 : 0, t, arms: r ? (m.t < 1600 ? 'hands_up' : 'hold') : m.mood === 'look' ? 'hold' : 'swing', mood: r || m.fear > 0.6 ? 'scared' : m.mood === 'walk' ? 'calm' : 'curious', bag: r ? 0 : 3, bagKind: 'shopping', mouth: r && m.t < 2600 ? 0.9 : 0 }); });
    if (l.on && on(l.x)) add(l.y, () => drawFolk(ctx, l.x, l.y, this.wear('law', () => dressFor('police', 41, year, this.city)), { dir: l.dir, stride: l.stride, moving: l.mode === 'chase' ? 1 : l.mode === 'stroll' ? 0.7 : 0.6, t, arms: l.mode === 'chase' ? 'up' : 'torch', mood: l.mode === 'chase' ? 'angry' : l.meter > 0.3 ? 'curious' : 'calm', mouth: l.mode === 'chase' ? 0.6 + 0.4 * Math.sin(t * 13) : 0 }));
    for (let i = 0; i < 3; i++) { const cx = s.width * 0.5 + (((t * (210 + i * 40) * (i % 2 ? -1 : 1) + i * 1900) % (s.width + 900)) + (s.width + 900)) % (s.width + 900) - s.width * 0.5 - 450; if (on(cx)) add((i % 2 ? 732 : 812), () => paintProp(ctx, thing('car', cx, (i % 2 ? 732 : 812), i * 7 + 2, ['#6a3f3a', '#3f5a6a', '#8a8470'][i]!), look)); }
    if (y.hide < 0) add(y.y, () => this.you(ctx, t, year));
    items.sort((a, b) => a.base - b.base); for (const i of items) i.draw();
    this.night(ctx, s, v, t); if (l.on) this.torch(ctx, s);
    if (y.hide >= 0) { const hy = y.hide >= 100 ? y.y - 26 : FRONT - 46; const e = new Pen(ctx, y.x, hy); e.rect(-16, -10, 32, 20, 'rgba(8,6,10,0.75)', 9); for (const i of [-1, 1]) e.ell(i * 6.5, 0, 4.4, Math.sin(t * 1.3) > 0.97 ? 0.6 : 4.8, '#fbf8f0').ell(i * 6.5 + Math.sign(l.x - y.x) * 1.8, 0, 1.9, 2.2, '#1d1712'); }
    // How frightened they are, and what the button would do.
    if (m.mood !== 'home' && m.mood !== 'robbed') { if (m.mood === 'tell' || m.mood === 'look') { const k = m.mood === 'look' ? 1 : m.t / 760; g.ell(m.x, m.y - 94, 14, 14, 'rgba(14,12,20,0.8)').ring(m.x, m.y - 94, 14, 14, m.mood === 'look' ? '#ff5a3a' : '#ffd45e', 3.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); for (const i of [-1, 1]) g.ell(m.x + i * 5, m.y - 94, 3.4, m.mood === 'look' ? 4 : 1.4 + k * 2, '#fff8e0').ell(m.x + i * 5 - (m.mood === 'look' ? 1 : 0), m.y - 94, 1.5, 1.7, '#1d1712'); } if (reachMark(s)) drawKeyCap(ctx, 'Enter', m.x - 28, m.y - 146, 24); }
    if (l.on && y.hide < 0 && l.mode === 'stroll') for (const n of s.nooks) if (Math.abs(n - y.x) < 210) for (const i of [-1, 1]) g.ell(n + i * 7, FRONT - 126, 5, 5, 'rgba(255,248,220,0.85)').ell(n + i * 7 + Math.sin(t * 2) * 2, FRONT - 126, 2, 2.4, '#1d1712');
    if (s.robbedAt >= 0 && y.hide < 0) { for (const b of s.bins) for (const i of [-1, 1]) g.ell(b.x + i * 7, b.y - 62, 5, 5, 'rgba(255,248,220,0.9)').ell(b.x + i * 7 + Math.sin(t * 2) * 2, b.y - 62, 2, 2.4, '#1d1712'); if (!((Math.abs(y.x - s.alley) < 236) && y.y < FRONT)) { const f = Math.sign(s.alley - y.x) || 1; const ax = Math.max(v.x0 + 90, Math.min(v.x1 - 90, s.alley)); const p = Math.sin(t * 7) * 8; g.poly([[ax + f * (16 + p), 380], [ax + f * (-14 + p), 358], [ax + f * (-14 + p), 402]], '#ffd45e').poly([[ax + f * (-8 + p), 380], [ax + f * (-38 + p), 358], [ax + f * (-38 + p), 402]], 'rgba(255,212,94,0.6)'); } }
    over(); if (o.said) speak(ctx, o.said.x, o.said.y, o.said, v);
    const hunted = l.on && (l.mode === 'chase' || l.meter > 0.3); const side = v.x1 - 130;
    if (hunted) drawFace(ctx, side, v.y0 + 128, { look: bustFor('police', 41, year, this.city), dress: dressFor('police', 41, year, this.city), expression: l.mode === 'chase' ? 'angry' : 'thinking', level: l.meter, hot: l.mode === 'chase', dx: y.x - l.x, dy: y.y - l.y, t, mouth: l.mode === 'chase' ? 0.6 + 0.4 * Math.sin(t * 13) : 0 });
    else if (m.mood === 'robbed' ? m.t < 4200 : m.mood !== 'home' && (m.fear > 0.12 || m.mood === 'look' || m.mood === 'tell')) drawFace(ctx, side, v.y0 + 128, { look: { ...bustFor('extra', m.seed, year, this.city), top: '#b8584a' }, dress: dressFor('extra', m.seed, year, this.city), expression: m.mood === 'robbed' ? (m.t < 1500 ? 'surprised' : 'sad') : m.fear > 0.6 ? 'afraid' : m.fear > 0.25 ? 'worried' : 'neutral', level: m.mood === 'robbed' ? 0 : m.fear, hot: false, dx: y.x - m.x, dy: 0.3, t, mouth: m.mood === 'robbed' ? 0.6 : 0 });
  }
  private you(ctx: Ctx, t: number, year: number): void {
    const s = this.play.s; const y = s.you; const g = new Pen(ctx); g.ell(y.x, y.y, 19, 8, 'rgba(255,224,122,0.3)').ring(y.x, y.y, 19, 8, '#ffe07a', 2.2); const d = this.wear(`you${Math.min(2, s.tally.lost)}`, () => dressThief('day', 0, Math.min(2, s.tally.lost), year, this.city)); const hot = s.robbedAt >= 0;
    if (y.downMs > 0) { ctx.save(); ctx.translate(y.x, y.y - 14); ctx.rotate(Math.sin(t * 24) * 0.25 + 1.1); drawFolk(ctx, 0, 14, d, { dir: y.dir, t, arms: 'up', mood: 'scared', mouth: 1 }); ctx.restore(); return; }
    drawFolk(ctx, y.x, y.y, d, { dir: y.paperMs > 0 ? 1.2 : y.dir, stride: y.stride, moving: Math.min(1, Math.hypot(y.vx, y.vy) / 150), creep: y.creep, t, arms: y.paperMs > 0 ? 'hold' : hot ? 'hold' : 'swing', mood: hot ? 'scared' : 'calm', bag: s.got > 0 ? 3 : 0, bagKind: 'shopping' });
    // Deeply interested in the football results.
    if (y.paperMs > 0) { const p = new Pen(ctx, y.x + 3, y.y - 40 + Math.sin(t * 3) * 0.7); p.poly([[-21, -13], [0, -9], [0, 17], [-21, 13]], '#f0ecdc').poly([[21, -13], [0, -9], [0, 17], [21, 13]], '#ddd8c4'); for (let i = 0; i < 4; i++) p.line([[-17, -4 + i * 4.4], [-4, -1.5 + i * 4.4]], '#8a8676', 1.3).line([[17, -4 + i * 4.4], [4, -1.5 + i * 4.4]], '#8a8676', 1.3); p.rect(-17, -11, 10, 4, '#3a3a3a'); }
  }
  private night(ctx: Ctx, s: TailSim, v: { x0: number; x1: number; y0: number; y1: number }, t: number): void {
    const c = this.dark.getContext('2d'); if (!c) return; const W = v.x1 - v.x0; const H = v.y1 - v.y0; const k = Math.min(this.dark.width / W, this.dark.height / H);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, this.dark.width, this.dark.height); c.setTransform(k, 0, 0, k, -v.x0 * k, -v.y0 * k); c.fillStyle = 'rgba(8,12,36,0.74)'; c.fillRect(v.x0, v.y0, W, H); c.globalCompositeOperation = 'destination-out';
    const hole = (x: number, y: number, r: number, a: number, sq = 1): void => { c.save(); c.translate(x, y); c.scale(1, sq); const q = c.createRadialGradient(0, 0, r * 0.1, 0, 0, r); q.addColorStop(0, `rgba(0,0,0,${a})`); q.addColorStop(0.6, `rgba(0,0,0,${(a * 0.6).toFixed(3)})`); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.restore(); };
    for (let i = Math.floor(v.x0 / LAMP) - 1; i * LAMP < v.x1 + 200; i++) { const x = i * LAMP + 8; if (!inDark(s, x)) { hole(x, KERB - 60, 215, 0.95, 0.8); hole(x, KERB - 130, 60, 0.7); } else if (Math.sin(t * 23 + i) > 0.93) hole(x, KERB - 90, 120, 0.4); for (const [wx, n, top] of [[24, 11, 34], [126, 12, 34], [228, 13, 34], [24, 16, 156], [126, 17, 156], [228, 18, 156]] as const) if (dab(i, n) > 0.66 && s.alleys.every((a) => Math.abs(a - i * LAMP - wx) > 250)) hole(i * LAMP + wx + 26, TOP + Math.floor(dab(i, 7) * 3) * 16 + top + 38, 76, 0.85); }
    hole(s.you.x, s.you.y - 24, 130, 0.55); hole(s.mark.x, s.mark.y - 24, 84, 0.45); if (s.robbedAt >= 0) hole(s.alley, 300, 300, 0.5, 0.6);
    if (s.law.on) { hole(s.law.x, s.law.y - 24, 60, 0.6); hole(s.law.x + Math.cos(s.law.dir) * 110, s.law.y + Math.sin(s.law.dir) * 90, 120, 0.8, 0.7); }
    ctx.drawImage(this.dark, 0, 0, W * k, H * k, v.x0, v.y0, W, H);
    for (let i = Math.floor(v.x0 / LAMP) - 1; i * LAMP < v.x1 + 200; i++) { const x = i * LAMP + 8; if (inDark(s, x)) continue; const q = ctx.createRadialGradient(x, KERB - 100, 6, x, KERB - 60, 190); q.addColorStop(0, 'rgba(255,196,104,0.3)'); q.addColorStop(1, 'rgba(255,170,70,0)'); ctx.fillStyle = q; ctx.fillRect(x - 190, KERB - 260, 380, 390); }
  }
  private torch(ctx: Ctx, s: TailSim): void { const l = s.law; const hot = l.mode === 'chase' ? '255,96,60' : l.meter > 0.3 ? '255,186,70' : '255,238,176'; const reach = 230; const q = ctx.createRadialGradient(l.x, l.y, 6, l.x, l.y, reach); q.addColorStop(0, `rgba(${hot},0.42)`); q.addColorStop(1, `rgba(${hot},0.03)`); ctx.fillStyle = q; ctx.beginPath(); ctx.moveTo(l.x + Math.cos(l.dir) * 12, l.y - 6); for (let i = -4; i <= 4; i++) { const a = l.dir + i * 0.115; ctx.lineTo(l.x + Math.cos(a) * reach, l.y - 6 + Math.sin(a) * reach); } ctx.closePath(); ctx.fill(); }
  picture(year: number, r: Report): EndPicture { const s = this.play.s; return { kind: endKind(r, s.law.on && s.law.mode === 'chase'), venue: this.job.venue.id, year, city: this.city, goods: s.got > 0 ? ['handbag'] : [], trophy: null, lost: s.tally.lost, witness: 'police', seed: s.mark.seed }; }
}
