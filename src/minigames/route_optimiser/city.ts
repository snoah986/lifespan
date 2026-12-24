/**
 * The Run — the city: streets, alleys, blocks and buildings, and how to get from one place to another.
 *
 * Pure geometry. The world is a jittered grid of streets, some of them avenues, with alleys cut through the blocks (the
 * short cuts), one park you can drive across, and a railway on arches striding over the lot.
 */
export interface Pt { x: number; y: number }
export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface Building extends Rect { readonly z: number; readonly kind: BuildingKind; readonly tint: number; readonly face: 'n' | 's' | 'e' | 'w' }
export type BuildingKind = 'terrace' | 'shop' | 'flats' | 'tower' | 'shed' | 'grand' | 'wall' | 'arch' | 'hut';
export type Theme = 'terrace' | 'shops' | 'flats' | 'towers' | 'works' | 'park' | 'square' | 'market';
export type PropKind = 'lamp' | 'tree' | 'bin' | 'postbox' | 'phonebox' | 'hydrant' | 'column' | 'stall' | 'crates' | 'bench' | 'parked';

export interface Prop { readonly kind: PropKind; x: number; y: number; readonly r: number; readonly a: number; readonly tint: number; hitMs: number; vx: number; vy: number; gone: boolean }
export interface Block extends Rect { readonly id: number; readonly i: number; readonly j: number; readonly theme: Theme; readonly inner: boolean; readonly solids: Building[]; readonly props: Prop[]; readonly garden: Rect | null; readonly alley: { readonly horizontal: boolean; readonly at: number } | null }
export interface CityNode { readonly id: number; readonly x: number; readonly y: number; readonly mouth: boolean; readonly lights: boolean; readonly island: boolean; readonly edges: number[] }
export interface CityEdge { readonly id: number; readonly a: number; readonly b: number; readonly len: number; readonly half: number; readonly kind: 'street' | 'avenue' | 'alley'; readonly horizontal: boolean; closed: boolean }
export interface City {
  readonly key: 'london' | 'new_york' | 'berlin';
  readonly year: number;
  readonly xs: readonly number[]; readonly ys: readonly number[];
  readonly vHalf: readonly number[]; readonly hHalf: readonly number[];
  readonly nodes: CityNode[]; readonly edges: CityEdge[]; readonly blocks: Block[];
  readonly blockAt: Map<number, Block>;
  /** Blocks column the railway runs through, and the x it runs along. */
  readonly railX: number; readonly railCol: number;
  /** -1 drives on the left, 1 on the right. */
  readonly side: -1 | 1;
}

export const PAVEMENT = 30;
export const STREET_HALF = 84;
export const AVENUE_HALF = 112;
export const ALLEY_HALF = 38;
export const LINES = 8;
export const RAIL_HALF = 36;

export function hash01(n: number): number {
  let x = (Math.trunc(n) | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
const blockKey = (i: number, j: number): number => (i + 1) * 100 + (j + 1);

export function overlaps(a: Rect, b: Rect, pad = 0): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;
}

export function buildCity(key: City['key'], year: number, rng: () => number): City {
  const xs: number[] = []; const ys: number[] = [];
  const vHalf: number[] = []; const hHalf: number[] = [];
  const vAvenue = Math.floor(rng() * 3); const hAvenue = Math.floor(rng() * 3);
  let x = 0; let y = 0;
  for (let i = 0; i < LINES; i++) {
    xs.push(x); ys.push(y);
    // New York's blocks are long and regular; London's are whatever the last six centuries left.
    x += byCity(key, { london: false, new_york: true, berlin: false }) ? 860 : 660 + Math.floor(rng() * 6) * 44;
    y += byCity(key, { london: false, new_york: true, berlin: false }) ? 640 : 640 + Math.floor(rng() * 6) * 40;
    vHalf.push(i % 3 === vAvenue ? AVENUE_HALF : STREET_HALF);
    hHalf.push(i % 3 === hAvenue ? AVENUE_HALF : STREET_HALF);
  }
  const railCol = 2 + Math.floor(rng() * 3);
  const railX = Math.round((xs[railCol]! + xs[railCol + 1]!) / 2);

  const nodes: CityNode[] = []; const edges: CityEdge[] = [];
  const addNode = (nx: number, ny: number, mouth: boolean, lights = false, island = false): number => {
    nodes.push({ id: nodes.length, x: nx, y: ny, mouth, lights, island, edges: [] });
    return nodes.length - 1;
  };
  const addEdge = (a: number, b: number, half: number, kind: CityEdge['kind']): void => {
    const na = nodes[a]!; const nb = nodes[b]!;
    const e: CityEdge = { id: edges.length, a, b, len: Math.abs(na.x - nb.x) + Math.abs(na.y - nb.y), half, kind, horizontal: na.y === nb.y, closed: false };
    edges.push(e); na.edges.push(e.id); nb.edges.push(e.id);
  };
  for (let j = 0; j < LINES; j++) for (let i = 0; i < LINES; i++) {
    const wide = (vHalf[i]! > STREET_HALF ? 1 : 0) + (hHalf[j]! > STREET_HALF ? 1 : 0);
    const inner = i > 0 && j > 0 && i < LINES - 1 && j < LINES - 1;
    addNode(xs[i]!, ys[j]!, false, inner && wide > 0, byCity(key, { london: true, new_york: false, berlin: false }) && inner && wide === 0 && rng() < 0.45);
  }
  const at = (i: number, j: number): number => j * LINES + i;

  // Blocks: what is on each, and whether an alley cuts through it.
  const blocks: Block[] = []; const blockAt = new Map<number, Block>();
  const cuts = new Map<string, number>();
  const parkI = 1 + Math.floor(rng() * (LINES - 3)); const parkJ = 1 + Math.floor(rng() * (LINES - 3));
  const themes: readonly Theme[] = byCity(key, {
    london: ['terrace', 'terrace', 'shops', 'shops', 'works', 'market', year >= 1958 ? 'towers' : 'terrace', 'square', 'terrace'],
    new_york: ['shops', 'flats', 'flats', 'shops', 'works', year >= 1958 ? 'towers' : 'flats', 'market'],
    berlin: ['terrace', 'terrace', 'shops', 'shops', 'works', 'market', year >= 1958 ? 'towers' : 'terrace', 'square', 'flats'],
  });
  for (let j = -1; j < LINES; j++) for (let i = -1; i < LINES; i++) {
    const x0 = i < 0 ? xs[0]! - vHalf[0]! - 620 : xs[i]! + vHalf[i]!;
    const x1 = i >= LINES - 1 ? xs[LINES - 1]! + vHalf[LINES - 1]! + 620 : xs[i + 1]! - vHalf[i + 1]!;
    const y0 = j < 0 ? ys[0]! - hHalf[0]! - 620 : ys[j]! + hHalf[j]!;
    const y1 = j >= LINES - 1 ? ys[LINES - 1]! + hHalf[LINES - 1]! + 620 : ys[j + 1]! - hHalf[j + 1]!;
    const inner = i >= 0 && j >= 0 && i < LINES - 1 && j < LINES - 1;
    const isPark = i === parkI && j === parkJ && i !== railCol;
    const theme: Theme = isPark ? 'park' : themes[Math.floor(rng() * themes.length)]!;
    let alley: Block['alley'] = null;
    if (inner && i !== railCol && theme !== 'park' && theme !== 'square' && rng() < 0.62) {
      const horizontal = rng() < 0.5;
      alley = horizontal ? { horizontal, at: Math.round((ys[j]! + ys[j + 1]!) / 2) } : { horizontal, at: Math.round((xs[i]! + xs[i + 1]!) / 2) };
      if (horizontal) { cuts.set(`v${i},${j}`, alley.at); cuts.set(`v${i + 1},${j}`, alley.at); }
      else { cuts.set(`h${i},${j}`, alley.at); cuts.set(`h${i},${j + 1}`, alley.at); }
    }
    const rect: Rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const block: Block = { ...rect, id: blocks.length, i, j, theme, inner, alley, ...fillBlock(rect, theme, alley, i === railCol ? railX : null, key, year, rng) };
    blocks.push(block); blockAt.set(blockKey(i, j), block);
  }

  // Streets, split where an alley joins them; then the alleys themselves.
  const mouths = new Map<string, number>();
  for (let j = 0; j < LINES; j++) for (let i = 0; i < LINES; i++) {
    for (const horizontal of [true, false]) {
      if (horizontal ? i === LINES - 1 : j === LINES - 1) continue;
      const a = at(i, j); const b = horizontal ? at(i + 1, j) : at(i, j + 1);
      const half = horizontal ? hHalf[j]! : vHalf[i]!;
      const kind = half > STREET_HALF ? 'avenue' : 'street';
      const cut = cuts.get(`${horizontal ? 'h' : 'v'}${i},${j}`);
      if (cut === undefined) { addEdge(a, b, half, kind); continue; }
      const m = horizontal ? addNode(cut, ys[j]!, true) : addNode(xs[i]!, cut, true);
      mouths.set(`${horizontal ? 'h' : 'v'}${i},${j}`, m);
      addEdge(a, m, half, kind); addEdge(m, b, half, kind);
    }
  }
  for (const b of blocks) {
    if (!b.alley) continue;
    const p = mouths.get(b.alley.horizontal ? `v${b.i},${b.j}` : `h${b.i},${b.j}`)!;
    const q = mouths.get(b.alley.horizontal ? `v${b.i + 1},${b.j}` : `h${b.i},${b.j + 1}`)!;
    addEdge(p, q, ALLEY_HALF, 'alley');
  }
  // Parked cars line the streets, not the avenues, and leave the corners and the alley mouths alone.
  for (const e of edges) {
    if (e.kind === 'alley' || e.len < 240) continue;
    const a = nodes[e.a]!; const b = nodes[e.b]!;
    for (const s of [-1, 1]) for (let d = 270; d < e.len - 270; d += 86) {
      if (rng() > (year < 1960 ? 0.2 : year < 1985 ? 0.34 : 0.42)) continue;
      const px = e.horizontal ? Math.min(a.x, b.x) + d : a.x + s * (e.half - 10);
      const py = e.horizontal ? a.y + s * (e.half - 10) : Math.min(a.y, b.y) + d;
      const block = blockNear(blocks, px, py);
      block?.props.push({ kind: 'parked', x: px, y: py, r: 15, a: (e.horizontal ? 0 : Math.PI / 2) + (s * (byCity(key, { london: 1, new_york: -1, berlin: -1 })) * (e.horizontal ? 1 : -1) > 0 ? Math.PI : 0), tint: Math.floor(rng() * 1000), hitMs: -1, vx: 0, vy: 0, gone: false });
    }
  }
  return { key, year, xs, ys, vHalf, hHalf, nodes, edges, blocks, blockAt, railX, railCol, side: byCity(key, { london: -1, new_york: 1, berlin: 1 }) };
}

function blockNear(blocks: Block[], x: number, y: number): Block | null {
  let best: Block | null = null; let bd = Infinity;
  for (const b of blocks) {
    const dx = Math.max(b.x - x, 0, x - b.x - b.w); const dy = Math.max(b.y - y, 0, y - b.y - b.h);
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function fillBlock(b: Rect, theme: Theme, alley: Block['alley'], rail: number | null, key: City['key'], year: number, rng: () => number): { solids: Building[]; props: Prop[]; garden: Rect | null } {
  const solids: Building[] = []; const props: Prop[] = [];
  const r: Rect = { x: b.x + PAVEMENT, y: b.y + PAVEMENT, w: b.w - PAVEMENT * 2, h: b.h - PAVEMENT * 2 };
  const gap: Rect | null = alley ? (alley.horizontal ? { x: b.x, y: alley.at - ALLEY_HALF, w: b.w, h: ALLEY_HALF * 2 } : { x: alley.at - ALLEY_HALF, y: b.y, w: ALLEY_HALF * 2, h: b.h }) : null;
  const railRect: Rect | null = rail === null ? null : { x: rail - RAIL_HALF, y: b.y, w: RAIL_HALF * 2, h: b.h };
  const put = (q: Rect, z: number, kind: BuildingKind, face: Building['face']): void => {
    // Trim to the alley rather than blocking it: the end house simply has a side wall.
    let c = q;
    for (const g of [gap, railRect]) {
      if (!g || !overlaps(c, g)) continue;
      const cands: Rect[] = [
        { ...c, w: g.x - c.x }, { x: g.x + g.w, y: c.y, w: c.x + c.w - g.x - g.w, h: c.h },
        { ...c, h: g.y - c.y }, { x: c.x, y: g.y + g.h, w: c.w, h: c.y + c.h - g.y - g.h },
      ].filter((k) => k.w > 0 && k.h > 0).sort((m, n) => n.w * n.h - m.w * m.h);
      const first = cands[0]; const second = cands[1];
      if (first && second && second.w > 26 && second.h > 26 && !overlaps(first, second)) put(second, z, kind, face);
      if (!first) return;
      c = first;
    }
    if (c.w < 24 || c.h < 24) return;
    solids.push({ x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h), z, kind, face, tint: Math.floor(rng() * 1000) });
  };
  let garden: Rect | null = null;
  const ny = byCity(key, { london: false, new_york: true, berlin: false }); const berlin = byCity(key, { london: false, new_york: false, berlin: true });
  if (theme === 'park' || theme === 'square') {
    garden = r;
    const n = theme === 'park' ? 16 : 9;
    for (let k = 0; k < n; k++) {
      const px = r.x + 40 + rng() * (r.w - 80); const py = r.y + 40 + rng() * (r.h - 80);
      if (Math.abs(px - (b.x + b.w / 2)) < 70 || Math.abs(py - (b.y + b.h / 2)) < 70) continue;
      props.push(prop('tree', px, py, 9, rng));
    }
    if (theme === 'square') put({ x: b.x + b.w / 2 - 34, y: b.y + b.h / 2 - 34, w: 68, h: 68 }, 58, 'hut', 's');
  } else if (theme === 'works' || theme === 'towers') {
    const tower = theme === 'towers';
    const cols = r.w > 420 ? 2 : 1;
    for (let c = 0; c < cols; c++) for (let q = 0; q < 2; q++) {
      const w = r.w / cols - (tower ? 60 : 16); const h = r.h / 2 - (tower ? 80 : 20);
      put({ x: r.x + (r.w / cols) * c + (tower ? 30 : 0), y: r.y + (r.h / 2) * q + (tower ? 40 : q * 20), w, h }, tower ? 150 + Math.floor(rng() * 3) * 30 : 46 + Math.floor(rng() * 3) * 9, tower ? 'tower' : 'shed', q ? 's' : 'n');
    }
    if (tower) garden = r;
  } else {
    const deep = ny ? 120 : 92;
    const kind: BuildingKind = theme === 'terrace' ? 'terrace' : theme === 'flats' ? 'flats' : 'shop';
    const base = ny ? 84 : berlin ? 78 : theme === 'terrace' ? 44 : 58;
    const unit = theme === 'terrace' ? (ny ? 74 : 66) : berlin ? 128 : 96;
    const z = (): number => base + Math.floor(rng() * 4) * (ny ? 16 : theme === 'terrace' ? 3 : 7);
    const row = (from: number, to: number, make: (p: number, w: number) => void): void => {
      const n = Math.max(1, Math.round((to - from) / unit)); const w = (to - from) / n;
      for (let k = 0; k < n; k++) make(from + k * w, w);
    };
    row(r.x, r.x + r.w, (p, w) => put({ x: p, y: r.y, w, h: deep }, z(), kind, 'n'));
    row(r.x, r.x + r.w, (p, w) => put({ x: p, y: r.y + r.h - deep, w, h: deep }, z(), kind, 's'));
    row(r.y + deep, r.y + r.h - deep, (p, w) => put({ x: r.x, y: p, w: deep, h: w }, z(), kind, 'w'));
    row(r.y + deep, r.y + r.h - deep, (p, w) => put({ x: r.x + r.w - deep, y: p, w: deep, h: w }, z(), kind, 'e'));
    garden = { x: r.x + deep, y: r.y + deep, w: r.w - deep * 2, h: r.h - deep * 2 };
    if (gap && alley) {
      // Yard walls keep an alley an alley.
      const wall = (q: Rect): void => { if (q.w > 6 && q.h > 6) solids.push({ x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.w), h: Math.round(q.h), z: 18, kind: 'wall', face: 's', tint: 0 }); };
      for (const s of [-1, 1]) {
        if (alley.horizontal) wall({ x: garden.x, y: alley.at + s * (ALLEY_HALF + 4) - 4, w: garden.w, h: 8 });
        else wall({ x: alley.at + s * (ALLEY_HALF + 4) - 4, y: garden.y, w: 8, h: garden.h });
      }
      for (let k = 0; k < 3; k++) {
        const t = 0.25 + k * 0.25 + rng() * 0.08; const s = rng() < 0.5 ? -1 : 1;
        props.push(alley.horizontal ? prop('bin', b.x + b.w * t, alley.at + s * (ALLEY_HALF - 8), 7, rng) : prop('bin', alley.at + s * (ALLEY_HALF - 8), b.y + b.h * t, 7, rng));
      }
    }
  }
  if (railRect) {
    for (let p = b.y; p < b.y + b.h; p += 68) solids.push({ x: railRect.x, y: p, w: railRect.w, h: Math.min(68, b.y + b.h - p), z: 54, kind: 'arch', face: 'e', tint: Math.floor(rng() * 1000) });
  }
  // Street furniture, along the kerb.
  const inGap = (px: number, py: number): boolean => gap !== null && overlaps({ x: px - 14, y: py - 14, w: 28, h: 28 }, gap);
  const kerb = (px: number, py: number, k: number): void => {
    if (inGap(px, py)) return;
    const roll = rng();
    if (k % 2 === 0) { props.push(prop('lamp', px, py, 4, rng)); return; }
    if (theme === 'market' && roll < 0.75) { props.push(prop(roll < 0.6 ? 'stall' : 'crates', px, py, roll < 0.6 ? 14 : 9, rng)); return; }
    if (roll < 0.14) props.push(prop(ny ? 'hydrant' : berlin ? 'column' : 'postbox', px, py, berlin ? 9 : 6, rng));
    else if (roll < 0.24 && year < 2005) props.push(prop('phonebox', px, py, 9, rng));
    else if (roll < 0.36) props.push(prop('bench', px, py, 8, rng));
    else if (roll < 0.5) props.push(prop('bin', px, py, 7, rng));
    else if (roll < (berlin ? 0.95 : 0.72) && theme !== 'works') props.push(prop('tree', px, py, 6, rng));
    else if (theme === 'works') props.push(prop('crates', px, py, 9, rng));
  };
  let k = 0;
  for (let p = b.x + 46; p < b.x + b.w - 40; p += 96) { kerb(p, b.y + 9, k); kerb(p + 40, b.y + b.h - 9, k + 1); k++; }
  for (let p = b.y + 70; p < b.y + b.h - 60; p += 96) { kerb(b.x + 9, p, k); kerb(b.x + b.w - 9, p + 40, k + 1); k++; }
  return { solids, props, garden };
}

function prop(kind: PropKind, x: number, y: number, r: number, rng: () => number): Prop {
  return { kind, x: Math.round(x), y: Math.round(y), r, a: rng() * Math.PI * 2, tint: Math.floor(rng() * 1000), hitMs: -1, vx: 0, vy: 0, gone: false };
}

// ---------------------------------------------------------------------------------------------------------------------
// Looking things up

function lineIndex(lines: readonly number[], v: number): number {
  let i = -1;
  while (i + 1 < lines.length && v >= lines[i + 1]!) i++;
  return i;
}
/** The blocks around a point (the one it is in, or the four round a crossroads). */
export function blocksAround(city: City, x: number, y: number, pad: number, out: Block[] = []): Block[] {
  out.length = 0;
  const i0 = lineIndex(city.xs, x - pad); const i1 = lineIndex(city.xs, x + pad);
  const j0 = lineIndex(city.ys, y - pad); const j1 = lineIndex(city.ys, y + pad);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const b = city.blockAt.get(blockKey(i, j)); if (b) out.push(b); }
  return out;
}
export type Surface = 'road' | 'pavement' | 'grass' | 'alley';
export function surfaceAt(city: City, x: number, y: number): Surface {
  const b = city.blockAt.get(blockKey(lineIndex(city.xs, x), lineIndex(city.ys, y)));
  if (!b || x < b.x || y < b.y || x > b.x + b.w || y > b.y + b.h) return 'road';
  if (b.alley && Math.abs((b.alley.horizontal ? y : x) - b.alley.at) < ALLEY_HALF) return 'alley';
  if ((b.theme === 'park' || b.theme === 'square' || b.theme === 'towers') && x > b.x + PAVEMENT && y > b.y + PAVEMENT && x < b.x + b.w - PAVEMENT && y < b.y + b.h - PAVEMENT) return 'grass';
  return 'pavement';
}

function segmentHits(ax: number, ay: number, bx: number, by: number, r: Rect): boolean {
  let t0 = 0; let t1 = 1; const dx = bx - ax; const dy = by - ay;
  for (const [p, q] of [[-dx, ax - r.x], [dx, r.x + r.w - ax], [-dy, ay - r.y], [dy, r.y + r.h - ay]] as const) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
}
const scratch: Block[] = [];
/** Can one point see the other? Buildings block the view; garden walls do not. */
export function canSee(city: City, a: Pt, b: Pt): boolean {
  blocksAround(city, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / 2 + 1, scratch);
  for (const block of scratch) {
    if (!segmentHits(a.x, a.y, b.x, b.y, block)) continue;
    for (const s of block.solids) if (s.z > 24 && segmentHits(a.x, a.y, b.x, b.y, s)) return false;
  }
  return true;
}

export interface OnEdge { edge: CityEdge; /** Distance along from node a. */ s: number; off: number }
export function nearestEdge(city: City, x: number, y: number, out?: OnEdge): OnEdge {
  let best = city.edges[0]!; let bd = Infinity; let bs = 0; let bo = 0;
  for (const e of city.edges) {
    const a = city.nodes[e.a]!; const along = e.horizontal ? x - a.x : y - a.y; const off = e.horizontal ? y - a.y : x - a.x;
    if (Math.abs(off) > 900) continue;
    const over = along < 0 ? -along : along > e.len ? along - e.len : 0;
    const d = Math.max(0, Math.abs(off) - e.half) + over + (e.kind === 'alley' && over > 0 ? 40 : 0) + Math.abs(off) * 0.01;
    if (d < bd) { bd = d; best = e; bs = Math.min(e.len, Math.max(0, along)); bo = off; }
  }
  const r = out ?? { edge: best, s: 0, off: 0 };
  r.edge = best; r.s = bs; r.off = bo;
  return r;
}

export interface RouteTo { edge: number; s: number; dir: 1 | -1 }
export interface RouteOptions { readonly alleyCost?: number; /** Take the turning round into account. */ readonly turnCost?: number }
export interface Route { /** Edges in order, each with the direction it is driven in (1 = a to b). */ readonly legs: readonly { edge: number; dir: 1 | -1 }[]; readonly length: number }

/** Quickest way from where you are, facing as you are, to a place on a street, arriving on the right side of it. */
export function findRoute(city: City, from: { edge: number; s: number; dir: 1 | -1 }, to: RouteTo, options: RouteOptions = {}): Route | null {
  const alley = options.alleyCost ?? 1.15; const turnCost = options.turnCost ?? 90;
  const start = city.edges[from.edge]!;
  const id = (e: number, d: 1 | -1): number => e * 2 + (d > 0 ? 0 : 1);
  const n = city.edges.length * 2;
  const cost = new Float64Array(n).fill(Infinity); const prev = new Int32Array(n).fill(-1); const done = new Uint8Array(n);
  const startId = id(from.edge, from.dir);
  if (from.edge === to.edge && from.dir === to.dir && (to.s - from.s) * from.dir > 0) return { legs: [{ edge: from.edge, dir: from.dir }], length: Math.abs(to.s - from.s) };
  cost[startId] = from.dir > 0 ? start.len - from.s : from.s;
  let endId = -1; let endCost = Infinity; let via = -1;
  for (;;) {
    let u = -1; let best = endCost;
    for (let k = 0; k < n; k++) if (!done[k] && cost[k]! < best) { best = cost[k]!; u = k; }
    if (u < 0) break;
    done[u] = 1;
    const e = city.edges[u >> 1]!; const node = city.nodes[(u & 1) === 0 ? e.b : e.a]!;
    for (const next of node.edges) {
      const f = city.edges[next]!;
      if (f.closed) continue;
      const back = next === e.id;
      if (back && node.edges.length > 1) continue;
      const dir: 1 | -1 = f.a === node.id ? 1 : -1;
      const turn = f.horizontal !== e.horizontal ? turnCost : 0;
      const k = id(next, dir);
      if (next === to.edge && dir === to.dir) {
        const c = cost[u]! + turn + (dir > 0 ? to.s : f.len - to.s);
        if (c < endCost) { endCost = c; endId = k; via = u; }
      }
      const c = cost[u]! + turn + f.len * (f.kind === 'alley' ? alley : 1);
      if (c < cost[k]!) { cost[k] = c; prev[k] = u; }
    }
  }
  if (endId < 0) return null;
  const legs: { edge: number; dir: 1 | -1 }[] = [{ edge: endId >> 1, dir: (endId & 1) === 0 ? 1 : -1 }];
  for (let k = via; k >= 0; k = k === startId ? -1 : prev[k]!) legs.unshift({ edge: k >> 1, dir: (k & 1) === 0 ? 1 : -1 });
  return { legs, length: endCost };
}

/** Unit vector of travel along an edge, and the way to the kerb on the side you drive on. */
export function edgeDir(e: CityEdge, dir: 1 | -1, city: City): Pt {
  const s = Math.sign(e.horizontal ? city.nodes[e.b]!.x - city.nodes[e.a]!.x : city.nodes[e.b]!.y - city.nodes[e.a]!.y) * dir;
  return e.horizontal ? { x: s, y: 0 } : { x: 0, y: s };
}
export const kerbSide = (d: Pt, side: -1 | 1): Pt => (side < 0 ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x });
export const laneOff = (e: CityEdge): number => (e.kind === 'alley' ? 0 : e.kind === 'avenue' ? 50 : 32);
export function pointOn(city: City, e: CityEdge, s: number): Pt {
  const a = city.nodes[e.a]!; const b = city.nodes[e.b]!; const t = s / e.len;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export interface PathLine { readonly pts: Pt[]; readonly at: number[]; /** How sharply the way bends at each point, signed, in radians. */ readonly bend: number[]; readonly length: number; /** Which edge each stretch runs along. */ readonly edge: number[]; readonly dir: (1 | -1)[] }

/** The line a good driver would take: down the lane, round the corners, and into the kerb at the end. */
export function drawLine(city: City, legs: Route['legs'], start: Pt, end: { x: number; y: number; h: number } | null): PathLine {
  const pts: Pt[] = [{ x: start.x, y: start.y }]; const edge: number[] = []; const dirs: (1 | -1)[] = [];
  for (let k = 0; k + 1 < legs.length; k++) {
    const e = city.edges[legs[k]!.edge]!; const f = city.edges[legs[k + 1]!.edge]!;
    const node = city.nodes[legs[k]!.dir > 0 ? e.b : e.a]!;
    const d1 = edgeDir(e, legs[k]!.dir, city); const d2 = edgeDir(f, legs[k + 1]!.dir, city);
    const s1 = kerbSide(d1, city.side); const s2 = kerbSide(d2, city.side);
    const o1 = laneOff(e); const o2 = laneOff(f);
    if (e.horizontal === f.horizontal) {
      if (d1.x === d2.x && d1.y === d2.y) { if (o1 !== o2) pts.push({ x: node.x + s1.x * o1, y: node.y + s1.y * o1 }); else continue; }
      else { pts.push({ x: node.x + s1.x * o1, y: node.y + s1.y * o1 }, { x: node.x + s2.x * o2, y: node.y + s2.y * o2 }); edge.push(e.id); dirs.push(legs[k]!.dir); }
    } else pts.push({ x: node.x + s1.x * o1 + s2.x * o2, y: node.y + s1.y * o1 + s2.y * o2 });
    edge.push(e.id); dirs.push(legs[k]!.dir);
  }
  const last = legs[legs.length - 1]!;
  if (end) {
    const lead = { x: end.x - Math.cos(end.h) * 150, y: end.y - Math.sin(end.h) * 150 };
    const p = pts[pts.length - 1]!; const e = city.edges[last.edge]!;
    const d = edgeDir(e, last.dir, city); const s = kerbSide(d, city.side); const c = pointOn(city, e, 0); const o = laneOff(e);
    if ((lead.x - p.x) * d.x + (lead.y - p.y) * d.y > 130) {
      pts.push(e.horizontal ? { x: lead.x - d.x * 90, y: c.y + s.y * o } : { x: c.x + s.x * o, y: lead.y - d.y * 90 });
      edge.push(e.id); dirs.push(last.dir);
      pts.push(lead); edge.push(e.id); dirs.push(last.dir);
    }
    pts.push({ x: end.x, y: end.y }); edge.push(e.id); dirs.push(last.dir);
  }
  const at = [0]; const bend = [0];
  for (let k = 1; k < pts.length; k++) at.push(at[k - 1]! + Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y));
  for (let k = 1; k < pts.length; k++) {
    if (k === pts.length - 1) { bend.push(0); break; }
    const a = Math.atan2(pts[k]!.y - pts[k - 1]!.y, pts[k]!.x - pts[k - 1]!.x); const b = Math.atan2(pts[k + 1]!.y - pts[k]!.y, pts[k + 1]!.x - pts[k]!.x);
    bend.push(wrap(b - a));
  }
  return { pts, at, bend, length: at[at.length - 1]!, edge, dir: dirs };
}
export function wrap(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function along(line: PathLine, s: number): Pt & { h: number; k: number } {
  let k = 0;
  while (k + 2 < line.pts.length && s > line.at[k + 1]!) k++;
  const p = line.pts[k]!; const q = line.pts[k + 1] ?? p; const len = Math.max(1e-6, line.at[k + 1]! - line.at[k]!);
  const t = Math.min(1, Math.max(0, (s - line.at[k]!) / len));
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, h: Math.atan2(q.y - p.y, q.x - p.x), k };
}
/** Where on the line a point is nearest to, looking no further back than `from`. */
export function project(line: PathLine, x: number, y: number, from = 0): { s: number; d: number } {
  let bs = 0; let bd = Infinity;
  for (let k = 0; k + 1 < line.pts.length; k++) {
    if (line.at[k + 1]! < from) continue;
    const p = line.pts[k]!; const q = line.pts[k + 1]!; const dx = q.x - p.x; const dy = q.y - p.y; const l2 = dx * dx + dy * dy || 1;
    const t = Math.min(1, Math.max(0, ((x - p.x) * dx + (y - p.y) * dy) / l2));
    const d = Math.hypot(x - p.x - dx * t, y - p.y - dy * t);
    if (d < bd - 0.01) { bd = d; bs = line.at[k]! + t * Math.sqrt(l2); }
  }
  return { s: bs, d: bd };
}import { byCity } from '../../world/countries';

