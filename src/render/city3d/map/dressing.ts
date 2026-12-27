/** What the game adds to the real streets: a door and a name for every place in the district, and the petrol stations. */
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three';
import { box, melt, tube } from '../shapes';
import type { Look } from '../look';
import type { LiveDoor, LiveFuelStation, LiveMap } from './live';

const BOARDS: Partial<Record<LiveDoor['kind'], string>> = { pub: '#2d3f2f', cafe: '#6b3a34', shop: '#23483f', hospital: '#1d4f8c', police: '#1c2f55', station: '#8c2a2a', library: '#4a4036', school: '#33475e', garage: '#8a5a20', park: '#2f4f36', pitch: '#2f4f36', allotment: '#4f4a2c', youth_club: '#5a3a63', work: '#3b4046' };

function sign(text: string, back: string, ink: string, w: number, h: number, lit: boolean): { mesh: Mesh; free: () => void } {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round((512 * h) / w); const g = c.getContext('2d')!;
  g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = ink; g.globalAlpha = 0.5; g.lineWidth = 4; g.strokeRect(8, 8, c.width - 16, c.height - 16); g.globalAlpha = 1;
  let size = c.height * 0.56; const font = (): void => { g.font = `600 ${size}px Georgia, "Times New Roman", serif`; }; font(); while (g.measureText(text).width > c.width - 44 && size > 14) { size -= 2; font(); }
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4; const shape = new PlaneGeometry(w, h);
  const mat = lit ? new MeshBasicMaterial({ map: tex }) : new MeshLambertMaterial({ map: tex });
  return { mesh: new Mesh(shape, mat), free: () => { tex.dispose(); shape.dispose(); mat.dispose(); } };
}

/** Facing +z, with the wall behind it at z = 0. */
function doorway(d: LiveDoor, colour: string, trim: string): BufferGeometry {
  if (!d.wall) return melt([-1.3, 1.3].flatMap((x) => [box(0.3, 2.5, 0.3, x, 1.25, 0, '#7b6a58'), box(0.42, 0.12, 0.42, x, 2.55, 0, '#c9bfae')]).concat(box(2.9, 0.1, 0.1, 0, 2.95, 0, '#2c3033'), box(0.06, 0.4, 0.06, -1.3, 2.75, 0, '#2c3033'), box(0.06, 0.4, 0.06, 1.3, 2.75, 0, '#2c3033')));
  // Their own front door goes over the one the house was drawn with; the porch is already there.
  if (d.kind === 'home') return melt([box(1.05, 2.05, 0.06, 0, 1.02, 0.1, colour), box(0.62, 0.5, 0.03, 0, 1.6, 0.14, '#3a4a50'), box(0.24, 0.16, 0.03, 0, 1.18, 0.145, '#c9a54a'), box(0.05, 0.05, 0.08, 0.38, 1.0, 0.16, '#c9a54a'), box(1.5, 0.12, 0.7, 0, 0.1, 0.35, '#a39c8f')]);
  const wide = 1.5;
  return melt([
    box(wide + 0.34, 2.4, 0.12, 0, 1.2, 0.04, trim), box(wide, 2.1, 0.08, 0, 1.05, 0.1, colour), box(wide * 0.6, 0.62, 0.03, 0, 1.55, 0.15, '#33444c'), box(0.06, 0.06, 0.08, wide * 0.36, 1.0, 0.18, '#c9a54a'),
    box(wide + 0.5, 0.12, 0.7, 0, 0.1, 0.35, '#a39c8f'), box(wide + 1.9, 0.14, 0.5, 0, 3.28, 0.25, trim),
  ]);
}

/** Pumps under a roof, with the kiosk's price board out by the road. The way in runs along x. */
function forecourt(lit: boolean): BufferGeometry {
  const pump = (x: number): BufferGeometry[] => [box(0.62, 1.55, 0.5, x, 0.95, 0, '#e9ecec'), box(0.5, 0.34, 0.53, x, 1.4, 0, '#24303a'), box(0.64, 0.2, 0.52, x, 1.75, 0, '#b8332c'), box(0.09, 0.5, 0.62, x + 0.3, 0.9, 0, '#1f2225')];
  return melt([box(15, 0.05, 8.4, 0, 0.1, 0, '#77766f'), box(4.6, 0.16, 1.1, 0, 0.18, 0, '#c9c4b6'), ...pump(-1.3), ...pump(1.3), ...[-3.6, 3.6].map((x) => tube(0.16, 0.16, 4.5, x, 2.3, 0, '#d8dadb', 10)), box(10, 0.55, 6.4, 0, 4.8, 0, '#eef0ee'), box(10.06, 0.2, 6.46, 0, 4.72, 0, '#b8332c'), ...[-3, 0, 3].map((x) => box(1.4, 0.05, 0.6, x, 4.5, 0, lit ? '#fff1c4' : '#dfe3e2'))]);
}

export interface Dressing { group: Group; update: () => void; dispose: () => void }
export function liveDressing(live: LiveMap, look: Look, shut: Record<string, string>): Dressing {
  const group = new Group(); const paint = new MeshLambertMaterial({ vertexColors: true }); const free: (() => void)[] = [() => paint.dispose()]; const pumps = new Set<string>();
  const stand = (g: BufferGeometry, at: { x: number; z: number }, turn: number, y = 0.06): void => { const m = new Mesh(g, paint); m.position.set(at.x, y, at.z); m.rotation.y = turn; m.castShadow = m.receiveShadow = true; group.add(m); free.push(() => g.dispose()); };
  live.doors.forEach((d, i) => {
    // `turn` is the way it faces; shapes face +z.
    const turn = Math.PI / 2 - d.turn; const back = d.wall ? 0.78 : 0; const at = { x: d.x - Math.cos(d.turn) * back, z: d.z - Math.sin(d.turn) * back };
    stand(doorway(d, look.doors[i % look.doors.length]!, look.trims[0]!), at, turn);
    if (d.kind === 'home') return;
    const s = sign(shut[d.id] ? `${shut[d.id]!.charAt(0).toUpperCase()}${shut[d.id]!.slice(1)}` : d.name, BOARDS[d.kind] ?? '#3b4046', '#f1ead8', 3.2, 0.62, look.lamps); free.push(s.free);
    s.mesh.position.set(at.x + Math.cos(d.turn) * (d.wall ? 0.2 : 0.1), (d.wall ? 2.92 : 2.62) + 0.06, at.z + Math.sin(d.turn) * (d.wall ? 0.2 : 0.1)); s.mesh.rotation.y = turn; group.add(s.mesh);
  });
  const update = (): void => {
    for (const s of live.fuelStations() as LiveFuelStation[]) {
      if (pumps.has(s.id)) continue; pumps.add(s.id); stand(forecourt(look.lamps), s, -s.turn, 0);
      for (const [k, side] of [[1, 1], [-1, -1]] as const) { const b = sign(s.name, '#b8332c', '#fff6e6', 6, 0.5, true); free.push(b.free); b.mesh.position.set(s.x - Math.sin(s.turn) * 3.25 * k, 4.82, s.z + Math.cos(s.turn) * 3.25 * k); b.mesh.rotation.y = -s.turn + (side > 0 ? 0 : Math.PI); group.add(b.mesh); }
    }
  };
  update();
  return { group, update, dispose: () => free.forEach((f) => f()) };
}
