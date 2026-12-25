/** The Table — who is in the room. Six people you can tell apart across a street, dressed for their decade; and you. */
import type { RandomStream } from '../../engine/rng';
import type { CharacterId } from './core';
import type { Dress, Hair, Person } from './folk';
import type { PlaceId } from './skins';

const SKINS = ['#f0c4a0', '#e8b48c', '#f3cfb0', '#c98d62', '#8f5b3c', '#6e432c', '#d9a274'] as const;
const HAIRS = ['#3a2418', '#1f1714', '#6b4226', '#a8652e', '#c99a4e', '#5a5048'] as const;
const pick = <T>(r: RandomStream, from: readonly T[]): T => from[r.int(0, from.length - 1)]!;

/** What hair was doing that year. */
export function hairOf(year: number, woman: boolean, r: RandomStream): Hair {
  if (woman) return pick(r, year < 1960 ? ['waves', 'curls', 'bun'] : year < 1972 ? ['beehive', 'bob', 'waves'] : year < 1980 ? ['long', 'curls', 'bob'] : year < 1992 ? ['perm', 'bob', 'long'] : ['long', 'bob', 'pony', 'bun', 'curls'] as const);
  return pick(r, year < 1957 ? ['slick', 'side'] : year < 1966 ? ['quiff', 'side', 'slick'] : year < 1982 ? ['mop', 'side', 'long'] : year < 1995 ? ['side', 'mop', 'curls'] : ['crop', 'side', 'quiff', 'crop'] as const);
}
export const suitOf = (year: number, r: RandomStream): string => pick(r, year < 1962 ? ['#4a4640', '#3d4654', '#5a4a38'] : year < 1980 ? ['#7a5230', '#4d5a3c', '#6b3f4a', '#3f5570'] : year < 1996 ? ['#5c6478', '#3a3f55', '#7a7468'] : ['#2d3444', '#3b3b40', '#4b5262']);

type Sketch = Omit<Person, 'skin' | 'hair' | 'cloth' | 'shirt' | 'tie' | 'style' | 'dress'> & Partial<Person>;
const SIX: Readonly<Record<CharacterId, Sketch>> = {
  talker: { woman: false, age: 0.48, wide: 0.7, jaw: 0.22, nose: 'long', brow: 0.9, build: 0.82, ears: 1.45, tash: 'pencil', dress: 'waistcoat', bow: true, cloth: '#8a5a2e', shirt: '#f2ead6', tie: '#b5372c' },
  stone: { woman: false, age: 0.62, wide: 0.92, jaw: 0.95, nose: 'flat', brow: 1.55, build: 1.28, ears: 0.8, style: 'bald', dress: 'suit', cloth: '#3a3d44', shirt: '#d9d6cc', tie: '#1f2226' },
  friend: { woman: true, age: 0.55, wide: 0.95, jaw: 0.55, nose: 'button', brow: 0.8, build: 1.2, ears: 0.8, dress: 'cardigan', cloth: '#c96f6a', shirt: '#f6eedc', tie: '#8a3a4a', lips: '#c23a44', pearls: true },
  shouter: { woman: false, age: 0.68, wide: 0.94, jaw: 0.78, nose: 'bulb', brow: 1.5, build: 1.42, ears: 1.1, style: 'tufts', tash: 'walrus', dress: 'suit', cloth: '#6d3b2e', shirt: '#efe4cc', tie: '#d1a33a', chain: true },
  pro: { woman: true, age: 0.4, wide: 0.76, jaw: 0.3, nose: 'hook', brow: 1, build: 0.88, ears: 0.8, specs: 'cat', dress: 'suit', cloth: '#2f4858', shirt: '#eef0ee', tie: '#2a2f3a', lips: '#a52a35' },
  desperate: { woman: false, age: 0.36, wide: 0.74, jaw: 0.34, nose: 'long', brow: 0.95, build: 0.8, ears: 1.15, beard: 'stubble', dress: 'jacket', cloth: '#75735a', shirt: '#cfc7b0', tie: '#5a6a52' },
};
export function character(id: CharacterId, year: number, r: RandomStream, over: Partial<Person> = {}): Person {
  const s = SIX[id]; const woman = over.woman ?? s.woman; const skin = pick(r, year < 1965 ? SKINS.slice(0, 4) : SKINS); const dark = skin === '#8f5b3c' || skin === '#6e432c'; const hair = dark ? pick(r, ['#1c1512', '#2a1c16']) : pick(r, HAIRS); let style = s.style ?? hairOf(year, woman, r); if (dark && !s.style) style = year > 1966 && year < 1982 ? 'afro' : woman ? 'curls' : 'crop';
  const specs = s.specs === 'cat' ? (year < 1972 ? 'cat' : year < 1995 ? 'heavy' : 'wire') : s.specs; const legal: Partial<Person> = woman ? { tash: undefined, beard: undefined } : { lips: undefined, pearls: false };
  return { cloth: '#555', shirt: '#eee', tie: '#833', dress: 'suit', ...s, skin, hair, style, ...(specs ? { specs } : {}), ...legal, ...over, woman } as Person;
}

/** You. Never named, dressed for the work. */
export function you(place: PlaceId, year: number, r: RandomStream): Person {
  const woman = r.next() < 0.5; const skin = pick(r, SKINS); const dark = skin === '#8f5b3c' || skin === '#6e432c'; const D: Partial<Record<PlaceId, Dress>> = { classroom: woman ? 'cardigan' : 'suit', union: 'jacket', study: 'blazer', campus: 'jumper', startup: year > 2000 ? 'hoodie' : 'suit', appeal: 'prison', fence: 'leather', fraud: 'suit', protection: 'coat', theatre: woman ? 'frock' : 'waistcoat', gala: woman ? 'gown' : 'suit', studio: 'jacket', board: 'suit', feud: 'jacket' };
  const cloth: Partial<Record<PlaceId, string>> = { classroom: woman ? '#4f8a7a' : '#7a6044', union: '#46566b', study: '#27406a', campus: '#b8862f', startup: '#4a7f9e', appeal: '#8fa3b5', fence: '#3a2c26', protection: '#37424d', theatre: '#a8324a', gala: woman ? '#2f7a72' : '#22242c', studio: '#c9893a', house: '#35608a', feud: '#7b4a9a', label: '#3f7f83', transfer: '#33507a', brand: '#4c7a4e' };
  const young = place === 'study' || place === 'campus' || place === 'startup';
  return { woman, age: young ? 0.12 : 0.32, skin, hair: dark ? '#1f1613' : pick(r, HAIRS.slice(0, 5)), style: dark ? (woman ? 'curls' : 'crop') : young && !woman ? 'mop' : hairOf(year, woman, r), wide: young ? 0.86 : 0.82, jaw: woman ? 0.3 : 0.5, nose: young ? 'button' : pick(r, ['button', 'long', 'flat'] as const), brow: 1, build: woman ? 0.92 : 0.98, ears: 1, dress: D[place] ?? 'suit', cloth: cloth[place] ?? '#3a5a78', shirt: '#f7f1e2', tie: '#c2452f', ...(woman ? { lips: '#b93a40' } : {}), ...(place === 'gala' && !woman ? { bow: true } : {}) };
}

/** Somebody else: a buyer, a guard, a rival, a member of the board. */
export function extra(year: number, r: RandomStream, over: Partial<Person> = {}): Person {
  const woman = over.woman ?? r.next() < 0.5; const skin = pick(r, SKINS); const dark = skin === '#8f5b3c' || skin === '#6e432c'; const age = 0.15 + r.next() * 0.6;
  return { woman, age, skin, hair: dark ? '#1c1512' : pick(r, HAIRS), style: dark ? (woman ? 'curls' : 'crop') : hairOf(year, woman, r), wide: 0.72 + r.next() * 0.2, jaw: 0.2 + r.next() * 0.6, nose: pick(r, ['button', 'long', 'hook', 'bulb', 'flat'] as const), brow: 0.8 + r.next() * 0.6, build: 0.85 + r.next() * 0.45, ears: 0.8 + r.next() * 0.5, dress: woman ? pick(r, ['cardigan', 'frock', 'blouse', 'suit'] as const) : pick(r, ['suit', 'waistcoat', 'jumper', 'suit'] as const), cloth: suitOf(year, r), shirt: '#f2ead8', tie: pick(r, ['#b5372c', '#2f6a5a', '#c99a2f', '#3a4f8a']), ...(woman ? { lips: '#b93a40' } : r.next() < 0.3 ? { tash: 'brush' as const } : {}), ...over };
}

export function pupil(year: number, r: RandomStream, n: number): Person {
  const girl = n % 2 === 1; const skin = pick(r, year < 1960 ? SKINS.slice(0, 4) : SKINS); const dark = skin === '#8f5b3c' || skin === '#6e432c'; const uniform = year < 1985; const hues = ['#c2503f', '#3f7a9a', '#d09a35', '#5a8a55', '#8a5a9a', '#d0708a', '#3f5570'];
  return { woman: girl, child: true, age: 0.02, skin, hair: dark ? '#1c1512' : pick(r, HAIRS.slice(0, 5)), style: dark ? (girl ? 'plaits' : 'crop') : girl ? pick(r, ['plaits', 'bob', 'pony', 'curls'] as const) : pick(r, year < 1964 ? ['side', 'crop', 'wild', 'tufts'] : ['mop', 'wild', 'side'] as const) === 'tufts' ? 'wild' : pick(r, ['side', 'mop', 'wild', 'crop'] as const), wide: 0.84 + r.next() * 0.16, jaw: 0.35 + r.next() * 0.3, nose: pick(r, ['button', 'button', 'flat', 'long'] as const), brow: 0.7, build: 0.8 + r.next() * 0.35, ears: 1 + r.next() * 0.7, dress: girl ? (uniform ? 'pinafore' : 'cardigan') : uniform ? 'jumper' : pick(r, ['hoodie', 'polo', 'jumper'] as const), cloth: uniform ? (girl ? '#3a4a63' : pick(r, ['#5a6470', '#6b5a48', '#4a5a4a'])) : pick(r, hues), shirt: '#f4eedf', tie: '#a8362c', ...(r.next() < 0.22 ? { specs: 'round' as const } : {}) };
}
