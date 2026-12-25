/** Who turns up: casting by year and city. Painting only, never play. */
import { clothesFor } from '../kit';
import type { City } from '../../world/historyTypes';
import { byCity } from '../../world/countries';
import { dab, pickBy } from './pen';
import type { Dress, Hair, Hat, Who } from './people';

const PALE = ['#f4d5ba', '#eec49f', '#e5b48c', '#f0cbb0'] as const;
const DARK = ['#c98f62', '#a86f45', '#8a5534', '#6b3f26', '#d9a678'] as const;
const HAIRS = ['#1d1713', '#3a2719', '#5a3a22', '#7d5230', '#b07f42', '#d2a860', '#9a4a26'] as const;

/** Share of faces that are not pale: juries and streets changed, and at different speeds in different cities. */
function mixOf(year: number, city: City): number {
  const [from, to] = byCity(city, { london: [0.03, 0.42] as const, new_york: [0.16, 0.6] as const, berlin: [0.01, 0.26] as const });
  return from + (to - from) * Math.max(0, Math.min(1, (year - 1955) / 65));
}
const MEN: readonly (readonly [number, readonly Hair[]])[] = [[1964, ['slick', 'side', 'side', 'crop', 'bald', 'tufts']], [1984, ['mop', 'side', 'curls', 'mop', 'bald', 'side']], [1999, ['side', 'curls', 'crop', 'spikes', 'bald', 'mop']], [2300, ['crop', 'bald', 'side', 'curls', 'spikes', 'crop']]];
const WOMEN: readonly (readonly [number, readonly Hair[]])[] = [[1961, ['waves', 'waves', 'bun', 'bob', 'curls']], [1972, ['beehive', 'bob', 'beehive', 'waves', 'long']], [1982, ['long', 'bob', 'curls', 'long', 'bun']], [1996, ['perm', 'perm', 'bob', 'pony', 'bun']], [2300, ['pony', 'bob', 'long', 'bun', 'curls']]];
const from = <T>(table: readonly (readonly [number, T])[], year: number): T => table.find(([until]) => year < until)![1];

export interface CastOptions {
  readonly female?: boolean; readonly age?: number; readonly dress?: Dress; readonly hat?: Hat; readonly style?: Hair; readonly skin?: string; readonly tash?: 0 | 1 | 2 | 3; readonly specs?: 0 | 1 | 2; readonly build?: number;
  readonly top?: string; readonly tie?: string; readonly shirt?: string; readonly hair?: string; readonly flower?: string; readonly wig?: 'bar' | 'judge'; readonly jaw?: number; readonly w?: number; readonly nose?: 0 | 1 | 2 | 3; readonly brow?: number;
}

export function cast(seed: number, year: number, city: City, o: CastOptions = {}): Who {
  const r = (n: number): number => dab(seed, n);
  const female = o.female ?? r(1) < 0.5;
  const age = o.age ?? 0.15 + r(2) * 0.72;
  const darker = r(3) < mixOf(year, city);
  const skin = o.skin ?? (darker ? pickBy(DARK, seed, 4) : pickBy(PALE, seed, 4));
  let style = o.style ?? pickBy(from(female ? WOMEN : MEN, year), seed, 5);
  if (!o.style && darker && year > 1966 && year < 1984 && r(6) < 0.6) style = 'afro';
  if (!o.style && female && year > 1995 && darker && r(6) < 0.25) style = 'scarf';
  if (!o.style && !female && age > 0.6 && r(7) < 0.36) style = r(8) < 0.5 ? 'tufts' : 'bald';
  if (!o.style && female && age > 0.7) style = year < 1975 ? 'bun' : 'curls';
  const hair = o.hair ?? (darker ? HAIRS[Math.floor(r(9) * 2)]! : pickBy(HAIRS, seed, 9));
  const clothes = clothesFor(year);
  const dresses: readonly Dress[] = female
    ? year < 1970 ? ['frock', 'cardigan', 'coat', 'blouse'] : year < 1995 ? ['blouse', 'jumper', 'frock', 'cardigan'] : ['blouse', 'jumper', 'tee', 'cardigan']
    : year < 1970 ? ['suit', 'suit', 'coat', 'cardigan'] : year < 1995 ? ['suit', 'jumper', 'cardigan', 'jumper'] : ['jumper', 'tee', 'suit', 'hoodie'];
  const hats: readonly Hat[] = female && year < 1965 ? ['cloche', 'pillbox', 'none', 'headscarf'] : ['none'];
  return {
    seed, female, age, skin, hair, style,
    w: o.w ?? 0.72 + r(10) * 0.2, jaw: o.jaw ?? (female ? r(11) * 0.5 : r(11)), nose: o.nose ?? (Math.floor(r(12) * 4) as 0 | 1 | 2 | 3), brow: o.brow ?? 0.8 + r(13) * 0.7, build: o.build ?? 0.86 + r(14) * 0.34,
    specs: o.specs ?? (r(15) < 0.18 + age * 0.3 ? 1 : 0), tash: o.tash ?? (female || age < 0.25 ? 0 : r(16) < 0.18 ? 1 : r(16) < 0.27 && (year < 1900 || year > 1966) ? 2 : r(16) < 0.33 && year > 1990 ? 3 : 0),
    hat: o.hat ?? pickBy(hats, seed, 17), dress: o.dress ?? pickBy(dresses, seed, 18),
    top: o.top ?? pickBy(clothes.tops, seed, 19), shirt: o.shirt ?? pickBy(['#f6f1e4', '#dfe8ee', '#f3e6d0'], seed, 20), tie: o.tie ?? pickBy(clothes.accents, seed, 21),
    ...(o.flower ? { flower: o.flower } : {}), ...(o.wig ? { wig: o.wig } : {}),
  };
}

export interface Bench { readonly judge: Who; readonly others: readonly Who[] }
/** The robe and wig a judge wears in that court, that year. */
export function judgeOf(seed: number, year: number, city: City, kind: 'crown' | 'appeal' | 'plain'): Who {
  const female = dab(seed, 60) < Math.max(0, (year - 1965) / 130);
  const age = 0.62 + dab(seed, 61) * 0.3;
  if (kind === 'plain') return cast(seed, year, city, { age, female, hat: 'none', dress: female ? 'blouse' : 'suit', specs: dab(seed, 62) < 0.6 ? 1 : 0 });
  return byCity(city, {
    london: cast(seed, year, city, { age, female, hat: 'none', wig: 'judge', dress: kind === 'crown' ? 'red_robe' : 'barrister', specs: 2 }),
    new_york: cast(seed, year, city, { age, female, hat: 'none', dress: 'black_robe', specs: 2 }),
    berlin: cast(seed, year, city, { age, female, hat: 'none', dress: 'german_robe', tie: '#3a2230', specs: 2 }),
  });
}
/** The other side's advocate, dressed for that court. */
export function counselOf(seed: number, year: number, city: City, robed: boolean): Who {
  const female = dab(seed, 63) < Math.max(0, (year - 1960) / 110);
  const base = { age: 0.45, female, style: female ? ('bob' as const) : ('side' as const), hat: 'none' as const, tash: 0 as const, build: 0.95 };
  const suit = cast(seed, year, city, { ...base, dress: 'suit', top: year < 1975 ? '#3a3f4c' : '#2f3746', tie: '#9b3a2f' });
  if (!robed) return suit;
  return byCity(city, { london: cast(seed, year, city, { ...base, wig: 'bar', dress: 'barrister' }), new_york: suit, berlin: cast(seed, year, city, { ...base, dress: 'german_robe', tie: '#2f2d38' }) });
}
/**
 * The people who decide. English juries were householders until 1974, which in practice meant men in ties; Berlin
 * has no jury box, and two lay judges sit up with the professionals.
 */
export function jurorsOf(seed: number, year: number, city: City, count: number): Who[] {
  const women = byCity(city, { london: year < 1974 ? 0.17 : 0.5, new_york: year < 1965 ? 0.25 : 0.5, berlin: 0.4 });
  const quota = Math.round(count * women);
  const chosen = [...Array(count).keys()].sort((a, b) => dab(seed + a, 70) - dab(seed + b, 70)).slice(0, quota);
  const used = new Map<string, number>();
  return Array.from({ length: count }, (_, i) => {
    let who = cast(seed * 13 + i * 97, year, city, { female: chosen.includes(i) });
    // No two alike sitting together: another call until the hair and coat are new.
    for (let k = 1; k < 24 && ((used.get(who.style) ?? 0) > (count > 6 ? 1 : 0) || (used.get(who.top) ?? 0) > (count > 6 ? 1 : 0)); k++) who = cast(seed * 13 + i * 97 + k * 7919, year, city, { female: chosen.includes(i) });
    used.set(who.style, (used.get(who.style) ?? 0) + 1); used.set(who.top, (used.get(who.top) ?? 0) + 1);
    return who;
  });
}
