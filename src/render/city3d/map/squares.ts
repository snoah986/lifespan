/** Finds a baked square's file. Each is its own small chunk of the build, read only when somebody comes near it. */
import type { City } from '../../../world/historyTypes';
import type { MapSquare } from '../../../world/map/chunk';
import type { Fetch } from './stream';

const FILES = import.meta.glob<MapSquare>('../../../world/map/*/*.json', { import: 'default' });
export const squaresOf = (city: City): Fetch => async (key) => FILES[`../../../world/map/${city}/${key}.json`]?.();
