/**
 * The Table — the bargain itself, without a picture. One line runs between what is yours and what is theirs. A
 * conversation is a string of spells: spells to push in, spells to say nothing in, and moments that want one particular
 * answer. The five games decide what pushing and saying nothing mean; the reckoning is the same everywhere.
 */
import type { RandomStream } from '../../engine/rng';
import type { BotWarning } from '../kit/bot';
import type { MinigameAction } from '../types';
import type { NegotiationConfig } from './logic';
import type { ModeId } from './skins';
import { clamp, clamp01 } from './pen';

export interface Keys { pressed(a: MinigameAction): boolean; held(a: MinigameAction): boolean }
export type Way = 'left' | 'right' | 'up' | 'down';
export const WAYS: readonly Way[] = ['left', 'right', 'up', 'down'];

/** The six people you meet across a table. Each is learnable: what they do most, and what gives them away. */
export type CharacterId = 'talker' | 'stone' | 'friend' | 'shouter' | 'pro' | 'desperate';
export interface Character { readonly id: CharacterId; /** How hard they push back. */ readonly force: number; /** How often they go quiet on you. */ readonly quiet: number; /** What a silence is worth against them. */ readonly thaw: number; /** Extra milliseconds their face gives you. */ readonly slow: number }
export const CHARACTERS: Readonly<Record<CharacterId, Character>> = {
  talker: { id: 'talker', force: 0.85, quiet: 1.3, thaw: 1.25, slow: 90 }, stone: { id: 'stone', force: 0.95, quiet: 1.35, thaw: 0.85, slow: -20 }, friend: { id: 'friend', force: 0.85, quiet: 1, thaw: 1, slow: 40 },
  shouter: { id: 'shouter', force: 1.3, quiet: 0.8, thaw: 1.35, slow: 40 }, pro: { id: 'pro', force: 1.05, quiet: 1, thaw: 0.9, slow: 0 }, desperate: { id: 'desperate', force: 0.65, quiet: 0.8, thaw: 1.1, slow: 110 },
};
export const CHARACTER_IDS = Object.keys(CHARACTERS) as readonly CharacterId[];

/** push: hold a direction. shove: the same, and they are shoving back. hush: touch nothing. ask: one answer wanted. twist: the world comes in. hand: the last offer. */
export type SpellKind = 'push' | 'shove' | 'hush' | 'edge' | 'ask' | 'twist' | 'hand';
export interface Spell { readonly n: number; readonly kind: SpellKind; readonly at: number; readonly len: number; /** What to hold. */ readonly way?: Way; readonly ask?: Ask; /** Whatever the picture wants to vary by. */ readonly look: number }
export type Verdict = 'open' | 'good' | 'missed' | 'wrong' | 'early';
export interface Ask { readonly id: string; readonly at: number; readonly to: number; readonly action: 'confirm' | 'alt' | 'back'; verdict: Verdict; doneAt: number; readonly last?: boolean }

export interface Cue { readonly type: 'good' | 'missed' | 'wrong' | 'early' | 'spell' | 'twist' | 'act' | 'eager' | 'fuss' | 'offended' | 'press' | 'card' | 'bluff' | 'shake' | 'gone' | 'step' | 'note'; readonly n?: number }

export interface Tally { line: number; warmth: number; asks: number; good: number; eager: number; hushAll: number; hushGood: number; rounds: number; cards: number; bluffed: boolean; offended: number; /** null until it is settled. */ deal: boolean | null; walked: boolean; /** Settled without a handshake. */ snubbed: boolean }

export interface Mode {
  readonly id: ModeId; readonly tally: Tally; readonly ms: number; readonly act: 1 | 2 | 3; readonly over: boolean; readonly cues: Cue[];
  step(keys: Keys, dt: number): void; hit(x: number, y: number): MinigameAction | null; warnings(): BotWarning[]; desired(): Partial<Record<MinigameAction, boolean>>;
}
export interface Setup { readonly config: NegotiationConfig; readonly rng: RandomStream; readonly them: Character }
/** What a game asks of the common bargain. */
export interface Shape { /** Directions a push may want. */ readonly ways: readonly Way[]; /** How often each spell comes up. */ readonly mix: Readonly<Record<'push' | 'shove' | 'hush' | 'edge' | 'ask', number>>; readonly cards: number }

/** Nobody can answer a face this quickly; whoever does was pressing anyway. */
export const JUMP_MS = 135;
export const HAND_MS = 5200;

export abstract class Bargain implements Mode {
  abstract readonly id: ModeId;
  readonly cues: Cue[] = []; readonly spells: Spell[] = []; readonly end: number; readonly twistAt: number; readonly them: Character;
  readonly tally: Tally = { line: 0.34, warmth: 0.6, asks: 0, good: 0, eager: 0, hushAll: 0, hushGood: 0, rounds: 0, cards: 0, bluffed: false, offended: 0, deal: null, walked: false, snubbed: false };
  ms = 0; act: 1 | 2 | 3 = 1; over = false; twisted = false;
  /** How long the wrong thing has been going on in this spell; the picture leans on it. */
  wrongMs = 0; /** 0 to 1: whether you are doing what the moment asks. */ doing = 0;
  /** Milliseconds since things last happened, for the picture. */
  since = { good: 1e6, bad: 1e6, eager: 1e6, card: 1e6, bluff: 1e6, twist: 1e6, press: 1e6 };
  lastAsk: Ask | null = null; protected index = 0; protected readonly c: NegotiationConfig; private eagerCool = 0; private grace = 0; private fussed = false;

  constructor(s: Setup, shape: Shape) {
    this.c = s.config; this.them = s.them; this.end = s.config.seconds * 1000; this.twistAt = this.end * 0.46; this.plan(s.rng, shape);
  }
  /** How long a face gives you: warmer eyes, a slower person, and the last act is quicker. */
  private windowAt(t: number): number { const late = t / this.end; return Math.max(520, (1120 - this.c.difficulty * 330 - late * 130 + this.them.slow) * (1 + this.c.insight * 0.2)); }

  private plan(rng: RandomStream, shape: Shape): void {
    let t = 0; let n = 0; let cards = shape.cards; let last: SpellKind = 'ask'; let bluffDue = true; let way: Way | undefined; let askNo = 0; const stop = this.end - HAND_MS;
    const add = (kind: SpellKind, len: number, more: Partial<Spell> = {}): void => { this.spells.push({ n: n++, kind, at: t, len, look: rng.int(0, 9999), ...more }); t += len; last = kind; };
    const ask = (action: Ask['action']): void => { const w = this.windowAt(t); this.spells.push({ n, kind: 'ask', at: t, len: w + 420, look: rng.int(0, 9999), ask: { id: `ask${n}`, at: t + 180, to: t + 180 + w, action, verdict: 'open', doneAt: 0 } }); n++; askNo++; t += w + 420; last = 'ask'; };
    const nextWay = (): Way => { const pool = shape.ways.length > 1 ? shape.ways.filter((x) => x !== way) : shape.ways; way = pool[rng.int(0, pool.length - 1)]!; return way; };
    add('push', 2300, { way: shape.ways[0]! }); way = shape.ways[0];
    let tw = false;
    while (t < stop - 900) {
      const late = t / this.end; const pace = (1.1 - late * 0.3) / this.c.pace;
      if (!tw && t >= this.twistAt - 900) { tw = true; add('twist', 2100); continue; }
      const left = stop - t; if (left < 2300) { add('hush', left); break; }
      if (tw && bluffDue && late > 0.58 && last !== 'ask') { bluffDue = false; ask('back'); continue; }
      const isLate = late > 0.72; const pick: [SpellKind, number][] = last === 'ask' ? [['push', shape.mix.push * (isLate ? 0.6 : 1)], ['shove', shape.mix.shove * (isLate ? 1.7 : late < 0.25 ? 0.4 : 1)], ['hush', shape.mix.hush * this.them.quiet]] : [['ask', shape.mix.ask], ['hush', last === 'hush' ? 0 : shape.mix.hush * this.them.quiet * 0.4], ['edge', last === 'shove' || last === 'push' ? shape.mix.edge : 0]];
      let roll = rng.next() * pick.reduce((a, [, w]) => a + w, 0); let kind: SpellKind = pick[0]![0]; for (const [k, w] of pick) { roll -= w; if (roll <= 0) { kind = k; break; } }
      if (kind === 'ask') { const card = cards > 0 && askNo % 3 === 1; if (card) cards--; ask(card ? 'alt' : 'confirm'); }
      else add(kind, (kind === 'hush' ? 1750 : kind === 'edge' ? 1350 : 1900) * pace * (0.85 + rng.next() * 0.35), kind === 'push' || kind === 'shove' ? { way: nextWay() } : {});
    }
    t = stop; const w = 1050; add('hand', HAND_MS, { ask: { id: 'hand1', at: stop + 2300, to: stop + 2300 + w, action: 'confirm', verdict: 'open', doneAt: 0, last: true } });
    this.second = { id: 'hand2', at: stop + 3650, to: stop + 3650 + w, action: 'confirm', verdict: 'open', doneAt: 0, last: true };
  }
  protected second!: Ask;

  get spell(): Spell { return this.spells[this.index]!; }
  get into(): number { return this.ms - this.spell.at; }
  /** The question in front of you now, if there is one. */
  get ask(): Ask | null {
    const s = this.spell; let a = s.ask ?? null; if (s.kind === 'hand' && a && a.verdict !== 'open' && a.verdict !== 'good') a = this.second;
    if (s.kind === 'hand' && this.tally.line < 0.13) return null;
    return a && a.verdict === 'open' && this.ms >= a.at && this.ms <= a.to ? a : null;
  }
  get hush(): boolean { const s = this.spell; return s.kind === 'hush' || s.kind === 'edge' || (s.kind === 'hand' && !this.ask && this.tally.deal === null); }
  protected cue(type: Cue['type'], n?: number): void { this.cues.push(n === undefined ? { type } : { type, n }); }
  protected shift(by: number): void { const t = this.tally; t.line = clamp(by > 0 ? t.line + by * (1.12 - t.line) : t.line + by, 0.01, 0.98); }

  /** Is the hold right? Games with somewhere to be answer this themselves. */
  protected holding(keys: Keys): boolean { const w = this.spell.way; return w !== undefined && keys.held(w); }
  protected fussing(keys: Keys): boolean { return WAYS.some((w) => keys.held(w)); }
  protected move(_keys: Keys, _dt: number): void { /* only where there is somewhere to go */ }

  step(keys: Keys, dt: number): void {
    if (this.over) return; const t = this.tally; const c = this.c; this.ms += dt; this.eagerCool -= dt; this.grace -= dt; const sec = dt / 1000;
    for (const k of Object.keys(this.since) as (keyof typeof this.since)[]) this.since[k] += dt;
    const act = this.ms > this.end * 0.72 ? 3 : this.ms > this.end * 0.27 ? 2 : 1; if (act !== this.act) { this.act = act; this.cue('act', act); }
    while (this.index < this.spells.length - 1 && this.ms >= this.spells[this.index + 1]!.at) { this.index++; this.wrongMs = 0; this.fussed = false; this.cue('spell', this.index); if (this.spell.kind === 'twist') { this.twisted = true; this.since.twist = 0; this.shift(-0.07); this.cue('twist'); } if (this.spell.kind === 'hush') t.hushAll++; }
    const s = this.spell; this.move(keys, dt); const k = 0.92 * (30 / c.seconds) ** 0.86; const stage = (0.75 + this.act * 0.12) * k; let good = 0.5;
    if (WAYS.some((w) => keys.pressed(w)) || keys.pressed('confirm') || keys.pressed('alt') || keys.pressed('back')) { this.since.press = 0; this.cue('press'); }
    if ((s.kind === 'push' || s.kind === 'shove') && s.way) {
      const ok = this.holding(keys); const shove = s.kind === 'shove'; good = ok ? 1 : 0;
      if (ok) this.shift((shove ? 0.012 : 0.042) * (1 + c.weight * 0.2) * sec * stage); else if (this.into > 420) { this.shift(-(shove ? 0.12 * this.them.force : 0.06) * sec * stage * (1 - c.weight * 0.15)); this.wrongMs += dt; }
    } else if (this.hush) {
      const loud = this.fussing(keys); good = loud ? 0 : 1; const slack = s.kind === 'edge' ? 330 : 420;
      if (loud && this.into > slack) { this.wrongMs += dt; if (!this.fussed) { this.fussed = true; this.cue('fuss'); t.warmth = clamp01(t.warmth - 0.03); } this.shift(-(s.kind === 'edge' ? 0.16 : 0.08) * sec * stage); if (s.kind === 'edge' && this.wrongMs > 430 && t.offended < 9 && this.wrongMs - dt <= 430) { t.offended++; this.since.bad = 0; this.shift(-0.09 * k); t.warmth = clamp01(t.warmth - 0.12); this.cue('offended'); } }
      else if (!loud && s.kind !== 'hand') this.shift((s.kind === 'edge' ? 0.008 : 0.03 * this.them.thaw) * (1 + c.charm * 0.25) * sec * stage);
      if (s.kind === 'hush' && this.into >= s.len - dt * 1.5 && !this.fussed) t.hushGood++;
    }
    // Nobody is paid for sitting there: a silence only works if there has been something to be silent about.
    if (t.good === 0 && this.ms > 5000) this.shift(-0.045 * sec * k);
    this.doing += (good - this.doing) * Math.min(1, dt / 90);
    if (s.kind === 'twist' || !(keys.pressed('confirm') || keys.pressed('alt') || keys.pressed('back'))) { /* nothing said */ } else this.said(keys, k);
    for (const a of [s.ask, s.kind === 'hand' ? this.second : undefined]) if (a && a.verdict === 'open' && this.ms > a.to && !(a.last && this.tally.line < 0.13)) this.settle(a, 'missed', k);
    if (s.kind === 'hand' && t.deal === null && this.into > 2500) {
      if (t.line < 0.13) { t.deal = false; this.cue('gone'); }
      // Two hands left hanging. They will still sign, without looking at you, and at their price.
      else if (this.second.verdict !== 'open') { t.deal = true; t.snubbed = true; t.line *= 0.62; t.warmth *= 0.5; this.cue('gone'); }
    }
    if (this.ms >= this.end) { if (t.deal === null) { t.deal = false; this.cue('gone'); } this.over = true; }
  }

  private said(keys: Keys, k: number): void {
    const a = this.ask; const which = keys.pressed('confirm') ? 'confirm' : keys.pressed('alt') ? 'alt' : 'back';
    if (a) { this.settle(a, which !== a.action ? 'wrong' : this.ms - a.at < JUMP_MS ? 'early' : 'good', k); return; }
    if (this.grace > 0 || this.eagerCool > 0 || this.tally.deal !== null) return;
    this.eagerCool = 170; this.tally.eager++; this.since.eager = 0; this.tally.warmth = clamp01(this.tally.warmth - (which === 'back' ? 0.08 : 0.025)); this.shift((which === 'back' ? -0.07 : -0.03) * Math.max(0.5, k)); this.cue('eager');
    if (which === 'back') { this.since.bluff = 0; if (this.tally.line < 0.2 && this.spell.kind === 'hand' && this.tally.asks > 0 && this.tally.good / this.tally.asks >= 0.5) { this.tally.walked = true; this.tally.deal = false; this.cue('gone'); } }
  }
  private settle(a: Ask, v: Verdict, k: number): void {
    const t = this.tally; a.verdict = v; a.doneAt = this.ms; this.lastAsk = a; this.grace = 420; const ok = v === 'good';
    if (a.last) {
      if (ok) { t.deal = true; t.rounds++; if (a === this.second) this.shift(-0.06); this.since.good = 0; this.cue('shake'); } else { this.since.bad = 0; this.shift(-0.03); this.cue(v === 'missed' ? 'missed' : v === 'early' ? 'early' : 'wrong'); }
      return;
    }
    t.asks++;
    if (ok) { t.good++; t.rounds++; t.warmth = clamp01(t.warmth + 0.05); this.since.good = 0; this.shift((a.action === 'confirm' ? 0.105 : 0.14) * k); if (a.action === 'alt') { t.cards++; this.since.card = 0; this.cue('card'); } if (a.action === 'back') { t.bluffed = true; this.since.bluff = 0; this.cue('bluff'); } }
    else { this.since.bad = 0; t.warmth = clamp01(t.warmth - (v === 'missed' ? 0.04 : 0.07)); this.shift(-(v === 'missed' ? 0.055 : 0.07) * k * (1.9 - 27 / this.c.seconds)); }
    this.cue(v === 'open' ? 'missed' : v, a.action === 'confirm' ? 0 : a.action === 'alt' ? 1 : 2);
  }

  warnings(): BotWarning[] { const a = this.ask; return a ? [{ id: a.id, atMs: a.at, action: a.action, alternatives: a.action === 'confirm' ? ['alt'] : ['confirm'] }] : []; }
  desired(): Partial<Record<MinigameAction, boolean>> { const s = this.spell; return s.way && (s.kind === 'push' || s.kind === 'shove') ? { [s.way]: true } : {}; }
  abstract hit(x: number, y: number): MinigameAction | null;
}
export const inBox = (x: number, y: number, x0: number, y0: number, x1: number, y1: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;
