/**
 * The hearing itself: time, words, exhibits, tempers. No drawing. The programme is fixed in advance so it always lasts
 * what it said it would; what you do with each turn is up to you.
 */
import type { RandomStream } from '../../engine/rng';
import { clashes, agrees, type Answer, type Case, type Exhibit, type Facts, type HearingCase, type Paper, type ProsecutionCase, type Question, type Statement } from './caseTypes';
import { clamp, clamp01, emptyTally, pickCase, type CourtConfig, type CourtTally } from './logic';
import { hasJury } from './skins';
import { bored, judgeSays, kind, leading, open, snapped, steady, wrongExhibit, wrongSpot, type JudgeSays } from './lines';

export type Voice = 'witness' | 'counsel' | 'judge' | 'you' | 'member';
export interface Said { readonly text: string; readonly who: Voice; readonly i: number; t: number; readonly ms: number }

export type CourtEvent = 'enter' | 'line' | 'mark' | 'choose' | 'raise' | 'hit' | 'silence' | 'flop' | 'swear' | 'bore' | 'rise' | 'sustained' | 'overruled' | 'early' | 'let_go' | 'pin' | 'flutter' | 'ask' | 'look' | 'breath' | 'truth' | 'glib' | 'snap' | 'steady' | 'doze' | 'rap'
  | 'offer' | 'deal' | 'barred' | 'closing' | 'juror' | 'won_over' | 'unmoved' | 'missed_eyes' | 'verdict' | 'sit';

/** One question from the other side, or one remark from the board. A trap wants an answer from you; the rest do not. */
export interface Exchange { trap: boolean; text: string; t: number; ms: number; state: 'rising' | 'open' | 'caught' | 'wrong' | 'let_go'; jumped: boolean; n: number }
export interface Cross {
  readonly kind: 'cross'; readonly witness: 'a' | 'b'; readonly statement: Statement; readonly lie: number; readonly paper: Paper | null; readonly clue: number;
  /** Where the witness has got to. */
  line: number; lineMs: number; loops: number; readonly heard: boolean[]; sworn: boolean;
  mode: 'enter' | 'talk' | 'raise' | 'crack' | 'flop' | 'swear' | 'bore' | 'exchange'; t: number; right: boolean; solved: boolean; readonly tried: Set<number>; noted: boolean; quality: number;
}
export interface Order { readonly kind: 'order'; readonly table: number[]; readonly pinned: number[]; mode: 'enter' | 'look' | 'pinning' | 'slip' | 'exchange'; t: number; held: number; slipped: boolean; /** How long you took over this one. */ t0: number }
export interface Ask {
  readonly kind: 'ask'; readonly q: Question; readonly answers: readonly Answer[]; readonly honest: number; readonly asker: number;
  choice: number; eyes: number; breathed: boolean; mode: 'ask' | 'think' | 'speak' | 'exchange'; t: number; right: boolean; quality: number;
}
/** Something that really happened in this room, or did not come off. */
export interface Card { readonly key: string; readonly exhibit?: number; readonly paper?: number; readonly spot?: number; readonly ask?: number; landed: boolean }
export interface Closing { readonly kind: 'closing'; readonly round: number; readonly who: number; readonly cards: readonly Card[]; readonly wants: number; choice: number; mode: 'plead' | 'moved' | 'unmoved' | 'missed'; t: number; at: number }
export interface Verdict { readonly kind: 'verdict'; t: number }
export type Play = Cross | Order | Ask | Closing | Verdict;
export interface Turn { readonly kind: Play['kind']; readonly act: 1 | 2 | 3 | 4; readonly t0: number; readonly t1: number; readonly i: number }

export interface Sim {
  readonly config: CourtConfig; readonly rng: RandomStream; readonly theCase: Case; readonly seed: number;
  ms: number; durationMs: number; turns: Turn[]; turn: number; play: Play; over: boolean;
  /** Exhibits on your table today, which one is in your hand, and where the magnifying glass is. */
  readonly table: readonly number[]; choice: number; loupe: { x: number; y: number };
  exchange: Exchange | null; exchanges: number; waitMs: number;
  patience: number; barred: boolean; tally: CourtTally;
  said: Said | null; events: CourtEvent[]; nod: { kind: 'gasp' | 'doubt' | 'laugh' | 'warm'; t: number };
  /** Who on the panel has dropped off. */
  doze: { who: number; t: number } | null; dozeMs: number;
  offer: { t: number; state: 'waiting' | 'open' | 'gone' | 'taken'; at: number };
  /** How far each witness has come apart, 0 smooth to 3 silent. */
  stage: { a: number; b: number };
  cards: Card[]; askers: number[]; asked: Question[]; jurors: number;
  k: number; pokeMs: number; raisedMs: number;
}
export interface Buttons { readonly mx: number; readonly my: number; readonly left?: boolean; readonly right?: boolean; readonly up?: boolean; readonly down?: boolean; readonly confirm?: boolean; readonly alt?: boolean; readonly back?: boolean }

/** Your pencil mark by the line that sounded wrong. It comes once you have heard them out, or after a wrong try; sharper people make it sooner. */
export const marked = (sim: Sim, p: Cross): boolean => p.heard[p.lie] === true && (p.sworn || p.loops >= 1 || p.tried.size > 0 || (sim.config.sharp >= 0.55 && p.heard.every(Boolean)));

export const RAISE_MS = 380; export const CRACK_MS = 1750; export const FLOP_MS = 1350; export const SWEAR_MS = 1500; export const BORE_MS = 1000; export const ENTER_MS = 950; export const PIN_MS = 420; export const SLIP_MS = 1000; export const SPEAK_MS = 1900; export const ASK_MS = 950;
export const RISE_MS = 620; export const OFFER_MS = 9000; export const SPOT_R = 0.125; const LOUPE_SPEED = 0.95;
/** A juror looks up at you, then back at the notes. */
export const LOOK_CYCLE = 2000; const LOOK_FROM = 620; const LOOK_FOR = 1300;
export const lookingUp = (c: Closing): boolean => { const k = (c.t - LOOK_FROM + LOOK_CYCLE * 4) % LOOK_CYCLE; return c.t >= LOOK_FROM && k < LOOK_FOR; };
export const lookLeft = (c: Closing): number => LOOK_FOR - ((c.t - LOOK_FROM + LOOK_CYCLE * 4) % LOOK_CYCLE);

export const lineDuration = (text: string, difficulty: number): number => (1000 + text.length * 36) * (1.16 - 0.24 * difficulty);
const itemMs = (sim: Sim): number => 2500 - 700 * sim.config.difficulty;
/** A slip costs less in a small case than in a grave one. */
const cost = (sim: Sim): number => 0.45 + 0.5 * sim.config.difficulty;

function shuffled<T>(items: readonly T[], rng: RandomStream): T[] { const a = [...items]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; }
export const lieOf = (s: Statement, evidence: readonly Facts[]): number => s.lines.findIndex(([, claims]) => evidence.some((e) => clashes(claims, e)));
export const exhibitsOf = (c: Case): readonly Exhibit[] => (c.mode === 'defence' || c.mode === 'prosecution' ? c.exhibits : []);
/** Every statement in a case, with whoever makes it and the page it is about. */
export function statementsOf(c: Case): { witness: 'a' | 'b'; statement: Statement; paper: Paper | null; paperIndex: number }[] {
  if (c.mode === 'hearing') return [];
  if (c.mode === 'tribunal') return [c.easyPaper, ...c.hardPapers].flatMap((paper, i) => paper.statements.map((statement) => ({ witness: i ? 'b' as const : 'a' as const, statement, paper, paperIndex: i })));
  return [...c.easy.statements.map((statement) => ({ witness: 'a' as const, statement, paper: null, paperIndex: -1 })), ...c.hard.statements.map((statement) => ({ witness: 'b' as const, statement, paper: null, paperIndex: -1 }))];
}
export const papersOf = (c: Case): readonly Paper[] => (c.mode === 'tribunal' ? [c.easyPaper, ...c.hardPapers] : []);

/** The order of the day. */
function programme(config: CourtConfig, c: Case): { turns: Turn[]; durationMs: number } {
  // Few enough turns that each can be heard once, thought about, and still answered.
  const T = config.seconds; const short = T < 60; const long = T >= 130; const rounds = T < 45 ? 1 : short ? 2 : 3;
  const closing = (3.1 + T * 0.014) * 1000; const verdict = (1.75 + T * 0.016) * 1000; const durationMs = T * 1000;
  const main = durationMs - rounds * closing - verdict;
  const plan: { kind: Play['kind']; act: 1 | 2; i: number; w: number }[] = [];
  if (c.mode === 'hearing') { const list = short ? [0, 2, 5] : long ? [0, 1, 2, 3, 4, 5] : [0, 2, 3, 5]; const n = list.length; list.forEach((i, k) => plan.push({ kind: 'ask', act: k < n / 3 ? 1 : 2, i, w: 1 })); }
  else {
    const all = statementsOf(c);
    if (c.mode === 'prosecution') plan.push({ kind: 'order', act: 1, i: 0, w: short ? 1 : 1.25 });
    const list = c.mode === 'prosecution' ? (short ? [2] : long ? [0, 1, 2] : [0, 2]) : short ? [0, 4] : long ? [0, 2, 3, 4] : [0, 2, 4];
    for (const i of list) plan.push({ kind: 'cross', act: all[i]!.witness === 'a' ? 1 : 2, i, w: 1 });
  }
  const total = plan.reduce((a, p) => a + p.w, 0); const turns: Turn[] = []; let t = 0;
  for (const p of plan) { const d = (main * p.w) / total; turns.push({ kind: p.kind, act: p.act, i: p.i, t0: t, t1: t + d }); t += d; }
  for (let r = 0; r < rounds; r++) { turns.push({ kind: 'closing', act: 3, i: r, t0: t, t1: t + closing }); t += closing; }
  turns.push({ kind: 'verdict', act: 4, i: 0, t0: t, t1: durationMs });
  return { turns, durationMs };
}

export function createSim(config: CourtConfig, rng: RandomStream): Sim {
  const theCase = pickCase(config, rng); const { turns, durationMs } = programme(config, theCase); const seed = Math.floor(rng.next() * 100000);
  const exhibits = exhibitsOf(theCase); const all = statementsOf(theCase);
  const used = turns.filter((t) => t.kind === 'cross').map((t) => all[t.i]!);
  const clues = used.map((u) => clueOf(theCase, u.statement, u.paper));
  let table = exhibits.map((_, i) => i);
  if (config.seconds < 130 && exhibits.length) { const need = theCase.mode === 'prosecution' || config.seconds >= 60 ? 4 : 3; table = [...new Set([...clues, ...shuffled(table, rng)])].slice(0, need); }
  table = shuffled(table, rng);
  const tally = emptyTally(); const count = (k: Play['kind']): number => turns.filter((t) => t.kind === k).length;
  tally.challenges = count('cross') + count('ask') + (count('order') ? table.length - 1 : 0); tally.closingRounds = count('closing');
  // What can be brought up at the end: the things that ought to have happened, and one that is beside the point.
  const cards: Card[] = [];
  if (theCase.mode === 'hearing') for (const t of turns) { if (t.kind === 'ask') cards.push({ key: `ask${t.i}`, ask: t.i, landed: false }); }
  else if (theCase.mode === 'tribunal') for (const u of used) cards.push({ key: `${u.paperIndex}:${clueOf(theCase, u.statement, u.paper)}`, paper: u.paperIndex, spot: clueOf(theCase, u.statement, u.paper), landed: false });
  else for (const e of [...new Set([...clues, ...table])]) cards.push({ key: `e${e}`, exhibit: e, landed: false });
  if (theCase.mode === 'tribunal' && cards.length < 3) theCase.easyPaper.spots.forEach((_, i) => { if (cards.length < 3 && !cards.some((c) => c.key === `0:${i}`)) cards.push({ key: `0:${i}`, paper: 0, spot: i, landed: false }); });
  const jurors = config.skin.room !== 'crown' ? 3 : hasJury(config.city) ? 12 : 5;
  const sim: Sim = {
    config, rng, theCase, seed, ms: 0, durationMs, turns, turn: 0, play: { kind: 'verdict', t: 0 }, over: false, table, choice: 0, loupe: { x: 0, y: 0.05 }, exchange: null, exchanges: 0, waitMs: 0,
    patience: 1, barred: false, tally, said: null, events: [], nod: { kind: 'warm', t: 9999 }, doze: null, dozeMs: 6500, offer: { t: 0, state: 'gone', at: 0 }, stage: { a: 0, b: 0 }, cards, askers: shuffled([0, 1, 2], rng), asked: theCase.mode === 'hearing' ? [...theCase.gentle, ...theCase.worst] : [], jurors, k: Math.floor(rng.next() * 60), pokeMs: 0, raisedMs: 0,
  };
  // The other side offers a way out, once, while it still looks bad for you.
  if (config.mode === 'defence') { const t = turns.find((x) => x.act === 2)!; sim.offer = { t: 0, state: 'waiting', at: t.t0 + Math.min(2200, (t.t1 - t.t0) * 0.2) }; }
  begin(sim);
  return sim;
}
function clueOf(c: Case, s: Statement, paper: Paper | null): number {
  const facts = paper ? paper.spots.map((x) => x.shows) : exhibitsOf(c).map((x) => x.shows);
  return facts.findIndex((f) => s.lines.some(([, claims]) => clashes(claims, f)));
}
const turnOf = (sim: Sim): Turn => sim.turns[sim.turn]!;
export const actOf = (sim: Sim): number => turnOf(sim).act;
export const leftInTurn = (sim: Sim): number => turnOf(sim).t1 - sim.ms;

function begin(sim: Sim): void {
  const t = turnOf(sim); const c = sim.theCase;
  sim.exchange = null; sim.exchanges = 0; sim.waitMs = 0; sim.barred = false; sim.patience = Math.max(sim.patience, 0.45);
  if (t.kind === 'cross') {
    const { witness, statement, paper } = statementsOf(c)[t.i]!; const clue = clueOf(c, statement, paper);
    const lie = lieOf(statement, paper ? paper.spots.map((s) => s.shows) : exhibitsOf(c).map((e) => e.shows));
    const last = sim.turns[sim.turn - 1]; const same = last?.kind === 'cross' && statementsOf(c)[last.i]!.witness === witness;
    sim.play = { kind: 'cross', witness, statement, paper, clue, lie, line: 0, lineMs: 0, loops: 0, heard: statement.lines.map(() => false), sworn: false, mode: 'enter', t: same ? ENTER_MS * 0.55 : 0, right: false, solved: false, tried: new Set(), noted: false, quality: 0 };
    if (sim.table[sim.choice] === clue) sim.choice = (sim.choice + 1) % sim.table.length;
    if (!same) sim.events.push('enter');
  } else if (t.kind === 'order') sim.play = { kind: 'order', table: [...sim.table], pinned: [], mode: 'enter', t: 0, held: -1, slipped: false, t0: 0 };
  else if (t.kind === 'ask') {
    const q = sim.asked[t.i]!; const order = shuffled(q.answers.map((_, i) => i), sim.rng); const honest = order.indexOf(0); const n = sim.turns.slice(0, sim.turn).filter((x) => x.kind === 'ask').length;
    const asker = sim.askers[n % 3]!; const was = sim.play.kind === 'ask' ? sim.play.eyes : 1;
    sim.play = { kind: 'ask', q, answers: order.map((i) => q.answers[i]!), honest, asker, choice: (honest + 1 + Math.floor(sim.rng.next() * 2)) % 3, eyes: was, breathed: false, mode: 'ask', t: 0, right: false, quality: 0 };
    sim.said = null; sim.events.push('ask');
  } else if (t.kind === 'closing') {
    const known = sim.cards.filter((x) => x.landed); const rest = sim.cards.filter((x) => !x.landed);
    const wanted = [...known, ...rest][t.i % sim.cards.length]!; const others = shuffled(sim.cards.filter((x) => x !== wanted), sim.rng).slice(0, 2);
    const cards = shuffled([wanted, ...others], sim.rng); const wants = cards.indexOf(wanted);
    const who = sim.jurors === 3 ? sim.askers[t.i % 3]! : sim.jurors === 5 ? [1, 0, 3, 4, 2][t.i % 5]! : Math.floor(sim.rng.next() * 4) + (t.i % 3) * 4;
    sim.play = { kind: 'closing', round: t.i, who, cards, wants, choice: (wants + 1) % cards.length, mode: 'plead', t: 0, at: 0 }; sim.said = null; sim.events.push(t.i ? 'juror' : 'closing');
  } else { sim.play = { kind: 'verdict', t: 0 }; sim.said = null; sim.events.push('verdict'); }
}

const say = (sim: Sim, who: Voice, text: string, ms = 1500, i = 0): void => { sim.said = { who, text, ms, i, t: 0 }; };
const judge = (sim: Sim, what: JudgeSays, ms = 1200): void => say(sim, 'judge', judgeSays(what, sim.config.city, sim.config.skin.room, sim.k++), ms);
const please = (sim: Sim, by: number): void => { sim.tally.favour = clamp(sim.tally.favour + (by > 0 ? by * (0.94 + 0.12 * sim.config.voice) : by), 0.05, 1); };
/** Try the judge once too often and you are told to sit down until the next witness. */
function annoy(sim: Sim, by: number): void {
  sim.patience = clamp01(sim.patience - by * (1.2 - 0.4 * sim.config.cool)); sim.tally.streak = 0;
  if (sim.patience <= 0.02 && !sim.barred) { sim.barred = true; sim.events.push('barred'); judge(sim, 'sit', 1600); }
}
function score(sim: Sim, quality: number): void {
  const t = sim.tally; t.landed += quality; t.streak++; t.bestStreak = Math.max(t.bestStreak, t.streak);
  please(sim, (0.44 / t.challenges) * quality); sim.patience = clamp01(sim.patience + 0.15);
}
const react = (sim: Sim, k: Sim['nod']['kind']): void => { sim.nod = { kind: k, t: 0 }; };
const card = (sim: Sim, find: (c: Card) => boolean): void => { const c = sim.cards.find(find); if (c) c.landed = true; };

export function step(sim: Sim, b: Buttons, ms: number): void {
  if (sim.over) return;
  sim.ms += ms; sim.pokeMs = Math.max(0, sim.pokeMs - ms); sim.nod.t += ms;
  if (b.left || b.right || b.up || b.down || b.confirm || b.alt || b.back) sim.pokeMs = 260;
  if (sim.said) { sim.said.t += ms; if (sim.said.t >= sim.said.ms) sim.said = null; }
  if (!sim.barred) sim.patience = clamp01(sim.patience + ms * 0.000012);
  if (sim.play.kind !== 'verdict' && sim.ms >= turnOf(sim).t1) { close(sim); sim.turn++; begin(sim); return; }
  offering(sim, b, ms);
  const p = sim.play;
  p.t += ms;
  if (p.kind === 'cross') cross(sim, p, b, ms); else if (p.kind === 'order') order(sim, p, b, ms); else if (p.kind === 'ask') ask(sim, p, b, ms); else if (p.kind === 'closing') closing(sim, p, b);
  if (sim.ms >= sim.durationMs) sim.over = true;
}
/** Whatever was left undone when time ran out. */
function close(sim: Sim): void {
  const p = sim.play; if (sim.exchange?.state === 'open' && sim.exchange.trap) letGo(sim, sim.exchange);
  if (p.kind === 'cross' && !p.solved) { please(sim, -0.055 * cost(sim)); sim.tally.streak = 0; }
  if (p.kind === 'ask' && (p.mode === 'think' || p.mode === 'ask')) { please(sim, -0.07 * cost(sim)); sim.tally.streak = 0; }
  if (p.kind === 'closing' && p.mode === 'plead') please(sim, -0.04);
  if (p.kind === 'order') please(sim, -0.02 * Math.max(0, p.table.length - 1 - p.pinned.length));
}

function offering(sim: Sim, b: Buttons, ms: number): void {
  const o = sim.offer;
  if (o.state === 'waiting' && sim.ms >= o.at) { o.state = 'open'; o.t = 0; sim.events.push('offer'); }
  if (o.state !== 'open') return;
  o.t += ms;
  if (o.t >= OFFER_MS || actOf(sim) > 2) { o.state = 'gone'; return; }
  if (!b.back) return;
  // Shaking hands on it ends the case where it stands.
  o.state = 'taken'; sim.tally.settled = true; sim.events.push('deal'); sim.exchange = null; sim.said = null;
  const last = sim.turns[sim.turns.length - 1]!; const length = last.t1 - last.t0;
  sim.turns = [{ kind: 'verdict', act: 4, i: 0, t0: sim.ms, t1: sim.ms + length }]; sim.turn = 0; sim.durationMs = sim.ms + length; sim.play = { kind: 'verdict', t: 0 }; sim.events.push('verdict');
}

const move = (b: Buttons): number => (b.down || b.right ? 1 : 0) - (b.up || b.left ? 1 : 0);

function cross(sim: Sim, p: Cross, b: Buttons, ms: number): void {
  const c = sim.theCase; const line = p.statement.lines[p.line]!;
  if (p.paper) { panel(sim, ms); if (p.mode !== 'exchange' && p.mode !== 'crack') glide(sim, b, ms); }
  if (p.mode === 'enter') { if (p.t >= ENTER_MS) { p.mode = 'talk'; p.t = 0; p.lineMs = 0; sim.events.push('line'); } if (!p.paper) pick(sim, p, b); return; }
  if (p.mode === 'exchange') { exchange(sim, b.confirm === true, ms); return; }
  // Their friend always gets the last word, whether or not you got yours.
  const window = RISE_MS + itemMs(sim) + 250;
  if (p.mode === 'talk' && leftInTurn(sim) <= window) { p.mode = 'exchange'; p.t = 0; if (!p.solved) judge(sim, 'move_on', 700); return; }
  if (p.mode === 'raise') {
    if (p.t < RAISE_MS) return;
    p.t = 0;
    if (p.right) {
      p.mode = 'crack'; p.solved = true; sim.tally.hits++; score(sim, p.quality); react(sim, 'gasp');
      sim.stage[p.witness] = Math.min(3, sim.stage[p.witness] + 1); if (p.statement.crack === '...') sim.stage[p.witness] = 3;
      if (p.paper) card(sim, (x) => x.paper === papersOf(c).indexOf(p.paper!) && x.spot === p.clue); else card(sim, (x) => x.exhibit === p.clue);
      sim.events.push(p.statement.crack === '...' ? 'silence' : 'hit'); say(sim, 'witness', p.statement.crack, CRACK_MS);
    } else {
      p.mode = 'flop'; sim.tally.flops++; please(sim, -0.055 * cost(sim)); react(sim, 'doubt'); sim.events.push('flop');
      const held = sim.table[sim.choice]!; if (p.paper) { const at = spotAt(sim, p.paper); if (at >= 0 && at !== p.clue) p.tried.add(at); } else if (held !== p.clue) p.tried.add(held);
      say(sim, 'witness', p.paper ? wrongSpot(sim.k++) : wrongExhibit(exhibitsOf(c)[held]!.noun, sim.k++), FLOP_MS); annoy(sim, 0.36 * cost(sim));
    }
    return;
  }
  if (p.mode === 'crack') { if (p.t >= CRACK_MS) { p.mode = 'exchange'; p.t = 0; } return; }
  if (p.mode === 'flop') { if (p.t >= FLOP_MS) { p.mode = 'talk'; p.t = 0; p.lineMs = 0; if (!p.paper && p.tried.has(sim.table[sim.choice]!)) next(sim, p, 1); } return; }
  if (p.mode === 'swear' || p.mode === 'bore') { if (p.t >= (p.mode === 'swear' ? SWEAR_MS : BORE_MS)) { p.mode = 'talk'; p.t = 0; p.lineMs = 0; } return; }

  // They talk, and go round again if you let them.
  p.lineMs += ms;
  if (p.lineMs > 450) p.heard[p.line] = true;
  if (!p.noted && marked(sim, p)) { p.noted = true; sim.events.push('mark'); }
  const go = (d: number): void => { const n = p.statement.lines.length; const to = p.line + d; if (to >= n) p.loops++; p.line = (to + n) % n; p.lineMs = 0; sim.events.push('line'); };
  if (p.lineMs >= lineDuration(line[0], sim.config.difficulty) + (p.noted && p.line === p.lie ? 1100 : 0)) go(1);
  if (!p.paper) { if (b.left) go(-1); else if (b.right) go(1); pick(sim, p, b); }
  if (sim.barred) return;
  if (b.alt) {
    if (sim.doze) { sim.doze = null; sim.dozeMs = 7000; sim.events.push('rap'); judge(sim, 'awake', 900); please(sim, 0.012); return; }
    if (p.line === p.lie && p.heard[p.lie] && !p.sworn) { p.sworn = true; p.mode = 'swear'; p.t = 0; sim.events.push('swear'); say(sim, 'witness', p.statement.swear, SWEAR_MS); return; }
    p.mode = 'bore'; p.t = 0; sim.events.push('bore'); react(sim, 'doubt'); please(sim, -0.02); say(sim, 'witness', bored(sim.k++), BORE_MS); annoy(sim, 0.14); return;
  }
  if (!b.confirm) return;
  const claims = p.statement.lines[p.line]![1]; let shows: Facts | undefined;
  if (p.paper) shows = p.paper.spots[spotAt(sim, p.paper)]?.shows; else shows = exhibitsOf(c)[sim.table[sim.choice]!]!.shows;
  p.right = clashes(claims, shows) && p.heard[p.line] === true; p.mode = 'raise'; p.t = 0; sim.raisedMs = sim.ms; sim.events.push('raise');
  p.quality = (p.sworn ? 1 : 0.86) * (1 - 0.28 * clamp01((p.lineMs - 250) / 1400)) * (p.loops === 0 ? 1 : p.loops === 1 ? 0.95 : 0.88) * (sim.doze ? 0.7 : 1) * (p.tried.size ? 0.9 : 1);
}
const spotAt = (sim: Sim, paper: Paper): number => paper.spots.findIndex((s) => Math.hypot(s.x - sim.loupe.x, s.y - sim.loupe.y) <= SPOT_R);
const pick = (sim: Sim, p: Cross, b: Buttons): void => { if (b.up) next(sim, p, -1); else if (b.down) next(sim, p, 1); };
function next(sim: Sim, p: Cross, d: number): void {
  const n = sim.table.length;
  for (let i = 1; i <= n; i++) { const to = (((sim.choice + d * i) % n) + n) % n; if (!p.tried.has(sim.table[to]!)) { if (to !== sim.choice) sim.events.push('choose'); sim.choice = to; return; } }
}
function glide(sim: Sim, b: Buttons, ms: number): void {
  const k = Math.hypot(b.mx, b.my); if (k < 0.05) return;
  const v = (LOUPE_SPEED * ms) / 1000 / Math.max(1, k); sim.loupe.x = clamp(sim.loupe.x + b.mx * v, -0.68, 0.68); sim.loupe.y = clamp(sim.loupe.y + b.my * v, -0.47, 0.47);
}
/** Three tired people and a warm radiator. */
function panel(sim: Sim, ms: number): void {
  if (sim.doze) { sim.doze.t += ms; return; }
  sim.dozeMs -= ms; if (sim.dozeMs <= 0) { sim.doze = { who: sim.rng.next() < 0.5 ? 0 : 2, t: 0 }; sim.events.push('doze'); }
}

function order(sim: Sim, p: Order, b: Buttons, ms: number): void {
  const n = p.table.length;
  if (p.mode === 'enter') { if (p.t >= ENTER_MS * 0.8) { p.mode = 'look'; p.t = 0; } }
  if (p.mode === 'exchange') { exchange(sim, b.confirm === true, ms); return; }
  if (p.mode === 'pinning') { if (p.t >= PIN_MS) { p.pinned.push(p.held); p.held = -1; p.slipped = false; p.t = 0; p.mode = p.pinned.length >= n ? 'exchange' : 'look'; if (p.mode === 'look') skip(sim, p, 1); } return; }
  if (p.mode === 'slip') { if (p.t >= SLIP_MS) { p.mode = 'look'; p.t = 0; p.held = -1; } return; }
  const d = move(b); if (d) skip(sim, p, d);
  if (!b.confirm || p.mode !== 'look' || sim.barred) return;
  const held = p.table[sim.choice]!; if (p.pinned.includes(held)) return;
  const due = Math.min(...p.table.filter((e) => !p.pinned.includes(e))); p.held = held; p.t0 = p.t; p.t = 0;
  const last = p.pinned.length >= n - 1;
  if (held === due) { p.mode = 'pinning'; sim.events.push('pin'); if (!last) { sim.tally.pins++; if (!p.slipped) score(sim, 1 - 0.25 * clamp01((p.t0 - 900) / 5000)); react(sim, 'warm'); } }
  else { p.mode = 'slip'; p.slipped = true; sim.tally.slips++; please(sim, -0.05 * cost(sim)); react(sim, 'laugh'); sim.events.push('flutter'); judge(sim, 'refused', SLIP_MS); annoy(sim, 0.3 * cost(sim)); }
}
function skip(sim: Sim, p: Order, d: number): void { const n = p.table.length; for (let i = 1; i <= n; i++) { const to = (((sim.choice + d * i) % n) + n) % n; if (!p.pinned.includes(p.table[to]!)) { if (to !== sim.choice) sim.events.push('choose'); sim.choice = to; return; } } }

function ask(sim: Sim, p: Ask, b: Buttons, ms: number): void {
  if (p.mode === 'exchange') { exchange(sim, b.alt === true, ms, b.confirm === true); return; }
  if (b.left || b.right) { const to = clamp(p.eyes + (b.right ? 1 : -1), 0, 2); if (to !== p.eyes) sim.events.push('look'); p.eyes = to; }
  if (p.mode === 'speak') { if (p.t >= SPEAK_MS) { p.mode = 'exchange'; p.t = 0; } return; }
  if (b.up || b.down) { p.choice = (p.choice + (b.down ? 1 : 2)) % 3; sim.events.push('choose'); }
  if (p.mode === 'ask') { if (p.t >= ASK_MS) { p.mode = 'think'; p.t = 0; } return; }
  if (sim.barred) return;
  if (b.alt) { if (p.breathed) { please(sim, -0.02); annoy(sim, 0.12); } else { p.breathed = true; sim.events.push('breath'); } }
  if (!b.confirm) return;
  const a = p.answers[p.choice]!; p.right = agrees(a.claims, p.q.shows); p.mode = 'speak'; p.t = 0; say(sim, 'you', a.say, SPEAK_MS);
  if (p.right) { p.quality = (p.eyes === p.asker ? 1 : 0.55) * (p.breathed ? 1 : 0.82) * (1 - 0.2 * clamp01((p.t - 1500) / 5000)); sim.tally.truths++; score(sim, p.quality); react(sim, 'warm'); sim.events.push('truth'); card(sim, (x) => x.ask === turnOf(sim).i); }
  else { p.quality = 0; sim.tally.glib++; please(sim, -0.09 * cost(sim)); react(sim, 'doubt'); sim.events.push('glib'); annoy(sim, 0.34 * cost(sim)); }
}

/** The other side's questions in court; the board's remarks at a hearing. `wrong` is the button that answers back. */
function exchange(sim: Sim, press: boolean, ms: number, wrong = false): void {
  const hearing = sim.config.mode === 'hearing'; const x = sim.exchange;
  if (!x) {
    sim.waitMs -= ms; if (sim.waitMs > 0 || leftInTurn(sim) < RISE_MS + itemMs(sim)) return;
    const n = sim.exchanges++; const trap = n === 0 || (n % 3 !== 1 ? sim.rng.next() < 0.75 : sim.rng.next() < 0.25); const k = sim.k++; const c = sim.theCase as HearingCase;
    sim.exchange = { trap, n, t: 0, ms: itemMs(sim), state: 'rising', jumped: false, text: hearing ? (trap ? c.baits[k % c.baits.length]! : kind(k)) : trap ? leading(sim.config.skin.room, k) : open(k) };
    sim.said = null; sim.events.push('rise'); return;
  }
  x.t += ms;
  if (x.state === 'rising') {
    if ((press || (hearing && wrong)) && !x.jumped && x.t > 120) { x.jumped = true; if (!hearing) { sim.events.push('early'); judge(sim, 'early', RISE_MS); annoy(sim, 0.1); please(sim, -0.015); } }
    if (x.t >= RISE_MS) { x.state = 'open'; x.t = 0; if (x.trap) sim.tally.objections++; }
    return;
  }
  if (x.state !== 'open') { if (x.t >= 850) { sim.exchange = null; sim.waitMs = 260; } return; }
  if (hearing && wrong) { x.state = 'wrong'; x.t = 0; sim.tally.overruled++; sim.events.push('snap'); say(sim, 'you', snapped(sim.k++), 850); please(sim, -0.06); react(sim, 'doubt'); annoy(sim, 0.3); return; }
  if (press && !x.jumped) {
    if (x.trap) { const quick = 1 - 0.45 * clamp01((x.t - 180) / (x.ms - 180)); x.state = 'caught'; sim.tally.sustained++; sim.tally.streak++; please(sim, (0.9 / sim.config.seconds) * quick); react(sim, 'warm'); sim.events.push(hearing ? 'steady' : 'sustained'); if (hearing) say(sim, 'you', steady, 850); else judge(sim, 'sustained', 850); }
    else { x.state = 'wrong'; sim.tally.overruled++; please(sim, -0.05 * cost(sim)); sim.events.push(hearing ? 'breath' : 'overruled'); if (!hearing) { judge(sim, 'overruled', 850); annoy(sim, 0.22); } }
    x.t = 0; return;
  }
  if (x.t >= x.ms) { if (x.trap) letGo(sim, x); else { sim.exchange = null; sim.waitMs = 260; } x.t = 0; }
}
function letGo(sim: Sim, x: Exchange): void {
  x.state = 'let_go'; sim.tally.letGo++; please(sim, (-1.2 / sim.config.seconds) * cost(sim)); sim.events.push('let_go'); react(sim, sim.config.mode === 'hearing' ? 'doubt' : 'warm');
  const p = sim.play; if (p.kind === 'cross' && sim.stage[p.witness] > 0 && sim.stage[p.witness] < 3) sim.stage[p.witness] -= 0.34;
}

function closing(sim: Sim, p: Closing, b: Buttons): void {
  if (p.mode !== 'plead') return;
  const d = move(b); if (d) { p.choice = (p.choice + d + p.cards.length) % p.cards.length; sim.events.push('choose'); }
  if (!b.confirm || p.t < 260) return;
  p.at = p.t; const c = p.cards[p.choice]!;
  if (p.choice !== p.wants) { p.mode = 'unmoved'; sim.events.push('unmoved'); please(sim, -0.04 * cost(sim)); react(sim, 'doubt'); return; }
  if (!lookingUp(p)) { p.mode = 'missed'; sim.events.push('missed_eyes'); sim.tally.closing += c.landed ? 0.3 : 0.12; please(sim, c.landed ? 0.01 : -0.01); return; }
  const v = (c.landed ? 1 : 0.4) * (0.62 + 0.38 * clamp01(lookLeft(p) / LOOK_FOR)); p.mode = 'moved'; sim.tally.closing += v; please(sim, 0.05 * v); react(sim, 'warm'); sim.events.push('won_over');
}
export const nextDue = (c: ProsecutionCase, p: Order): number => (void c, Math.min(...p.table.filter((e) => !p.pinned.includes(e))));

// ---------------------------------------------------------------------------------------------------------------------
// The mouse says the same things the buttons do

export type Target = { kind: 'exhibit' | 'thought' | 'card' | 'member'; i: number } | { kind: 'witness' | 'bubble' | 'counsel' | 'note' | 'self' | 'juror' };
export function clickOn(sim: Sim, t: Target): Buttons {
  const none: Buttons = { mx: 0, my: 0 }; const p = sim.play; const act = (b: Partial<Buttons>): Buttons => ({ ...none, ...b });
  if (t.kind === 'note') return act({ back: true });
  if (p.kind === 'cross' || p.kind === 'order') {
    if (t.kind === 'counsel') return p.mode === 'exchange' ? act({ confirm: true }) : none;
    if (t.kind === 'bubble') return act(p.mode === 'exchange' ? { confirm: true } : { alt: true });
    if (t.kind === 'witness') return act({ confirm: true });
    if (t.kind === 'exhibit') {
      if (p.kind === 'cross' && (p.mode === 'talk' || p.mode === 'enter') && !p.tried.has(sim.table[t.i]!)) { if (sim.choice === t.i) return act({ confirm: true }); sim.choice = t.i; sim.events.push('choose'); sim.pokeMs = 260; }
      if (p.kind === 'order' && !p.pinned.includes(p.table[t.i]!)) { if (sim.choice === t.i) return act({ confirm: true }); sim.choice = t.i; sim.events.push('choose'); sim.pokeMs = 260; }
    }
  } else if (p.kind === 'ask') {
    if (t.kind === 'self') return act({ alt: true });
    if (t.kind === 'member') { if (p.eyes === t.i) return act({ confirm: true }); p.eyes = t.i; sim.events.push('look'); sim.pokeMs = 260; }
    if (t.kind === 'thought') { if (p.choice === t.i) return act({ confirm: true }); p.choice = t.i; sim.events.push('choose'); sim.pokeMs = 260; }
  } else if (p.kind === 'closing') {
    if (t.kind === 'juror') return act({ confirm: true });
    if (t.kind === 'card' && p.mode === 'plead') { p.choice = t.i; sim.events.push('choose'); sim.pokeMs = 260; }
  }
  return none;
}
