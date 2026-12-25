/**
 * The Break-In, played out: you, the people who live or work there, the doors, the dark and the things worth having.
 * Pure and stepped at 1/120 s; the same seed and the same presses always give the same night.
 */
import type { RandomStream } from '../../engine/rng';
import { lifted, newLock, setPin, stepLock, type Lock } from './lock';
import { blocksView, hides, mid, solid, within, type Box, type Cast, type Door, type GoodKind, type Loot, type Plan, type Pt } from './plan';
import { BODY, Nav, seen, settle, turnTo } from './space';
import { stepWatcher, wakeAll, type Watcher } from './watchers';

export type SneakMode = 'house' | 'lift' | 'crew' | 'wall';
export interface SneakSetup {
  readonly plan: Plan; readonly mode: SneakMode; readonly seconds: number; readonly difficulty: number;
  /** 0 to 1, from what the player can see about themselves: quiet feet, steady hands, a cool head. */
  readonly feet: number; readonly hands: number; readonly nerve: number;
  /** Full marks for what comes out. */
  readonly target: number;
  readonly alarmBells: boolean;
}
export type SneakEvent = { readonly type:
  | 'step' | 'creak' | 'take' | 'bank' | 'huh' | 'sure' | 'lost' | 'grabbed' | 'wake' | 'pin' | 'rattle' | 'open' | 'whistle' | 'door' | 'hide' | 'unhide' | 'twist' | 'awake' | 'bark' | 'treat' | 'scream' | 'bell' | 'cut' | 'favour'
  | 'swap' | 'lever' | 'away' | 'last' | 'say' | 'tooheavy' | 'santa'; readonly x: number; readonly y: number; readonly who?: number; readonly n?: number; readonly text?: 'who' | 'oi' | 'nothing' | 'santa' | 'favour' | 'help' | 'thief' };

export interface Carried { readonly kind: GoodKind; readonly value: number; readonly weight: number; readonly trophy?: string }
export interface Thief {
  x: number; y: number; vx: number; vy: number; dir: number; stride: number; creep: boolean;
  /** The prop, or the cart-pusher, you are hiding in: -1 for neither. */
  hide: number; cart: number;
  bag: Carried[]; weight: number; value: number;
  busyMs: number; busyAt: number; downMs: number; graceMs: number; limpMs: number;
  /** Clothes left in other people's hands. */
  lost: number;
  lever: number; home: boolean; bankMs: number;
}
export interface Pile { def: Loot; x: number; y: number; left: number; open: boolean; drop?: Carried[] }
export interface Ring { x: number; y: number; r: number; t: number; loud: boolean }
export interface Swing { readonly def: Door; open: number; locked: boolean; hold: number }
export interface Walker { x: number; y: number; dir: number; stride: number; leg: number; wait: number; gone: boolean ; via: Pt | null; viaMs: number }
export interface Tally { banked: number; items: number; sure: number; huh: number; grabs: number; alarm: boolean; noise: number; hurt: boolean; trophy: string | null; away: boolean; caught: boolean; inside: boolean; pins: number; rattles: number; goods: GoodKind[] }
export type Focus = { kind: 'loot'; i: number } | { kind: 'door'; i: number } | { kind: 'alarm' } | { kind: 'lever'; i: number } | { kind: 'hide'; i: number } | { kind: 'cart'; i: number } | { kind: 'dog'; i: number } | { kind: 'go' };
export interface SneakInput { mx: number; my: number; use: boolean; alt: boolean; whistle: boolean; swap: boolean }

export interface Sneak {
  readonly set: SneakSetup; readonly plan: Plan; readonly rng: RandomStream;
  ms: number; readonly durationMs: number; act: 1 | 2 | 3; over: boolean; overMs: number;
  thieves: Thief[]; me: number;
  watchers: Watcher[]; crowd: Walker[];
  piles: Pile[]; doors: Swing[]; rings: Ring[];
  lamps: boolean[]; dark: boolean;
  lock: (Lock & { on: { kind: 'loot' | 'door' | 'alarm'; i: number } }) | null;
  treats: number; favour: boolean;
  /** The silent alarm: ms until it is not silent. -1 when it is not running. */
  fuse: number;
  tally: Tally; events: SneakEvent[];
  walls: Box[]; navAll: Nav; navYou: Nav; navGate: Nav | null; view: Box[]; viewKey: string;
  /** Where the mouse sent you. */
  goto: { x: number; y: number; use: boolean; since: number } | null;
}

export const TWIST = 0.36; export const ACT3 = 0.72; export const LAST = 0.87;
export const CREEP = 98; export const WALK = 186;
export const USE_REACH = 64;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

const thief = (p: Pt, dx = 0): Thief => ({ x: p.x + dx, y: p.y, vx: 0, vy: 0, dir: 0, stride: 0, creep: false, hide: -1, cart: -1, bag: [], weight: 0, value: 0, busyMs: 0, busyAt: -1, downMs: 0, graceMs: 0, limpMs: 0, lost: 0, lever: -1, home: true, bankMs: 0 });
export const newWatcher = (def: Cast, at: Pt, i: number): Watcher => ({ def, i, x: at.x, y: at.y, dir: ((def.route[0]?.look ?? 90) * Math.PI) / 180, stride: 0, mode: def.asleep ? 'asleep' : 'round', meter: 0, t: 0, leg: 0, wait: def.route[0]?.wait ?? 0, goal: null, lostMs: 0, stunMs: 0, wake: 0, fedMs: 0, backMs: 0, garment: 0, said: 0, hot: 0, via: null, viaMs: 0, bed: at, here: true, quietMs: 0, huhAt: -9999, sureAt: -9999 });

export function createSneak(set: SneakSetup, rng: RandomStream): Sneak {
  const { plan } = set;
  const fixed: Box[] = [...plan.walls, ...plan.props.filter(solid)];
  const shut = plan.doors.filter((d) => d.locked || d.gate !== undefined);
  const s: Sneak = {
    set, plan, rng, ms: 0, durationMs: set.seconds * 1000, act: 1, over: false, overMs: 0,
    thieves: set.mode === 'crew' ? [thief(plan.start), thief(plan.start, -34)] : [thief(plan.start)], me: 0,
    watchers: plan.cast.filter((c) => !c.from && !c.late).map((c, i) => newWatcher(c, c.route[0]!, i)),
    crowd: plan.extras.map((e) => ({ x: e.x, y: e.y, dir: (e.look * Math.PI) / 180, stride: 0, leg: 0, wait: rng.next() * 1500, gone: false, via: null, viaMs: 0 })),
    piles: plan.loot.map((def) => ({ def, x: def.x, y: def.y, left: def.count, open: !def.pins })),
    doors: plan.doors.map((def) => ({ def, open: 0, locked: def.locked === true || def.gate !== undefined, hold: 0 })), rings: [],
    lamps: plan.lamps.map((l) => l.on), dark: !plan.lit, lock: null, treats: 2, favour: true, fuse: -1,
    tally: { banked: 0, items: 0, sure: 0, huh: 0, grabs: 0, alarm: false, noise: 0, hurt: false, trophy: null, away: false, caught: false, inside: false, pins: 0, rattles: 0, goods: [] },
    events: [], walls: fixed, navAll: new Nav(plan.w, plan.h, fixed), navYou: new Nav(plan.w, plan.h, [...fixed, ...shut]), navGate: plan.doors.some((d) => d.gate !== undefined) ? new Nav(plan.w, plan.h, [...fixed, ...plan.doors.filter((d) => d.gate !== undefined)]) : null, view: [], viewKey: '-', goto: null,
  };
  // The same rooms, but nobody keeps exactly the same hours twice.
  for (const w of s.watchers) if (w.def.route.length > 1 && !w.def.asleep) { w.leg = Math.floor(rng.next() * w.def.route.length); const at = w.def.route[w.leg]!; w.x = at.x; w.y = at.y; w.wait = at.wait * (0.3 + rng.next() * 0.7); if (at.look !== undefined) w.dir = (at.look * Math.PI) / 180; }
  freshView(s);
  return s;
}

/** Everything that stops a line of sight just now. */
export function freshView(s: Sneak): void {
  let key = ''; for (const d of s.doors) key += d.open < 0.5 ? '0' : '1';
  if (key === s.viewKey) return;
  s.viewKey = key;
  s.view = [...s.plan.walls.filter((w) => !w.glass), ...s.plan.props.filter(blocksView), ...s.doors.filter((d) => d.open < 0.5).map((d) => d.def)];
}
export function emit(s: Sneak, type: SneakEvent['type'], at: Pt, extra: Partial<SneakEvent> = {}): void { s.events.push({ type, x: at.x, y: at.y, ...extra }); }
export const you = (s: Sneak): Thief => s.thieves[s.me]!;
export const left = (s: Sneak): number => s.durationMs - s.ms;
export const outside = (s: Sneak, t: Pt): boolean => within(s.plan.exit, t.x, t.y, 8);
export const hidden = (t: Thief): boolean => t.hide >= 0 || t.cart >= 0;
/** Which lamps light a place, if any do. */
export function lightAt(s: Sneak, x: number, y: number): boolean {
  if (!s.dark) return true;
  return s.plan.lamps.some((l, i) => s.lamps[i] && Math.hypot(l.x - x, l.y - y) < l.r && seen(l, { x, y }, s.view));
}

/** A noise: it is drawn as a ring, and anybody inside the ring heard it. */
export function noise(s: Sneak, x: number, y: number, r: number, bump: number, loud: boolean): void {
  if (loud || r > 40) s.rings.push({ x, y, r, t: 0, loud });
  if (s.rings.length > 24) s.rings.shift();
  if (s.set.mode === 'lift' && !loud) return;
  for (const w of s.watchers) {
    if (!w.here || w.def.kind === 'light' || w.def.kind === 'camera' || w.stunMs > 0) continue;
    const d = Math.hypot(w.x - x, w.y - y); const reach = (seen(w, { x, y }, s.view) ? r : r * 0.62) * (w.def.kind === 'dog' ? 1.15 : 1);
    if (d > reach) continue;
    const near = 1 - (d / reach) * 0.55;
    s.tally.noise += bump * near * 10;
    if (w.mode === 'asleep') { w.wake += bump * near * 0.8; continue; }
    if (w.mode === 'chase' || w.fedMs > 0) continue;
    w.meter = Math.min(0.92, w.meter + bump * near);
    if (w.meter >= 0.3) w.goal = { x, y };
  }
}

const MOVE_EASE = 9;
function moveThief(s: Sneak, t: Thief, mx: number, my: number, dt: number): void {
  const load = Math.max(0.62, 1 - t.weight * 0.045);
  const hot = s.watchers.some((w) => w.mode === 'chase');
  const top = (t.creep ? CREEP : WALK * (hot ? 1.16 : 1)) * load * (t.limpMs > 0 ? 0.68 : 1) * (t.graceMs > 0 ? 1.18 : 1);
  t.vx += (mx * top - t.vx) * Math.min(1, dt * MOVE_EASE); t.vy += (my * top - t.vy) * Math.min(1, dt * MOVE_EASE);
  const speed = Math.hypot(t.vx, t.vy);
  if (speed < 4) return;
  const ox = t.x; const oy = t.y;
  const boxes = s.walls; const shut = s.doors.filter((d) => d.open < 0.4).map((d) => d.def);
  const a = settle(t.x + t.vx * dt, t.y + t.vy * dt, BODY, shut.length ? [...boxes, ...shut] : boxes);
  t.x = Math.max(16, Math.min(s.plan.w - 16, a.x)); t.y = Math.max(30, Math.min(s.plan.h - 10, a.y));
  const went = Math.hypot(t.x - ox, t.y - oy);
  t.dir += turnTo(t.dir, Math.atan2(t.vy, t.vx)) * Math.min(1, dt * 14);
  const was = Math.floor(t.stride / Math.PI); t.stride += went * (t.creep ? 0.088 : 0.066);
  if (Math.floor(t.stride / Math.PI) !== was) footfall(s, t);
}
function footfall(s: Sneak, t: Thief): void {
  const soft = s.plan.props.some((p) => p.kind === 'rug' && within(p, t.x, t.y)) || s.plan.floors.some((f) => (f.kind === 'carpet' || f.kind === 'grass') && within(f, t.x, t.y)) ? 0.62 : 1;
  const r = (t.creep ? 40 : 128) * soft * (1 + t.weight * 0.05) * (1 - 0.22 * s.set.feet);
  noise(s, t.x, t.y, r, t.creep ? 0.05 : 0.17, false);
  emit(s, 'step', t, { n: t.creep ? 0 : 1 });
  if (s.plan.creaks.some((c) => Math.hypot(c.x - t.x, c.y - t.y) < 19)) { noise(s, t.x, t.y, t.creep ? 105 : 210, t.creep ? 0.14 : 0.4, true); emit(s, 'creak', t); }
}

/** What the confirm button would do here. */
export function focusOf(s: Sneak, t = you(s)): Focus | null {
  if (hidden(t) || t.downMs > 0) return null;
  let best: Focus | null = null; let bestD = USE_REACH;
  const offer = (f: Focus, x: number, y: number, bias = 0): void => { const d = Math.hypot(x - t.x, (y - t.y) * 1.05) + bias; if (d < bestD) { bestD = d; best = f; } };
  s.watchers.forEach((w, i) => { if (w.def.kind === 'dog' && w.here && w.mode !== 'asleep' && w.fedMs <= 0 && s.treats > 0) offer({ kind: 'dog', i }, w.x, w.y, -34); });
  s.piles.forEach((p, i) => { if (p.left > 0) offer({ kind: 'loot', i }, p.x, p.y, -8); });
  s.doors.forEach((d, i) => { if (d.locked && d.def.locked) { const m = mid(d.def); offer({ kind: 'door', i }, m.x, m.y); } });
  if (s.plan.alarm && s.fuse > 0) offer({ kind: 'alarm' }, s.plan.alarm.x, s.plan.alarm.y, -10);
  if (s.thieves.length > 1) s.plan.levers.forEach((l, i) => offer({ kind: 'lever', i }, l.x, l.y));
  if (s.plan.id === 'prison' && canGo(s) && outside(s, t)) offer({ kind: 'go' }, t.x, t.y, 20);
  if (best) return best;
  bestD = USE_REACH - 6;
  s.plan.props.forEach((p, i) => { if (hides(p) && p.kind !== 'cart') { const m = mid(p); offer({ kind: 'hide', i }, m.x, Math.max(p.y, Math.min(p.y + p.h, t.y))); } else if (p.kind === 'cart') { const m = mid(p); offer({ kind: 'hide', i }, m.x, m.y); } });
  s.watchers.forEach((w, i) => { if (w.def.cart && w.here) { const c = cartOf(w); offer({ kind: 'cart', i }, c.x, c.y); } });
  return best;
}
export const cartOf = (w: Watcher): Pt => ({ x: w.x + Math.cos(w.dir) * 44, y: w.y + Math.sin(w.dir) * 30 });
export const canGo = (s: Sneak): boolean => s.ms >= s.durationMs * LAST;

function use(s: Sneak, t: Thief): void {
  if (t.busyMs > 0 || t.downMs > 0) return;
  if (hidden(t)) { t.hide = -1; t.cart = -1; emit(s, 'unhide', t); return; }
  if (t.lever >= 0) { t.lever = -1; emit(s, 'lever', t, { n: 0 }); return; }
  const f = focusOf(s, t);
  if (!f) return;
  switch (f.kind) {
    case 'loot': {
      const p = s.piles[f.i]!;
      if (!p.open) { s.lock = Object.assign(newLock(p.def.pins!, s.set.hands, s.rng), { on: { kind: 'loot' as const, i: f.i } }); t.vx = 0; t.vy = 0; break; }
      t.busyMs = p.drop ? 260 : p.def.trophy ? 700 : 300 + p.def.weight * 90; t.busyAt = f.i; t.vx *= 0.2; t.vy *= 0.2;
      break;
    }
    case 'door': s.lock = Object.assign(newLock(2, s.set.hands, s.rng), { on: { kind: 'door' as const, i: f.i } }); t.vx = 0; t.vy = 0; break;
    case 'alarm': s.lock = Object.assign(newLock(2, s.set.hands, s.rng), { on: { kind: 'alarm' as const, i: 0 } }); t.vx = 0; t.vy = 0; break;
    case 'lever': { const l = s.plan.levers[f.i]!; t.lever = f.i; t.x = l.x; t.y = l.y + 14; t.vx = 0; t.vy = 0; t.dir = -Math.PI / 2; emit(s, 'lever', t, { n: 1 }); break; }
    case 'hide': t.hide = f.i; t.vx = 0; t.vy = 0; emit(s, 'hide', t); break;
    case 'cart': t.cart = f.i; t.vx = 0; t.vy = 0; emit(s, 'hide', t); break;
    case 'dog': { const w = s.watchers[f.i]!; s.treats--; w.fedMs = 60000; w.mode = 'round'; w.meter = 0; emit(s, 'treat', w); break; }
    case 'go': t.busyMs = 1500; t.busyAt = -2; break;
  }
}
function pocket(s: Sneak, t: Thief): void {
  const i = t.busyAt; t.busyAt = -1;
  if (i === -2) { s.tally.away = true; emit(s, 'away', t); return; }
  const p = s.piles[i]; if (!p || p.left <= 0) return;
  const got: Carried[] = p.drop ?? [{ kind: p.def.kind, value: p.def.value, weight: p.def.weight, ...(p.def.trophy ? { trophy: p.def.trophy } : {}) }];
  p.left = p.drop ? 0 : p.left - 1;
  for (const g of got) { t.bag.push(g); t.weight += g.weight; t.value += g.value; }
  emit(s, 'take', p, { n: got.reduce((a, g) => a + g.value, 0) });
  if (s.set.mode !== 'lift') noise(s, p.x, p.y, 46 + p.def.weight * 14, 0.06, false);
}
/** Whatever is in your arms goes to safety when you reach it. */
function bank(s: Sneak, t: Thief): void {
  if (!t.bag.length || !outside(s, t)) return;
  s.tally.banked += t.value; s.tally.items += t.bag.length; s.tally.goods.push(...t.bag.map((b) => b.kind));
  const odd = t.bag.find((b) => b.trophy)?.trophy; if (odd) s.tally.trophy = odd;
  emit(s, 'bank', t, { n: t.value }); t.bankMs = 600;
  t.bag = []; t.weight = 0; t.value = 0;
}
/** Somebody has hold of you. You leave them with the coat, and the bag where it fell. */
export function grab(s: Sneak, t: Thief, w: Watcher): void {
  s.tally.grabs++; t.lost++; w.garment = t.lost; w.stunMs = 3000; w.meter = 0.4; w.mode = 'search'; w.t = 0; w.goal = { x: w.x, y: w.y };
  if (t.weight >= 4 && s.act === 3) { s.tally.hurt = true; t.limpMs = 7000; }
  if (t.bag.length) { s.piles.push({ def: { kind: t.bag[0]!.kind, x: t.x, y: t.y, z: 0, value: t.value, weight: t.weight, count: 1 }, x: t.x, y: t.y, left: 1, open: true, drop: t.bag }); t.bag = []; t.weight = 0; t.value = 0; }
  t.downMs = 420; t.graceMs = 2600; t.hide = -1; t.cart = -1; t.lever = -1; t.busyMs = 0; t.busyAt = -1; if (t === you(s)) { s.lock = null; s.goto = null; }
  emit(s, 'grabbed', t, { who: w.i });
  if (s.ms > s.durationMs * 0.93) s.tally.caught = true;
}

function stepLockpicking(s: Sneak, t: Thief, input: SneakInput, ms: number): void {
  const l = s.lock!;
  if (input.alt || Math.abs(input.my) > 0.5) { s.lock = null; return; }
  stepLock(l, Math.sign(input.mx), ms);
  if (!input.use) return;
  const how = setPin(l, s.rng);
  if (how === 'rattle') {
    s.tally.rattles++; emit(s, 'rattle', t); noise(s, t.x, t.y, 165, 0.22, true);
    if (l.on.kind === 'loot' && s.set.alarmBells && l.rattles >= 4 && !s.tally.alarm) ringBell(s, t);
  } else if (how !== 'none') {
    s.tally.pins++; emit(s, how === 'open' ? 'open' : 'pin', t, { n: l.set });
    if (how === 'open') {
      if (l.on.kind === 'loot') s.piles[l.on.i]!.open = true;
      else if (l.on.kind === 'door') { s.doors[l.on.i]!.locked = false; freeDoors(s); }
      else { s.fuse = -1; emit(s, 'cut', t); }
      s.lock = null;
    }
  }
}
/** On the far side of the gate, which opens from in there with a shove. */
export const behindGate = (s: Sneak, t: Pt): boolean => { if (!s.navGate) return false; const m = mid(s.plan.exit); return s.navGate.walk(t.x, t.y, m.x, m.y) > 9000; };
export const pinIsUp = (s: Sneak): boolean => !!s.lock && lifted(s.lock);
function freeDoors(s: Sneak): void { s.navYou = new Nav(s.plan.w, s.plan.h, [...s.walls, ...s.doors.filter((d) => d.locked).map((d) => d.def)]); }

/** Bells. Everybody within the building starts paying attention. */
export function ringBell(s: Sneak, at: Pt): void {
  s.tally.alarm = true; s.fuse = -1; emit(s, 'bell', at);
  for (const w of s.watchers) if (w.def.kind !== 'light' && w.def.kind !== 'camera') { if (w.mode === 'asleep') w.wake = 9; else if (w.mode !== 'chase') { w.meter = Math.max(w.meter, 0.4); w.goal = { x: at.x, y: at.y }; w.mode = 'curious'; w.t = 0; } }
}

function stepMate(s: Sneak, t: Thief, ms: number): void {
  if (t.downMs > 0 || t.lever >= 0 || hidden(t)) { t.vx = 0; t.vy = 0; return; }
  // Told to come away, chased, or nearly out of time: make for the van.
  if (!t.home && s.ms < s.durationMs * 0.84 && !s.watchers.some((w) => w.mode === 'chase' && Math.hypot(w.x - t.x, w.y - t.y) < 260)) { t.vx *= 0.8; t.vy *= 0.8; return; }
  if (outside(s, t)) { t.vx = 0; t.vy = 0; return; }
  const m = mid(s.plan.exit); const to = s.navYou.toward(t.x, t.y, m.x - 20, m.y); const d = Math.hypot(to.x - t.x, to.y - t.y) || 1;
  t.creep = s.act < 3; moveThief(s, t, (to.x - t.x) / d, (to.y - t.y) / d, ms / 1000);
}

function twist(s: Sneak): void {
  s.act = 2; emit(s, 'twist', you(s));
  for (const c of s.plan.cast) if (c.from) { const w = newWatcher(c, c.from, s.watchers.length); w.goal = null; s.watchers.push(w); }
  if (s.plan.twist === 'blackout') { s.dark = true; s.lamps = s.lamps.map(() => false); }
  if (s.plan.twist === 'home') s.lamps = s.lamps.map((on, i) => on || i === 0);
  if (s.plan.twist === 'bell') s.fuse = Math.max(9000, Math.min(26000, s.durationMs * 0.3));
}
function everybodyUp(s: Sneak): void {
  s.act = 3; emit(s, 'awake', you(s));
  for (const c of s.plan.cast) if (c.late) s.watchers.push(newWatcher(c, c.route[0]!, s.watchers.length));
  wakeAll(s);
  if (s.plan.twist !== 'blackout') s.lamps = s.lamps.map(() => true);
}

export function step(s: Sneak, input: SneakInput, ms: number): void {
  if (s.over) { s.overMs += ms; return; }
  const dt = ms / 1000; s.ms += ms;
  const t = you(s);
  if (s.act === 1 && s.ms >= s.durationMs * TWIST) twist(s);
  if (s.act === 2 && s.ms >= s.durationMs * ACT3) everybodyUp(s);
  if (s.ms - ms < s.durationMs * LAST && s.ms >= s.durationMs * LAST) emit(s, 'last', mid(s.plan.exit));
  if (s.fuse > 0) { s.fuse -= ms; if (s.fuse <= 0) ringBell(s, s.plan.alarm ?? t); }

  for (const r of s.rings) r.t += ms;
  while (s.rings.length && s.rings[0]!.t > 700) s.rings.shift();
  for (const k of s.thieves) { k.downMs = Math.max(0, k.downMs - ms); k.graceMs = Math.max(0, k.graceMs - ms); k.limpMs = Math.max(0, k.limpMs - ms); k.bankMs = Math.max(0, k.bankMs - ms); if (outside(s, k)) k.home = true; }

  if (input.swap && s.thieves.length > 1) { s.lock = null; s.goto = null; s.me = 1 - s.me; you(s).home = false; emit(s, 'swap', you(s)); }
  if (input.whistle) {
    emit(s, 'whistle', t); noise(s, t.x, t.y, 330, 0.5, true);
    if (s.thieves.length > 1) { const mate = s.thieves[1 - s.me]!; mate.home = true; mate.lever = -1; }
  }
  const pushing = Math.abs(input.mx) + Math.abs(input.my) > 0.1;
  if (s.lock) stepLockpicking(s, t, input, ms);
  else {
    if (input.alt && t.downMs <= 0) t.creep = !t.creep;
    if (input.use) use(s, t);
    if (t.busyMs > 0) { t.busyMs -= ms; t.vx *= 0.9; t.vy *= 0.9; if (t.busyMs <= 0) pocket(s, t); } else if (t.downMs <= 0) {
      if (hidden(t)) { if (pushing && !input.use) { t.hide = -1; t.cart = -1; emit(s, 'unhide', t); } } else if (t.lever >= 0) { if (pushing) t.lever = -1; } else moveThief(s, t, input.mx, input.my, dt);
    }
  }
  if (t.cart >= 0) { const c = cartOf(s.watchers[t.cart]!); t.x = c.x; t.y = c.y; }
  for (const k of s.thieves) { if (k !== t) stepMate(s, k, ms); bank(s, k); }

  for (const d of s.doors) {
    const m = mid(d.def);
    if (d.def.gate !== undefined) { const want = s.thieves.some((k) => k.lever === d.def.gate || (behindGate(s, k) && Math.hypot(k.x - m.x, k.y - m.y) < 52)) || s.watchers.some((w) => w.here && w.mode === 'chase' && Math.hypot(w.x - m.x, w.y - m.y) < 40); const was = d.locked; d.locked = !want && !behindGate(s, you(s)); if (was !== d.locked) freeDoors(s); d.open += ((want ? 1 : 0) - d.open) * Math.min(1, dt * 7); continue; }
    let near = false; let brisk = false;
    for (const k of s.thieves) if (!d.locked && !hidden(k) && Math.hypot(k.x - m.x, k.y - m.y) < 42) { near = true; if (!k.creep && Math.hypot(k.vx, k.vy) > 60) brisk = true; }
    for (const w of s.watchers) if (w.here && w.mode !== 'asleep' && w.def.kind !== 'light' && w.def.kind !== 'camera' && Math.hypot(w.x - m.x, w.y - m.y) < 40) near = true;
    for (const c of s.crowd) if (Math.hypot(c.x - m.x, c.y - m.y) < 40) near = true;
    if (near) { if (d.open < 0.15 && d.hold <= 0) { emit(s, 'door', m); if (brisk) noise(s, m.x, m.y, 120, 0.16, false); } d.hold = 420; } else d.hold = Math.max(0, d.hold - ms);
    d.open += ((d.hold > 0 ? 1 : 0) - d.open) * Math.min(1, dt * (d.hold > 0 ? 13 : 7));
  }
  freshView(s);
  for (const w of s.watchers) stepWatcher(s, w, ms);
  stepCrowd(s, ms);

  const done = s.ms >= s.durationMs;
  if (done || (s.ms >= s.durationMs * 0.93 && (s.tally.away || s.tally.caught))) finish(s);
}
function stepCrowd(s: Sneak, ms: number): void {
  s.crowd.forEach((c, i) => {
    const e = s.plan.extras[i]!;
    if (e.pose !== 'stroll' || !e.route?.length || c.gone) return;
    if (c.wait > 0) { c.wait -= ms; return; }
    const to = e.route[c.leg % e.route.length]!; if (!c.via || (c.viaMs -= ms) <= 0 || Math.hypot(c.via.x - c.x, c.via.y - c.y) < 3) { c.via = s.navAll.toward(c.x, c.y, to.x, to.y); c.viaMs = 240; } const step = c.via; const d = Math.hypot(step.x - c.x, step.y - c.y); const go = 62 * (ms / 1000);
    if (Math.hypot(to.x - c.x, to.y - c.y) < 8) { c.leg++; c.wait = 900 + ((e.seed * 37 + c.leg * 911) % 2600); return; }
    c.dir += turnTo(c.dir, Math.atan2(step.y - c.y, step.x - c.x)) * Math.min(1, ms / 120);
    c.x += ((step.x - c.x) / (d || 1)) * Math.min(d, go); c.y += ((step.y - c.y) / (d || 1)) * Math.min(d, go); c.stride += go * 0.07;
  });
}
function finish(s: Sneak): void {
  s.over = true; const t = s.tally;
  const out = s.plan.id === 'prison' ? t.away : s.thieves.every((k) => outside(s, k));
  const chased = s.watchers.some((w) => w.mode === 'chase');
  t.inside = !out; if (!out) t.caught = true;
  t.away = !t.caught && !chased;
  emit(s, 'away', you(s));
}
/** For the share of the night gone by, 0 to 1. */
export const progress = (s: Sneak): number => clamp01(s.ms / s.durationMs);
