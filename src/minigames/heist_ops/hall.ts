/** The branch, ten to closing: everybody on the floor plan is a person, and you can see what they are about to do. */
import { drawKeyCap } from '../kit';
import type { EndPicture } from './ending';
import { bustFor, drawFolk, dressFor, dressThief, type Dress, type Stance } from './folk';
import type { HoldupPlay, Soul, SoulKind } from './holdup';
import { wordFor } from './holdup';
import type { JobConfig, Report } from './logic';
import { Pen, type Ctx } from './pen';
import { BRANCH } from './places/branch';
import type { WatcherKind } from './plan';
import { paintProp, type Look } from './props';
import { Stage, drawFace, speak, type Item } from './scene';
import { endKind, type DrawOptions, type Show } from './shows';

const AS: Readonly<Record<SoulKind, WatcherKind | 'extra' | 'mate'>> = { cashier: 'clerk', manager: 'boss', clerk: 'assistant', old: 'granny', mum: 'extra', child: 'child', hero: 'docker', mate: 'mate', late: 'plain' };
export class HoldupShow implements Show {
  readonly width = 1600; readonly hubbub = 0; readonly waking = 'Somebody’s been taken ill!';
  readonly caps = [['Arrows', 'walk'], ['Enter', 'a quiet word'], ['X', 'hurry'], [']', 'hurry your mate']] as const;
  private stage: Stage | null = null; private readonly wardrobe = new Map<number, Dress>();
  constructor(private readonly play: HoldupPlay, private readonly job: JobConfig, private readonly city: string) {}
  centre(): number { return 800; }
  strain(): number { const s = this.play.s; return Math.max(s.alarm ? 0.75 : 0.15, ...s.souls.map((p) => (p.here && p.trouble !== 'none' ? 0.3 + p.dare * 0.7 : 0))); }
  kindOf(): WatcherKind | undefined { return undefined; }
  private wear(p: Soul, year: number): Dress {
    let d = this.wardrobe.get(p.seed); if (!d) { d = p.kind === 'mate' ? { ...dressThief('night', 1, 0, year, this.city), hat: 'bobble', hatColor: '#b0402f' } : dressFor(AS[p.kind], p.seed, year, this.city); if (p.kind === 'cashier') d = { ...d, hairStyle: p.seed % 3 === 0 ? 'bun' : p.seed % 3 === 1 ? 'short' : 'curly', coat: ['#e8e6da', '#cfdce6', '#e8d4cc'][p.seed % 3]! }; if (p.kind === 'old') d = { ...d, coat: '#7a7f68', long: false, trousers: '#5a5448', hairStyle: 'bald', beard: true, hat: 'none' }; if (p.kind === 'mum') d = { ...d, hairStyle: 'long', coat: '#5f8a7a' }; if (p.kind === 'child') d = { ...d, coat: '#d8a03a', stripes: '#f4e6c0', trousers: '#3f5a7a', belt: '#3f5a7a', shoes: '#8a3a34', bare: false }; this.wardrobe.set(p.seed, d); } return d;
  }
  draw(ctx: Ctx, t: number, o: DrawOptions, over: () => void): void {
    const s = this.play.s; const { view: v, year } = o; const look: Look = { year, city: this.city, lit: true }; this.stage ??= new Stage(BRANCH, look, 'holdup'); const g = new Pen(ctx); const y = s.you;
    g.rect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0, '#8f8b80'); this.stage.backdrop(ctx);
    if (s.car || s.bag > 0.05) { const a = s.car ? 0.45 + 0.35 * Math.sin(t * 7) : 0; const e = BRANCH.exit; if (a > 0) g.frame(e.x + 3, e.y + 3, e.w - 6, e.h - 6, `rgba(255,214,110,${a.toFixed(3)})`, 6, 14); }
    // The quiet spreading out from you, when you speak.
    if (y.sayMs > 0) { const u = 1 - y.sayMs / 560; g.ring(y.x, y.y, 118 * u + 10, (118 * u + 10) * 0.8, `rgba(150,220,255,${(0.8 * (1 - u)).toFixed(3)})`, 6); }
    for (const r of s.rings) { const u = r.t / 700; g.ring(r.x, r.y, r.r * u, r.r * u * 0.86, `rgba(255,120,60,${(0.8 * (1 - u)).toFixed(3)})`, 5); }
    const items: Item[] = []; const bodies: { x: number; y: number }[] = [y]; const add = (base: number, draw: () => void): void => { items.push({ base, draw }); };
    s.souls.forEach((p, i) => { if (!p.here) return; bodies.push(p); add(p.y, () => this.soul(ctx, p, i, t, year)); });
    add(y.y, () => { g.ell(y.x, y.y, 19, 8, 'rgba(255,224,122,0.35)').ring(y.x, y.y, 19, 8, '#ffe07a', 2.4); drawFolk(ctx, y.x, y.y, this.mine(year), { dir: y.dir, stride: y.stride, moving: Math.min(1, Math.hypot(y.vx, y.vy) / 150), t, arms: y.sayMs > 0 ? 'hands_up' : 'swing', mask: true, mood: 'calm', mouth: y.sayMs > 0 ? 0.5 : 0 }); });
    // The bag on the counter, getting fatter.
    const mate = s.souls.find((p) => p.kind === 'mate')!; const full = Math.min(1.2, s.bag); if (!s.car) add(329, () => { const b = new Pen(ctx, 742, 292 - 14); const w = 13 + full * 17; b.blob([[-w, 10], [-w * 0.8, -6 - full * 16], [0, -12 - full * 20], [w * 0.8, -6 - full * 16], [w, 10]], '#a88f62').line([[-9, -10 - full * 18], [9, -10 - full * 18]], '#6a5636', 3); for (let i = 0; i < Math.floor(full * 5); i++) b.rect(-w + 4 + i * 8, -16 - full * 18 - (i % 2) * 3, 10, 6, '#7fa07a', 1); if (mate.trouble === 'none') for (let i = 0; i < 2; i++) { const u = (t * (y.pushMs > 0 ? 2.2 : 1.2) + i * 0.5) % 1; b.rect(-60 + u * 58, -8 - Math.sin(u * Math.PI) * 26, 13, 7, '#8fb08a', 1); } });
    if (s.car) add(899, () => paintProp(ctx, { kind: 'car', x: 975, y: 842, w: 132, h: 54, tall: 46, seed: 3, tone: '#3f4f5f' }, look));
    this.stage.layer(ctx, items, bodies);
    if (s.alarm) { const f = Math.sin(t * 10) > 0; g.rect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0, f ? 'rgba(220,40,30,0.13)' : 'rgba(0,0,0,0.04)').ell(1050, 96, 24, 24, f ? '#ff5a40' : '#8a2a20').ring(1050, 96, 30, 30, '#e8d8b0', 5); }
    if (s.shot) { for (let i = 0; i < 26; i++) { const u = (t * 0.7 + i * 0.137) % 1; g.fade(1 - u, () => g.rect(620 + ((i * 47) % 260), 120 + u * 320, 5 + (i % 3) * 3, 4, '#e8e2d2')); } g.ell(740, 128, 26, 11, '#3a322a').ring(740, 128, 34, 15, '#d8d0bc', 3); }
    for (const p of s.souls) if (p.here && p.trouble !== 'none') this.sign(ctx, p, t); const near = wordFor(s); const n = s.souls[near]; if (n && (n.trouble !== 'none' || n.fear > 0.5)) drawKeyCap(ctx, 'Enter', n.x - 28, n.y - (n.kind === 'child' ? 128 : 150), 24);
    over(); if (o.said) { const w = o.said.who >= 0 ? s.souls[o.said.who] : undefined; speak(ctx, w ? w.x : y.x, w ? w.y : y.y, o.said, v); }
    const worst = s.souls.filter((p) => p.here && p.trouble !== 'none').sort((a, b) => b.dare - a.dare)[0]; const p = worst ?? (y.sayMs > 0 ? n : undefined);
    if (p) { const kind = AS[p.kind]; const d = this.wear(p, year); const l = { ...bustFor(kind === 'mate' ? 'extra' : kind, p.seed, year, this.city), skin: d.skin, top: d.coat, hairColor: d.hair, hairStyle: d.hat !== 'none' ? ('short' as const) : d.hairStyle, facialHair: d.beard === true }; drawFace(ctx, p.x > 1150 && p.y < 330 ? v.x0 + 130 : v.x1 - 130, v.y0 + (p.x > 1150 && p.y < 330 ? 214 : 128), { look: l, dress: d, expression: p.trouble === 'rush' || p.trouble === 'snap' ? 'angry' : p.trouble === 'cry' ? 'sad' : p.trouble === 'ill' ? 'tired' : p.trouble === 'none' ? 'worried' : 'afraid', level: p.dare, hot: p.dare > 0.8, dx: y.x - p.x, dy: y.y - p.y, t, mouth: p.trouble === 'cry' ? 0.5 + 0.4 * Math.sin(t * 6) : 0.15 }); }
  }
  private me: Dress | null = null; private mine(year: number): Dress { return (this.me ??= dressThief('night', 0, 0, year, this.city)); }
  private soul(ctx: Ctx, p: Soul, i: number, t: number, year: number): void {
    const d = this.wear(p, year); const shake = p.fear > 0.55 ? Math.sin(t * 34 + i) * 1.1 : 0; const behind = p.kind === 'cashier'; const busy = p.trouble !== 'none';
    if (p.down) { ctx.save(); ctx.translate(p.x + 14, p.y); ctx.rotate(p.helped && p.trouble === 'none' ? 0.25 : 1.25); drawFolk(ctx, 0, 6, d, { dir: Math.PI / 2, t, arms: 'hold', kneel: true, mood: 'scared' }); ctx.restore(); if (p.helped) new Pen(ctx, p.x - 26, p.y - 4).rect(-5, -11, 10, 12, 'rgba(190,220,235,0.9)', 2); return; }
    const s: Stance = { dir: p.dir, stride: p.stride, moving: p.trouble === 'rush' || p.trouble === 'bolt' ? 0.8 : 0, t: t + i, kneel: !behind && p.kind !== 'mate' && p.kind !== 'manager' && p.kind !== 'clerk' && !busy && Math.hypot(p.home.x - p.x, p.home.y - p.y) < 8, mood: p.trouble === 'rush' || p.trouble === 'snap' ? 'angry' : p.fear > 0.25 ? 'scared' : 'calm', arms: p.trouble === 'button' ? 'reach' : p.kind === 'mate' ? (p.trouble === 'snap' ? 'up' : 'reach') : p.trouble === 'rush' ? 'up' : p.trouble === 'cry' ? 'hold' : 'hands_up', mask: p.kind === 'mate', mouth: p.trouble === 'cry' ? 0.7 : p.fear > 0.7 ? 0.4 : 0 };
    if (s.kneel) { ctx.save(); ctx.translate(0, 13); } drawFolk(ctx, p.x + shake, p.y, d, s.kneel ? s : { ...s, moving: Math.hypot(p.home.x - p.x, p.home.y - p.y) > 6 ? 0.8 : s.moving! }); if (s.kneel) ctx.restore();
    if (p.trouble === 'button') { const g = new Pen(ctx, p.x + 40, p.y - 26); g.rect(-9, -5, 18, 10, '#4a4038', 2).ell(0, -5, 6, 4, Math.sin(t * 8) > 0 ? '#ff4a34' : '#b02a20').line([[-34 + p.dare * 27, -10], [-26 + p.dare * 27, -9]], d.skin, 7); }
  }
  /** What they are thinking of doing, and how nearly they have decided. */
  private sign(ctx: Ctx, p: Soul, t: number): void {
    const g = new Pen(ctx, p.x, p.y - (p.kind === 'child' ? 82 : p.down ? 60 : 98)); const c = p.dare > 0.75 ? '#ff4a34' : p.dare > 0.4 ? '#ffb43a' : '#fff0c0'; const j = p.dare > 0.75 ? Math.sin(t * 30) * 1.6 : 0;
    g.ell(j, 0, 19, 19, 'rgba(14,12,20,0.84)').ring(j, 0, 19, 19, c, 4.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.03, p.dare));
    switch (p.trouble) {
      case 'button': g.blob([[-8 + j, 5], [-6 + j, -5], [j, -9], [6 + j, -5], [8 + j, 5]], c).ell(j, 7, 3, 2.4, c); break;
      case 'rush': g.rect(-7 + j, -7, 14, 12, c, 4).rect(-4 + j, 4, 9, 6, c).line([[-3 + j, -7], [-3 + j, -1]], '#14101a', 1.5).line([[1.5 + j, -7], [1.5 + j, -1]], '#14101a', 1.5); break;
      case 'cry': g.poly([[j, -10], [6 + j, 2], [-6 + j, 2]], c).ell(j, 3.5, 6.2, 6, c); break;
      case 'bolt': g.rect(-9 + j, -10, 11, 20, c, 1).line([[0 + j, 0], [10 + j, 0]], c, 3).line([[6 + j, -5], [11 + j, 0], [6 + j, 5]], c, 3); break;
      case 'ill': g.ell(-4.5 + j, -3, 5.6, 5.4, c).ell(4.5 + j, -3, 5.6, 5.4, c).poly([[-9.6 + j, -1], [9.6 + j, -1], [j, 10]], c); break;
      default: g.line([[-8 + j, 6], [-3 + j, -7], [1 + j, 5], [4 + j, -8], [8 + j, 6]], c, 3); break;
    }
  }
  picture(year: number, r: Report): EndPicture { const s = this.play.s; return { kind: endKind(r, s.alarm), venue: this.job.venue.id, year, city: this.city, goods: r.haul > 0.3 ? ['notes', 'notes', 'cash'] : [], trophy: null, lost: 0, witness: 'police', seed: 11 }; }
}
