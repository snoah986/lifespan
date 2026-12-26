/** The Show — who is on the bill. */
import type { RandomStream } from '../../engine/rng';
import { extra, hairOf } from '../negotiation/cast';
import type { LiveConfig } from './logic';
import type { Person } from './pen';

const pick = <T>(r: RandomStream, v: readonly T[]): T => v[r.int(0, v.length - 1)]!;
const loud = (year: number): readonly string[] => (year < 1960 ? ['#8f2f38', '#2f4a6a', '#d8c49a'] : year < 1970 ? ['#e08a2a', '#c23f6a', '#2f8f86'] : year < 1980 ? ['#c86a24', '#8a3f8a', '#d9b04a'] : year < 1992 ? ['#e0409a', '#28b2ba', '#f2c238'] : year < 2008 ? ['#a13b3b', '#2f5a7a', '#5b6b3a'] : ['#2fb894', '#e85f8f', '#3a70c0']);

/** You. The same person whichever way they are facing: never named, dressed for the work and the year. */
export function you(c: LiveConfig, r: RandomStream): Person {
  const y = c.year; const woman = r.next() < 0.5; const base = extra(y, r, { woman, age: c.place.id === 'theatre' ? 0.62 : 0.28, wide: 0.82, jaw: woman ? 0.3 : 0.5, build: woman ? 0.92 : 1, brow: 1, nose: pick(r, ['button', 'long', 'flat'] as const), tash: undefined, specs: undefined }); const cloth = pick(r, loud(y));
  const mode = c.place.mode;
  if (mode === 'gig') return { ...base, dress: y < 1960 ? (woman ? 'frock' : 'suit') : y < 1970 ? (woman ? 'frock' : 'suit') : y < 1992 ? 'leather' : y < 2008 ? 'shirt' : 'jacket', cloth: y < 1960 && !woman ? '#e8dcc0' : cloth, shirt: y < 1992 || y >= 2008 ? '#f7f0de' : cloth, tie: '#231c1a', legs: y < 1960 ? '#2a2a30' : y < 1980 ? '#4a3a55' : '#2f3f5c' };
  if (mode === 'film') return { ...base, dress: 'coat', cloth: '#b98a4e', shirt: '#f2e6cc', tie: '#7a2f2c', legs: '#4a4038' };
  if (mode === 'stream') return { ...base, age: 0.12, dress: 'hoodie', cloth, shirt: '#f4eedf', legs: '#2c3444' };
  if (mode === 'debate') return { ...base, age: 0.42, dress: 'suit', cloth: '#2f4a72', shirt: '#f7f2e6', tie: '#e0a52e', legs: '#26354e' };
  if (mode === 'match') return { ...base, age: 0.2, dress: 'polo', cloth: '#c8352e', shirt: '#ffffff', legs: '#f4ead8' };
  return { ...base, dress: woman ? (y < 1985 ? 'frock' : 'suit') : 'suit', cloth: mode === 'floor' ? (y < 1980 ? '#2f6a72' : '#33507a') : cloth, shirt: '#f7f1e2', tie: '#f0d9a0' };
}
export function host(c: LiveConfig, r: RandomStream): Person { const y = c.year; return extra(y, r, { woman: false, age: 0.58, build: 1.16, jaw: 0.7, wide: 0.9, nose: 'bulb', brow: 1.3, dress: 'suit', cloth: y < 1970 ? '#33363f' : y < 1980 ? '#8a5a2e' : y < 1992 ? '#7c86a8' : '#2c3550', tie: '#c8352e', shirt: '#f4eee0', style: y < 1965 ? 'slick' : y < 1980 ? 'side' : 'quiff', tash: y > 1966 && y < 1986 ? 'brush' : undefined, specs: y < 1990 ? 'heavy' : undefined, beard: undefined }); }
export function rival(c: LiveConfig, r: RandomStream): Person { return extra(c.year, r, { woman: false, age: 0.6, build: 1.24, jaw: 0.85, wide: 0.92, nose: 'hook', brow: 1.5, dress: 'suit', cloth: '#4a3440', tie: '#6a9a4a', shirt: '#f2ecdc', style: 'slick', hair: '#8a8278', beard: undefined, tash: undefined }); }
export function mate(c: LiveConfig, r: RandomStream, over: Partial<Person> = {}): Person { return extra(c.year, r, { age: 0.2 + r.next() * 0.35, ...over }); }
/** Somebody in a costume, opposite you. */
export function partner(c: LiveConfig, r: RandomStream): Person { const y = c.year; const woman = r.next() < 0.6; return extra(y, r, { woman, age: 0.3, build: 0.94, dress: woman ? 'frock' : 'waistcoat', cloth: woman ? '#7a2f4a' : '#4a5a6a', tie: woman ? '#f0c8a0' : '#8a3a2a', shirt: '#f4ead2', specs: undefined, tash: undefined, style: hairOf(y, woman, r) }); }
