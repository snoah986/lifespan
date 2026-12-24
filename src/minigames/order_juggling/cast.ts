/** Who turns up where, and what they have on. */
import { byCity } from '../../world/countries';
import type { CityKey } from '../kit';
import { folkLook, type FolkLook } from './folk';
import { dab, pickBy } from './pen';
import type { Person } from './sim';
import type { Actor } from './trouble';
import type { VenueId } from './venues';

/** The four sets the studio goes round. */
export type SetId = 'parlour' | 'western' | 'palace' | 'rocket';
export const SETS: readonly SetId[] = ['parlour', 'western', 'palace', 'rocket'];
export const setOf = (take: number): SetId => SETS[(Math.max(1, take) - 1) % SETS.length]!;

export function playerLook(venue: VenueId, year: number, seed: number): FolkLook {
  const young = { age: 0.2, bareheaded: true };
  switch (venue) {
    case 'shop': return year < 1985 ? folkLook(seed, year, { ...young, kit: 'browncoat', top: '#a9835a' }) : folkLook(seed, year, { ...young, outfit: 'casual', kit: 'waistcoat', top: '#2f6f8f' });
    case 'cafe': return folkLook(seed, year, { ...young, kit: 'pinny', top: year < 1965 ? '#4f8a8b' : year < 1990 ? '#c4553b' : '#33393f', ...(year < 1990 ? { hat: 'paper' as const } : {}) });
    case 'pub': return folkLook(seed, year, { ...young, kit: 'waistcoat', top: '#6b2230' });
    case 'ward': return year < 1992 ? folkLook(seed, year, { ...young, kit: 'nurse', hat: 'nurse', top: year < 1975 ? '#6f9fc4' : '#7fb0a8' }) : folkLook(seed, year, { ...young, outfit: 'sport', top: '#2f6f9f', bottom: '#28415c' });
    case 'library': return folkLook(seed, year, { ...young, kit: 'school', top: '#2b3a55', bottom: '#4a515c' });
    case 'field': return folkLook(seed, year, { age: 0.35, kit: 'tracksuit', top: year < 1975 ? '#274b7a' : '#b8352c', bottom: year < 1975 ? '#274b7a' : '#b8352c', bareheaded: true });
    case 'backstage': return folkLook(seed, year, { age: 0.35, outfit: 'casual', top: '#24262c', bottom: '#38445a', hat: 'headset' });
    case 'studio': return folkLook(seed, year, { ...young, outfit: 'casual', top: year < 1965 ? '#8a5f3a' : '#d08a2e', hat: 'headset' });
    case 'creator': return folkLook(seed, year, { ...young, outfit: 'hoodie', top: '#e8b13c', bottom: '#3a465a' });
    case 'corner': return folkLook(seed, year, { age: 0.3, outfit: 'coat', top: '#7a5d3a', hat: 'flatcap' });
  }
}

export function personLook(venue: VenueId, p: Person, year: number, take: number): FolkLook {
  const s = p.seed;
  if (p.kind === 'star' && p.spot === 3) return { ...folkLook(s, year, { age: 0.45, outfit: 'glam', hat: 'curlers', top: '#c2417c' }) };
  if (p.kind === 'party') {
    // One coach, one hat.
    const club = Math.floor(s / 10); const accent = pickBy(['#c8322b', '#2f6f9f', '#3f8f4a', '#d9862b'] as const, club);
    return { ...folkLook(s, year, { age: 0.3 + dab(s, 4) * 0.65, hat: venue === 'pub' ? 'bobble' : year < 1970 ? 'boater' : 'party' }), accent, top: accent };
  }
  switch (venue) {
    case 'ward': return folkLook(s, year, { kit: 'pyjamas', top: pickBy(['#6f8fb8', '#c98a9a', '#7fae8c', '#b8a06a', '#9a86b8'] as const, s), bareheaded: true });
    case 'library': return folkLook(s, year, { age: 0.12, kit: 'school', top: '#2b3a55', bottom: '#4a515c', bareheaded: true });
    case 'field': return { ...folkLook(s, year, { kid: true, kit: 'pe', top: pickBy(['#f4f0e4', '#d7453a', '#3f7fc0', '#4f9f55', '#e8b73a'] as const, s) }), bottom: '#2f3a4a', accent: pickBy(['#2f6f9f', '#f4f0e4', '#e8b73a'] as const, s, 2), shoes: '#3a3f45' };
    case 'backstage': {
      const role = Math.floor(dab(s, 7) * 4);
      return role === 0 ? folkLook(s, year, { age: 0.3, outfit: 'rocker', hat: 'bandana' }) : role === 1 ? folkLook(s, year, { age: 0.25, kit: 'spangles', bareheaded: true }) : role === 2 ? folkLook(s, year, { age: 0.3, outfit: 'glam', bareheaded: true }) : folkLook(s, year, { age: 0.35, outfit: 'rocker', hat: 'sweat' });
    }
    case 'studio': {
      const set = setOf(take);
      const actor = p.kind === 'star' ? { bareheaded: true, age: 0.4 } : { bareheaded: true, age: 0.25 };
      if (set === 'western') return folkLook(s, year, { ...actor, kit: 'cowboy', hat: 'cowboy', top: '#c9a56a', bottom: '#4a5c78' });
      if (set === 'palace') return folkLook(s, year, { ...actor, kit: 'royal', ...(p.kind === 'star' || p.spot === 0 ? { hat: 'crown' as const } : {}), top: p.spot === 0 ? '#8a2340' : '#3f4f9a', bottom: '#e8dcc0' });
      if (set === 'rocket') return folkLook(s, year, { ...actor, kit: 'space', hat: 'space', top: '#c9d2da', bottom: '#aab5bf' });
      return p.spot === 2 ? folkLook(s, year, { ...actor, kit: 'parlour', top: '#2c3038' }) : folkLook(s, year, { ...actor, outfit: p.spot === 0 ? 'suit' : 'dress' });
    }
    case 'corner': return folkLook(s, year, { outfit: pickBy(['coat', 'coat', 'casual', 'suit', 'dress'] as const, s) });
    default: return folkLook(s, year);
  }
}

export function actorLook(a: Actor, year: number, city: CityKey): FolkLook {
  switch (a.kind) {
    case 'thief': return folkLook(a.seed, year, { age: 0.35, outfit: 'coat', top: '#59604a', bottom: '#33302b', hat: year < 1985 ? 'trilby' : 'beanie' });
    case 'matron': return { ...folkLook(a.seed, year, { age: 0.7, kit: 'matron', hat: 'matron', top: '#24324a' }), facialHair: false };
    case 'copper': return folkLook(a.seed, year, { age: 0.45, kit: 'constable', hat: byCity(city, { london: 'helmet', new_york: 'peaked', berlin: 'peaked' }), top: byCity(city, { london: '#222c40', new_york: '#222c40', berlin: '#4d6350' }), bottom: '#1a2230' });
    case 'fan': return folkLook(a.seed, year, { age: 0.12, outfit: 'casual', top: pickBy(['#e35d9a', '#4fb3c9', '#f0c23a'] as const, a.seed), bareheaded: true });
    default: return { ...folkLook(4242, year, { age: 0.6, outfit: 'dress', top: '#7a8f6a', hat: 'curlers' }), facialHair: false };
  }
}
/** The director: beret weather, all year round. */
export const directorLook = (year: number): FolkLook => folkLook(77, year, { age: 0.6, outfit: 'coat', top: '#7a3b2e', hat: 'flatcap' });
