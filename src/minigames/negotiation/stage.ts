/** The Table — what every scene shares: the view, one speech balloon, the first-minute hint, and how a person looks at each moment. */
import { drawKeyCap, wrapText } from '../kit';
import { mixColor } from '../kit/palette';
import type { City } from '../../world/historyTypes';
import type { Bargain, Cue } from './core';
import type { Face, Living, Mood } from './folk';
import { INK, clamp, clamp01, rect, type Ctx } from './pen';
import type { Lines } from './words';

export interface View { readonly t: number; readonly year: number; readonly city: City; readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; /** Milliseconds into the last picture, or −1. */ readonly ending: number; readonly poke: number }
export interface Scene { step(dt: number): void; cue(c: Cue): void; draw(c: Ctx, v: View): void; /** Where things happen, for sparks and dust. */ readonly spot: readonly [number, number] }

export interface Said { text: string; ms: number; for: number; x: number; y: number }
/** One line at a time, left up long enough to read twice. */
export class Talk {
  said: Said | null = null; private used = new Map<readonly string[], number>();
  say(from: readonly string[], x: number, y: number, force = false): void { if (this.said && !force && this.said.ms < 1100) return; const i = (this.used.get(from) ?? -1) + 1; this.used.set(from, i); const text = from[i % from.length]!; if (!text) return; this.said = { text, ms: 0, for: 1300 + text.split(' ').length * 210, x, y }; }
  step(dt: number): void { if (this.said && (this.said.ms += dt) > this.said.for) this.said = null; }
  get speaking(): boolean { return !!this.said && this.said.ms < this.said.for * 0.55; }
  draw(c: Ctx, tx: number, ty: number, side: -1 | 1, v: View, lift = 0): void {
    const s = this.said; if (!s) return; const a = Math.min(1, s.ms / 110, (s.for - s.ms) / 160); c.save(); c.globalAlpha = clamp01(a); c.font = '600 30px Georgia, "Times New Roman", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const lines = wrapText(c, s.text, 380); const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 56; const h = lines.length * 37 + 34; const x = clamp(tx + side * (w / 2 + 40), v.x0 + w / 2 + 24, v.x1 - w / 2 - 24); const y = Math.max(v.y0 + h / 2 + 20, ty - 60 - h / 2 - lift);
    c.beginPath(); c.moveTo(x - side * (w / 2 - 74), y + h / 2 - 4); c.lineTo(tx + side * 18, Math.min(ty - 8, y + h / 2 + 58)); c.lineTo(x - side * (w / 2 - 34), y + h / 2 - 4); c.closePath(); c.fillStyle = '#fffaf0'; c.strokeStyle = INK; c.lineWidth = 4; c.stroke();
    c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, 24); c.stroke(); c.fill(); c.beginPath(); c.moveTo(x - side * (w / 2 - 73), y + h / 2 - 5); c.lineTo(tx + side * 18, Math.min(ty - 8, y + h / 2 + 58)); c.lineTo(x - side * (w / 2 - 35), y + h / 2 - 5); c.fill();
    c.fillStyle = INK; lines.forEach((l, i) => c.fillText(l, x, y + (i - (lines.length - 1) / 2) * 37)); c.restore();
  }
}

/** How the person across from you looks right now. The face is the game: everything the rules know is readable here. */
export function reading(sim: Bargain, live: Living, lines: Lines, toYou: -1 | 1, talking: boolean): void {
  const s = sim.spell; const id = sim.them.id; const a = sim.ask; const turn = toYou * 0.62; let mood: Mood = 'listening'; let extra: Partial<Face> = { turn, gx: toYou * 0.35 };
  const quiet: Record<typeof id, Mood> = { talker: 'ceiling', stone: 'cold', friend: 'sorry', shouter: 'ceiling', pro: 'cold', desperate: 'worried' };
  if (sim.tally.deal === true) mood = sim.tally.snubbed ? 'cold' : sim.tally.line > 0.6 ? (id === 'stone' || id === 'pro' ? 'moved' : 'pained') : 'smug';
  else if (sim.tally.deal === false) { mood = 'hard'; extra = { turn: -toYou * 0.6 }; }
  else if (s.kind === 'twist') mood = sim.into > 900 ? 'smug' : 'shocked';
  else if (a) { if (a.action === 'confirm') { mood = a.last ? 'warm' : 'tempted'; extra = a.last ? { turn } : { turn: turn * 0.6, gx: 0.2 * toYou, gy: 1 }; } else if (a.action === 'alt') { mood = 'smug'; extra = { turn, doubt: 1, smile: id === 'stone' ? 0.1 : 0.4 }; } else { mood = 'laughing'; extra = { turn, open: 0.5, mouth: 0.4 }; } }
  else if (sim.since.good < 900) mood = id === 'desperate' || id === 'talker' ? 'worried' : id === 'friend' ? 'moved' : 'pained';
  else if (sim.since.bad < 1000) mood = 'smug';
  else if (s.kind === 'edge') { mood = sim.wrongMs > 200 ? 'furious' : 'cold'; extra = sim.wrongMs > 200 ? { turn } : { turn: -toYou * 0.35, gx: -toYou, sweat: 0.4 }; }
  else if (s.kind === 'hush' || s.kind === 'hand') { mood = s.kind === 'hand' ? 'listening' : quiet[id]; extra = { turn: s.kind === 'hand' ? turn : turn * 0.45, ...(sim.wrongMs > 150 ? { inner: -0.7, gx: toYou, gy: 0, open: 0.7 } : s.kind === 'hush' ? { sweat: clamp((sim.into - 700) / 900, 0, 1) * (id === 'stone' ? 0.35 : 1) } : {}) }; }
  else if (s.kind === 'shove') { mood = id === 'shouter' ? 'furious' : id === 'friend' ? 'pleading' : id === 'desperate' ? 'pleading' : 'straining'; extra = { turn, gx: toYou * 0.6 }; }
  else if (s.kind === 'push') mood = sim.doing > 0.5 ? (id === 'stone' ? 'listening' : 'worried') : 'smug';
  void lines; live.set(mood, extra, talking);
}

export function drawHint(c: Ctx, v: View, ms: number, title: string, keys: readonly (readonly [string, string])[], where: readonly [number, 'top' | 'foot'] = [800, 'foot']): void {
  const a = clamp01(Math.min(ms / 250, (6400 - ms) / 500)); if (a <= 0) return; c.save(); c.globalAlpha = a; const w = keys.reduce((n, [k, d]) => n + k.length * 11 + d.length * 12 + 96, 40); const x = where[0] - w / 2; const y = where[1] === 'top' ? v.y0 + 24 : v.y1 - 112;
  c.beginPath(); c.roundRect(x, y, w, 92, 18); c.fillStyle = 'rgba(30,21,16,0.88)'; c.fill(); c.fillStyle = '#fff3d6'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'italic 600 25px Georgia, "Times New Roman", serif'; c.fillText(title, where[0], y + 25);
  let at = x + 34; for (const [k, d] of keys) { at += drawKeyCap(c, k, at, y + 45, 32) + 10; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#fff3d6'; c.font = '600 21px Arial, sans-serif'; c.fillText(d, at, y + 62); at += d.length * 12 + 32; }
  c.restore();
}
/** The button for the moment in front of you, shown the first time each comes up. */
export function prompt(c: Ctx, sim: Bargain, x: number, y: number): void {
  const a = sim.ask; if (!a) return; const seen = sim.spells.filter((s) => s.ask && s.ask.action === a.action && s.ask.at < a.at && !s.ask.last).length; if (seen > 1 && !a.last) return;
  const k = clamp01((sim.ms - a.at) / 120); const label = a.action === 'confirm' ? 'Enter' : a.action === 'alt' ? 'X' : 'Esc'; const size = 44 * k + 2; drawKeyCap(c, label, x - (label.length > 1 ? size * (0.28 + label.length * 0.165) : size / 2), y - 6 * Math.sin(sim.ms / 90), size);
}
export const wash = (c: Ctx, v: View, colour: string): void => rect(c, colour, v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
export const warmer = (a: string, k: number): string => mixColor(a, '#ffd9a0', k);
