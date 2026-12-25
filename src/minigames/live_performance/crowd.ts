/**
 * The room. Hundreds of people, each with a face, a coat, a patience and a place near the door or not. They are the only
 * score there is: folded arms, a nod, a sway, hands together, hands up. Cold ones pick up their coat and go to the bar.
 */
import type { RandomStream } from '../../engine/rng';
import { mixColor, shadeColor } from '../kit/palette';
import type { Show } from './core';
import { clamp, clamp01, type Ctx } from './pen';

type HairCut = 'crop' | 'side' | 'mop' | 'long' | 'bob' | 'afro' | 'curls' | 'beehive' | 'bun' | 'bald' | 'cap' | 'hat' | 'scarf' | 'beanie' | 'spikes' | 'perm';
export interface Fan {
  readonly x: number; readonly y: number; /** Half a head, in pixels. */ readonly u: number; readonly block: number; readonly row: number;
  /** How early they give up, how easily they warm, and when in the bar they move. */ readonly quit: number; readonly nerve: number; readonly phase: number;
  readonly skin: string; readonly dim: string; readonly hair: string; readonly cut: HairCut; readonly top: string; readonly topDark: string; readonly woman: boolean; readonly wide: number; readonly tall: number; readonly beard: boolean; readonly specs: boolean; readonly item: number;
  /** 0 is here, 1 is gone. */ out: number; /** Their own temperature, a little behind the room's. */ warm: number;
}
export type Extra = 'lighter' | 'phone' | 'scarf' | 'flag' | 'none';
export interface Mood { readonly t: number; /** Beats elapsed, for moving in time. */ readonly beat: number; readonly clap?: number; readonly clapBlock?: number; readonly sing?: boolean; readonly hush?: boolean; readonly laugh?: number; readonly item: Extra; readonly seated?: boolean; readonly up?: number; readonly glow?: string }

const SKIN = ['#f1c8a4', '#e6b48a', '#f4d3b6', '#d29a6c', '#a56c45', '#7a4a30', '#c98a5c', '#eec09a'] as const;
const HAIR = ['#2a1b14', '#17110e', '#5a3820', '#8a5a2c', '#c29a55', '#7a6a5c', '#3d2a1e'] as const;
const CUTS = (year: number, woman: boolean): readonly HairCut[] => (woman
  ? year < 1960 ? ['curls', 'bun', 'scarf', 'bob', 'curls', 'hat'] : year < 1970 ? ['beehive', 'bob', 'bob', 'long', 'curls'] : year < 1980 ? ['long', 'long', 'curls', 'afro', 'bob'] : year < 1992 ? ['perm', 'perm', 'long', 'bob', 'curls'] : ['long', 'bob', 'bun', 'long', 'curls', 'cap']
  : year < 1960 ? ['side', 'side', 'crop', 'hat', 'cap', 'bald'] : year < 1970 ? ['mop', 'side', 'mop', 'crop', 'bald'] : year < 1980 ? ['long', 'mop', 'afro', 'side', 'bald'] : year < 1992 ? ['spikes', 'mop', 'side', 'curls', 'bald', 'perm'] : year < 2008 ? ['crop', 'cap', 'spikes', 'side', 'beanie', 'bald'] : ['crop', 'side', 'beanie', 'cap', 'bald', 'curls', 'bun']);
const TOPS = (year: number): readonly string[] => (year < 1960 ? ['#5b5346', '#3f4a58', '#7a4a3a', '#8a7a58', '#5a3a46', '#d8cba8', '#6f7f8a'] : year < 1970 ? ['#d98a2c', '#3f8f86', '#c4453a', '#efe0bc', '#51467e', '#2c5a80', '#d8628a'] : year < 1980 ? ['#b5622a', '#7b8a3a', '#d9b04a', '#8a3a2a', '#4a6c7a', '#6a3f6a'] : year < 1992 ? ['#e04f9b', '#2fb6bd', '#f0bf3a', '#6a4fe0', '#ecebf2', '#1f2438', '#d8452f'] : year < 2008 ? ['#3d6b7a', '#a13b3b', '#5b6b3a', '#d6cfb6', '#24282f', '#6b6b72', '#3a5c9a'] : ['#2f7fc1', '#e8e8e8', '#23272e', '#e07a5f', '#4f9a58', '#c9a24a', '#8a5ab0']);

export interface Rows { /** Head size, floor line and how many, far to near. */ readonly rows: readonly { readonly u: number; readonly y: number; readonly n: number; readonly x0?: number; readonly x1?: number }[]; readonly x0: number; readonly x1: number; /** The dark they stand in, and how much of it. */ readonly shade: string; readonly depth: number; readonly tops?: readonly string[]; readonly year: number; readonly jitter?: number; /** A gangway down the middle, in pixels. */ readonly aisle?: number }
export function gather(r: RandomStream, o: Rows): Fan[] {
  const out: Fan[] = []; const pick = <T>(v: readonly T[]): T => v[Math.min(v.length - 1, Math.floor(r.next() * v.length))]!; const tops = o.tops ?? TOPS(o.year);
  o.rows.forEach((row, ri) => {
    const x0 = row.x0 ?? o.x0; const x1 = row.x1 ?? o.x1; const far = 1 - ri / Math.max(1, o.rows.length - 1); const veil = o.depth * (0.25 + 0.75 * far); const gap = (x1 - x0) / row.n;
    for (let i = 0; i < row.n; i++) {
      const j = o.jitter ?? 0.34; let x = x0 + (i + 0.5 + (r.next() - 0.5) * j + (ri % 2 ? 0.25 : -0.25)) * gap; const mid = (x0 + x1) / 2; if (o.aisle && Math.abs(x - mid) < o.aisle * (0.5 + row.u / 50)) x = mid + Math.sign(x - mid || 1) * o.aisle * (0.5 + row.u / 50);
      const woman = r.next() < 0.5; const skin = pick(o.year < 1962 ? SKIN.slice(0, 5) : SKIN); const dark = skin === '#7a4a30' || skin === '#a56c45'; let cut = pick(CUTS(o.year, woman)); if (dark && (cut === 'mop' || cut === 'side' || cut === 'beehive')) cut = o.year > 1967 && o.year < 1983 ? 'afro' : woman ? 'curls' : 'crop';
      const old = r.next(); const hair = old > 0.86 ? '#b9b4ab' : dark ? '#1a1310' : pick(HAIR); const top = pick(tops); const v = (c: string): string => mixColor(c, o.shade, veil);
      out.push({ x, y: row.y + (r.next() - 0.5) * row.u * 0.5, u: row.u, block: x < x0 + (x1 - x0) / 3 ? 0 : x < x0 + (2 * (x1 - x0)) / 3 ? 1 : 2, row: ri, quit: 0.06 + r.next() * 0.94, nerve: r.next() - 0.5, phase: r.next(), skin: v(skin), dim: v(shadeColor(skin, 0.78)), hair: v(hair), cut, top: v(top), topDark: v(shadeColor(top, 0.72)), woman, wide: 0.86 + r.next() * 0.3, tall: 0.9 + r.next() * 0.22, beard: !woman && r.next() < (o.year > 1966 && o.year < 1980 ? 0.3 : o.year > 2009 ? 0.4 : 0.1), specs: r.next() < 0.15, item: r.next(), out: 0, warm: 0.3 });
    }
  });
  return out;
}

export function stepCrowd(fans: readonly Fan[], s: Show, ms: number): void {
  for (const f of fans) {
    const want = clamp01(s.mood[f.block]! + f.nerve * 0.34 + s.jolt[f.block]! * 0.16); f.warm += (want - f.warm) * Math.min(1, ms / (260 + f.phase * 500));
    const leaving = s.full[f.block]! < f.quit * 0.97; f.out = clamp01(f.out + (leaving ? ms / 2600 : -ms / 1900));
  }
}

const TAU = Math.PI * 2;
const oval = (c: Ctx, x: number, y: number, rx: number, ry: number, fill: string): void => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); };
const limb = (c: Ctx, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w: number, col: string): void => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };

/** One person, facing you. */
export function drawFan(c: Ctx, f: Fan, m: Mood, edge = 800): void {
  if (f.out >= 1) return;
  const u = f.u * f.tall; const near = f.u > 8.5; const e = f.warm; const go = f.out; const side = f.x < edge ? -1 : 1; const bar = m.beat + f.phase * 0.12; const hush = m.hush === true;
  const bounce = Math.abs(Math.sin(bar * Math.PI)); const jump = !hush && e > 0.76 && !m.seated ? bounce * u * (0.4 + (e - 0.76) * 3) : m.seated && e > 0.8 ? bounce * u * 0.16 : 0; const sway = hush ? 0 : clamp((e - 0.34) * 2.4, 0, 1) * Math.sin(bar * Math.PI * 0.5 + (f.row % 2 ? 0.4 : 0)) * u * 0.55;
  const nod = !hush && e > 0.26 ? Math.abs(Math.sin(bar * Math.PI)) * u * 0.14 : 0; const laugh = (m.laugh ?? 0) * (0.5 + f.phase * 0.5) * (e > 0.12 ? 1 : 0.2); const shake = laugh * Math.sin(m.t * 22 + f.phase * 9) * u * 0.16;
  // Going: a turned back, a coat, a slow walk to the side.
  const x = f.x + sway + side * go * go * (70 + f.u * 13); const y = f.y - jump + (go > 0 ? Math.sin(m.t * 9 + f.phase * 7) * u * 0.1 : 0) + laugh * u * 0.12 + (m.up !== undefined && m.seated ? -m.up * u * 1.9 * (f.phase < m.up * 1.3 ? 1 : 0) : 0);
  const w = 1.42 * u * f.wide * (f.woman ? 0.88 : 1); const sh = y + u * 1.62; c.lineCap = 'round'; c.lineJoin = 'round';
  const hx = x + shake + (e < 0.2 && !go ? Math.sin(m.t * 0.7 + f.phase * 6) * u * 0.16 : 0); const hy = y + nod; if (go > 0.75) c.globalAlpha = (1 - go) * 4;
  // Long hair goes behind.
  if (f.cut === 'long') { c.fillStyle = f.hair; c.beginPath(); c.ellipse(hx, hy + u * 0.55, u * 1.12, u * 1.5, 0, 0, TAU); c.fill(); } else if (f.cut === 'afro') oval(c, hx, hy - u * 0.32, u * 1.5, u * 1.36, f.hair); else if (f.cut === 'perm') oval(c, hx, hy + u * 0.05, u * 1.45, u * 1.32, f.hair); else if (f.cut === 'bob') oval(c, hx, hy + u * 0.18, u * 1.16, u * 1.14, f.hair);
  // Coat and shoulders.
  c.fillStyle = f.top; c.beginPath(); c.moveTo(x - w * 1.02, sh + u * 4.2); c.quadraticCurveTo(x - w * 1.12, sh + u * 0.2, x - w * 0.62, sh - u * 0.18); c.quadraticCurveTo(x, sh - u * 0.55, x + w * 0.62, sh - u * 0.18); c.quadraticCurveTo(x + w * 1.12, sh + u * 0.2, x + w * 1.02, sh + u * 4.2); c.closePath(); c.fill();
  if (near) { c.fillStyle = f.topDark; c.fillRect(x - w * 0.05, sh - u * 0.1, u * 0.12, u * 3); }
  c.fillStyle = f.dim; c.fillRect(hx - u * 0.36, hy + u * 0.6, u * 0.72, u * 0.72);
  // Head.
  oval(c, hx, hy, u * 0.9, u * 1.06, go > 0.02 ? f.hair : f.skin);
  if (go <= 0.02) {
    if (near) {
      const lid = laugh > 0.35 || (e > 0.86 && !hush) ? 0.2 : 1; const look = e < 0.22 ? side * 0.2 : 0; c.fillStyle = '#1c1411';
      for (const k of [-1, 1]) { c.beginPath(); c.ellipse(hx + (k * 0.34 + look) * u, hy - u * 0.02, u * 0.11, u * 0.14 * lid, 0, 0, TAU); c.fill(); }
      c.strokeStyle = '#1c1411'; c.lineWidth = u * 0.1; const b = e < 0.24 ? 0.12 : hush ? -0.14 : -0.05; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(hx + (k * 0.18 + look) * u, hy - u * (0.3 - b)); c.lineTo(hx + (k * 0.52 + look) * u, hy - u * (0.34 + b * 0.4)); c.stroke(); }
      if (f.specs) { c.strokeStyle = '#2b2420'; c.lineWidth = u * 0.07; for (const k of [-1, 1]) { c.beginPath(); c.arc(hx + k * 0.34 * u, hy, u * 0.25, 0, TAU); c.stroke(); } }
    }
    if (f.beard) { c.fillStyle = f.hair; c.beginPath(); c.ellipse(hx, hy + u * 0.62, u * 0.62, u * 0.46, 0, 0, Math.PI); c.fill(); c.fillRect(hx - u * 0.62, hy + u * 0.46, u * 1.24, u * 0.18); }
    const singing = m.sing === true && e > 0.34 && !hush; const gape = singing ? 0.12 + 0.2 * Math.abs(Math.sin((bar + f.phase * 0.1) * Math.PI)) : Math.max(laugh * 0.34, hush ? 0.07 : e > 0.72 ? 0.24 : 0);
    if (gape > 0.05) oval(c, hx, hy + u * 0.52, u * (hush ? 0.12 : 0.28), u * gape, '#4a1d1a'); else if (near) { const smile = clamp((e - 0.34) * 1.5, -0.3, 0.6); c.strokeStyle = '#5a2a22'; c.lineWidth = u * 0.11; c.beginPath(); c.moveTo(hx - u * 0.26, hy + u * (0.52 - smile * 0.16)); c.quadraticCurveTo(hx, hy + u * (0.52 + smile * 0.4), hx + u * 0.26, hy + u * (0.52 - smile * 0.16)); c.stroke(); }
  }
  // Hair and hats.
  c.fillStyle = f.hair; const cap = (low: number, wide = 0.96, high = 1.16): void => { c.beginPath(); c.moveTo(hx - u * wide, hy + u * low); c.quadraticCurveTo(hx - u * (wide + 0.06), hy - u * high, hx, hy - u * high); c.quadraticCurveTo(hx + u * (wide + 0.06), hy - u * high, hx + u * wide, hy + u * low); c.quadraticCurveTo(hx + u * 0.62, hy - u * 0.62, hx, hy - u * 0.5); c.quadraticCurveTo(hx - u * 0.62, hy - u * 0.62, hx - u * wide, hy + u * low); c.closePath(); c.fill(); };
  switch (f.cut) {
    case 'bald': break; case 'crop': cap(-0.2, 0.92, 1.12); break; case 'side': cap(-0.02); break; case 'mop': cap(0.32, 1, 1.24); break; case 'long': case 'bob': cap(0.3, 0.98, 1.2); break; case 'afro': case 'perm': cap(-0.1, 0.98, 1.2); break;
    case 'beehive': cap(0.1); c.beginPath(); c.ellipse(hx, hy - u * 1.12, u * 0.86, u * 0.86, 0, 0, TAU); c.fill(); break;
    case 'bun': cap(-0.02); c.beginPath(); c.arc(hx, hy - u * 1.32, u * 0.42, 0, TAU); c.fill(); break;
    case 'curls': for (let i = 0; i < 6; i++) { const a = Math.PI * (1.02 + i * 0.192); c.beginPath(); c.arc(hx + Math.cos(a) * u * 0.92, hy + Math.sin(a) * u * 0.96 - u * 0.02, u * 0.4, 0, TAU); c.fill(); } break;
    case 'spikes': c.beginPath(); c.moveTo(hx - u, hy - u * 0.3); for (let i = 0; i < 6; i++) { c.lineTo(hx + (-0.95 + i * 0.36) * u, hy - u * (1.55 - Math.abs(i - 2.5) * 0.1)); c.lineTo(hx + (-0.78 + i * 0.36) * u, hy - u * 0.94); } c.lineTo(hx + u, hy - u * 0.3); c.quadraticCurveTo(hx, hy - u * 0.85, hx - u, hy - u * 0.3); c.fill(); break;
    case 'cap': c.fillStyle = f.topDark; c.beginPath(); c.ellipse(hx, hy - u * 0.42, u * 1, u * 0.78, 0, Math.PI, TAU); c.fill(); c.beginPath(); c.ellipse(hx, hy - u * 0.42, u * 1.12, u * 0.24, 0, 0, TAU); c.fill(); break;
    case 'hat': c.fillStyle = f.topDark; c.fillRect(hx - u * 0.8, hy - u * 1.62, u * 1.6, u * 1.05); c.beginPath(); c.ellipse(hx, hy - u * 0.6, u * 1.5, u * 0.3, 0, 0, TAU); c.fill(); break;
    case 'beanie': c.fillStyle = f.topDark; c.beginPath(); c.ellipse(hx, hy - u * 0.34, u * 1, u * 0.98, 0, Math.PI, TAU); c.fill(); c.fillRect(hx - u * 1.02, hy - u * 0.56, u * 2.04, u * 0.34); break;
    case 'scarf': c.fillStyle = f.top; c.beginPath(); c.ellipse(hx, hy - u * 0.2, u * 1.08, u * 1.06, 0, Math.PI * 0.94, Math.PI * 2.06); c.fill(); break;
  }
  if (go > 0.02) { c.globalAlpha = 1; return; }

  // Arms say it across a stadium.
  const aw = u * 0.56; const sL = x - w * 0.86; const sR = x + w * 0.86; const sy = sh + u * 0.24; const hand = (px: number, py: number): void => oval(c, px, py, u * 0.33, u * 0.33, f.skin); const theirs = m.clap !== undefined && m.clap >= 0 && (m.clapBlock === undefined || m.clapBlock === f.block);
  if (theirs) { const o = u * (0.06 + (m.clap ?? 0) * 1.1); const hy2 = y - u * 1.7; limb(c, sL, sy, x - u * 1.75, y - u * 0.4, x - o, hy2, aw, f.top); limb(c, sR, sy, x + u * 1.75, y - u * 0.4, x + o, hy2, aw, f.top); hand(x - o, hy2); hand(x + o, hy2); }
  else if (hush) { limb(c, sL, sy, x - w * 0.9, sh + u * 1.7, x - u * 0.24, y + u * 1.5, aw, f.top); limb(c, sR, sy, x + w * 0.9, sh + u * 1.7, x + u * 0.24, y + u * 1.5, aw, f.top); hand(x - u * 0.2, y + u * 1.42); hand(x + u * 0.2, y + u * 1.42); }
  else if (e < 0.25) { limb(c, sL, sy, sL - u * 0.15, sh + u * 1.75, x + w * 0.42, sh + u * 1.5, aw, f.topDark); limb(c, sR, sy, sR + u * 0.15, sh + u * 1.75, x - w * 0.42, sh + u * 1.62, aw, f.top); hand(x + w * 0.5, sh + u * 1.34); hand(x - w * 0.5, sh + u * 1.72); }
  else if (e < 0.5) { limb(c, sL, sy, sL - u * 0.2, sh + u * 1.6, sL + u * 0.16, sh + u * 3, aw, f.topDark); limb(c, sR, sy, sR + u * 0.2, sh + u * 1.6, sR - u * 0.16, sh + u * 3, aw, f.topDark); }
  else if (e < 0.7) { const o = u * (0.1 + 0.5 * Math.abs(Math.sin(bar * Math.PI))); limb(c, sL, sy, sL - u * 0.35, sh + u * 1.3, x - o, sh + u * 0.62, aw, f.topDark); limb(c, sR, sy, sR + u * 0.35, sh + u * 1.3, x + o, sh + u * 0.62, aw, f.topDark); hand(x - o, sh + u * 0.56); hand(x + o, sh + u * 0.56); }
  else {
    const wave = Math.sin(bar * Math.PI + f.phase * 0.8) * u * 0.55; const top = y - u * (1.75 + bounce * 0.35); const holds = m.item !== 'none' && f.item < (m.item === 'scarf' ? 0.42 : 0.5);
    if (holds && m.item === 'scarf') { limb(c, sL, sy, x - u * 1.7, y - u * 0.5, x - u * 1.5 + wave, top, aw, f.top); limb(c, sR, sy, x + u * 1.7, y - u * 0.5, x + u * 1.5 + wave, top, aw, f.top); for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#f4ead2' : (m.glow ?? '#c5352c'); c.fillRect(x - u * 1.6 + wave + i * u * 0.54, top - u * 0.34, u * 0.56, u * 0.62); } }
    else {
      limb(c, sR, sy, x + u * 1.62, y - u * 0.5, x + u * 1.02 + wave, top, aw, f.top); hand(x + u * 1.02 + wave, top);
      if (!holds) { limb(c, sL, sy, x - u * 1.62, y - u * 0.5, x - u * 1.02 + wave, top, aw, f.top); hand(x - u * 1.02 + wave, top); } else limb(c, sL, sy, sL - u * 0.2, sh + u * 1.6, sL + u * 0.16, sh + u * 3, aw, f.topDark);
      if (holds) { const px = x + u * 1.02 + wave; const py = top - u * 0.62; if (m.item === 'phone') { c.fillStyle = '#15181d'; c.fillRect(px - u * 0.36, py - u * 0.62, u * 0.72, u * 1.16); c.fillStyle = '#d8ecff'; c.fillRect(px - u * 0.28, py - u * 0.52, u * 0.56, u * 0.92); } else if (m.item === 'lighter') { c.fillStyle = 'rgba(255,196,92,0.24)'; c.beginPath(); c.arc(px, py - u * 0.2, u * 1.15, 0, TAU); c.fill(); oval(c, px, py - u * 0.2, u * 0.17, u * (0.4 + 0.08 * Math.sin(m.t * 17 + f.phase * 20)), '#ffe08a'); } }
    }
  }
}
export function drawCrowd(c: Ctx, fans: readonly Fan[], m: Mood, rows?: readonly [number, number], edge = 800): void { for (const f of fans) if (!rows || (f.row >= rows[0] && f.row <= rows[1])) drawFan(c, f, m, edge); }
