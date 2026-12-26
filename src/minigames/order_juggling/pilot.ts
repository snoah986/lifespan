/**
 * What a sensible person would do next, for the test players (docs/MINIGAME_STANDARD.md).
 *
 * It looks only at what is drawn: the thoughts over people's heads, what is in your hands, what is steaming, and who
 * is heading for the door. It never touches the shift.
 */
import type { MinigameAction } from '../types';
import type { BotWarning } from '../kit';
import { SHOT_MS, canUse, fillMs, focusOf, freeHand, handFor, locked, payers, type Focus, type Person, type Sim } from './sim';
import { LOOK_RANGE } from './trouble';
import type { GoodId } from './venues';

interface Goal { key: string; x: number; y: number; near: number; press?: MinigameAction; holdMs?: number }
type Desired = Partial<Record<'up' | 'down' | 'left' | 'right', boolean>>;

export class Pilot {
  private goal: Goal | null = null;
  private arrivedMs = -1;
  private tries = 0;
  private warnings: BotWarning[] = [];
  private serial = 0;

  observe(sim: Sim): { warnings: BotWarning[]; desired: Desired } {
    const you = sim.player;
    if (sim.over) return { warnings: [], desired: {} };
    if (you.fill || you.downMs > 0) return { warnings: this.warnings, desired: {} };
    const next = this.choose(sim);
    if (next?.key !== this.goal?.key) { this.arrivedMs = -1; this.tries = 0; }
    this.goal = next;
    if (!next) return { warnings: this.warnings, desired: {} };
    const dx = next.x - you.x; const dy = next.y - you.y;
    const there = Math.abs(dx) <= next.near && Math.abs(dy) <= next.near;
    if (there) {
      if (next.press && you.busyMs <= 0 && you.scoldedMs <= 0) {
        if (this.arrivedMs < 0 || sim.ms - this.arrivedMs > 900 + this.tries * 50) { this.arrivedMs = sim.ms; this.tries++; this.warn(sim.ms, next.press, next.holdMs); }
      }
      return { warnings: this.warnings, desired: {} };
    }
    const to = sim.nav.toward(you.x, you.y, next.x, next.y);
    const tx = to.x - you.x; const ty = to.y - you.y;
    const slack = 9;
    return { warnings: this.warnings, desired: { left: tx < -slack, right: tx > slack, up: ty < -slack, down: ty > slack } };
  }

  private warn(atMs: number, action: MinigameAction, holdMs?: number): void {
    this.warnings.push({ id: `do-${++this.serial}`, atMs, action, ...(holdMs ? { holdMs } : {}), alternatives: ['alt', 'tab_next'] });
    if (this.warnings.length > 12) this.warnings.shift();
  }

  private at(sim: Sim, station: string): Goal {
    const i = sim.venue.stations.findIndex((s) => s.id === station); const s = sim.venue.stations[i]!;
    return { key: `${station}:${sim.stations[i]!.phase}`, x: s.x, y: s.y, near: 26, press: 'confirm', ...(s.kind === 'hold' ? { holdMs: fillMs(sim) * 0.97 } : {}) };
  }

  private choose(sim: Sim): Goal | null {
    const you = sim.player; const venue = sim.venue;
    const distance = (x: number, y: number): number => Math.hypot(you.x - x, you.y - y);
    if (you.clingMs > 0 && you.clingMs < 2500) return { key: `cling${sim.trouble.count}`, x: you.x, y: you.y, near: 40, press: 'alt' };
    if (sim.dark) return this.at(sim, 'meter');
    const thief = sim.trouble.actors.find((a) => a.kind === 'thief' && a.mode === 'sneak');
    if (thief && distance(venue.door.x, venue.door.y + 30) / 430 < Math.hypot(thief.x - venue.door.x, thief.y - venue.door.y) / 170 + 0.3) return { key: `door${sim.trouble.count}`, x: venue.door.x - 20, y: venue.door.y + 40, near: 34 };
    const dog = sim.trouble.actors.find((a) => a.kind === 'dog' && a.mode === 'flee');
    if (dog && distance(dog.x, dog.y) < 420) return { key: `dog${sim.trouble.count}`, x: dog.x, y: dog.y, near: 20 };

    if (venue.flow === 'shots') {
      const mum = sim.trouble.actors.find((a) => a.kind === 'mum' && a.mode === 'work');
      if (sim.shot.phase === 'count') return SHOT_MS - sim.shot.t < 2200 ? { key: `pose${sim.shot.photos.length}`, x: 860, y: 584, near: 40 } : null;
      if (mum && sim.shot.phase === 'ready') return { key: `mum${sim.trouble.count}`, x: mum.x + 60, y: mum.y + 30, near: 70, press: 'confirm' };
      if (sim.shot.phase === 'ready') return { ...this.at(sim, 'camera'), key: `camera${sim.shot.photos.length}` };
    }

    const waiting = sim.people.filter((p) => p.state === 'waiting').sort((a, b) => a.patience - b.patience || a.id - b.id);
    const left = sim.durationMs - sim.ms;
    if (venue.pays) {
      const paying = payers(sim);
      const till = venue.stations.find((s) => s.kind === 'till')!;
      if (paying.length && (paying.length >= 2 || !waiting.length || left < 5000 || distance(till.x, till.y) < 280 || paying.some((p) => p.patience < 5000))) return this.at(sim, 'till');
    }
    const deliver = waiting.map((p) => ({ p, hand: handFor(sim, p) })).filter((x) => x.hand >= 0).sort((a, b) => this.cost(sim, a.p) - this.cost(sim, b.p));
    const needed = this.needed(sim, waiting);
    const carrying = you.hands.filter((h) => h && h.good !== 'empties').length;
    const best = deliver[0]?.p;
    if (best) {
      const spare = freeHand(sim) >= 0 && needed.length > 0 && carrying < 2 && best.patience > 6000 && left > 6500;
      const source = spare ? this.source(sim, needed) : null;
      const spot = sim.spots[best.spot]!;
      if (!source || distance(source.x, source.y) > distance(spot.sx, spot.sy) * 0.9 + 60) return this.give(sim, best);
      return source;
    }
    const bow = you.hands.findIndex((h) => h && !h.bow && waiting.some((p) => p.wants.some((w) => !w.done && w.bow && w.good === h.good)));
    if (bow >= 0 && (carrying === 2 || !needed.length)) return this.at(sim, 'wrap');
    const empties = you.hands.find((h) => h?.good === 'empties');
    if (freeHand(sim) < 0) {
      if (empties) return this.at(sim, 'sink');
      if (bow >= 0) return this.at(sim, 'wrap');
      return { key: `drop${sim.tally.handed}`, x: you.x, y: you.y, near: 40, press: 'back' };
    }
    const source = this.source(sim, needed);
    if (source) return source;
    if (bow >= 0) return this.at(sim, 'wrap');
    const mess = sim.dirty.findIndex(Boolean);
    if (mess >= 0 && (!empties || empties.count < 2)) return { key: `clear${mess}`, x: sim.spots[mess]!.sx, y: sim.spots[mess]!.sy, near: 34, press: 'confirm' };
    if (empties) return this.at(sim, 'sink');
    // Nothing doing: put something on, or wait somewhere useful.
    const cook = venue.stations.findIndex((s) => s.kind === 'cook');
    if (cook >= 0 && sim.stations[cook]!.phase === 'idle' && left > 9000) return this.at(sim, venue.stations[cook]!.id);
    return { key: 'wait', x: venue.start.x, y: venue.start.y, near: 60 };
  }

  private cost(sim: Sim, p: Person): number {
    const s = sim.spots[p.spot]!;
    return Math.hypot(sim.player.x - s.sx, sim.player.y - s.sy) + p.patience * 0.03;
  }

  private give(sim: Sim, p: Person): Goal {
    const s = sim.spots[p.spot]!; const you = sim.player;
    const near = Math.hypot(you.x - s.sx, you.y - s.sy) < 60;
    const f: Focus | null = near ? focusOf(sim) : null;
    // Not while the constable is looking this way.
    const cop = sim.trouble.actors.find((a) => a.kind === 'copper');
    const risky = cop && cop.mode !== 'stroll' && Math.abs(cop.x - s.sx) < LOOK_RANGE + 40;
    const ready = !near || (f?.kind === 'give' && f.person === p);
    return { key: `give${p.id}:${p.wants.filter((w) => w.done).length}${risky ? '!' : ''}`, x: s.sx, y: s.sy, near: ready ? 38 : 14, ...(risky ? {} : { press: 'confirm' as const }) };
  }

  /** Wanted, and not already in your hands. */
  private needed(sim: Sim, waiting: readonly Person[]): GoodId[] {
    const have = sim.player.hands.flatMap((h) => (h && h.good !== 'empties' ? [h.good] : []));
    const out: GoodId[] = [];
    for (const p of waiting) for (const w of p.wants) {
      if (w.done) continue;
      const i = have.indexOf(w.good);
      if (i >= 0) have.splice(i, 1);
      else if (!locked(p) || waiting.every((q) => q === p || q.patience > 5000)) out.push(w.good);
    }
    return out;
  }

  private source(sim: Sim, needed: readonly GoodId[]): Goal | null {
    const options: { goal: Goal; cost: number }[] = [];
    needed.forEach((good, order) => {
      const i = sim.venue.stations.findIndex((s) => s.good === good); const s = sim.venue.stations[i]!; const state = sim.stations[i]!;
      if (!canUse(sim, s, state)) return;
      options.push({ goal: this.at(sim, s.id), cost: Math.hypot(sim.player.x - s.x, sim.player.y - s.y) + order * 170 - (s.kind === 'cook' ? 260 : 0) });
    });
    return options.sort((a, b) => a.cost - b.cost)[0]?.goal ?? null;
  }
}

