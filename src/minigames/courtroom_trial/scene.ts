/**
 * The picture: the room as you see it from your table, with everyone in it reacting to what you just did. Who is ahead
 * is never written down; it is on their faces.
 */
import { shadeColor } from '../kit';
import { byCity } from '../../world/countries';
import type { ProsecutionCase } from './caseTypes';
import type { Company } from './company';
import { hasJury } from './skins';
import { HELD, JUROR, NOTE, PAGE, RAISED, TABLE_Y, across, boardSlot, bubbleAt, cardAt, counselAt, deciderAt, flipped, judgeAt, tableSlot, thoughtAt, witnessAt, type Spot2 } from './layout';
import { INK, Pen, dab, ease, mix, pickBy, type Ctx } from './pen';
import { FACES, blend, cloth, drawBust, drawHand, type Arms, type Face, type Mood, type Who } from './people';
import { drawExhibit, drawPhoto, drawPicture } from './pictures';
import { PROPS, type Looks, type PropId } from './props';
import { appealRoom, benchFront, boardTable, boxFront, crownRoom, panelTable, prisonRoom, table, tribunalRoom, woodOf, type Room } from './rooms';
import { CRACK_MS, ENTER_MS, PIN_MS, RAISE_MS, SLIP_MS, SPEAK_MS, exhibitsOf, lookingUp, papersOf, type Card, type Closing, type Cross, type Sim, marked } from './sim';

export interface Env { readonly sim: Sim; readonly room: Room; readonly cast: Company; readonly looks: Looks; readonly t: number }
const SERIF = 'Georgia, "Times New Roman", serif';

// ---------------------------------------------------------------------------------------------------------------------
// Speech

export function wrap(ctx: Ctx, text: string, size: number, max: number): string[] {
  let best = fold(ctx, text, size, max);
  // Even lines: nobody likes a word left on its own.
  for (let m = max * 0.92; best.length > 1 && m > max * 0.45; m *= 0.93) { const next = fold(ctx, text, size, m); if (next.length > best.length) break; best = next; }
  return best;
}
function fold(ctx: Ctx, text: string, size: number, max: number): string[] {
  ctx.font = `700 ${size}px ${SERIF}`; const out: string[] = []; let line = '';
  for (const w of text.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && ctx.measureText(next).width > max) { out.push(line); line = w; } else line = next; }
  if (line) out.push(line); return out;
}
/** A bubble centred on x, y with its tail reaching for a mouth. */
export function bubble(p: Pen, text: string, x: number, y: number, tail: readonly [number, number], o: { size?: number; max?: number; fill?: string; ink?: string; pop?: number } = {}): { w: number; h: number } {
  const size = o.size ?? 29; const lines = wrap(p.ctx, text, size, o.max ?? 300); let w = 90; for (const l of lines) w = Math.max(w, p.ctx.measureText(l).width + 44); const h = lines.length * size * 1.18 + 26; const fill = o.fill ?? '#fffdf5';
  const k = o.pop === undefined ? 1 : 0.86 + 0.14 * ease(o.pop / 130); const c = p.ctx; c.save(); c.translate(x, y); c.scale(k, k); c.translate(-x, -y);
  const dx = tail[0] - x; const dy = tail[1] - y; const flat = Math.abs(dx) / w > Math.abs(dy) / h; const bx = flat ? x + Math.sign(dx) * (w / 2 - 3) : x + Math.max(-w / 2 + 34, Math.min(w / 2 - 34, dx * 0.5)); const by = flat ? y + Math.max(-h / 2 + 22, Math.min(h / 2 - 22, dy * 0.5)) : y + Math.sign(dy) * (h / 2 - 3); const a: readonly [number, number] = flat ? [0, 14] : [16, 0];
  p.poly([[bx - a[0], by - a[1]], [tail[0], tail[1]], [bx + a[0], by + a[1]]], fill, INK, 5).rect(x - w / 2, y - h / 2, w, h, fill, 18, INK, 5).poly([[bx - a[0] * 0.86, by - a[1] * 0.86], [bx + (tail[0] - bx) * 0.5, by + (tail[1] - by) * 0.5], [bx + a[0] * 0.86, by + a[1] * 0.86]], fill);
  lines.forEach((l, i) => p.text(l, x, y - h / 2 + 13 + size * (0.62 + i * 1.18), size, o.ink ?? '#2a1f18'));
  c.restore(); return { w, h };
}

// ---------------------------------------------------------------------------------------------------------------------
// Faces

const talk = (f: Face, t: number, on: boolean): Face => (on ? { ...f, open: Math.max(f.open, 0.18 + 0.3 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 5.3))) } : f);
const looking = (f: Face, from: Spot2, to: { x: number; y: number }): Face => ({ ...f, gx: Math.max(-1, Math.min(1, (to.x - from.x) / 260)), gy: Math.max(-1, Math.min(1, (to.y - from.y) / 220)) });

/** How the people who decide are taking it: how it stands, and then whatever just happened. */
export function deciderFace(e: Env, i: number): Face {
  const s = e.sim; const own = dab(s.seed + i * 13, 8); const f = s.tally.favour + (own - 0.5) * 0.24;
  const base: Mood = f < 0.2 ? pickBy(['cross', 'doubt', 'bored'], i + s.seed, 1) : f < 0.36 ? pickBy(['doubt', 'neutral', 'bored', 'doubt'], i + s.seed, 2) : f < 0.52 ? pickBy(['neutral', 'thinking', 'neutral', 'stern'], i + s.seed, 3) : f < 0.74 ? pickBy(['keen', 'neutral', 'thinking', 'keen'], i + s.seed, 4) : pickBy(['happy', 'keen', 'happy'], i + s.seed, 5);
  let face = FACES[base]; const n = s.nod;
  if (n.t < 1700) {
    const late = own * 260; const a = Math.max(0, Math.min(1, (n.t - late) / 120, (1700 - n.t) / 500)); const to: Mood = n.kind === 'gasp' ? (own < 0.6 ? 'shock' : 'keen') : n.kind === 'doubt' ? (own < 0.5 ? 'doubt' : 'cross') : n.kind === 'laugh' ? 'happy' : own < 0.7 ? 'keen' : 'happy';
    face = blend(face, FACES[to], a);
  }
  return face;
}
const deciderArms = (e: Env, i: number): Arms => { const f = e.sim.tally.favour; const k = dab(e.sim.seed + i * 7, 9); if (e.sim.nod.t < 1300 && e.sim.nod.kind === 'gasp' && k < 0.34) return 'gasp'; return f < 0.25 && k < 0.4 ? 'folded' : k < 0.3 ? 'notes' : k < 0.5 ? 'chin' : k < 0.7 ? 'folded' : 'clasped'; };

/** Patience is a posture: writing, then pen down, then glasses off, then a look you will remember. */
export function judgePose(sim: Sim): { face: Face; arms: Arms; penDown: boolean; low: boolean } {
  const k = sim.patience; const said = sim.said?.who === 'judge';
  if (sim.barred || k < 0.24) return { face: FACES.cross, arms: said ? 'point' : 'clasped', penDown: true, low: false };
  if (k < 0.5) return { face: blend(FACES.stern, FACES.cross, 0.5), arms: 'specs', penDown: true, low: false };
  if (k < 0.8) return { face: FACES.stern, arms: 'notes', penDown: true, low: true };
  return { face: FACES.neutral, arms: 'notes', penDown: false, low: true };
}
function judgeFace(e: Env, at: Spot2): Face { const s = e.sim; const pose = judgePose(s); const f = s.nod.t < 1100 && s.nod.kind === 'gasp' ? FACES.keen : pose.face; const w = witnessAt(s); return talk(pose.penDown || s.pokeMs > 0 ? looking(f, at, s.pokeMs > 0 || s.barred ? { x: 800, y: 900 } : w) : { ...f, gy: 0.7, gx: 0 }, e.t, s.said?.who === 'judge'); }

const bust = (p: Pen, e: Env, s: Spot2, w: Who, face: Face, o: Parameters<typeof drawBust>[3] = {}): void => drawBust(p.at(s.x, s.y, s.r), w, face, { t: e.t, ...o });

// ---------------------------------------------------------------------------------------------------------------------
// Your side of the table

/** Your sleeve, from the bottom of the picture to a hand. */
export function sleeve(p: Pen, e: Env, x: number, y: number, from: number, kind: 'fist' | 'point' | 'flat' = 'fist', angle = 0): void {
  const you = e.cast.you; const c = cloth(you); const y1 = e.room.y1 + 30; const wide = you.dress === 'barrister' || you.dress === 'german_robe' ? 92 : 66;
  const mx = mix(x, from, 0.55); const my = mix(y, y1, 0.42); p.path([x, y + 20], [[mx, my, from, y1]], undefined, INK, wide + 10).path([x, y + 20], [[mx, my, from, y1]], undefined, c, wide);
  const dx = mx - x; const dy = my - y; const inner = from > x ? -1 : 1; const turn = Math.atan2(dy, dx) - Math.PI / 2;
  p.turned(x, y, turn, (q) => {
    q.poly([[-wide * 0.5 - 3, 30], [wide * 0.5 + 3, 30], [wide * 0.5 + 5, 60], [-wide * 0.5 - 5, 60]], you.dress === 'prison' ? shadeColor(c, 0.72) : '#fbfaf4', INK, 5);
    if (kind === 'fist') { q.rect(-31, -32, 62, 68, you.skin, 24, INK, 5); for (let i = -1; i <= 1; i++) q.line([[i * 13, -26], [i * 13, -8]], shadeColor(you.skin, 0.72), 3); q.turned(inner * 20, 0, inner * 0.35, (z) => z.rect(-10, -44, 21, 52, you.skin, 10, INK, 4.5).rect(-5, -39, 11, 12, shadeColor(you.skin, 1.12), 5)); }
  });
  if (kind !== 'fist') drawHand(p.at(x, y, 100), 0, 0, you.skin, 0.3, kind, angle);
}
/** What is written on the order of events: a candle, the snow, a cake. */
export function drawSign(p: Pen, kind: ProsecutionCase['sign'], i: number, w: Looks): void {
  if (kind === 'candle') { const h = [0.5, 0.39, 0.28, 0.17, 0.07][i]!; const x = -0.37; const y = 0.42; p.ell(x, y, 0.12, 0.04, '#d9ab3f', INK, 0.014).rect(x - 0.05, y - h, 0.1, h, '#fbf7ea', 0.02, INK, 0.014).path([x - 0.035, y - h], [[x - 0.05, y - h - 0.08, x, y - h - 0.15], [x + 0.05, y - h - 0.08, x + 0.035, y - h]], '#f7b23c', INK, 0.012); if (i > 1) p.ell(x + 0.06, y - 0.01, 0.03 + i * 0.012, 0.018, '#fbf7ea', INK, 0.01); }
  else if (kind === 'snow') { const d = [0.015, 0.08, 0.155, 0.235, 0.32][i]!; p.path([-0.5, 0.5], [[-0.5, 0.47 - d], [-0.25, 0.42 - d, 0, 0.47 - d], [0.25, 0.51 - d, 0.5, 0.45 - d], [0.5, 0.5]], '#fbfdff', '#93a6b5', 0.012); if (i) for (let k = 0; k < 8 + i * 7; k++) p.ell(-0.48 + dab(k, i) * 0.96, -0.48 + ((dab(k, i + 9) + w.t * 0.12) % 1) * 0.8, 0.011, 0.011, '#fff'); }
  else { p.at(-0.31, 0.31, 0.38).ell(0, 0.3, 0.66, 0.36, 'rgba(255,255,255,0.0)'); PROPS.cake(p.at(-0.3, 0.27, 0.42), { n: [8, 6, 4, 2, 0][i]! }); }
}
export function drawOwn(p: Pen, e: Env, index: number, s: Spot2, turn = 0): void {
  const c = e.sim.theCase; const x = exhibitsOf(c)[index]!; const q = p.at(s.x, s.y, s.r / 1.2);
  if (c.mode === 'prosecution') q.turned(0, 0, turn, (k) => { drawPhoto(k, x.pic, e.looks); k.inside(-0.5, -0.5, 1, 1, () => drawSign(k, c.sign, index, e.looks)); }); else drawExhibit(q, x, e.looks, turn);
}
const caret = (p: Pen, x: number, y: number, t: number, c = '#ffe07a'): void => { const d = Math.sin(t * 6) * 5; p.poly([[x - 17, y - 18 + d], [x + 17, y - 18 + d], [x, y + 4 + d]], c, INK, 5); };

function exhibitsOnTable(p: Pen, e: Env): void {
  const s = e.sim; const pl = s.play; const n = s.table.length; if (pl.kind !== 'cross' && pl.kind !== 'order') return;
  const held = pl.kind === 'cross' && pl.mode !== 'exchange' ? s.choice : -1;
  s.table.forEach((x, i) => {
    if (i === held || (pl.kind === 'order' && (pl.pinned.includes(x) || pl.held === x))) return; const at = tableSlot(i, n); const tried = pl.kind === 'cross' && pl.tried.has(x); const chosen = pl.kind === 'order' && i === s.choice && pl.mode !== 'exchange';
    if (tried) { p.turned(at.x, at.y + 8, 0.12, (q) => q.rect(-50, -52, 100, 106, '#efe8d6', 2, INK, 4).line([[-34, -30], [34, 30]], '#c9bfa6', 4)); return; }
    drawOwn(p, e, x, chosen ? { x: at.x, y: at.y - 58, r: 176 } : { x: at.x, y: at.y + 4, r: at.r }, chosen ? 0 : (dab(x, 4) - 0.5) * 0.16);
    if (chosen) caret(p, at.x, at.y - 172, e.t);
  });
  if (pl.kind === 'order' && pl.mode === 'look') { const at = tableSlot(s.choice, n); sleeve(p, e, at.x + 66, at.y + 14, at.x + 210); }
}
/** The one in your hand: at rest, going up, held high, or slowly coming down. */
function held(p: Pen, e: Env, pl: Cross): void {
  const s = e.sim; if (pl.paper) return; const x = s.table[s.choice]!;
  let k = 0; if (pl.mode === 'raise') k = ease(pl.t / (RAISE_MS * 0.7)); else if (pl.mode === 'crack') k = 1 - ease((pl.t - CRACK_MS + 260) / 260); else if (pl.mode === 'flop') k = 1 - ease((pl.t - 520) / 500); else if (pl.mode === 'exchange') return;
  const lift = pl.mode === 'enter' ? 1 - ease(pl.t / (ENTER_MS * 0.8)) : 0; const poke = s.pokeMs > 120 ? 9 : 0; const at = { x: mix(HELD.x, RAISED.x, k), y: mix(HELD.y, RAISED.y, k) + lift * 200 + Math.sin(e.t * 2.1) * 2.5 - poke, r: mix(HELD.r, RAISED.r, k) };
  if (k > 0.6 && (pl.mode === 'crack' || (pl.mode === 'raise' && pl.right))) p.fade((k - 0.6) * 1.1, () => { for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + e.t * 0.25; p.poly([[at.x + Math.cos(a) * at.r * 0.5, at.y + Math.sin(a) * at.r * 0.5], [at.x + Math.cos(a - 0.09) * at.r * 1.05, at.y + Math.sin(a - 0.09) * at.r * 1.05], [at.x + Math.cos(a + 0.09) * at.r * 1.05, at.y + Math.sin(a + 0.09) * at.r * 1.05]], '#ffe58f'); } });
  drawOwn(p, e, x, at, pl.mode === 'flop' && pl.t > 200 ? 0.1 * Math.sin(pl.t / 90) * Math.max(0, 1 - pl.t / 900) : 0.02);
  const w = at.r * 0.47; const y = at.y + at.r * 0.36; sleeve(p, e, at.x + w, y, 1130); sleeve(p, e, at.x - w, y, 470);
}

// ---------------------------------------------------------------------------------------------------------------------
// The witness

function witnessLook(e: Env, pl: Cross): { face: Face; arms: Arms; lean: number } {
  const s = e.sim; const st = s.stage[pl.witness]; const x = s.exchange; const say = s.said?.who === 'witness'; let face = st < 0.6 ? FACES.smug : st < 1.6 ? blend(FACES.neutral, FACES.worried, 0.7) : st < 2.6 ? { ...FACES.afraid, sweat: 1 } : FACES.ashamed; let arms: Arms = st < 0.6 ? (pl.line % 2 ? 'lapels' : 'rail') : st < 1.6 ? 'collar' : st < 2.6 ? 'wipe' : 'clasped'; let lean = 0;
  if (pl.mode === 'talk') { const lying = pl.line === pl.lie && pl.lineMs > 200; if (st < 0.6) { if (lying) face = { ...blend(FACES.smug, FACES.worried, 0.35 + 0.3 * e.sim.config.sharp), gx: 0.9 }; } face = talk(face, e.t, pl.lineMs < 1500); }
  if (pl.mode === 'raise') { face = blend(face, pl.right ? FACES.shock : FACES.doubt, ease(pl.t / RAISE_MS)); arms = 'rail'; }
  if (pl.mode === 'crack') { const quiet = pl.statement.crack === '...'; face = pl.t < 420 ? FACES.shock : quiet ? blend(FACES.shock, FACES.ashamed, (pl.t - 420) / 500) : talk({ ...FACES.afraid, sweat: 1 }, e.t, say && !quiet); arms = pl.t < 520 ? 'gasp' : quiet ? 'mop' : st < 1.6 ? 'collar' : 'wipe'; lean = Math.sin(pl.t / 45) * 0.12 * Math.max(0, 1 - pl.t / 600); }
  if (pl.mode === 'flop') { face = talk(FACES.smug, e.t, true); arms = 'folded'; }
  if (pl.mode === 'swear') { face = talk(blend(FACES.stern, FACES.smug, 0.4), e.t, true); arms = 'raised'; }
  if (pl.mode === 'bore') { face = talk(FACES.bored, e.t, true); arms = 'shrug'; }
  if (pl.mode === 'exchange' && x) { if (x.state === 'open' && x.trap) { face = blend(FACES.happy, FACES.keen, 0.5); lean = Math.sin(e.t * 9) * 0.35; arms = 'rail'; } else if (x.state === 'let_go') { face = FACES.smug; arms = 'lapels'; } else if (x.state === 'caught') face = FACES.worried; else if (x.state === 'open') { face = FACES.thinking; arms = 'chin'; } }
  return { face, arms, lean };
}
function witnessBox(p: Pen, e: Env, pl: Cross | null): void {
  const s = e.sim; const at = witnessAt(s); const boxed = s.config.mode !== 'tribunal'; const w = pl ? e.cast.witness[pl.witness] : e.cast.witness.a; const L = pl ? witnessLook(e, pl) : { face: talk(FACES.happy, e.t, Math.sin(e.t * 0.9) > 0.3), arms: 'clasped' as Arms, lean: 0 };
  const slide = pl?.mode === 'enter' ? (1 - ease(pl.t / ENTER_MS)) * (flipped(s) ? 420 : -420) : 0; const you = { x: 800, y: 760 }; const eyes = pl && pl.mode === 'exchange' ? counselAt(s) : you;
  bust(p, e, { ...at, x: at.x + slide, y: at.y + (pl && s.stage[pl.witness] >= 2.6 ? 16 : 0) + (slide ? Math.abs(Math.sin((pl?.t ?? 0) / 90)) * -8 : 0) }, w, L.face.gx > 0.5 ? L.face : looking(L.face, at, eyes), { arms: L.arms, lean: L.lean, breath: pl && s.stage[pl.witness] >= 1.6 ? Math.sin(e.t * 7) * 0.03 : 0 });
  if (boxed) { boxFront(p, e.room, at.x - 178, 590, 356, 190, 3); p.rect(at.x + (flipped(s) ? 90 : -140), 566, 50, 26, '#3a2a22', 3, INK, 4).rect(at.x + (flipped(s) ? 94 : -136), 560, 42, 8, '#c9b46a', 1, INK, 2); if (e.room.year > 1965) p.line([[at.x + (flipped(s) ? -112 : 112), 592], [at.x + (flipped(s) ? -92 : 92), 520]], INK, 6).ell(at.x + (flipped(s) ? -90 : 90), 514, 11, 15, '#3c4043', INK, 4); }
  else { p.rect(60, 604, 366, 22, '#c39a66', 4, INK, 5).rect(78, 626, 330, 150, '#8a6540', 0, INK, 5); p.path([100, 604], [[97, 566], [133, 566], [130, 604]], 'rgba(200,228,236,0.85)', INK, 4); }
}
/** What they are saying, and which of their sentences it is. */
function testimony(p: Pen, e: Env, pl: Cross): void {
  const s = e.sim; const at = witnessAt(s); const b = bubbleAt(s); const mouth: [number, number] = [at.x + (flipped(s) ? -58 : 58), at.y + 34]; const n = pl.statement.lines.length;
  if (s.said?.who === 'witness') { const hot = pl.mode === 'crack'; if (s.said.text === '...') { p.ell(b.x - 40, b.y - 10, 9, 9, '#fffdf5', INK, 4).ell(b.x, b.y - 10, 9, 9, '#fffdf5', INK, 4).ell(b.x + 40, b.y - 10, 9, 9, '#fffdf5', INK, 4); return; } bubble(p, s.said.text, b.x, b.y, mouth, { max: b.r * 2.9, pop: s.said.t, fill: hot ? '#ffe9e2' : pl.mode === 'swear' ? '#fff0c2' : '#fffdf5' }); return; }
  if (pl.mode !== 'talk' && pl.mode !== 'raise') return;
  const box = bubble(p, pl.statement.lines[pl.line]![0], b.x, b.y, mouth, { max: b.r * 2.9, pop: pl.lineMs, fill: pl.sworn && pl.line === pl.lie ? '#fff0c2' : '#fffdf5' });
  for (let i = 0; i < n; i++) { const x = b.x + (i - (n - 1) / 2) * 34; const y = b.y + box.h / 2 + 24; p.ell(x, y, i === pl.line ? 10 : 7, i === pl.line ? 10 : 7, i === pl.line ? '#ffe07a' : pl.heard[i] ? '#fffdf5' : '#8d8371', INK, 4);
    // The doubtful line, whether or not they are saying it now.
    if (i === pl.lie && marked(s, pl)) p.ell(x, y + 38, 20, 20, '#c5352c', INK, 5).text('?', x, y + 39, 29, '#ffffff'); }
}

// ---------------------------------------------------------------------------------------------------------------------
// The other side

function counsel(p: Pen, e: Env, speaking: boolean): void {
  const s = e.sim; const at = counselAt(s); const w = e.cast.counsel; const x = s.exchange; let face = s.nod.t < 1300 && s.nod.kind === 'gasp' ? FACES.shock : s.nod.t < 1300 && (s.nod.kind === 'doubt' || s.nod.kind === 'laugh') ? FACES.smug : s.tally.favour > 0.6 ? FACES.worried : FACES.neutral; let arms: Arms = 'folded'; let up = 0;
  if (speaking && x) { up = x.state === 'rising' ? ease(x.t / 300) : 1; if (x.state === 'open') { face = talk(x.trap ? FACES.smug : FACES.neutral, e.t, true); arms = x.trap ? 'reach' : 'chin'; } else if (x.state === 'caught') { face = FACES.shock; arms = 'gasp'; } else if (x.state === 'let_go' || x.state === 'wrong') { face = FACES.happy; arms = 'lapels'; } }
  if (s.offer.state === 'open') { face = FACES.happy; arms = 'open'; }
  const pos = { ...at, y: at.y + (1 - up) * 26 }; const to = speaking ? witnessAt(s) : { x: 800, y: 620 };
  // Reaching towards the witness, who is not always on the right.
  if (arms === 'reach' && !flipped(s)) drawBust(p.at(pos.x, pos.y, pos.r, -1), w, { ...looking(face, at, to), gx: 1 }, { t: e.t, arms }); else bust(p, e, pos, w, looking(face, at, to), { arms });
}
/** A question with the answer already in it works the witness like a puppet, and that is what to listen for. */
function strings(p: Pen, e: Env): void {
  const x = e.sim.exchange; if (!x?.trap || (x.state !== 'open' && x.state !== 'caught')) return;
  const c = counselAt(e.sim); const w = witnessAt(e.sim); const f = flipped(e.sim) ? 1 : -1; const hx = c.x + f * c.r * 2.4; const hy = c.y + c.r * 1.7; const cut = x.state === 'caught' ? ease(x.t / 350) : 0; const bob = Math.sin(e.t * 9) * 7;
  p.turned(hx, hy - 8, bob * 0.03, (q) => { q.line([[-34, 0], [34, 0]], INK, 12).line([[0, -22], [0, 22]], INK, 12).line([[-34, 0], [34, 0]], '#c99a5c', 7).line([[0, -22], [0, 22]], '#c99a5c', 7); });
  for (const [a, b] of [[-34, -52], [0, 0], [34, 52]] as const) { const tx = w.x + b; const ty = w.y - (b ? 20 : 78) + bob; if (cut) { p.path([hx + a, hy], [[hx + a + f * 20, hy + 60 * (1 - cut) + 30, hx + a + f * 40 * (1 - cut), hy + 110 * (1 - cut) + 20]], undefined, '#fff3cf', 6).path([tx, ty], [[tx - f * 30, ty + 40 * cut, tx - f * 20, ty + 90 * cut]], undefined, '#fff3cf', 6); } else p.path([hx + a, hy], [[(hx + tx) / 2, Math.min(hy, ty) - 60 + bob * 1.4, tx, ty]], undefined, INK, 10).path([hx + a, hy], [[(hx + tx) / 2, Math.min(hy, ty) - 60 + bob * 1.4, tx, ty]], undefined, '#fff3cf', 5.5); }
}
function question(p: Pen, e: Env): void {
  const x = e.sim.exchange; if (!x || x.state === 'rising' || x.state === 'wrong') return; const c = counselAt(e.sim); if (x.state === 'caught' && x.t > 260) return;
  const mid = e.sim.config.mode === 'tribunal' ? { x: 1120, y: 480 } : e.sim.play.kind === 'order' ? { x: 870, y: 640 } : { x: 800, y: 600 }; bubble(p, x.text, mid.x, mid.y, [c.x + (flipped(e.sim) ? 40 : -40), c.y + 36], { max: 330, pop: x.state === 'open' ? x.t : 999, fill: x.trap ? '#ffe3d6' : '#fffdf5' });
}

// ---------------------------------------------------------------------------------------------------------------------
// The room, with people

function judgeSpeaks(p: Pen, e: Env): void {
  const s = e.sim.said; if (s?.who !== 'judge') return; const j = judgeAt(e.sim); bubble(p, s.text, j.x + (hasJury(e.sim.config.city) || e.sim.config.mode === 'tribunal' ? 290 : 300), j.y + (e.sim.config.mode === 'tribunal' ? -60 : 62), [j.x + j.r * 0.9, j.y + 24], { size: 27, max: 260, pop: s.t, fill: '#f3ecff' });
}
function bench(p: Pen, e: Env): void {
  const s = e.sim; const pose = judgePose(s);
  if (hasJury(s.config.city)) { const j = judgeAt(s); bust(p, e, { ...j, y: j.y - (s.patience < 0.5 ? 6 : 0) }, e.cast.judge, judgeFace(e, j), { arms: pose.arms, penDown: pose.penDown, lean: s.patience < 0.5 ? 0.12 : 0, specsAt: pose.arms === 'specs' ? 'off' : pose.low ? 'low' : 'on' }); }
  else e.cast.deciders.forEach((w, i) => { const at = deciderAt(s, i); if (i === 2) bust(p, e, at, w, judgeFace(e, at), { arms: pose.arms, penDown: pose.penDown, specsAt: pose.arms === 'specs' ? 'off' : 'low' }); else bust(p, e, at, w, looking(deciderFace(e, i), at, s.nod.t < 1500 ? { x: 800, y: 700 } : witnessAt(s)), { arms: deciderArms(e, i) }); });
  benchFront(p, e.room);
}
function jury(p: Pen, e: Env): void {
  const s = e.sim; const look = s.play.kind === 'cross' && s.play.mode === 'talk' ? witnessAt(s) : { x: 800, y: 600 }; const left = Math.min(deciderAt(s, 0).x, deciderAt(s, 5).x) - 52;
  boxBack(p, e, left - 8, 318, 528, 420);
  for (let row = 0; row < 2; row++) { for (let i = row * 6; i < row * 6 + 6; i++) { const at = deciderAt(s, i); bust(p, e, { ...at, y: at.y + (s.nod.kind === 'gasp' && s.nod.t < 260 ? -7 * Math.sin((s.nod.t / 260) * Math.PI) : 0) }, e.cast.deciders[i]!, looking(deciderFace(e, i), at, look), { arms: deciderArms(e, i) }); } boxFront(p, e.room, left - 10 + row * 6, row ? 566 : 464, 530, row ? 214 : 60, 6); }
}
const boxBack = (p: Pen, e: Env, x: number, y: number, w: number, h: number): void => { const c = woodOf(e.room); p.rect(x, y, w, h, shadeColor(c.dark, 0.9), 0, INK, 5); };
/** Berlin's other wall: people who came in to get warm, and one reporter. */
function gallery(p: Pen, e: Env): void { const x = across(e.sim, 1330); boxBack(p, e, x - 230, 330, 480, 420); e.cast.gallery.forEach((w, i) => { const at = { x: x - 176 + i * 88, y: 420 + (i % 2) * 14, r: 30 }; bust(p, e, at, w, looking(e.sim.nod.t < 1400 ? FACES[e.sim.nod.kind === 'gasp' ? 'shock' : 'doubt'] : FACES[pickBy(['neutral', 'keen', 'bored', 'thinking'] as const, i + 3)], at, witnessAt(e.sim)), { arms: i === 3 ? 'notes' : 'clasped' }); }); boxFront(p, e.room, x - 236, 526, 492, 250, 5); }
/** Somebody has to write it all down. */
function clerk(p: Pen, e: Env): void {
  const at = { x: 846, y: 462, r: 30 }; bust(p, e, at, e.cast.clerk, { ...FACES.neutral, gy: 0.8 }, { arms: 'clasped' }); boxFront(p, e.room, 760, 548, 172, 110, 2);
  if (e.room.year < 1995) { p.rect(818, 520, 58, 30, '#2f3234', 4, INK, 4).rect(826, 496 + (Math.floor(e.t * 1.7) % 4) * -3, 42, 28, '#f6efdc', 0, INK, 3); } else p.poly([[812, 548], [880, 548], [874, 508], [818, 508]], '#33383c', INK, 4);
}
function dock(p: Pen, e: Env): void {
  const s = e.sim; const x = across(s, 510); const f = s.tally.favour; const mood = f < 0.25 ? FACES.sad : f < 0.45 ? FACES.worried : f < 0.65 ? FACES.neutral : FACES.keen; const nod = s.nod.t < 1300 ? (s.nod.kind === 'gasp' ? FACES.keen : s.nod.kind === 'warm' ? mood : FACES.worried) : mood;
  p.rect(x - 78, 236, 156, 120, shadeColor(woodOf(e.room).dark, 0.86), 0, INK, 4); bust(p, e, { x: x + 40, y: 258, r: 22 }, e.cast.officer, FACES.bored, { arms: 'folded' });
  if (s.config.mode === 'prosecution' && s.play.kind === 'cross') { /* the accused is in the witness box */ } else bust(p, e, { x: x - 28, y: 268, r: 24 }, e.cast.parts.c, looking(s.config.mode === 'prosecution' ? FACES.smug : nod, { x, y: 268, r: 24 }, { x: 800, y: 700 }), { arms: s.config.mode === 'prosecution' ? 'folded' : 'clasped' }); boxFront(p, e.room, x - 84, 330, 168, 66, 3);
}
/** Pictures pinned up in the order you say it happened. */
function easel(p: Pen, e: Env): void {
  const s = e.sim; const pl = s.play; if (pl.kind !== 'order') return; const n = pl.table.length; const l = boardSlot(0, n); const r = boardSlot(n - 1, n); const w = r.x - l.x + 156; const x = l.x - 78;
  for (const k of [x + 40, x + w - 40]) p.line([[k, 390], [k + (k < 800 ? -34 : 34), 748]], INK, 16).line([[k, 390], [k + (k < 800 ? -34 : 34), 748]], '#9a6a3c', 9); p.rect(x, 386, w, 172, '#c79a63', 4, INK, 6).rect(x + 9, 395, w - 18, 154, '#d9b27c', 2);
  p.path([l.x, 544], [[800, 550, r.x + 20, 544]], undefined, '#b3342a', 5).poly([[r.x + 18, 534], [r.x + 40, 544], [r.x + 18, 554]], '#b3342a');
  for (let i = 0; i < n; i++) { const at = boardSlot(i, n); if (i < pl.pinned.length) { drawOwn(p, e, pl.pinned[i]!, at, (dab(i, 7) - 0.5) * 0.08); p.ell(at.x, at.y - at.r * 0.44, 7, 7, '#c0392b', INK, 3); } else p.rect(at.x - at.r * 0.42, at.y - at.r * 0.42, at.r * 0.84, at.r * 0.84, i === pl.pinned.length ? 'rgba(255,240,190,0.55)' : 'rgba(120,80,40,0.18)', 3, i === pl.pinned.length ? '#fff0b8' : '#a9824e', 4); }
  if (pl.held >= 0 && (pl.mode === 'pinning' || pl.mode === 'slip')) {
    const from = tableSlot(pl.table.indexOf(pl.held), n); const to = boardSlot(pl.pinned.length, n); const k = pl.mode === 'pinning' ? ease(pl.t / (PIN_MS * 0.8)) : ease(pl.t / 260); const fall = pl.mode === 'slip' ? Math.max(0, (pl.t - 320) / (SLIP_MS - 320)) : 0; const y = mix(from.y - 58, to.y, k) + fall * fall * 330; const px = mix(from.x, to.x, k) + Math.sin(fall * 9) * 60; drawOwn(p, e, pl.held, { x: px, y, r: mix(176, to.r, k) }, Math.sin(fall * 9) * 0.6); if (fall < 0.05) sleeve(p, e, px + 60, y + 30, px + 230);
  }
}
function offerNote(p: Pen, e: Env): void {
  const o = e.sim.offer; if (o.state !== 'open') return; const k = ease(o.t / 420); const y = NOTE.y + (1 - k) * 200; const flap = Math.sin(e.t * 5) * 2;
  p.turned(NOTE.x, y, -0.07, (q) => { q.rect(-88, -58, 176, 116, '#fdf6dc', 3, INK, 5); q.rect(-70, -40, 62, 78, '#4a5558', 2, INK, 4); for (let i = 0; i < 4; i++) q.rect(-62 + i * 14, -36, 6, 70, i % 2 ? '#aab4bb' : '#4a5558'); q.line([[-2, 0], [22, 0]], INK, 5).poly([[20, -9], [36, 0], [20, 9]], INK); q.rect(42, -40, 36, 78, '#4a5558', 2, INK, 4).rect(49, -36, 6, 70, '#aab4bb').rect(63, -36, 6, 70, '#aab4bb'); });
  p.rect(NOTE.x - 32, y + 62 + flap, 64, 32, '#fff', 6, INK, 4).text('Esc', NOTE.x, y + 79 + flap, 19, INK, { font: 'Arial, sans-serif' });
}

// ---------------------------------------------------------------------------------------------------------------------
// Four kinds of scene

export function drawCrown(p: Pen, e: Env): void {
  const s = e.sim; const pl = s.play; crownRoom(p, e.room); bench(p, e); dock(p, e); if (hasJury(s.config.city)) jury(p, e); else gallery(p, e);
  clerk(p, e); const ex = (pl.kind === 'cross' || pl.kind === 'order') && pl.mode === 'exchange'; if (pl.kind === 'order') easel(p, e); counsel(p, e, ex); witnessBox(p, e, pl.kind === 'cross' ? pl : null); strings(p, e);
  table(p, e.room, TABLE_Y); offerNote(p, e); exhibitsOnTable(p, e); yourThings(p, e); if (pl.kind === 'cross') { held(p, e, pl); testimony(p, e, pl); } question(p, e); judgeSpeaks(p, e);
}
function yourThings(p: Pen, e: Env): void {
  const x = e.room.x0 + 120; byCity(e.room.city, {
    london: () => { p.turned(x + 30, 846, -0.14, (q) => { q.rect(-74, -40, 148, 80, '#f4ecd6', 2, INK, 4).rect(-74, -8, 148, 16, '#e58ba0', 0, INK, 3).ell(0, 0, 13, 9, '#e58ba0', INK, 3); }); },
    new_york: () => { p.turned(x + 30, 846, -0.1, (q) => { q.rect(-62, -46, 124, 96, '#f2d45c', 2, INK, 4); for (let i = 0; i < 5; i++) q.line([[-52, -26 + i * 16], [40 - i * 7, -26 + i * 16]], '#7a6a34', 3); }); },
    berlin: () => { p.rect(x - 30, 804, 128, 84, '#a34b3c', 3, INK, 4).rect(x - 20, 816, 60, 30, '#f4ecd6', 1, INK, 3); },
  })();
  if (e.room.year >= 2008 && e.sim.config.mode !== 'tribunal') p.poly([[1400, 800], [1520, 800], [1536, 874], [1384, 874]], '#8b9196', INK, 4).rect(1404, 730, 112, 72, '#33383c', 4, INK, 4).rect(1412, 738, 96, 56, '#a9cfe2'); else p.path([1452, 868], [[1446, 800], [1494, 800], [1488, 868]], 'rgba(200,228,236,0.85)', INK, 4).ell(1470, 822, 21, 5, '#dff0f4');
}

export function drawTribunal(p: Pen, e: Env): void {
  const s = e.sim; const pl = s.play; tribunalRoom(p, e.room);
  e.cast.deciders.forEach((w, i) => { const at = deciderAt(s, i); const out = s.doze?.who === i; const f = i === 1 ? judgeFace(e, at) : looking(deciderFace(e, i), at, witnessAt(s)); bust(p, e, { ...at, y: at.y + (out ? 14 : 0) }, w, out ? FACES.asleep : f, { arms: out ? 'chin' : i === 1 ? judgePose(s).arms : deciderArms(e, i), penDown: judgePose(s).penDown }); if (out) for (let k = 0; k < 3; k++) { const z = (e.t * 0.55 + k / 3) % 1; p.fade(1 - z, () => { p.text('z', at.x + 44 + z * 34, at.y - 30 - z * 62, 22 + z * 20, INK); }); } });
  panelTable(p, e.room); const ex = pl.kind === 'cross' && pl.mode === 'exchange'; counsel(p, e, ex); p.rect(1300, 556, 280, 22, '#c39a66', 4, INK, 5).rect(1316, 578, 260, 200, '#8a6540', 0, INK, 5); witnessBox(p, e, pl.kind === 'cross' ? pl : null); strings(p, e);
  // The one who came for justice, beside you, in a good coat.
  table(p, e.room, 772, '#b88a55'); const c = e.cast.parts.c; const f = s.tally.favour; bust(p, e, { x: 1452, y: 690, r: 54 }, c, looking(s.nod.t < 1400 && s.nod.kind === 'gasp' ? FACES.happy : f < 0.25 ? FACES.sad : f < 0.5 ? FACES.worried : FACES.keen, { x: 1452, y: 690, r: 54 }, { x: 850, y: 620 }), { arms: 'clasped' });
  if (pl.kind === 'cross' && pl.paper) { pageView(p, e, pl); testimony(p, e, pl); } question(p, e); judgeSpeaks(p, e);
}
/** The document, propped up, and a magnifying glass that makes things bigger, which is not the same as clearer. */
function pageView(p: Pen, e: Env, pl: Cross): void {
  const s = e.sim; const paper = pl.paper!; const idle = pl.mode === 'exchange'; const rise = pl.mode === 'enter' ? (1 - ease(pl.t / 700)) * 420 : 0; const q = p.at(PAGE.x, PAGE.y + rise + (idle ? 250 : 0), PAGE.r);
  const sheet = (k: Pen): void => { for (const [id, x, y, size, o] of paper.items) (PROPS as Readonly<Record<string, (a: Pen, b: object, c: Looks) => void>>)[id as PropId]!(k.at(x, y, size), o ?? {}, e.looks); };
  p.rect(PAGE.x - 326, PAGE.y - 236 + rise + (idle ? 250 : 0), 656, 480, 'rgba(0,0,0,0.25)', 6); sheet(q); if (idle) return;
  const up = pl.mode === 'raise' || pl.mode === 'crack' || pl.mode === 'flop'; const { x, y } = s.loupe; const z = 1.7; const R = 0.15;
  // Places already pointed at for nothing are crossed off.
  paper.spots.forEach((spot, i) => { if (pl.tried.has(i)) q.line([[spot.x - 0.06, spot.y - 0.06], [spot.x + 0.06, spot.y + 0.06]], '#a8553f', 0.014).line([[spot.x + 0.06, spot.y - 0.06], [spot.x - 0.06, spot.y + 0.06]], '#a8553f', 0.014); });
  // Everything under the glass, larger.
  const c = p.ctx; c.save(); c.beginPath(); c.arc(q.X(x), q.Y(y), R * q.s, 0, Math.PI * 2); c.clip(); sheet(new Pen(c, q.X(x) - x * q.s * z, q.Y(y) - y * q.s * z, q.s * z)); c.restore();
  q.ell(x, y, R, R, 'rgba(210,235,245,0.12)', INK, 0.034).ell(x, y, R, R, undefined, '#d9ab3f', 0.019).arc(x, y, R * 0.8, R * 0.8, Math.PI * 1.05, Math.PI * 1.4, 'rgba(255,255,255,0.8)', 0.012);
  const hx = q.X(x + R * 0.78); const hy = q.Y(y + R * 0.78); p.line([[hx, hy], [hx + 46, hy + 46]], INK, 24).line([[hx, hy], [hx + 46, hy + 46]], '#7e5230', 15);
  if (up) { const k = ease(pl.t / 160); if (pl.right) q.ell(x, y, R * (1.08 + 0.14 * k), R * (1.08 + 0.14 * k), undefined, '#c0392b', 0.026); sleeve(p, e, q.X(x) - 8, q.Y(y) + 40 + (1 - k) * 60, 560, 'point', 0.1); } else sleeve(p, e, hx + 56, hy + 58, Math.min(1500, hx + 220));
}

export function drawHearing(p: Pen, e: Env): void {
  const s = e.sim; const pl = s.play; const lofty = s.config.skin.room === 'appeal'; if (lofty) appealRoom(p, e.room); else prisonRoom(p, e.room);
  if (!lofty) bust(p, e, { x: 1464, y: 246, r: 44 }, { ...e.cast.officer, hat: 'peaked' }, looking(FACES.bored, { x: 1464, y: 246, r: 44 }, { x: 800, y: 700 }), { arms: 'folded' });
  const asker = pl.kind === 'ask' ? pl.asker : -1; const x = s.exchange;
  e.cast.deciders.forEach((w, i) => {
    const at = deciderAt(s, i); const mine = i === asker; let f = deciderFace(e, i); let arms: Arms = i === 1 ? 'clasped' : i ? 'notes' : 'folded'; let r = at.r; let y = at.y;
    if (pl.kind === 'ask') { const eye = pl.eyes === i; if (eye) r *= 1.09; if (mine) { if (pl.mode === 'ask' || pl.mode === 'think') { f = talk(blend(f, FACES.stern, 0.5), e.t, pl.mode === 'ask'); arms = 'rail'; } if (pl.mode === 'exchange' && x) { if (x.trap && x.state === 'open') { f = talk(FACES.smug, e.t, x.t < 900); arms = 'point'; r *= 1.1; } else if (x.state === 'open') f = talk(FACES.happy, e.t, x.t < 700); else if (x.state === 'let_go' || x.state === 'wrong') f = FACES.cross; else if (x.state === 'caught') f = FACES.neutral; } } f = eye || mine ? looking(f, at, { x: 800, y: 900 }) : { ...f, gy: 0.6, gx: i === 0 ? 0.5 : i === 2 ? -0.5 : 0 }; }
    y += Math.sin(e.t * 1.2 + i) * 1.5; bust(p, e, { x: at.x, y, r }, w, f, { arms });
  });
  boardTable(p, e.room, lofty); table(p, e.room, TABLE_Y + 34, lofty ? undefined : '#8f7a5a');
  if (pl.kind !== 'ask') return;
  const at = deciderAt(s, asker); const show = pl.mode === 'ask' ? ease((pl.t - 200) / 380) : pl.mode === 'speak' ? 1 - ease((pl.t - 700) / 400) : pl.mode === 'think' ? 1 : 0;
  // Where you are looking: a soft pool of attention.
  const g = deciderAt(s, pl.eyes); p.fade(0.8, () => { p.path([g.x - 46, g.y - 92], [[g.x - 74, g.y - 92], [g.x - 74, g.y - 62]], undefined, '#ffe9a6', 7).path([g.x + 46, g.y - 92], [[g.x + 74, g.y - 92], [g.x + 74, g.y - 62]], undefined, '#ffe9a6', 7); });
  if (show > 0) { const px = at.x + (asker === 2 ? -190 : 190); const py = mix(520, 330, show); p.fade(show, () => { drawPhoto(p.at(px, py, 168), pl.q.photo, e.looks, asker === 2 ? 0.05 : -0.05); drawHand(p.at(px + (asker === 2 ? 76 : -76), py + 92, 80), 0, 0, e.cast.deciders[asker]!.skin, 0.28); }); }
  yourself(p, e, pl.mode === 'speak' && pl.right, pl.mode === 'speak' && !pl.right);
  if (pl.mode === 'ask' || pl.mode === 'think') bubble(p, pl.q.ask, at.x + (asker === 2 ? -40 : 30), 486, [at.x, at.y + 62], { max: 420, size: 30, pop: pl.mode === 'ask' ? pl.t : 999 });
  if (pl.mode === 'think' || pl.mode === 'ask' || (pl.mode === 'speak' && pl.t < 300)) for (let i = 0; i < 3; i++) if (i !== pl.choice) thought(p, e, i, pl.answers[i]!.pic, false);
  if (pl.mode !== 'exchange') thought(p, e, pl.choice, pl.answers[pl.choice]!.pic, true, pl.mode === 'speak' ? Math.min(1, pl.t / SPEAK_MS) : 0);
  if (pl.breathed && pl.mode !== 'exchange') for (let i = 0; i < 3; i++) { const k = (e.t * 0.5 + i / 3) % 1; p.fade((1 - k) * 0.8, () => { p.path([330 + k * 90, 700 - i * 16], [[370 + k * 90, 680 - i * 16, 400 + k * 90, 704 - i * 16], [430 + k * 90, 720 - i * 16, 450 + k * 90, 698 - i * 16]], undefined, '#e6f6fb', 6); }); }
  if (s.said?.who === 'you') bubble(p, s.said.text, s.config.self ? 800 : 600, 506, s.config.self ? [800, 610] : [322, 610], { max: 460, size: 34, pop: s.said.t, fill: pl.mode === 'speak' && !pl.right ? '#ffe3d6' : '#fff8dd' });
  if (x && pl.mode === 'exchange' && x.state !== 'rising' && x.state !== 'caught' && x.state !== 'wrong') bubble(p, x.text, at.x + (asker === 2 ? -40 : 30), 486, [at.x, at.y + 62], { max: 420, size: 30, pop: x.t, fill: x.trap ? '#ffe3d6' : '#fffdf5' });
  if (x?.trap && x.state === 'open') { const k = 0.35 + 0.25 * Math.sin(e.t * 9); p.fade(k, () => { for (let i = 0; i < 4; i++) p.rect(e.room.x0 + i * 14, e.room.y0 + i * 14, e.room.x1 - e.room.x0 - i * 28, e.room.y1 - e.room.y0 - i * 28, undefined, 0, '#c0392b', 16); }); }
  if (s.said?.who === 'judge') bubble(p, s.said.text, 800, 486, [800, 330], { pop: s.said.t, fill: '#f3ecff' });
}
/** Whoever is in the chair: the client beside you, or your own two hands. */
function yourself(p: Pen, e: Env, honest: boolean, glib: boolean): void {
  const s = e.sim; const x = s.exchange; const hot = x?.trap === true && x.state === 'open'; const calm = x?.state === 'caught' || (s.play.kind === 'ask' && s.play.breathed);
  if (s.config.self) { const j = hot ? Math.sin(e.t * 40) * 4 : 0; sleeve(p, e, 742 + j, 852, 470, hot ? 'fist' : 'flat', 0.5); sleeve(p, e, 858 - j, 852, 1130, hot ? 'fist' : 'flat', -0.5); return; }
  const f = hot ? { ...FACES.cross, flush: 1 } : x?.state === 'wrong' ? { ...FACES.cross, open: 0.8, flush: 1 } : glib ? FACES.smug : honest ? talk(FACES.ashamed, e.t, true) : calm ? FACES.neutral : FACES.worried; const at = { x: 232, y: 640, r: 74 };
  bust(p, e, { ...at, y: at.y + (calm ? Math.sin(e.t * 2.4) * 5 : 0) }, e.cast.parts.c, looking(f, at, { x: 800, y: 330 }), { arms: hot ? 'gasp' : honest ? 'clasped' : 'collar' }); p.rect(e.room.x0, 856, 470 - e.room.x0, e.room.y1 - 856, s.config.skin.room === 'appeal' ? woodOf(e.room).wood : '#8f7a5a', 0, INK, 5);
}
/** A thought, as a cloud with the memory in it. */
export function thought(p: Pen, e: Env, i: number, pic: Parameters<typeof drawPicture>[1], chosen: boolean, going = 0): void {
  const at = thoughtAt(i); const r = (chosen ? at.r * 1.16 : at.r * 0.86) * (1 - going * 0.1); const y = at.y - (chosen ? 14 : -16) - going * 20 + Math.sin(e.t * 1.6 + i * 2) * 4; p.fade(1 - Math.max(0, going * 1.6 - 0.6), () => cloud(p, at.x, y, r, chosen ? '#fffdf5' : '#cfc8ba', () => drawPicture(p.at(at.x, y, r * 0.94), pic, e.looks))); if (chosen && !going) caret(p, at.x, y - r * 0.62, e.t);
}
function cloud(p: Pen, x: number, y: number, r: number, c: string, inside: () => void): void {
  for (const pass of [0, 1]) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; p.ell(x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.5, r * 0.2 + (pass ? 0 : 5), r * 0.19 + (pass ? 0 : 5), pass ? c : INK); }
  const s = r * 0.47; p.within([x - s, y - s * 0.7], [[x - s, y - s, x - s * 0.7, y - s], [x + s * 0.7, y - s], [x + s, y - s, x + s, y - s * 0.7], [x + s, y + s * 0.7], [x + s, y + s, x + s * 0.7, y + s], [x - s * 0.7, y + s], [x - s, y + s, x - s, y + s * 0.7]], inside);
}

// ---------------------------------------------------------------------------------------------------------------------
// The end of the day: one face at a time

export function drawCard(p: Pen, e: Env, c: Card, x: number, y: number, r: number, turn = 0): void {
  const s = e.sim;
  if (c.exhibit !== undefined) drawOwn(p, e, c.exhibit, { x, y, r }, turn);
  else if (c.ask !== undefined) { const q = s.asked[c.ask]!; drawPhoto(p.at(x, y, r / 1.2), q.answers[0]!.pic, e.looks, turn); }
  else { const paper = papersOf(s.theCase)[c.paper!]!; const spot = paper.spots[c.spot!]!; p.turned(x, y, turn, (q) => { q.rect(-r * 0.5, -r * 0.5, r, r, '#fbf8ef', 3, INK, 5); const k = r * 0.44; q.inside(-k, -k, k * 2, k * 2, () => { const z = r * 1.9; for (const [id, ix, iy, size, o] of paper.items) (PROPS as Readonly<Record<string, (a: Pen, b: object, d: Looks) => void>>)[id]!(q.at(-spot.x * z, -spot.y * z, z).at(ix, iy, size), o ?? {}, e.looks); }); q.rect(-k, -k, k * 2, k * 2, undefined, 0, INK, 3); }); }
}
export function drawClosing(p: Pen, e: Env, pl: Closing): void {
  const s = e.sim; const r = e.room; const w = woodOf(r); const hearing = s.config.mode === 'hearing' || s.config.mode === 'tribunal'; const all = e.cast.deciders; const n = all.length;
  p.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, s.config.skin.room === 'prison' ? '#c9cdbd' : s.config.mode === 'tribunal' ? '#dccfb2' : shadeColor(w.wood, 0.84)); if (!hearing || s.config.skin.room === 'appeal') for (let i = 0; i < 11; i++) p.rect(r.x0 + 10 + i * 172, r.y0 + 20, 146, 470, shadeColor(w.wood, 0.76), 4, shadeColor(w.wood, 0.55), 4);
  p.fade(0.2, () => { p.poly([[560, r.y0], [1040, r.y0], [1230, 640], [370, 640]], '#fff2c4'); });
  // Neighbours, who are listening with varying success.
  const side = n >= 5 ? [-2, -1, 1, 2] : [-1, 1]; for (const d of side) { const i = (pl.who + d + n) % n; const at = { x: 800 + d * (n >= 5 ? 262 : 360), y: 372 + (Math.abs(d) - 1) * 12, r: 66 }; bust(p, e, at, all[i]!, { ...deciderFace(e, i), gx: d < 0 ? 0.6 : -0.6, gy: 0.4 }, { arms: deciderArms(e, i) }); }
  const up = lookingUp(pl); const me = all[pl.who]!; let f = up ? { ...FACES.thinking, gx: 0, gy: 0.05, lid: 1 } : { ...FACES.neutral, gx: -0.3, gy: 1, lid: 0.45 }; let a: Arms = 'notes'; let down = up;
  if (pl.mode === 'moved') { f = blend(f, FACES.happy, ease((pl.t - pl.at) / 260)); down = true; a = 'clasped'; } else if (pl.mode === 'unmoved') { f = FACES.doubt; a = 'folded'; } else if (pl.mode === 'missed') f = { ...FACES.neutral, gx: -0.3, gy: 1, lid: 0.45 };
  bust(p, e, { ...JUROR, y: JUROR.y + (pl.mode === 'moved' ? Math.sin((pl.t - pl.at) / 90) * 7 : 0) }, me, f, { arms: a, penDown: down });
  if (up && pl.mode === 'plead') for (const d of [-1, 1]) for (let i = -1; i <= 1; i++) p.line([[JUROR.x + d * 116, JUROR.y - 8 + i * 22], [JUROR.x + d * 142, JUROR.y - 8 + i * 34]], '#ffe07a', 8);
  boxFront(p, r, r.x0 - 10, 604, r.x1 - r.x0 + 20, 90, 12);
  // What is on their mind.
  if (pl.mode === 'plead' || pl.t - pl.at < 500) { const bx = 1090; const by = 190; for (const [x, y, k] of [[912, 292, 10], [942, 262, 15], [978, 234, 21]] as const) p.ell(x, y, k, k * 0.86, '#fffdf5', INK, 5); cloud(p, bx, by, 236, '#fffdf5', () => { const c = pl.cards[pl.wants]!; if (c.ask !== undefined) drawPicture(p.at(bx, by, 222), s.asked[c.ask]!.photo, e.looks); else if (c.exhibit !== undefined) { const x = exhibitsOf(s.theCase)[c.exhibit]!; p.rect(bx - 120, by - 120, 240, 240, '#efe6cf'); drawPicture(p.at(bx, by, 222), x.pic, e.looks); if (s.theCase.mode === 'prosecution') drawSign(p.at(bx, by, 222), s.theCase.sign, c.exhibit, e.looks); } else drawCard(p, e, c, bx, by, 236); }); }
  table(p, r, 690);
  pl.cards.forEach((c, i) => { const at = cardAt(i, pl.cards.length); const me2 = i === pl.choice; const used = pl.mode !== 'plead' && me2; const k = used ? ease((pl.t - pl.at) / 220) : 0; drawCard(p, e, c, mix(at.x, 800, k * 0.5), at.y - (me2 ? 26 : -26) - k * 70, (me2 ? 200 : 142) * (1 + k * 0.12), me2 ? 0 : (i - 1) * 0.08);
    // What the room made of it at the time.
    if (!used) { const sx = at.x + (me2 ? 88 : 62); const sy = at.y - (me2 ? 112 : 40); if (c.landed) { p.ell(sx, sy, 19, 19, '#4f9a55', INK, 4).line([[sx - 8, sy], [sx - 2, sy + 7], [sx + 9, sy - 7]], '#fff', 5); } else p.ell(sx, sy, 19, 19, '#b8ad98', INK, 4).line([[sx - 7, sy], [sx + 7, sy]], '#fff', 5); }
    if (me2 && pl.mode === 'plead') { caret(p, at.x, at.y - 142, e.t); sleeve(p, e, at.x + 96, at.y + 54, at.x + 250); } });
  if (pl.mode === 'missed') bubble(p, 'Sorry, I was writing.', 560, 236, [742, 350], { pop: pl.t - pl.at }); else if (pl.mode === 'unmoved') bubble(p, 'What has that to do with it?', 540, 236, [742, 350], { pop: pl.t - pl.at });
}
