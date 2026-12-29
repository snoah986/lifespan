/** Finds a baked square's file. Each is its own small chunk of the build, read only when somebody comes near it. */
import type { City } from '../../../world/historyTypes';
import type { MapSquare } from '../../../world/map/chunk';
import type { Fetch } from './stream';

const FILES = import.meta.glob<MapSquare>('../../../world/map/*/*.json', { import: 'default' });
const fileOf = (city: City, key: string): string => `../../../world/map/${city}/${key}.json`;
export const squaresOf = (city: City): Fetch => async (key) => FILES[fileOf(city, key)]?.();
/** Has anybody baked this square? Known without reading it. */
export const bakedIn = (city: City, key: string): boolean => fileOf(city, key) in FILES;
/** Every square key that has a real tile for a city, known without reading any of them. */
export const bakedKeys = (city: City): string[] => { const head = `../../../world/map/${city}/`; return Object.keys(FILES).filter((k) => k.startsWith(head)).map((k) => k.slice(head.length, -'.json'.length)); };
