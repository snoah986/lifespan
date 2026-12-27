/**
 * The building on screen: rooms painted once, then the people, their torches, the dark, and the marks sound leaves.
 */
import { drawBust, drawKeyCap, drawSpeechBubble, shadeColor as sh, type PersonLook } from '../kit';
import { bustFor, drawFolk, hatOn, dressFor, dressThief, type Dress } from './folk';
import { paintGood } from './goods';
import { RISE, paintDoor, paintFloor, paintWall } from './ground';
import { Pen, type Ctx } from './pen';
import { solid, within, type Plan, type Prop } from './plan';
import { paintLever, paintProp, type Look } from './props';
import { cartOf, focusOf, hidden, lightAt, you, type Focus, type Sneak, type Thief } from './sneak';
import { lightShape, seen } from './space';
import { cone, upright, type Watcher } from './watchers';

export interface View { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
export interface Said { readonly text: string; readonly who: number; readonly x: number; readonly y: number; readonly t: number }
export const SAY_MS = 1900;
export interface Item { base: number; draw: () => void }
/** How far you can make things out in the dark. */
const EYES = 215;
const FINE = 1.2;
const LOW = 0.34;

export class Stage {
  private readonly still: HTMLCanvasElement; private readonly glow: HTMLCanvasElement;
  private readonly boxes: readonly Prop[]; private readonly wardrobe = new Map<number, Dress>();
  private ready = false; private readonly bases: number[];
  constructor(private readonly plan: Plan, private readonly look: Look, private readonly mode: string) {
    this.still = document.createElement('canvas'); this.still.width = Math.round(plan.w * FINE); this.still.height = Math.round(plan.h * FINE);
    this.glow = document.createElement('canvas'); this.glow.width = Math.round(plan.w * LOW); this.glow.height = Math.round(plan.h * LOW);
    this.boxes = plan.props;
    this.bases = plan.loot.map((l) => { const on = plan.props.find((p) => solid(p) && within(p, l.x, l.y, 6)); return on ? on.y + on.h + 0.5 : l.y; });
  }
  private paintStill(): void {
    this.ready = true; const c = this.still.getContext('2d'); if (!c) return; const p = this.plan;
    c.setTransform(FINE, 0, 0, FINE, 0, 0); paintFloor(c, p.ground, { x: 0, y: 0, w: p.w, h: p.h });
    for (const f of p.floors) paintFloor(c, f.kind, f, f.kind === 'boards' ? undefined : f.tone);
    const g = new Pen(c); // where the way out is
    g.frame(p.exit.x + 3, p.exit.y + 3, p.exit.w - 6, p.exit.h - 6, 'rgba(255,240,190,0.28)', 3, 14);
    const things: Item[] = [...p.walls.map((w) => ({ base: w.y + w.h, draw: () => paintWall(c, w, p, this.look) })), ...p.props.map((q) => ({ base: solid(q) || q.kind !== 'rug' ? q.y + q.h : -1, draw: () => paintProp(c, q, this.look) }))];
    things.sort((a, b) => a.base - b.base); for (const t of things) t.draw();
    if (this.look.lit) for (const w of p.walls) if (w.glass && w.w > w.h) { c.fillStyle = 'rgba(255,240,190,0.13)'; c.beginPath(); c.moveTo(w.x, w.y + w.h); c.lineTo(w.x + w.w, w.y + w.h); c.lineTo(w.x + w.w + 60, w.y + w.h + 150); c.lineTo(w.x + 60, w.y + w.h + 150); c.closePath(); c.fill(); }
  }
  /** The empty building. */
  backdrop(ctx: Ctx): void { if (!this.ready) this.paintStill(); ctx.drawImage(this.still, 0, 0, this.plan.w, this.plan.h); }
  /** Whatever stands in front of somebody goes back over them. */
  layer(ctx: Ctx, items: Item[], bodies: readonly { x: number; y: number }[]): void {
    const p = this.plan; const over = (x: number, y: number, w: number, h: number, tall: number, base: number, again: () => void): void => { if (bodies.some((b) => b.y < base && b.x > x - 22 && b.x < x + w + 22 && b.y > y - tall - 6 && b.y - 76 < base)) items.push({ base, draw: again }); };
    for (const q of this.boxes) if (q.kind !== 'rug' && q.tall > 12) over(q.x, q.y, q.w, q.h, q.tall, q.y + q.h, () => paintProp(ctx, q, this.look));
    for (const w of p.walls) over(w.x, w.y, w.w, w.h, RISE, w.y + w.h, () => { const x = Math.max(0, w.x); const y = w.y - RISE; const ww = Math.min(p.w - x, w.w); const hh = w.h + RISE; ctx.drawImage(this.still, x * FINE, y * FINE, ww * FINE, hh * FINE, x, y, ww, hh); });
    items.sort((a, b) => a.base - b.base); for (const i of items) i.draw();
  }
  /** What everybody is wearing. */
  dress(w: Watcher): Dress { let d = this.wardrobe.get(w.def.seed); if (!d) { d = dressFor(w.def.kind, w.def.seed, this.look.year, this.look.city); this.wardrobe.set(w.def.seed, d); } return d; }

  draw(ctx: Ctx, s: Sneak, t: number, o: { readonly view: View; readonly said: Said | null; readonly calm: boolean; readonly poke: number }, over: () => void): void {
    const p = this.plan; const me = you(s); const { view } = o; const dark = s.dark; const pen = new Pen(ctx);
    ctx.fillStyle = dark ? '#0a0e1c' : '#8f8b80'; ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    this.backdrop(ctx);
    const f = focusOf(s); const sees = (x: number, y: number, far = EYES): boolean => !dark || (Math.hypot(x - me.x, y - me.y) < far && seen(me, { x, y }, s.view)) || lightAt(s, x, y);

    // The exit breathes when there is something to bring to it, or when it is time to go.
    if (me.weight > 0 || s.ms > s.durationMs * 0.87) { const a = 0.35 + 0.25 * Math.sin(t * 5); pen.frame(p.exit.x + 3, p.exit.y + 3, p.exit.w - 6, p.exit.h - 6, `rgba(255,214,110,${a.toFixed(3)})`, 5, 14); }

    const items: Item[] = []; const add = (base: number, draw: () => void): void => { items.push({ base, draw }); };
    // The people.
    const crowdDress = (i: number): Dress => { const e = p.extras[i]!; const k = -1000 - i; let d = this.wardrobe.get(k); if (!d) { d = dressFor('extra', e.seed * 17 + 3, this.look.year, this.look.city, e.dress); this.wardrobe.set(k, d); } return d; };
    const bodies: { x: number; y: number }[] = [];
    s.crowd.forEach((c, i) => { const e = p.extras[i]!; if (c.gone || !sees(c.x, c.y)) return; bodies.push(c); add(c.y, () => drawFolk(ctx, c.x, c.y, crowdDress(i), { dir: c.dir + Math.sin(t * 0.7 + i) * 0.25, stride: c.stride, moving: e.pose === 'stroll' && c.wait <= 0 ? 0.8 : 0, t: t + i, sit: e.pose === 'sit', arms: e.pose === 'sit' ? 'hold' : i % 3 === 0 ? 'hold' : 'swing' })); });
    for (const w of s.watchers) { if (!w.here || w.def.kind === 'light') continue; const torch = this.torched(s, w); if (!(torch || w.mode === 'asleep' || w.mode === 'waking' || sees(w.x, w.y) || w.mode === 'chase')) continue; bodies.push(w); add(w.mode === 'asleep' || w.mode === 'waking' ? this.bedBase(w) : w.y, () => this.watcher(ctx, s, w, t)); if (w.def.cart) { const c = cartOf(w); bodies.push(c); add(c.y, () => paintProp(ctx, { kind: 'cart', x: c.x - 33, y: c.y - 24, w: 66, h: 40, tall: 44, seed: 4 }, this.look)); } }
    s.thieves.forEach((k, i) => { if (hidden(k)) { add(9000, () => this.peek(ctx, k, t)); return; } bodies.push(k); add(k.y, () => this.thief(ctx, s, k, i, t)); });
    const m = { x: p.exit.x + p.exit.w - 18, y: p.exit.y + p.exit.h - 6 }; if (s.thieves.length < 2 && p.id !== 'prison') { bodies.push(m); add(m.y, () => drawFolk(ctx, m.x, m.y, this.mate(), { dir: Math.PI / 2 + Math.sin(t * 0.9) * 1.1, t, arms: s.ms > s.durationMs * 0.87 ? 'wave' : Math.sin(t * 0.5) > 0.2 ? 'hold' : 'hips', mood: 'curious', mouth: s.ms > s.durationMs * 0.87 ? 0.6 + 0.4 * Math.sin(t * 14) : 0 })); }
    // Doors, levers, and the goods.
    s.doors.forEach((d) => add(d.def.y + d.def.h - (d.def.across ? 0 : 0), () => paintDoor(ctx, d.def, d.open, d.locked)));
    p.levers.forEach((l, i) => add(l.y + 2, () => paintLever(ctx, l.x, l.y, s.thieves.some((k) => k.lever === i) ? 1 : 0)));
    s.piles.forEach((q, i) => { if (q.left <= 0) return; const base = q.drop ? q.y : this.bases[i]!; add(base, () => this.pile(ctx, s, i, t)); });
    this.layer(ctx, items, bodies);
    if (dark) this.night(ctx, s); else this.gazes(ctx, s);
    this.marks(ctx, s, t); this.beams(ctx, s);
    if (f && !s.lock && me.busyMs <= 0) this.point(ctx, s, f, t);
    if (me.busyMs > 0) { const q = 1 - me.busyMs / (me.busyAt === -2 ? 1500 : 500); pen.ring(me.x, me.y - 84, 9, 9, 'rgba(0,0,0,0.5)', 6).ring(me.x, me.y - 84, 9, 9, '#ffe07a', 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.05, Math.min(1, q))); }
    over();
    this.heads(ctx, s); if (o.said) this.speech(ctx, s, o.said, view);
  }
  private mateDress: Dress | null = null;
  private mate(): Dress { return (this.mateDress ??= dressFor('mate', 5, this.look.year, this.look.city)); }
  private torched(s: Sneak, w: Watcher): boolean { return upright(w) && s.dark && (w.def.torch === true || (s.act > 1 && s.plan.twist === 'blackout' && w.def.kind !== 'dog')); }
  private bedBase(w: Watcher): number { const b = this.plan.props.find((p) => within(p, w.bed.x, w.bed.y, 4)); return b ? b.y + b.h + 0.4 : w.y; }

  private thief(ctx: Ctx, s: Sneak, k: Thief, i: number, t: number): void {
    const day = this.mode === 'lift' && this.plan.id !== 'laundry'; const inside = this.plan.id === 'prison' || this.plan.id === 'laundry'; const g = new Pen(ctx);
    const d = dressThief(inside ? 'inside' : day ? 'day' : 'night', i, k.lost, this.look.year, this.look.city); const speed = Math.hypot(k.vx, k.vy); const chased = s.watchers.some((w) => w.mode === 'chase');
    if (k === you(s)) { g.ell(k.x, k.y, 19, 8, 'rgba(255,224,122,0.3)').ring(k.x, k.y, 19, 8, '#ffe07a', 2.2); }
    if (k.downMs > 0) { ctx.save(); ctx.translate(k.x, k.y - 14); ctx.rotate(Math.sin(t * 24) * 0.25 + 1.1); drawFolk(ctx, 0, 14, d, { dir: k.dir, t, arms: 'up', mood: 'scared', mouth: 1 }, 1); ctx.restore(); return; }
    drawFolk(ctx, k.x, k.y, d, { dir: k.lever >= 0 ? -Math.PI / 2 : k.dir, stride: k.stride, moving: Math.min(1, speed / 150), creep: k.creep || (k !== you(s) && k.lever >= 0), t, arms: k.busyMs > 0 || k.lever >= 0 || (s.lock && k === you(s)) ? 'reach' : 'swing', mood: chased ? 'scared' : 'calm', bag: k.weight, bagKind: inside ? 'bundle' : day ? 'shopping' : 'sack', limp: k.limpMs > 0, mouth: chased ? 0.5 : 0 });
  }
  /** Two eyes in the crack of a wardrobe. */
  private peek(ctx: Ctx, k: Thief, t: number): void { const g = new Pen(ctx, k.x, k.y - 34); g.rect(-15, -9, 30, 18, 'rgba(10,8,8,0.72)', 8); for (const i of [-1, 1]) g.ell(i * 6, 0, 4, Math.sin(t * 1.3) > 0.97 ? 0.6 : 4.4, '#fbf8f0').ell(i * 6 + Math.sin(t * 1.7) * 1.8, 0, 1.8, 2.1, '#1d1712'); }

  private watcher(ctx: Ctx, s: Sneak, w: Watcher, t: number): void {
    const g = new Pen(ctx); const d = this.dress(w); const kind = w.def.kind;
    if (kind === 'camera') { g.rect(w.x - 4, w.y - 66, 8, 12, '#8a9094').turned(w.x, w.y - 56, Math.cos(w.dir) * 0.7, (q) => q.rect(-13, -5, 26, 11, '#d6dade', 3).ell(13, 0, 4, 4, '#2a2e32')).ell(w.x - 8, w.y - 60, 1.8, 1.8, Math.sin(t * 5) > 0 ? '#ff4a3a' : '#5a2020'); return; }
    if (kind === 'dog') { drawDog(g, w, t); return; }
    if (w.mode === 'asleep' || w.mode === 'waking') { this.sleeper(ctx, w, d, t); return; }
    const torch = this.torched(s, w); const mood = w.mode === 'chase' ? 'angry' : w.meter > 0.3 || w.mode === 'curious' || w.mode === 'search' ? 'curious' : w.mode === 'favour' ? 'smug' : 'calm'; const moving = w.goal || w.wait <= 0 || w.mode === 'chase' ? (w.mode === 'chase' ? 1 : 0.75) : 0;
    const still = w.mode === 'round' && Math.hypot(w.x - w.def.route[w.leg % w.def.route.length]!.x, w.y - w.def.route[w.leg % w.def.route.length]!.y) < 11;
    drawFolk(ctx, w.x, w.y, d, { dir: w.dir, stride: w.stride, moving: still || w.stunMs > 0 || w.mode === 'search' ? 0 : moving, t, arms: w.stunMs > 0 ? 'hold' : w.mode === 'chase' ? 'up' : torch ? 'torch' : w.def.cart ? 'reach' : w.mode === 'favour' ? 'shush' : still && kind !== 'child' ? (w.i % 2 ? 'hips' : 'hold') : 'swing', mood, mouth: w.mode === 'chase' ? 0.6 + 0.4 * Math.sin(t * 13) : 0 });
    if (kind === 'cleaner') g.line([[w.x + Math.cos(w.dir) * 12, w.y - 34], [w.x + Math.cos(w.dir) * 26 + Math.sin(t * 4) * 5, w.y - 1]], '#a67c4a', 3).ell(w.x + Math.cos(w.dir) * 26 + Math.sin(t * 4) * 5, w.y, 9, 4, '#d8d4c4');
    // The coat you left them with.
    if (w.garment > 0 && (w.stunMs > 0 || w.mode === 'search')) { const c = ['#31435c', '#e6dcc4', '#23262e'][Math.min(2, w.garment - 1)]!; const x = w.x + Math.cos(w.dir) * 9; g.poly([[x - 11, w.y - 36], [x + 11, w.y - 36], [x + 14 + Math.sin(t * 5) * 2, w.y - 8], [x - 13 + Math.sin(t * 5) * 2, w.y - 8]], c).line([[x, w.y - 35], [x, w.y - 9]], sh(c, 0.7), 1.6).line([[x - 10, w.y - 35], [x - 17, w.y - 16]], c, 5).line([[x + 10, w.y - 35], [x + 17, w.y - 16]], c, 5); }
  }
  private sleeper(ctx: Ctx, w: Watcher, d: Dress, t: number): void {
    const g = new Pen(ctx); const bed = this.plan.props.find((p) => within(p, w.bed.x, w.bed.y, 4)); const x = w.bed.x; const top = bed ? bed.y - bed.tall + 22 : w.bed.y - 20; const br = Math.sin(t * 1.5 + w.i) * 1.6;
    if (w.mode === 'waking') { drawFolk(ctx, x, top + 44, d, { dir: Math.PI / 2, t, arms: 'hands_up', mood: 'scared', sit: true, mouth: 0.7 }); return; }
    const c = bed?.tone ?? '#7a6a90'; g.blob([[x - 18, top + 14], [x + 18, top + 14], [x + 20, top + 62 + br], [x, top + 70 + br], [x - 20, top + 62 + br]], sh(c, 1.18)).ell(x, top + 40, 13, 20 + br, sh(c, 1.28));
    g.ell(x, top + 2, 10, 9.4, d.skin); if (d.hat === 'curlers') for (let i = 0; i < 4; i++) g.rect(x - 11 + i * 5.6, top - 11 + Math.abs(i - 1.5) * 2, 4.6, 6, i % 2 ? '#f0a0b8' : '#a0c8f0', 2); else g.blob([[x - 11, top + 1], [x - 9, top - 10], [x + 9, top - 10], [x + 11, top + 1], [x, top - 4]], d.hair);
    const stir = w.wake > 0.55; for (const i of [-1, 1]) if (stir) g.ell(x + i * 4, top + 2, 1.7, 1.7, '#1d1712'); else g.line([[x + i * 4 - 2, top + 3], [x + i * 4 + 2, top + 3]], '#3a2a20', 1.4);
    g.ell(x, top + 7, 2, 1.2 + (br + 1.6) * 0.5, '#5a2620'); if (d.teddy) g.ell(x + 15, top + 8, 5, 5, '#b98046').ell(x + 11, top + 4, 2, 2, '#a8713c').ell(x + 19, top + 4, 2, 2, '#a8713c');
  }
  private pile(ctx: Ctx, s: Sneak, i: number, t: number): void {
    const q = s.piles[i]!; const g = new Pen(ctx, q.x, q.y - q.def.z);
    if (q.drop) { g.blob([[-14, -14], [0, -20], [14, -14], [16, 2], [-16, 2]], '#a88f62').line([[-4, -16], [5, -16]], '#6a5636', 2.5); return; }
    if (!q.open) { g.rect(-7, -9, 14, 11, '#e0b84a', 2).ring(0, -9, 5, 6, '#c9ccce', 2.6, Math.PI, Math.PI * 2).ell(0, -4, 1.7, 2.2, '#3a2a14'); return; }
    const n = q.def.trophy ? 1 : Math.min(3, q.left); for (let k = n - 1; k >= 0; k--) paintGood(g.at((k - (n - 1) / 2) * 15, k % 2 ? -3 : 0, 0.92), q.def.kind, q.def.trophy, this.look.year);
    const w = (t * 0.45 + i * 0.37) % 1; if (w < 0.16 && !s.dark) glint(g, 7, -13, Math.sin((w / 0.16) * Math.PI));
  }

  /** The dark, with holes in it wherever there is light, and your own eyes getting used to it. */
  private night(ctx: Ctx, s: Sneak): void {
    const c = this.glow.getContext('2d'); const p = this.plan; const me = you(s); if (!c) return;
    c.setTransform(LOW, 0, 0, LOW, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, p.w, p.h); c.fillStyle = 'rgba(8,12,34,0.76)'; c.fillRect(0, 0, p.w, p.h); c.globalCompositeOperation = 'destination-out';
    const hole = (pts: readonly number[], x: number, y: number, r: number, a: number, core = 0.25): void => { const q = c.createRadialGradient(x, y, r * core, x, y, r); q.addColorStop(0, `rgba(0,0,0,${a})`); q.addColorStop(0.7, `rgba(0,0,0,${(a * 0.72).toFixed(3)})`); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; trace(c, pts); c.fill(); };
    hole(lightShape(me.x, me.y - 6, 0, Math.PI * 2, EYES, s.view, RISE, 84), me.x, me.y - 6, EYES, 0.74, 0.15);
    if (s.thieves.length > 1) { const k = s.thieves[1 - s.me]!; hole(lightShape(k.x, k.y - 6, 0, Math.PI * 2, 120, s.view, RISE, 40), k.x, k.y - 6, 120, 0.6); }
    p.lamps.forEach((l, i) => { if (s.lamps[i]) hole(lightShape(l.x, l.y, 0, Math.PI * 2, l.r, s.view, RISE, 72), l.x, l.y, l.r, 0.86); });
    for (const w of s.watchers) { if (w.def.kind === 'light') { hole(circle(w.x, w.y, cone(s, w).reach), w.x, w.y, cone(s, w).reach, 1, 0.7); continue; } if (!this.torched(s, w)) continue; const k = cone(s, w); hole(lightShape(w.x, w.y - 4, w.dir - k.half, w.dir + k.half, k.reach, s.view, RISE, 30), w.x, w.y, k.reach, 0.95, 0.3); hole(circle(w.x, w.y - 26, 52), w.x, w.y - 26, 52, 0.7); }
    const m = p.exit; if (p.id !== 'prison') hole(circle(m.x + m.w / 2, m.y + m.h / 2, 120), m.x + m.w / 2, m.y + m.h / 2, 120, 0.5);
    ctx.drawImage(this.glow, 0, 0, p.w, p.h);
    // The colour of the light.
    p.lamps.forEach((l, i) => { if (!s.lamps[i]) return; const q = ctx.createRadialGradient(l.x, l.y, 10, l.x, l.y, l.r); q.addColorStop(0, 'rgba(255,196,104,0.26)'); q.addColorStop(1, 'rgba(255,170,70,0)'); ctx.fillStyle = q; trace(ctx, lightShape(l.x, l.y, 0, Math.PI * 2, l.r, s.view, RISE, 56)); ctx.fill(); });
  }
  private beams(ctx: Ctx, s: Sneak): void {
    for (const w of s.watchers) {
      if (w.def.kind === 'light') { const r = cone(s, w).reach; new Pen(ctx).ell(w.x, w.y, r, r * 0.9, w.meter > 0.3 ? 'rgba(255,140,90,0.22)' : 'rgba(240,250,255,0.17)').ring(w.x, w.y, r, r * 0.9, 'rgba(255,255,255,0.3)', 2); continue; }
      if (!this.torched(s, w) || w.stunMs > 0) continue; const k = cone(s, w); const hot = w.mode === 'chase' ? '255,96,60' : w.meter > 0.3 ? '255,186,70' : '255,238,176';
      const q = ctx.createRadialGradient(w.x, w.y, 6, w.x, w.y, k.reach); q.addColorStop(0, `rgba(${hot},0.42)`); q.addColorStop(1, `rgba(${hot},0.03)`); ctx.fillStyle = q; trace(ctx, lightShape(w.x + Math.cos(w.dir) * 12, w.y - 4, w.dir - k.half, w.dir + k.half, k.reach - 12, s.view, RISE, 30)); ctx.fill();
    }
  }
  /** In a lit room you can see which way people are looking. */
  private gazes(ctx: Ctx, s: Sneak): void {
    for (const w of s.watchers) { if (!upright(w) || w.stunMs > 0 || w.fedMs > 0 || w.mode === 'favour' || w.def.kind === 'dog' || w.def.kind === 'light') continue; const k = cone(s, w); const hot = w.mode === 'chase' ? '232,60,40' : w.meter > 0.12 ? '240,150,40' : '255,250,225'; const q = ctx.createRadialGradient(w.x, w.y, 8, w.x, w.y, k.reach); q.addColorStop(0, `rgba(${hot},0.44)`); q.addColorStop(0.75, `rgba(${hot},0.24)`); q.addColorStop(1, `rgba(${hot},0.05)`); ctx.fillStyle = q; trace(ctx, lightShape(w.x, w.y - 2, w.dir - k.half, w.dir + k.half, k.reach, s.view, 0, 24)); ctx.fill(); }
  }
  /** Footsteps, creaks and rattles, each as wide as it carries. */
  private marks(ctx: Ctx, s: Sneak, t: number): void {
    const g = new Pen(ctx);
    for (const r of s.rings) { const u = r.t / 700; const a = (1 - u) * (r.loud ? 0.85 : 0.42); if (r.r < 30 && this.plan.lit) continue; g.ring(r.x, r.y, r.r * (0.25 + 0.75 * Math.sqrt(u)), r.r * (0.25 + 0.75 * Math.sqrt(u)) * 0.86, r.loud ? `rgba(255,150,70,${a.toFixed(3)})` : `rgba(226,236,255,${a.toFixed(3)})`, r.loud ? 4.5 : 2.2); }
    // Snores.
    for (const w of s.watchers) if (w.mode === 'asleep') for (let i = 0; i < 3; i++) { const u = (t * 0.42 + i / 3 + w.i * 0.2) % 1; const k = 4 + u * 5; const x = w.bed.x + 14 + u * 16 + Math.sin(u * 6) * 4; const y = w.bed.y - 40 - u * 34; g.fade(Math.sin(u * Math.PI), () => g.line([[x - k, y - k], [x + k, y - k], [x - k, y + k], [x + k, y + k]], w.wake > 0.5 ? '#ffb45a' : '#cfe0ff', 2.6)); }
    if (s.fuse > 0 && this.plan.alarm) { const l = this.plan.alarm; const f = Math.sin(t * 9) > 0; g.ell(l.x, l.y - 50, 26, 26, f ? 'rgba(255,60,40,0.4)' : 'rgba(255,60,40,0.14)').ring(l.x, l.y - 50, 21, 21, '#ffffff', 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, s.fuse / 26000))); }
  }
  /** What the button would do here. */
  private point(ctx: Ctx, s: Sneak, f: Focus, t: number): void {
    const g = new Pen(ctx); const me = you(s); let x = me.x; let y = me.y - 92;
    if (f.kind === 'loot') { const q = s.piles[f.i]!; x = q.x; y = q.y - q.def.z - 40; g.ring(q.x, q.y - q.def.z - 7, 21 + Math.sin(t * 6) * 2, 19 + Math.sin(t * 6) * 2, '#ffe07a', 3); }
    else if (f.kind === 'door') { const q = s.doors[f.i]!.def; x = q.x + q.w / 2; y = q.y - RISE - 18; }
    else if (f.kind === 'alarm') { x = s.plan.alarm!.x; y = s.plan.alarm!.y - 104; } else if (f.kind === 'lever') { const l = s.plan.levers[f.i]!; x = l.x; y = l.y - 72; }
    else if (f.kind === 'dog') { const w = s.watchers[f.i]!; x = w.x; y = w.y - 58; g.line([[x - 14, y + 16], [x + 10, y + 12]], '#b4543a', 8).line([[x - 14, y + 15], [x + 10, y + 11]], '#d87a58', 3); }
    if (f.kind === 'hide' || f.kind === 'cart') { const c = f.kind === 'cart' ? cartOf(s.watchers[f.i]!) : (() => { const q = s.plan.props[f.i]!; return { x: q.x + q.w / 2, y: q.y - q.tall }; })(); const cy = f.kind === 'cart' ? c.y - 56 : c.y - 14; for (const i of [-1, 1]) g.ell(c.x + i * 7, cy, 5, 5, 'rgba(255,248,220,0.85)').ell(c.x + i * 7 + Math.sin(t * 2) * 2, cy, 2, 2.4, '#1d1712'); return; }
    drawKeyCap(ctx, 'Enter', x - 28, y - 26, 24);
  }
  /** Over each head: how sure they are. */
  private heads(ctx: Ctx, s: Sneak): void {
    for (const w of s.watchers) { if (w.def.kind === 'light' || !upright(w) || (w.meter < 0.08 && w.mode !== 'chase') || w.mode === 'favour') continue; const g = new Pen(ctx, w.x, w.y - (w.def.kind === 'child' ? 74 : w.def.kind === 'dog' ? 54 : 92)); const hot = w.mode === 'chase'; const c = hot ? '#ff4a34' : w.meter > 0.3 ? '#ffb43a' : '#fff0c0'; g.ell(0, 0, 13, 13, 'rgba(14,12,20,0.78)').ring(0, 0, 13, 13, c, 3.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (hot ? 1 : Math.max(0.03, w.meter))); if (hot) g.line([[0, -7], [0, 2]], c, 4).ell(0, 7, 2.3, 2.3, c); else g.bend([-4, -4], [-1, -10], [4, -4], c, 2.8).bend([4, -4], [3, 0], [0, 2], c, 2.8).ell(0, 7, 2, 2, c); }
  }
  private speech(ctx: Ctx, s: Sneak, said: Said, v: View): void { const w = said.who >= 0 ? s.watchers[said.who] : undefined; speak(ctx, w ? w.x : said.x, w ? w.y : said.y, said, v); }
  /** The face that matters most just now, close to. */
  portrait(ctx: Ctx, s: Sneak, t: number, v: View): void {
    let best: Watcher | null = null; for (const w of s.watchers) if (upright(w) && w.def.kind !== 'light' && w.def.kind !== 'camera' && w.def.kind !== 'dog' && (w.meter > 0.2 || w.mode === 'chase') && (!best || w.meter + (w.mode === 'chase' ? 1 : 0) > best.meter + (best.mode === 'chase' ? 1 : 0))) best = w;
    if (!best) return; const w = best; const me = you(s); const x = me.x > 1150 && me.y < 330 ? v.x0 + 130 : v.x1 - 130; const y = v.y0 + (x < 800 ? 214 : 128); const hot = w.mode === 'chase';
    const dx = me.x - w.x; const dy = me.y - w.y;
    drawFace(ctx, x, y, { look: bustFor(w.def.kind, w.def.seed, this.look.year, this.look.city), dress: this.dress(w), expression: hot ? 'angry' : w.stunMs > 0 ? 'surprised' : w.meter > 0.65 ? 'stern' : w.meter > 0.3 ? 'surprised' : 'thinking', level: w.meter, hot, dx, dy, t, mouth: hot ? 0.6 + 0.4 * Math.sin(t * 13) : w.meter > 0.3 ? 0.25 : 0 });
  }
}
export interface Face { readonly look: PersonLook; readonly dress?: Dress; readonly expression: 'neutral' | 'angry' | 'worried' | 'sad' | 'surprised' | 'thinking' | 'afraid' | 'stern' | 'tired'; readonly level: number; readonly hot: boolean; readonly dx: number; readonly dy: number; readonly t: number; readonly mouth: number }
export function drawFace(ctx: Ctx, x: number, y: number, f: Face): void {
  const r = 92; const g = new Pen(ctx); const { hot, t } = f; const c = hot ? '#ff4a34' : f.level > 0.3 ? '#ffb43a' : '#e8dcc0'; const l = Math.hypot(f.dx, f.dy) || 1;
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip(); g.rect(x - r, y - r, r * 2, r * 2, hot ? '#4a1a16' : '#232a40').ell(x, y - 10, r * 0.9, r * 0.8, hot ? '#7a2a20' : '#36405c');
  const bx = x + (hot ? Math.sin(t * 30) * 3 : 0); const by = y + 26 - (hot ? 6 : 0); const br = hot ? 74 : 64;
  drawBust(ctx, { x: bx, y: by, radius: br, look: f.look, expression: f.expression, lookAt: { x: f.dx / l, y: f.dy / l }, mouthOpen: f.mouth, tilt: f.dress && f.dress.hat !== 'none' ? 0 : Math.sin(t * 2) * 0.05 }); if (f.dress) hatOn(ctx, f.dress, bx, by - br * 0.12, br * 0.93);
  ctx.restore(); g.ring(x, y, r, r, 'rgba(10,8,14,0.85)', 11).ring(x, y, r, r, c, 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (hot ? 1 : Math.max(0.05, Math.min(1, f.level))));
}
export function speak(ctx: Ctx, tx: number, ty: number, said: Said, v: View): void {
  drawSpeechBubble(ctx, { x: Math.max(v.x0 + 170, Math.min(v.x1 - 170, tx)), y: Math.max(v.y0 + 16, ty - 164), text: said.text, maxWidth: 300, fontSize: 23, align: 'center', tailX: tx, tailY: ty - 84, pop: Math.min(1, said.t / 110), alpha: Math.min(1, (SAY_MS - said.t) / 200) });
}
function glint(g: Pen, x: number, y: number, a: number): void { g.fade(a, () => g.line([[x - 7, y], [x + 7, y]], '#fffbe0', 1.8).line([[x, y - 7], [x, y + 7]], '#fffbe0', 1.8)); }
export function trace(c: Ctx, pts: readonly number[]): void { c.beginPath(); for (let i = 0; i < pts.length; i += 2) if (i) c.lineTo(pts[i]!, pts[i + 1]!); else c.moveTo(pts[0]!, pts[1]!); c.closePath(); }
const circle = (x: number, y: number, r: number): number[] => { const out: number[] = []; for (let i = 0; i < 28; i++) out.push(x + Math.cos((i / 28) * Math.PI * 2) * r, y + Math.sin((i / 28) * Math.PI * 2) * r); return out; };

function drawDog(g0: Pen, w: Watcher, t: number): void {
  const c = '#8a5a34'; const belly = '#d8b07a';
  if (w.mode === 'asleep' || w.mode === 'waking') { const g = g0.at(w.bed.x, w.bed.y); const br = Math.sin(t * 1.6) * 1.2; g.ell(0, -8, 20, 12 + br, c).ell(2, -5, 13, 7 + br, belly).ell(-15, -8, 9, 7, c).ell(-19, -13, 3.6, 6, sh(c, 0.7)).ell(-22, -6, 2.4, 2, '#1d1712').line([[-15, -9], [-11, -9]], '#1d1712', 1.4).bend([18, -6], [26, -2], [16, 1], c, 4); if (w.mode === 'waking') g.ell(-15, -22, 9, 8, c); return; }
  const f = Math.cos(w.dir) >= 0 ? 1 : -1; const g = g0.at(w.x, w.y, 1, f as 1 | -1); const hap = w.fedMs > 0; const wag = Math.sin(t * (hap ? 22 : 7)) * (hap ? 9 : 3); const st = w.stride * 1.6;
  g.ell(0, 0, 22, 5, 'rgba(0,0,0,0.3)'); for (const [x, ph] of [[-12, 0], [-8, 2], [9, 1], [13, 3]] as const) g.line([[x, -14], [x + Math.sin(st + ph * 1.6) * 5, 0]], sh(c, ph % 2 ? 0.8 : 1), 4.6);
  g.ell(0, -18, 18, 9, c).ell(1, -14, 14, 5, belly).bend([-17, -20], [-24, -26], [-24 + wag * 0.4, -34 + Math.abs(wag) * 0.2], c, 4.5).ell(18, -28, 9.5, 8.5, c).ell(26, -25, 6, 4.6, belly).ell(31, -27, 2.4, 2, '#1d1712').ell(20, -30, 1.7, 1.9, '#1d1712').ell(13, -30, 3.8, 7.5, sh(c, 0.68)).rect(10, -21, 5, 7, '#c23a34', 1);
  if (w.mode === 'curious' && w.t < 260) g.poly([[25, -23], [32, -21], [26, -18]], '#7a2020'); if (hap) g.ell(27, -19, 2.4, 4, '#e87a88');
}
