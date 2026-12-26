/** Turns a district plan into something to walk through. One mesh to a block, coloured by corner, no textures but the signs. */
import { CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type BufferGeometry, type Material } from 'three';
import type { DistrictPlan, Building, CityPlace, SceneBrief } from '../../contracts/city';
import { lookFor, sideOf, styleOf, type Look, type Style } from './look';
import { PROPS, type PropKind } from './props';
import { blend, box, lump, melt, slab, steady, tube, turned } from './shapes';

export interface Solid { x0: number; x1: number; z0: number; z1: number }
export interface Street { group: Group; solids: Solid[]; look: Look; edge: Solid; lampSpots: { x: number; z: number }[]; dispose: () => void }

const pick = <T,>(list: readonly T[], n: number): T => list[Math.abs(Math.floor(n)) % list.length]!;
/** The floor heights of each place's houses, so a London terrace is not a Berlin block. */
const TALL: Record<Style, number> = { british: 1, american: 1.32, german: 1.75 };

/** Which way a building looks: at the nearer of the two roads that run past it. */
function facing(b: Building, brief: SceneBrief): 1 | -1 {
  let best = Infinity;
  let side: 1 | -1 = 1;
  for (const r of brief.plan.roads) if (r.along === 'x') { const d = r.z - b.z; if (Math.abs(d) < best) { best = Math.abs(d); side = d > 0 ? 1 : -1; } }
  return side;
}

export function house(b: Building, side: 1 | -1, brief: SceneBrief, look: Look, place: CityPlace | undefined): BufferGeometry[] {
  const roll = steady(b.seed);
  const style = styleOf(brief.plan.city);
  const h = Math.max(4.6, b.h * (place && place.kind !== 'home' ? Math.min(1.25, TALL[style]) : TALL[style]));
  const terrace = pick(look.walls, b.seed >>> 4);
  const wall = place && ['hospital', 'school', 'police', 'work', 'youth_club'].includes(place.kind) ? blend(terrace, brief.year > 1965 && place.kind !== 'school' ? '#d5d2c8' : '#b9805f', 0.55) : terrace;
  const trim = pick(look.trims, b.seed >>> 7);
  const out: BufferGeometry[] = [box(b.w, h, b.d, 0, h / 2, 0, wall, 0.24)];
  const front = (b.d / 2) * side;
  const at = (z: number): number => front + z * side;
  const open = !place || !brief.shut[place.id];

  // Roof.
  const roof = pick(look.roofs, b.seed >>> 9);
  const flat = style === 'american' || (place && b.w > 15) || (brief.year > 1965 && roll() < 0.08);
  if (flat) out.push(box(b.w + 0.1, 0.5, b.d + 0.1, 0, h + 0.2, 0, trim), box(b.w - 0.5, 0.12, b.d - 0.5, 0, h + 0.44, 0, roof), box(b.w + 0.3, 0.24, 0.35, 0, h - 0.15, at(0.1), trim));
  else {
    const rise = style === 'german' ? 2.9 : 2.5;
    out.push(turned(slab([[-b.d / 2 - 0.35, h], [b.d / 2 + 0.35, h], [0, h + rise]], b.w, roof), Math.PI / 2));
    if (style === 'british') { const cx = b.w / 2 - 0.5; out.push(box(0.8, 2, 0.8, cx, h + rise - 0.2, 0, blend(wall, '#5c4238', 0.3)), tube(0.12, 0.14, 0.5, cx - 0.18, h + rise + 1, 0, '#b8653f'), tube(0.12, 0.14, 0.5, cx + 0.18, h + rise + 1, 0, '#b8653f')); }
  }
  const lit = (): string => (look.lamps && roll() < 0.55 ? look.lit : look.glass);
  const window = (x: number, y: number, w: number, tall: number, z = 0): void => {
    out.push(box(w + 0.22, tall + 0.22, 0.12, x, y, at(z + 0.02), trim), pane(w, tall, 0.12, x, y, at(z + 0.05), lit(), look), box(w, 0.05, 0.14, x, y, at(z + 0.06), trim), box(w + 0.4, 0.1, 0.26, x, y - tall / 2 - 0.12, at(z + 0.1), trim));
  };
  const cols = Math.max(1, Math.round(b.w / 2.9));
  const gap = b.w / cols;
  const colX = (i: number): number => -b.w / 2 + gap * (i + 0.5);
  const shopfront = place && ['shop', 'cafe', 'pub', 'garage', 'library', 'station', 'police', 'youth_club', 'work', 'school', 'hospital'].includes(place.kind);
  const groundH = shopfront ? 3.5 : 3;
  const floors = Math.max(1, Math.floor((h - groundH) / 2.8) + 1);
  for (let f = 1; f < floors; f++) for (let i = 0; i < cols; i++) window(colX(i), groundH + (f - 1) * 2.8 + 1.35, Math.min(1.25, gap * 0.44), 1.5);
  // The back, seen across gardens.
  for (let f = 0; f < floors; f++) for (let i = 0; i < cols; i++) { const y = f ? groundH + (f - 1) * 2.8 + 1.35 : 1.5; out.push(box(1, 1.2, 0.1, colX(i), y, -front - 0.02 * side, look.glass)); }
  // Ends of a terrace: a small window, so it is not a cliff.
  for (const e of [-1, 1]) out.push(box(0.1, 1.1, 0.8, (b.w / 2 + 0.01) * e, h * 0.62, 0, look.glass));

  if (shopfront && place) {
    const paintJob = pick(look.signs, b.seed >>> 11);
    if (place.kind === 'garage') { for (let i = 0; i < 2; i++) out.push(box(b.w * 0.36, 3, 0.14, (i - 0.5) * b.w * 0.44, 1.55, at(0.05), open ? '#8d9aa0' : '#77706a')); }
    else {
      out.push(box(b.w - 0.3, 3, 0.16, 0, 1.55, at(0.04), paintJob));
      const panes = Math.max(2, Math.round(b.w / 2.6));
      const pw = (b.w - 0.9) / panes;
      for (let i = 0; i < panes; i++) { const door = i === Math.floor(panes / 2); out.push(pane(pw - 0.24, door ? 2.5 : 1.85, 0.2, -b.w / 2 + 0.45 + pw * (i + 0.5), door ? 1.32 : 1.72, at(0.07), !open ? '#8b7d69' : door ? '#2a2d31' : look.lamps ? look.lit : '#7f9aa3', look)); }
      if (open && (place.kind === 'cafe' || place.kind === 'shop')) { const aw = slab([[0, 0], [1.25, -0.5], [1.25, -0.62], [0, -0.12]], b.w - 0.4, place.kind === 'cafe' ? '#c9503f' : '#4d7f6a'); out.push(turned(aw, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0, at(0.1)).translate(0, 3.15, 0)); }
      if (open && place.kind === 'cafe') for (const x of [-b.w / 3, b.w / 3]) out.push(tube(0.36, 0.36, 0.05, x, 0.74, at(1.1), '#efe6d2', 12), tube(0.04, 0.04, 0.72, x, 0.37, at(1.1), '#33363a'), tube(0.17, 0.17, 0.44, x + 0.6, 0.22, at(1.1), '#94673f'), tube(0.17, 0.17, 0.44, x - 0.6, 0.22, at(1.1), '#94673f'));
    }
    if (place.kind === 'pub' && open) for (let i = 0; i < 3; i++) out.push(lump(0.3, -b.w / 3 + (i * b.w) / 3, 3.95, at(0.4), pick(['#d8708a', '#e8b84a', '#c9503f'], i)), lump(0.28, -b.w / 3 + (i * b.w) / 3 + 0.3, 3.85, at(0.36), '#6fa552'));
    if (place.kind === 'hospital') out.push(box(0.5, 1.6, 0.1, b.w / 2 - 1.6, h - 1.4, at(0.08), '#c0322c'), box(1.6, 0.5, 0.1, b.w / 2 - 1.6, h - 1.4, at(0.09), '#c0322c'));
  } else {
    // A front door with a step, and a bay on the older London ones.
    const left = roll() < 0.5;
    const dx = (left ? -1 : 1) * (b.w / 2 - 1.1);
    const colour = place?.kind === 'home' ? '#d9a52b' : pick(look.doors, b.seed >>> 13);
    out.push(box(1.3, 2.5, 0.14, dx, 1.35, at(0.02), trim), box(0.98, 2.1, 0.16, dx, 1.2, at(0.05), colour), pane(0.98, 0.26, 0.16, dx, 2.42, at(0.05), lit(), look), box(1.4, style === 'american' ? 0.7 : 0.16, 0.7, dx, style === 'american' ? 0.35 : 0.08, at(0.32), blend(trim, '#8a8174', 0.4)));
    const wx = -dx * 0.55;
    if (style === 'british' && b.h > 7 && b.w > 6) out.push(box(2.3, 2.5, 0.8, wx, 1.45, at(0.35), trim, 0.1), pane(1.9, 1.5, 0.1, wx, 1.7, at(0.76), lit(), look), box(0.1, 1.5, 0.5, wx - 1.14, 1.7, at(0.36), look.glass), box(0.1, 1.5, 0.5, wx + 1.14, 1.7, at(0.36), look.glass), box(2.5, 0.16, 1, wx, 2.78, at(0.35), roof));
    else window(wx, 1.65, Math.min(1.7, b.w * 0.28), 1.55);
    if (style === 'american' && roll() < 0.4) for (let f = 1; f < floors; f++) out.push(box(2.3, 0.07, 0.9, wx, groundH + (f - 1) * 2.8 + 0.35, at(0.5), '#33373b'), box(2.3, 0.05, 0.05, wx, groundH + (f - 1) * 2.8 + 1.15, at(0.92), '#33373b'), turned(box(0.06, 3, 0.06, 0, 0, 0, '#33373b'), 0, wx + 0.8, at(0.7)).translate(0, groundH + (f - 1) * 2.8 + 1.5, 0));
  }
  return out.map((g) => g.translate(b.x, 0.14, b.z));
}

/** Windows with somebody in are bright by themselves, whatever the light outside. */
const GLOW = new WeakSet<BufferGeometry>();
function pane(w: number, h: number, d: number, x: number, y: number, z: number, colour: string, look: Look): BufferGeometry {
  const g = box(w, h, d, x, y, z, colour);
  if (look.lamps && colour === look.lit) GLOW.add(g);
  return g;
}

/** A name over a door. */
function sign(text: string, w: number, colour: string, ink: string, night: boolean): Mesh {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 80;
  const g = c.getContext('2d')!;
  g.fillStyle = colour; g.fillRect(0, 0, 512, 80);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 50;
  do g.font = `600 ${size}px Georgia, serif`; while (g.measureText(text).width > 480 && --size > 18);
  g.fillText(text, 256, 42);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  const m = new Mesh(new PlaneGeometry(w, w * 80 / 512), night ? new MeshBasicMaterial({ map: t }) : new MeshLambertMaterial({ map: t }));
  return m;
}

export function buildStreet(brief: SceneBrief): Street {
  const look = lookFor(brief);
  const { plan } = brief;
  const group = new Group();
  const solids: Solid[] = [];
  const material = new MeshLambertMaterial({ vertexColors: true });
  const add = (g: BufferGeometry, shadow = true, m: Material = material): Mesh => { const mesh = new Mesh(g, m); mesh.castShadow = shadow; mesh.receiveShadow = true; group.add(mesh); return mesh; };
  const roll = steady(plan.buildings[0]!.seed);
  const xs = plan.roads.filter((r) => r.along === 'z').map((r) => r.x).sort((a, b) => a - b);
  const zs = plan.roads.filter((r) => r.along === 'x').map((r) => r.z).sort((a, b) => a - b);
  const [x0, x1, z0, z1] = [xs[0]!, xs.at(-1)!, zs[0]!, zs.at(-1)!];
  const rw = plan.roadWidth;
  const placeAt = new Map(plan.places.map((p) => [p.id, p]));

  // Ground: road everywhere, then a raised block of pavement for each block, with gardens in the middle.
  const flat: BufferGeometry[] = [box(x1 - x0 + 420, 0.1, z1 - z0 + 420, (x0 + x1) / 2, -0.05, (z0 + z1) / 2, look.road)];
  for (let i = 0; i < xs.length; i++) for (let k = z0; k < z1; k += 6) if (!zs.some((z) => Math.abs(z - k - 1) < rw)) flat.push(box(0.14, 0.02, 2.4, xs[i]!, 0.012, k + 1, look.line));
  for (let i = 0; i < zs.length; i++) for (let k = x0; k < x1; k += 6) if (!xs.some((x) => Math.abs(x - k - 1) < rw)) flat.push(box(2.4, 0.02, 0.14, k + 1, 0.012, zs[i]!, look.line));
  // Crossings at the middle junctions.
  for (const x of xs.slice(1, -1)) for (const z of zs.slice(1, -1)) if ((Math.round(x + z) & 1) === 0) for (let s = -3; s <= 3; s++) flat.push(box(0.5, 0.02, 2.2, x + s * 1.05, 0.014, z + rw / 2 + 1.8, look.line));
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const [a, b, c, d] = [xs[i]! + rw / 2, xs[i + 1]! - rw / 2, zs[j]! + rw / 2, zs[j + 1]! - rw / 2];
    flat.push(box(b - a, 0.13, d - c, (a + b) / 2, 0.065, (c + d) / 2, look.kerb), box(b - a - 0.3, 0.14, d - c - 0.3, (a + b) / 2, 0.071, (c + d) / 2, look.pavement));
    flat.push(box(b - a - 6.4, 0.02, d - c - 6.4, (a + b) / 2, 0.146, (c + d) / 2, look.grass));
  }
  // The rest of the city, round the edge: plain blocks that the haze takes.
  const far: BufferGeometry[] = [];
  const wall = (x: number, z: number, w: number, d: number): void => { const h = 8 + roll() * 12; far.push(box(w, h, d, x, h / 2, z, blend(pick(look.walls, roll() * 9), look.horizon, 0.3), 0.15), box(w + 0.4, 0.8, d + 0.4, x, h, z, pick(look.roofs, roll() * 9))); };
  for (let x = x0 - 30; x < x1 + 40; x += 15) { wall(x, z0 - 20 - roll() * 5, 14.6, 16); wall(x, z1 + 20 + roll() * 5, 14.6, 16); }
  for (let z = z0 - 8; z < z1 + 12; z += 15) { wall(x0 - 20 - roll() * 5, z, 16, 14.6); wall(x1 + 20 + roll() * 5, z, 16, 14.6); }
  for (let i = 0; i < 46; i++) { const a = roll() * Math.PI * 2; const r = 215 + roll() * 60; const h = 18 + roll() * 34; far.push(box(16, h, 16, (x0 + x1) / 2 + Math.cos(a) * r, h / 2, (z0 + z1) / 2 + Math.sin(a) * r, blend('#8d949c', look.horizon, 0.45))); }
  add(melt(flat), false);
  add(melt(far), false);

  // Buildings, a block at a time so what is behind you is not drawn.
  const blocks = new Map<string, BufferGeometry[]>();
  for (const b of plan.buildings) {
    const place = b.placeId ? placeAt.get(b.placeId) : undefined;
    const side = facing(b, brief);
    const key = `${xs.findIndex((x) => x > b.x)}:${zs.findIndex((z) => z > b.z)}`;
    blocks.set(key, [...(blocks.get(key) ?? []), ...house(b, side, brief, look, place)]);
    solids.push({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 });
    if (place && place.kind !== 'home' && place.kind !== 'work') {
      const gone = brief.shut[place.id];
      const s = sign(gone ? 'CLOSED' : place.name.replace(/^The /, ''), Math.min(b.w - 0.6, 7.5), gone ? '#8b7d69' : pick(look.signs, b.seed >>> 11), '#f6ecd6', look.lamps);
      s.position.set(b.x, 3.55, b.z + (b.d / 2 + 0.16) * side);
      if (side < 0) s.rotation.y = Math.PI;
      group.add(s);
    }
  }
  const shine = new MeshBasicMaterial({ vertexColors: true });
  for (const g of blocks.values()) {
    const lit = g.filter((x) => GLOW.has(x));
    add(melt(g.filter((x) => !GLOW.has(x))));
    if (lit.length) add(melt(lit), false, shine);
  }

  // Greens.
  const green: BufferGeometry[] = [];
  for (const g of plan.greens) {
    green.push(box(g.w, 0.03, g.d, g.x, 0.155, g.z, look.grass));
    if (g.kind === 'park') { green.push(box(2.2, 0.03, g.d, g.x, 0.165, g.z, '#d8c9a6'), box(g.w, 0.03, 2.2, g.x, 0.165, g.z, '#d8c9a6'), tube(2.4, 2.6, 0.5, g.x, 0.35, g.z, '#c9c0ae', 18), tube(2.1, 2.1, 0.06, g.x, 0.6, g.z, look.snow ? '#e4f0f4' : '#7fb2c4', 18)); solids.push({ x0: g.x - 2.2, x1: g.x + 2.2, z0: g.z - 2.2, z1: g.z + 2.2 }); }
    if (g.kind === 'pitch') {
      const [w, d] = [g.w - 6, g.d - 6];
      for (const [x, z, a, b] of [[0, d / 2, w, 0.12], [0, -d / 2, w, 0.12], [w / 2, 0, 0.12, d], [-w / 2, 0, 0.12, d], [0, 0, 0.12, d]] as const) green.push(box(a, 0.02, b, g.x + x, 0.176, g.z + z, '#f4f1e6'));
      for (const s of [-1, 1]) green.push(box(0.12, 2.2, 0.12, g.x + (s * w) / 2, 1.2, g.z - 2.6, '#f4f1e6'), box(0.12, 2.2, 0.12, g.x + (s * w) / 2, 1.2, g.z + 2.6, '#f4f1e6'), box(0.12, 0.12, 5.3, g.x + (s * w) / 2, 2.3, g.z, '#f4f1e6'));
    }
    if (g.kind === 'allotment') for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const px = g.x - g.w / 2 + (g.w / 4) * (i + 0.5);
      const pz = g.z - g.d / 2 + (g.d / 3) * (j + 0.5);
      green.push(box(g.w / 4 - 2, 0.12, g.d / 3 - 2.4, px, 0.2, pz, look.snow ? '#dfe6e8' : '#7a5b42'));
      if (!look.snow) for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) green.push(lump(0.2 + roll() * 0.12, px - g.w / 8 + 1.8 + r * ((g.w / 4 - 3.4) / 3), 0.4, pz - g.d / 6 + 1.9 + q * ((g.d / 3 - 3.8) / 3), pick(['#6fa552', '#8fc15d', '#4f8a45', '#c9503f'], roll() * 4)));
      if ((i + j) % 3 === 0) green.push(box(1.7, 1.9, 1.5, px + g.w / 8 - 1.4, 1.1, pz - g.d / 6 + 0.9, '#5f7f86'), box(2, 0.12, 1.9, px + g.w / 8 - 1.4, 2.1, pz - g.d / 6 + 0.9, '#4a4f55'));
    }
  }
  if (green.length) add(melt(green));

  const many = (g: BufferGeometry, spots: { x: number; z: number; turn?: number; scale?: number }[], colours?: string[]): void => {
    if (!spots.length) { g.dispose(); return; }
    const mesh = new InstancedMesh(g, material, spots.length);
    const m = new Matrix4();
    const q = new Quaternion();
    const c = new Color();
    spots.forEach((s, i) => { const k = s.scale ?? 1; mesh.setMatrixAt(i, m.compose(new Vector3(s.x, 0.14, s.z), q.setFromAxisAngle(new Vector3(0, 1, 0), s.turn ?? 0), new Vector3(k, k, k))); if (colours) mesh.setColorAt(i, c.set(pick(colours, i))); });
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  // Trees: three shapes, in this season's colours.
  const bare = brief.season === 'winter' && !look.snow;
  for (let k = 0; k < 3; k++) {
    const leaf = pick(look.leaves, k);
    const t: BufferGeometry[] = [tube(0.13, 0.22, 2.6, 0, 1.3, 0, look.trunk, 7)];
    if (bare) for (let i = 0; i < 6; i++) t.push(tube(0.03, 0.09, 1.9, 0, 0.9, 0, look.trunk, 5).rotateZ(0.55).rotateY(i * 1.05 + k).translate(0, 2.2 + (i % 2) * 0.4, 0));
    else t.push(lump(1.5, 0, 3.7, 0, leaf, 0.95), lump(1.05, 0.95, 3.3, 0.3, blend(leaf, '#ffffff', 0.09), 0.9), lump(1.0, -0.8, 3.4, -0.5, blend(leaf, '#203020', 0.1), 0.9), lump(0.85, 0.1, 4.7, 0.2, blend(leaf, '#ffffff', 0.14), 0.9));
    many(melt(t), plan.trees.filter((_, i) => i % 3 === k).map((s, i) => ({ ...s, turn: i * 1.7, scale: 0.85 + ((i * 37) % 10) / 24 })));
  }
  for (const t of plan.trees) solids.push({ x0: t.x - 0.25, x1: t.x + 0.25, z0: t.z - 0.25, z1: t.z + 0.25 });

  // Street furniture, always by the kerb.
  const style = styleOf(plan.city);
  const ask = { year: brief.year, style, lit: look.lamps };
  const spots: Record<PropKind, { x: number; z: number; turn: number }[]> = { lamp: [], postbox: [], bench: [], bin: [], phone: [], busstop: [], hydrant: [], planter: [], newsstand: [], stall: [], bikerack: [], charger: [], camera: [], skip: [] };
  zs.forEach((z, j) => {
    const side = j === zs.length - 1 ? -1 : 1;
    let n = 0;
    for (let x = x0 + 12; x < x1 - 8; x += 11, n++) {
      if (xs.some((r) => Math.abs(r - x) < rw / 2 + 3)) continue;
      const kz = z + side * (rw / 2 + 0.55);
      const turn = side > 0 ? Math.PI : 0;
      if (n % 2 === 0) spots.lamp.push({ x, z: kz, turn });
      else if (n % 6 === 3 && brief.year >= 2014) spots.charger.push({ x, z: kz, turn });
      else if (n === 1 && brief.wear > 0.45) spots.skip.push({ x, z: kz + side * 0.2, turn });
      else { const kind = pick(['bin', 'bench', 'hydrant', 'postbox', 'planter', 'phone'] as const, n / 2 + j * 2); if (kind !== 'planter' || brief.wear < 0.6) spots[kind].push({ x, z: kz, turn }); }
    }
  });
  const stop = plan.places.find((p) => p.kind === 'station')!;
  spots.busstop.push({ x: stop.door.x + 5, z: stop.door.z, turn: zs.some((z) => z > stop.door.z && z - stop.door.z < 8) ? 0 : Math.PI });
  // One each by the doors they belong to, on the kerb side of the pavement so the door stays clear.
  const beside = (door: { x: number; z: number }, along: number): { x: number; z: number; turn: number } => {
    const road = zs.reduce((a, z) => (Math.abs(z - door.z) < Math.abs(a - door.z) ? z : a));
    const side = door.z > road ? 1 : -1;
    return { x: door.x + along, z: road + side * (rw / 2 + 0.75), turn: side > 0 ? Math.PI : 0 };
  };
  const doorOf = (kind: 'station' | 'shop' | 'library') => plan.places.find((p) => p.kind === kind);
  if (brief.year < 2018) spots.newsstand.push(beside(stop.door, -5));
  const shop = doorOf('shop'); if (shop && brief.hour >= 7 && brief.hour < 18) spots.stall.push(beside(shop.door, 5));
  const library = doorOf('library'); if (library) spots.bikerack.push(beside(library.door, 4));
  if (brief.year >= 1994) for (const p of plan.places.filter((p) => p.kind === 'station' || p.kind === 'shop' || p.kind === 'police')) spots.camera.push(beside(p.door, -3));
  const HALF: Partial<Record<PropKind, [number, number]>> = { newsstand: [0.8, 0.6], stall: [1.1, 0.5], bikerack: [0.7, 0.35], skip: [0.9, 0.5], camera: [0.12, 0.12] };
  for (const k of Object.keys(spots) as PropKind[]) { const [w, d] = HALF[k] ?? [0.35, 0.35]; spots[k] = spots[k].filter((s) => clearOfDoors({ x0: s.x - w, x1: s.x + w, z0: s.z - d, z1: s.z + d }, plan)); }
  for (const k of Object.keys(spots) as PropKind[]) { many(PROPS[k](ask), spots[k]); if (k !== 'lamp') for (const s of spots[k]) { const [w, d] = HALF[k] ?? [0.35, 0.35]; solids.push({ x0: s.x - w, x1: s.x + w, z0: s.z - d, z1: s.z + d }); } }

  // Litter and boarded corners where nobody has bothered; none where they have.
  const litter: BufferGeometry[] = [];
  for (let i = 0; i < Math.round(brief.wear * 90); i++) { const alongX = roll() < 0.5; const s = roll() < 0.5 ? 1 : -1; const line = pick(alongX ? zs : xs, roll() * 5); const p = (alongX ? x0 : z0) + roll() * (alongX ? x1 - x0 : z1 - z0); const o = line + s * (rw / 2 - 0.3 - roll() * 0.4); litter.push(turned(box(0.3, 0.03, 0.22, 0, 0.03, 0, pick(['#e4dfd0', '#c9503f', '#d8c38a', '#8fa7b0'], roll() * 4)), roll() * 6, alongX ? p : o, alongX ? o : p)); }
  if (litter.length) add(melt(litter), false);

  // Cars left at the kerb belong to the traffic, so scene.ts parks them; it needs the lines.
  return {
    group, solids, look, edge: { x0: x0 - rw / 2 - 6, x1: x1 + rw / 2 + 6, z0: z0 - rw / 2 - 6, z1: z1 + rw / 2 + 6 }, lampSpots: spots.lamp,
    dispose: () => group.traverse((o) => { if (o instanceof Mesh) { (o.geometry as BufferGeometry).dispose(); for (const m of [o.material].flat() as Material[]) { (m as MeshLambertMaterial).map?.dispose(); m.dispose(); } } }),
  };
}
/** Is there still room to walk up to every door with this standing here? */
export const clearOfDoors = (b: { x0: number; x1: number; z0: number; z1: number }, plan: DistrictPlan): boolean =>
  plan.places.every((p) => p.door.x + 0.9 < b.x0 || p.door.x - 0.9 > b.x1 || p.door.z + 0.7 < b.z0 || p.door.z - 0.7 > b.z1);
export { sideOf };
