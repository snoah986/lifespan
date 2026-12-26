/**
 * What an attentive person would do next, for the test players (docs/MINIGAME_STANDARD.md). It waits until a line has
 * been spoken, a photograph has been shown or a pair of eyes has come up, and never reads ahead.
 */
import type { MinigameAction } from '../types';
import type { BotWarning } from '../kit';
import type { ProsecutionCase } from './caseTypes';
import { leftInTurn, lookLeft, lookingUp, nextDue, type Ask, type Closing, type Cross, type Order, type Sim } from './sim';

type Desired = Partial<Record<'up' | 'down' | 'left' | 'right', boolean>>;
interface Want { readonly key: string; readonly action: MinigameAction; readonly or: readonly MinigameAction[] }
const RETRY_MS = 900;

export class Pilot {
  private warnings: BotWarning[] = [];
  private serial = 0;
  private key = '';
  private atMs = -9999;

  observe(sim: Sim): { warnings: BotWarning[]; desired: Desired } {
    if (sim.over) return { warnings: [], desired: {} };
    const p = sim.play; let desired: Desired = {};
    if (p.kind === 'cross' && p.paper && (p.mode === 'talk' || p.mode === 'swear') && !sim.barred && (p.heard[p.lie] || p.sworn)) {
      const s = p.paper.spots[p.clue]!; const dx = s.x - sim.loupe.x; const dy = s.y - sim.loupe.y; desired = { left: dx < -0.04, right: dx > 0.04, up: dy < -0.04, down: dy > 0.04 };
    }
    const want = this.want(sim);
    if (want && (want.key !== this.key || sim.ms - this.atMs > RETRY_MS)) { this.key = want.key; this.atMs = sim.ms; this.warnings.push({ id: `do-${++this.serial}`, atMs: sim.ms, action: want.action, alternatives: want.or }); if (this.warnings.length > 10) this.warnings.shift(); }
    if (!want) this.key = '';
    return { warnings: this.warnings, desired };
  }
  private want(sim: Sim): Want | null {
    const p = sim.play; const x = sim.exchange; const turn = sim.turn;
    if ((p.kind === 'cross' || p.kind === 'order' || p.kind === 'ask') && p.mode === 'exchange') return x && x.state === 'open' && x.trap && !x.jumped ? { key: `x${turn}:${x.n}`, action: sim.config.mode === 'hearing' ? 'alt' : 'confirm', or: sim.config.mode === 'hearing' ? ['confirm', 'left'] : ['alt', 'down'] } : null;
    if (sim.barred) return null;
    switch (p.kind) {
      case 'cross': return this.cross(sim, p, turn);
      case 'order': return this.order(sim, p, turn);
      case 'ask': return this.ask(sim, p, turn);
      case 'closing': return this.closing(p, turn);
      default: return null;
    }
  }
  private step(n: number, from: number, to: number): 'up' | 'down' { const ahead = (to - from + n) % n; return ahead <= n - ahead ? 'down' : 'up'; }
  private cross(sim: Sim, p: Cross, turn: number): Want | null {
    if (p.mode !== 'talk' || !p.heard[p.lie]) return null;
    const n = p.statement.lines.length;
    if (p.paper) {
      const s = p.paper.spots[p.clue]!; if (sim.doze && sim.doze.t > 350) return { key: `rap${turn}:${sim.ms - sim.doze.t}`, action: 'alt', or: ['confirm'] };
      if (Math.hypot(s.x - sim.loupe.x, s.y - sim.loupe.y) > 0.09 || p.line !== p.lie || p.lineMs < 120) return null;
      if (!p.sworn && leftInTurn(sim) > 7000) return { key: `swear${turn}`, action: 'alt', or: ['confirm'] };
      return { key: `show${turn}:${p.loops}:${p.tried.size}`, action: 'confirm', or: ['alt'] };
    }
    const to = sim.table.indexOf(p.clue);
    if (sim.choice !== to) return { key: `pick${turn}:${sim.choice}`, action: this.step(sim.table.length, sim.choice, to), or: ['confirm', 'left'] };
    if (p.line !== p.lie) return { key: `back${turn}:${p.line}:${p.loops}`, action: (p.lie - p.line + n) % n === 1 ? 'right' : 'left', or: ['down', 'confirm'] };
    if (!p.sworn && leftInTurn(sim) > 7000) return { key: `swear${turn}`, action: 'alt', or: ['confirm', 'right'] };
    return { key: `show${turn}:${p.loops}:${sim.tally.flops}`, action: 'confirm', or: ['down', 'right', 'alt'] };
  }
  private order(sim: Sim, p: Order, turn: number): Want | null {
    if (p.mode !== 'look') return null;
    const to = p.table.indexOf(nextDue(sim.theCase as ProsecutionCase, p));
    if (sim.choice !== to) return { key: `pick${turn}:${p.pinned.length}:${sim.choice}`, action: this.step(p.table.length, sim.choice, to), or: ['confirm'] };
    return { key: `pin${turn}:${p.pinned.length}:${sim.tally.slips}`, action: 'confirm', or: ['down', 'up'] };
  }
  private ask(sim: Sim, p: Ask, turn: number): Want | null {
    if (p.mode !== 'think') return null;
    if (p.eyes !== p.asker) return { key: `eyes${turn}:${p.eyes}`, action: p.eyes < p.asker ? 'right' : 'left', or: ['down'] };
    if (p.choice !== p.honest) return { key: `mind${turn}:${p.choice}`, action: this.step(3, p.choice, p.honest), or: ['confirm', 'alt'] };
    if (!p.breathed && leftInTurn(sim) > 3400) return { key: `breath${turn}`, action: 'alt', or: ['confirm'] };
    return { key: `say${turn}`, action: 'confirm', or: ['down', 'alt'] };
  }
  private closing(p: Closing, turn: number): Want | null {
    if (p.mode !== 'plead' || p.t < 260) return null;
    if (p.choice !== p.wants) return { key: `card${turn}:${p.choice}`, action: (p.wants - p.choice + p.cards.length) % p.cards.length === 1 ? 'right' : 'left', or: ['confirm'] };
    return lookingUp(p) && lookLeft(p) > 420 ? { key: `now${turn}:${Math.floor(p.t / 1750)}`, action: 'confirm', or: ['right', 'left'] } : null;
  }
}
