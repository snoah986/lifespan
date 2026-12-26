/** What a year, a place, an hour and the weather look like. Clean flat colour and soft light: no noise, no grey soup. */
import type { SceneBrief } from '../../contracts/city';
import { blend } from './shapes';

import { byCity } from '../../world/countries';
import type { City } from '../../world/historyTypes';

export type Style = 'british' | 'american' | 'german';
export const styleOf = (city: City): Style => byCity(city, { london: 'british', new_york: 'american', berlin: 'german' });
/** Which side of the road they drive on. */
export const sideOf = (city: City): 1 | -1 => byCity<1 | -1>(city, { london: -1, new_york: 1, berlin: 1 });

export interface Look {
  sky: string; horizon: string; sun: string; sunPower: number; shade: string; ground: string; fillPower: number; fogFar: number; sunFrom: [number, number, number]; lamps: boolean;
  road: string; line: string; pavement: string; kerb: string; grass: string; leaves: string[]; trunk: string;
  walls: string[]; trims: string[]; doors: string[]; roofs: string[]; glass: string; lit: string; cars: string[]; coats: string[]; signs: string[]; snow: boolean; wet: boolean;
}

const WALLS: Record<Style, string[]> = {
  british: ['#c4826a', '#cf9474', '#b8776a', '#d9b995', '#e6dcc8', '#c99c7c', '#dcc6a4'],
  american: ['#a86a58', '#ba7d64', '#96655a', '#cfb295', '#c49374', '#ae8670'],
  german: ['#e0cfa9', '#d9b48c', '#c9cdbb', '#e3dccb', '#cfa58a', '#b9c3c4'],
};
const DOORS = ['#2f5d62', '#8a2f2b', '#274472', '#3d5a3c', '#d4a12a', '#26262b', '#6a3d63'];
const CARS: [number, string[]][] = [
  [1960, ['#1d1f24', '#2c4a44', '#5b2a2e', '#7f8a86', '#d9d2bd']],
  [1975, ['#d9d2bd', '#6f9aa8', '#b8483c', '#3f6b57', '#e3c069']],
  [1990, ['#c9662b', '#8a6a3b', '#3a6ea5', '#b33a34', '#ded8c8']],
  [2005, ['#a7262b', '#1f4f8c', '#2f6d4f', '#c7cacc', '#23262c']],
  [2030, ['#c9ccd0', '#3a3f47', '#f1f1ee', '#8c1f28', '#27466e']],
  [9999, ['#f1f1ee', '#9fb8bd', '#d6c4a4', '#4b6a68', '#c98a6b']],
];
const COATS: [number, string[]][] = [
  [1965, ['#4a4640', '#2f3a44', '#6b5a46', '#7a3f3a', '#3d4a3f']],
  [1980, ['#b8652f', '#7a8b3c', '#8c4a68', '#3f6b8a', '#d0a24a']],
  [1996, ['#2f7fb0', '#c2417a', '#e0b13a', '#4a4a86', '#3f8f6b']],
  [9999, ['#2b2f38', '#5f6b72', '#8a9a86', '#b5524a', '#c8bfae']],
];
const at = <T>(list: [number, T][], year: number): T => list.find(([until]) => year < until)![1];

export function lookFor(b: Pick<SceneBrief, 'plan' | 'year' | 'weather' | 'hour' | 'season' | 'wear'>): Look {
  const style = styleOf(b.plan.city);
  const night = b.hour < 6 || b.hour >= 20.5;
  const low = !night && (b.hour < 9 || b.hour > 17);
  const snow = b.weather === 'snow';
  const dull = b.weather === 'overcast' || b.weather === 'rain' || snow;
  const sky = night ? '#141c33' : dull ? '#a9b6be' : low ? '#8fb7d6' : '#7fb6e0';
  const horizon = night ? '#2a3350' : dull ? '#cbd2d3' : low ? '#ffd9b0' : '#dcebf0';
  const leaves = b.season === 'autumn' ? ['#c9772f', '#d8a03a', '#a9522d', '#b98b34'] : b.season === 'winter' ? ['#7d7a68', '#6c6b5c'] : b.season === 'spring' ? ['#8fc15d', '#a7cf73', '#e8b8c4', '#79ad55'] : ['#5f9e4a', '#4f8a45', '#77b257', '#3f7a42'];
  const dirt = (c: string): string => blend(c, '#6d665c', b.wear * 0.34);
  return {
    sky, horizon, sun: night ? '#8fa4d8' : low ? '#ffc98f' : '#fff3dc', sunPower: night ? 0.35 : dull ? 0.5 : low ? 1.35 : 1.3,
    shade: night ? '#5a6796' : dull ? '#eef1f2' : '#eef2f6', ground: night ? '#3a3a46' : '#d8c9b2', fillPower: night ? 1.05 : dull ? 2.65 : 2.35, fogFar: b.weather === 'rain' ? 190 : snow ? 170 : night ? 210 : 330,
    sunFrom: low ? [b.hour < 12 ? 70 : -70, 42, 34] : [46, 84, 38], lamps: night || (dull && b.hour > 15.5),
    road: snow ? '#8f979b' : b.weather === 'rain' ? '#454c54' : '#5d626a', line: '#e9e4d4', pavement: snow ? '#dfe5e8' : dirt('#c3b9a7'), kerb: snow ? '#eef2f3' : dirt('#a59b8b'),
    grass: snow ? '#e8eef0' : b.season === 'autumn' ? '#93a055' : b.season === 'winter' ? '#8a9a63' : '#86b45c', leaves: snow ? ['#dfe7ea', '#c4ced1'] : leaves, trunk: '#6b5141',
    walls: WALLS[style].map(dirt), trims: ['#f1e9d8', '#e6dcc6', '#f5f0e6'].map(dirt), doors: DOORS, roofs: snow ? ['#e9eef0'] : style === 'german' ? ['#a4553e', '#8d4a3b', '#77706c'] : style === 'american' ? ['#5a5450', '#6a625c'] : ['#5a6169', '#6a5a55', '#77604f'],
    glass: night ? '#2c3550' : '#56707f', lit: '#ffd27a', cars: at(CARS, b.year), coats: at(COATS, b.year), signs: ['#23483f', '#7a2a2a', '#22375e', '#b8862b', '#3a2f3f'], snow, wet: b.weather === 'rain',
  };
}
