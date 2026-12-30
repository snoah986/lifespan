/** Names over shop doors. All made up. One picture holds every board, so a whole street of them is one draw. */
import { BufferAttribute, BufferGeometry, CanvasTexture, MeshLambertMaterial, SRGBColorSpace, type Material } from 'three';

export const BOARDS = ['#23483f', '#7a2a26', '#1f3658', '#2b2d30', '#8a5a20', '#4a2c52', '#1c5a63', '#e6dfcd'] as const;
const OLD = ['Harker & Son, Butchers', 'Pellings Ironmongers', 'The Copper Kettle', 'Dunnock’s Bakery', 'Marlow Wools', 'J. Tibbet, Chemist', 'Fairlie Gowns', 'Orchard Greengrocers', 'Bexley & Hart, Tailors', 'The Corner Dairy', 'Wicks Tobacconist', 'Swanfield Drapers', 'Ellery Shoe Repairs', 'Gant’s Fish Bar', 'Coronet Radio & Gramophone', 'Priddy’s Sweets', 'Mott & Daughter, Florists', 'The Tea Rooms', 'Halden Cycles', 'Lomax Furnishing', 'Sable Dry Cleaners', 'Purley’s Newsagent', 'Whitlock Books', 'Ash & Penny, Grocers'];
const NEW = ['Tulsi Sweet Mart', 'Noor Jewellers', 'Ravi’s Fabrics', 'Kettle & Crumb', 'Fonefix Repairs', 'Amber Tandoori', 'Blue Lagoon Fish Bar', 'Shanti Sarees', 'Corner Express', 'Golden Comb Barbers', 'Nail Parade', 'Meridian Pharmacy', 'Saffron Grill', 'Pound Cabin', 'Lotus Cash & Carry', 'Clearview Opticians', 'Bean Street Coffee', 'Zaika Dosa House', 'Quickpress Dry Cleaners', 'Hartwell Estate Agents', 'Crown Bakes', 'Vape Harbour', 'Palmyra Food Hall', 'Star Travel & Money', 'Little Karachi Kebabs', 'Oakfield Dental', 'The Mobile Den', 'Annapurna Vegetarian', 'Bright’s Hardware', 'Rosewater Beauty', 'Lucky Seven Chicken', 'Daisy Chain Florist'];
/** In between, some of each. */
export const namesIn = (year: number): readonly string[] => (year < 1965 ? OLD : year < 1995 ? [...OLD.slice(0, 16), ...NEW.filter((n) => /Sweet|Jewel|Fabric|Tandoori|Fish|Saree|Cash|Optic|Bakes|Travel|Hardware|Barber|Pharmacy|Estate|Cleaners|Vegetarian/.test(n))] : NEW);
const ROWS = 32;

export interface Board { x: number; y: number; z: number; /** Along the wall, left to right as you face it. */ ux: number; uz: number; wide: number; high: number; name: number }
export function boardMesh(list: readonly Board[], names: number): BufferGeometry {
  const at = new Float32Array(list.length * 18); const uv = new Float32Array(list.length * 12); const turn = new Float32Array(list.length * 18);
  list.forEach((b, i) => {
    const v0 = 1 - ((b.name % names) + 1) / ROWS; const v1 = v0 + 1 / ROWS; const [x1, z1] = [b.x + b.ux * b.wide, b.z + b.uz * b.wide];
    at.set([b.x, b.y, b.z, x1, b.y, z1, x1, b.y + b.high, z1, b.x, b.y, b.z, x1, b.y + b.high, z1, b.x, b.y + b.high, b.z], i * 18); uv.set([0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1], i * 12);
    for (let k = 0; k < 6; k++) turn.set([-b.uz, 0, b.ux], i * 18 + k * 3);
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('normal', new BufferAttribute(turn, 3)); g.computeBoundingSphere(); return g;
}
/** The board behind name `i` is always this colour, so the rest of the shopfront can match it. */
export const boardColour = (i: number): string => BOARDS[(i * 5) % BOARDS.length]!;

/** A road name as it goes on a street plate: the route number in brackets is left off. */
export const plateName = (road: string): string => road.replace(/\s*\([^)]*\)\s*$/, '').trim();

/** One row of the street-plate atlas is this tall, so a plate reads without being squeezed. */
const PLATE_ROW = 96;
export interface Plate { x: number; y: number; z: number; /** Along the wall, left to right as you face it. */ ux: number; uz: number; wide: number; high: number; name: number }
/** The street plates of one square, mapped into the per-square plate atlas. */
export function plateMesh(list: readonly Plate[], names: number): BufferGeometry {
  const at = new Float32Array(list.length * 18); const uv = new Float32Array(list.length * 12); const turn = new Float32Array(list.length * 18);
  list.forEach((b, i) => {
    const v0 = 1 - ((b.name % names) + 1) / names; const v1 = v0 + 1 / names; const [x1, z1] = [b.x + b.ux * b.wide, b.z + b.uz * b.wide];
    at.set([b.x, b.y, b.z, x1, b.y, z1, x1, b.y + b.high, z1, b.x, b.y, b.z, x1, b.y + b.high, z1, b.x, b.y + b.high, b.z], i * 18); uv.set([0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1], i * 12);
    for (let k = 0; k < 6; k++) turn.set([-b.uz, 0, b.ux], i * 18 + k * 3);
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('normal', new BufferAttribute(turn, 3)); g.computeBoundingSphere(); return g;
}
/** White enamel plates with black lettering, one row for each road name on a square. */
export function platePaint(names: readonly string[]): { material: Material; dispose: () => void } | undefined {
  if (typeof document === 'undefined' || !names.length) return undefined;
  const c = document.createElement('canvas'); c.width = 512; c.height = PLATE_ROW * names.length; const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle';
  names.forEach((n, i) => {
    const y = i * PLATE_ROW; g.fillStyle = '#ece8dc'; g.fillRect(0, y, 512, PLATE_ROW); g.strokeStyle = '#1f2124'; g.lineWidth = 5; g.strokeRect(5, y + 5, 502, PLATE_ROW - 10); g.fillStyle = '#1f2124';
    let size = 52; do { g.font = `700 ${size}px Arial, Helvetica, sans-serif`; size -= 2; } while (g.measureText(n).width > 452 && size > 18); g.fillText(n, 256, y + PLATE_ROW / 2 + 3);
  });
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 4; const material = new MeshLambertMaterial({ map });
  return { material, dispose: () => { map.dispose(); material.dispose(); } };
}

export function boardPaint(year: number, lit: boolean): { material: Material; dispose: () => void } | undefined {
  if (typeof document === 'undefined') return undefined;
  const c = document.createElement('canvas'); c.width = 512; c.height = 64 * ROWS; const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle';
  namesIn(year).forEach((n, i) => {
    const y = i * 64; const back = boardColour(i); g.fillStyle = back; g.fillRect(0, y, 512, 64); g.fillStyle = back === '#e6dfcd' ? '#2b2d30' : i % 3 ? '#f6f0e0' : '#f0c765';
    const face = year < 1965 || i % 4 === 0 ? 'Georgia, "Times New Roman", serif' : 'Arial, Helvetica, sans-serif'; let size = 40; do { g.font = `700 ${size}px ${face}`; size -= 2; } while (g.measureText(n).width > 470 && size > 16); g.fillText(n, 256, y + 34);
  });
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  const material = new MeshLambertMaterial({ map, ...(lit ? { emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.55 } : {}) });
  return { material, dispose: () => { map.dispose(); material.dispose(); } };
}
