/**
 * What a sensible person would do next, for the test players (docs/MINIGAME_STANDARD.md). It uses only what is on the
 * screen: the plan of the place, where the torches point, and the pin lifting in the lock.
 */
import type { BotWarning } from '../kit';
import type { MinigameAction } from '../types';
import { mid, type Door, type Pt } from './plan';
import { canGo, focusOf, hidden, left, outside, WALK, you, type Focus, type Sneak, type Thief } from './sneak';
import { onIt } from './lock';
import { inView, upright } from './watchers';

export type Desired = Partial<Record<'up' | 'down' | 'left' | 'right', boolean>>;
export interface Seen { warnings: BotWarning[]; desired: Desired }
interface Goal { key: string; x: number; y: number; is?: (f: Focus) => boolean; value: number }

/** Hold the arrows that lead from one place to another. */
export function steer(from: Pt, to: Pt, slack = 7): Desired {
  const dx = to.x - from.x; const dy = to.y - from.y; const ax = Math.abs(dx); const ay = Math.abs(dy);
  const straight = ax > ay * 2.4 ? 'x' : ay > ax * 2.4 ? 'y' : '';
  return { left: dx < -slack && straight !== 'y', right: dx > slack && straight !== 'y', up: dy < -slack && straight !== 'x', down: dy > slack && straight !== 'x' };
}
/** Warnings in the order they were raised, each answered once. */
export class Notes {
  readonly list: BotWarning[] = [];
  private serial = 0;
  private last = new Map<string, number>();
  /** Raise a warning, but not the same one again until `gap` has gone by. */
  raise(now: number, key: string, action: MinigameAction, gap: number, more: Partial<BotWarning> = {}): void {
    if (now - (this.last.get(key) ?? -1e9) < gap) return;
    this.last.set(key, now); this.list.push({ id: `${key}#${this.serial++}`, atMs: now, action, ...more });
    if (this.list.length > 12) this.list.splice(0, this.list.length - 12);
  }
}

/** Enough is enough: a wise head does not go back for the teapot. */
const plenty = (s: Sneak): boolean => s.tally.banked + s.thieves.reduce((a, t) => a + t.value, 0) >= s.set.target * (s.durationMs > 65000 && s.ms > s.durationMs * 0.66 ? 0.8 : 1.02);

export class Pilot {
  private readonly notes = new Notes();
  goal: Goal | null = null; private wary = false;
  private stuckMs = 0; private lastMs = 0; private sulk = new Map<string, number>();
  private wait = 0;

  observe(s: Sneak, now: number): Seen {
    const n = this.notes; const t = you(s); const dt = Math.max(0, s.ms - this.lastMs); this.lastMs = s.ms;
    if (s.over || t.downMs > 0) return { warnings: n.list, desired: {} };
    const shop = s.set.mode === 'lift';
    const risk = s.watchers.filter((w) => upright(w) && w.def.kind !== 'dog' && inView(s, w, t, 26));
    const chased = s.watchers.some((w) => w.mode === 'chase');

    if (s.lock) {
      if (risk.some((w) => w.meter > 0.3) || chased) { n.raise(now, 'drop it', 'alt', 900); return { warnings: n.list, desired: {} }; }
      if (onIt(s.lock)) { if (s.lock.lift >= 0 && s.lock.lift < 60 && !(shop && risk.length)) n.raise(now, 'pin', 'confirm', 500, { alternatives: ['tab_next'] }); return { warnings: n.list, desired: {} }; }
      return { warnings: n.list, desired: s.lock.aim < s.lock.at ? { left: true } : { right: true } };
    }
    if (t.busyMs > 0) return { warnings: n.list, desired: {} };
    if (hidden(t)) {
      const near = s.watchers.some((w) => upright(w) && w.def.kind !== 'dog' && Math.hypot(w.x - t.x, w.y - t.y) < 150) || chased;
      this.wait += dt; if (!near || this.wait > 5000 || left(s) < 7000) { this.wait = 0; n.raise(now, 'come out', 'confirm', 900); }
      return { warnings: n.list, desired: {} };
    }

    // The gate wants somebody on the lever.
    if (s.thieves.length > 1) { const crew = this.crew(s, t, now); if (crew) return crew; }

    // Chased: out is out. They will not follow into the road.
    if (chased && !shop && !outside(s, t)) this.goal = this.home(s);
    if (!this.goal || !this.still(s, this.goal) || this.homeTime(s, t)) this.goal = this.homeTime(s, t) ? this.home(s) : this.choose(s, t);
    // Being watched at one counter is a good reason to be interested in another.
    if (shop && t.weight > 0) {
      if (risk.some((w) => w.meter > 0.28)) { if (!this.wary && this.goal.is) this.sulk.set(this.goal.key, s.ms + 2600); this.wary = true; } else if (!s.watchers.some((w) => w.meter > 0.15)) this.wary = false;
      if (this.wary) this.goal = this.home(s);
    } else this.wary = false;
    const g = this.goal;
    this.gait(s, t, now, shop, g);
    const f = focusOf(s, t);
    if (f?.kind === 'dog') n.raise(now, 'dog', 'confirm', 1000);
    if (g.is && f && g.is(f) && Math.hypot(g.x - t.x, g.y - t.y) < 66) {
      this.stuckMs = 0;
      if (risk.length === 0 || (!shop && !risk.some((w) => w.meter > 0.15))) n.raise(now, g.key, 'confirm', 850, { alternatives: ['tab_next'] });
      else if (!shop) return { warnings: n.list, desired: this.slip(s, t, risk) };
      return { warnings: n.list, desired: {} };
    }
    if (!g.is && outside(s, t)) { if (s.plan.id === 'prison' && canGo(s) && f?.kind === 'go') n.raise(now, 'over', 'confirm', 900); return { warnings: n.list, desired: {} }; }

    const to = s.navYou.toward(t.x, t.y, g.x, g.y); const d = Math.hypot(to.x - t.x, to.y - t.y) || 1;
    const m = mid(s.plan.exit); const late = left(s) < (s.navYou.walk(t.x, t.y, m.x, m.y) / (WALK * 0.7)) * 1000 + 6000;
    if (!shop && !chased && !(late && g.key === 'home')) {
      if (risk.length && !outside(s, t)) return { warnings: n.list, desired: this.slip(s, t, risk) };
      // Look before stepping into somebody's light.
      const ahead = { x: t.x + ((to.x - t.x) / d) * Math.min(d, 66), y: t.y + ((to.y - t.y) / d) * Math.min(d, 66) };
      if (s.watchers.some((w) => upright(w) && w.def.kind !== 'dog' && inView(s, w, ahead, 34)) && left(s) > 5000) {
        this.stuckMs += dt; if (this.stuckMs > 2600) { this.stuckMs = 0; this.sulk.set(g.key, s.ms + 6000); this.goal = null; }
        return { warnings: n.list, desired: {} };
      }
    }
    if (chased && !shop) { const hot = s.watchers.find((w) => w.mode === 'chase')!; const h = this.hideNear(s, t, hot); if (h && f?.kind === 'hide' && !inView(s, hot, t)) n.raise(now, 'hide', 'confirm', 900); }
    if (Math.hypot(t.vx, t.vy) < 12) { this.stuckMs += dt; if (this.stuckMs > 1500) { this.stuckMs = 0; this.sulk.set(g.key, s.ms + 5000); this.goal = null; } } 
    return { warnings: n.list, desired: steer(t, to) };
  }

  private gait(s: Sneak, t: Thief, now: number, shop: boolean, g: Goal): void {
    const late = left(s) < (s.navYou.walk(t.x, t.y, mid(s.plan.exit).x, mid(s.plan.exit).y) / 95) * 1000 + 2500;
    const ears = s.watchers.some((w) => w.here && w.def.kind !== 'light' && w.def.kind !== 'camera' && w.fedMs <= 0 && w.mode !== 'chase' && Math.hypot(w.x - t.x, w.y - t.y) < (w.mode === 'asleep' ? 190 : 215));
    const want = shop ? t.weight > 0 && !(late && !s.watchers.some((w) => inView(s, w, t))) : ears && !late && !outside(s, t) && !s.watchers.some((w) => w.mode === 'chase');
    if (want !== t.creep && !(g.is === undefined && outside(s, t))) this.notes.raise(now, 'gait', 'alt', 950);
  }
  private home(s: Sneak): Goal { const m = mid(s.plan.exit); return { key: 'home', x: m.x, y: m.y, value: 0 }; }
  private homeTime(s: Sneak, t: Thief): boolean {
    const m = mid(s.plan.exit); const far = s.navYou.walk(t.x, t.y, m.x, m.y); if (far > 9000) return false; const need = (far / (s.set.mode === 'lift' ? 82 : WALK * 0.62)) * 1000 + 2600;
    if (plenty(s) && s.plan.id !== 'prison') return true;
    if (s.thieves.length > 1 && left(s) < s.durationMs * 0.22) return true;
    return t.weight >= 6 || t.bag.length >= (s.set.mode === 'lift' ? 6 : 5) || left(s) < need || (s.set.mode !== 'lift' && this.goal?.key === 'home' && !outside(s, t));
  }
  private still(s: Sneak, g: Goal): boolean { if (!g.is) return false; if (g.key === 'lever') return s.thieves.every((k) => k.lever < 0); if (g.key.startsWith('loot')) return s.piles[Number(g.key.slice(4))]!.left > 0; if (g.key.startsWith('door')) return s.doors[Number(g.key.slice(4))]!.locked; return g.key !== 'alarm' || s.fuse > 0; }
  private choose(s: Sneak, t: Thief): Goal {
    let best = this.home(s); let bestV = 0; const m = mid(s.plan.exit); const home = s.navYou.walk(t.x, t.y, m.x, m.y);
    const try_ = (key: string, p: Pt, worth: number, extra: number, is: (f: Focus) => boolean): void => {
      if ((this.sulk.get(key) ?? 0) > s.ms) return;
      const there = s.navYou.walk(t.x, t.y, p.x, p.y); if (there > 9000) return;
      const back = s.navYou.walk(p.x, p.y, m.x, m.y); const ms = (there / 130 + extra) * 1000;
      const shut = home > 9000;
      if (!shut && ms + (back / 105) * 1000 + (s.set.mode === 'lift' ? 1500 : 2500) > left(s)) return;
      const crowd = s.watchers.filter((w) => upright(w) && Math.hypot(w.x - p.x, w.y - p.y) < 190).length;
      const v = worth / (there / 130 + (shut ? 0 : back / 420) + extra + 0.7 + crowd * 2.2);
      if (v > bestV) { bestV = v; best = { key, x: p.x, y: p.y, is, value: worth }; }
    };
    s.piles.forEach((p, i) => { if (p.left > 0 && p.def.value > 0) try_(`loot${i}`, p, p.def.value * (0.6 + 0.4 * Math.min(3, p.left)), p.open ? 0.8 : p.def.pins! * 1.8, (f) => f.kind === 'loot' && f.i === i); });
    s.doors.forEach((d, i) => { if (d.locked && d.def.locked) try_(`door${i}`, this.near(s, t, d.def), s.navYou.walk(t.x, t.y, m.x, m.y) > 9000 ? 50 : 3, 4, (f) => f.kind === 'door' && f.i === i); });
    if (s.fuse > 0 && s.plan.alarm) try_('alarm', s.plan.alarm, 40, 4, (f) => f.kind === 'alarm');
    return best;
  }
  /** This side of a locked door. */
  private near(s: Sneak, t: Thief, d: Door): Pt {
    const m = mid(d); const sides = d.across ? [{ x: m.x, y: m.y - 30 }, { x: m.x, y: m.y + 30 }] : [{ x: m.x - 30, y: m.y }, { x: m.x + 30, y: m.y }];
    return s.navYou.walk(t.x, t.y, sides[0]!.x, sides[0]!.y) <= s.navYou.walk(t.x, t.y, sides[1]!.x, sides[1]!.y) ? sides[0]! : sides[1]!;
  }
  /** Out of the light by the shortest way. */
  private slip(s: Sneak, t: Thief, risk: readonly { x: number; y: number }[]): Desired {
    let best: Pt | null = null; let bestV = -Infinity;
    for (let k = 0; k < 16; k++) for (const far of [50, 110, 170]) {
      const a = (k * Math.PI) / 8; const p = { x: t.x + Math.cos(a) * far, y: t.y + Math.sin(a) * far };
      if (!s.navYou.clear(t.x, t.y, p.x, p.y)) continue;
      const v = Math.min(...risk.map((w) => Math.hypot(w.x - p.x, w.y - p.y))) * 0.5 - far - (s.watchers.some((w) => inView(s, w, p, 12)) ? 300 : 0);
      if (v > bestV) { bestV = v; best = p; }
    }
    return best ? steer(t, best) : {};
  }
  private hideNear(s: Sneak, t: Thief, _from: Pt): boolean { return focusOf(s, t)?.kind === 'hide'; }

  private crew(s: Sneak, t: Thief, now: number): Seen | null {
    const n = this.notes; const gate = s.plan.doors.find((d) => d.gate !== undefined); if (!gate) return null;
    const mate = s.thieves[1 - s.me]!; const lever = s.plan.levers[0]!; const m = mid(s.plan.exit);
    const enough = !plenty(s) && left(s) > Math.max(9000, s.durationMs * 0.2) + (s.navYou.walk(lever.x, lever.y + 20, m.x, m.y) / 100) * 1000;
    if (!enough) { if (t.lever >= 0) { n.raise(now, 'let go', 'confirm', 900); return { warnings: n.list, desired: {} }; } if (t.weight === 0 && outside(s, t) && !outside(s, mate)) { n.raise(now, 'swap', 'tab_prev', 1500); } return null; }
    if (t.lever >= 0 && mate.lever >= 0) { n.raise(now, 'let go', 'confirm', 900); return { warnings: n.list, desired: {} }; }
    if (s.fuse > 0) { if (t.lever >= 0) { n.raise(now, 'swap', 'tab_prev', 1200); return { warnings: n.list, desired: {} }; } return null; }
    if (mate.lever >= 0) return null;
    if (t.lever >= 0) { n.raise(now, 'swap', 'tab_prev', 1200); return { warnings: n.list, desired: {} }; }
    if (t.weight > 0 || s.ms < 300) return null;
    // Go to the lever.
    if ((this.sulk.get('lever') ?? 0) > s.ms) return null;
    const f = focusOf(s, t); if (f?.kind === 'lever' && Math.hypot(lever.x - t.x, lever.y - t.y) < 56) { n.raise(now, 'lever', 'confirm', 900); return { warnings: n.list, desired: {} }; }
    if (!this.goal || this.goal.key !== 'lever') this.goal = { key: 'lever', x: lever.x, y: lever.y + 16, value: 9, is: (q) => q.kind === 'lever' };
    this.gait(s, t, now, false, this.goal);
    const risk = s.watchers.filter((w) => upright(w) && inView(s, w, t, 26)); if (risk.length) return { warnings: n.list, desired: this.slip(s, t, risk) };
    const to = s.navYou.toward(t.x, t.y, lever.x, lever.y + 16); const d = Math.hypot(to.x - t.x, to.y - t.y) || 1;
    if (s.watchers.some((w) => upright(w) && inView(s, w, { x: t.x + ((to.x - t.x) / d) * Math.min(66, d), y: t.y + ((to.y - t.y) / d) * Math.min(66, d) }, 34))) return { warnings: n.list, desired: {} };
    return { warnings: n.list, desired: steer(t, to) };
  }
}
