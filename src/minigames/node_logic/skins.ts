/**
 * Node Logic — job skins.
 *
 * One simulation, four workplaces: a small electrical workshop, a power substation, a factory
 * floor and a data hall. A skin supplies the venue name, the load names and a palette; it never
 * changes the rules, so the same balancing applies to every job that uses `node_logic`.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type NodeSkinId = 'workshop' | 'power' | 'factory' | 'data_centre';

export interface NodePalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly card: string;
  readonly cardAlt: string;
  readonly ink: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly line: string;
}

export interface NodeSkin {
  readonly id: NodeSkinId;
  /** Sign over the board. */
  readonly venue: string;
  /** What the supply is called on this board. */
  readonly sourceLabel: string;
  /** Names for the loads, in order; index wraps. */
  readonly loadNames: readonly string[];
  /** Visible attributes this work exercises. */
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: NodePalette;
}

const POSTWAR: NodePalette = {
  bg: '#efe4c8',
  bgDeep: '#ddceac',
  panel: '#e7dcc0',
  card: '#f7f0dd',
  cardAlt: '#eadfc6',
  ink: '#1b1710',
  text: '#241f16',
  dim: '#6f6553',
  accent: '#9a6b2f',
  accentSoft: '#c99a52',
  good: '#3f7d4d',
  warn: '#b9791f',
  bad: '#a93b2c',
  line: '#c2b394',
};

const EIGHTIES: NodePalette = {
  bg: '#2f2115',
  bgDeep: '#22170e',
  panel: '#3d2a16',
  card: '#5a3a1d',
  cardAlt: '#452b13',
  ink: '#140d07',
  text: '#f4e3c6',
  dim: '#c3a583',
  accent: '#f0a53c',
  accentSoft: '#ffd27a',
  good: '#69b35c',
  warn: '#e8a020',
  bad: '#d9453a',
  line: '#6f4a22',
};

const NINETIES: NodePalette = {
  bg: '#1e2b2d',
  bgDeep: '#141d1f',
  panel: '#2a3b3e',
  card: '#34494c',
  cardAlt: '#263638',
  ink: '#0c1415',
  text: '#e6f0ef',
  dim: '#9fb5b3',
  accent: '#3fb3a3',
  accentSoft: '#8fe0d4',
  good: '#66c27a',
  warn: '#e2b34a',
  bad: '#e05a4b',
  line: '#40595c',
};

const MODERN: NodePalette = {
  bg: '#232a31',
  bgDeep: '#171c21',
  panel: '#2f3942',
  card: '#3a454f',
  cardAlt: '#2c353d',
  ink: '#0d1114',
  text: '#e8eff5',
  dim: '#9aa9b6',
  accent: '#2f8fd1',
  accentSoft: '#79c6ff',
  good: '#4cc46a',
  warn: '#e5c33a',
  bad: '#e2483d',
  line: '#4a5661',
};

const WORKSHOP: NodeSkin = {
  id: 'workshop',
  venue: 'BEXLEY & SONS · WORKSHOP',
  sourceLabel: 'MAINS IN',
  loadNames: ['Bench lamp', 'Drill', 'Lathe', 'Heater', 'Radio'],
  attributes: ['analytical', 'coordination', 'resilience'],
  palette: POSTWAR,
};

const POWER: NodeSkin = {
  id: 'power',
  venue: 'GRIMSBY VALE · SUBSTATION 4',
  sourceLabel: 'GRID IN',
  loadNames: ['Pump', 'Street lamps', 'Mill motor', 'Ventilation', 'Warning sign'],
  attributes: ['analytical', 'resilience', 'stressTolerance'],
  palette: EIGHTIES,
};

const FACTORY: NodeSkin = {
  id: 'factory',
  venue: 'RUMFORD WORKS · MILL FLOOR',
  sourceLabel: 'MAINS IN',
  loadNames: ['Conveyor', 'Press', 'Extractor', 'Welder', 'Hoist'],
  attributes: ['coordination', 'analytical', 'stamina'],
  palette: NINETIES,
};

const DATA_CENTRE: NodeSkin = {
  id: 'data_centre',
  venue: 'THORNFIELD DATA · RACK A',
  sourceLabel: 'BUS IN',
  loadNames: ['Rack A', 'Rack B', 'Cooling', 'UPS', 'Switch'],
  attributes: ['analytical', 'memory', 'stressTolerance'],
  palette: MODERN,
};

export const NODE_SKINS: Readonly<Record<NodeSkinId, NodeSkin>> = {
  workshop: WORKSHOP,
  power: POWER,
  factory: FACTORY,
  data_centre: DATA_CENTRE,
};

export const NODE_SKIN_IDS = Object.keys(NODE_SKINS) as NodeSkinId[];

function paletteForYear(year: number): NodePalette {
  if (year <= 1969) return POSTWAR;
  if (year <= 1989) return EIGHTIES;
  if (year <= 2009) return NINETIES;
  return MODERN;
}

/** Skin id/job id → workplace family; palette decade (or the input year) → palette. */
export function resolveNodeSkin(input: MinigameInput): NodeSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: NodeSkin;
  if (/workshop|bench/.test(key)) skin = WORKSHOP;
  else if (/data|server|rack|network|cloud|telecom/.test(key)) skin = DATA_CENTRE;
  else if (/power|substation|grid|supply|generator|mains/.test(key)) skin = POWER;
  else if (/factory|mill|maintenance|machine|site|industrial|plant/.test(key)) skin = FACTORY;
  else skin = WORKSHOP;

  const decade = /(19|20)\d{2}/.exec(input.skin.palette);
  const year = decade ? Number.parseInt(decade[0], 10) : input.year;
  return { ...skin, palette: paletteForYear(year) };
}
