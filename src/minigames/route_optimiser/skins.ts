/**
 * Route Optimiser — job skins.
 *
 * One street grid and fuel budget, four workplaces: cab rank, parcel courier, emergency dispatch
 * and freight depot. Skins change the wording, stops and colours, never the routing rules.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type RouteSkinId = 'taxi' | 'courier' | 'emergency' | 'freight' | 'school_sports' | 'getaway';

export interface RoutePalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly road: string;
  readonly roadEdge: string;
  readonly node: string;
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

export interface RouteSkin {
  readonly id: RouteSkinId;
  readonly venue: string;
  readonly vehicle: string;
  readonly jobNoun: string;
  readonly jobNounPlural: string;
  readonly pickupLabel: string;
  readonly dropLabel: string;
  readonly urgentLabel: string;
  readonly endLabel: string;
  readonly depotLabel: string;
  readonly stopNames: readonly string[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: RoutePalette;
}

const TAXI: RouteSkin = {
  id: 'taxi',
  venue: 'CAB RANK · RADIO DESPATCH',
  vehicle: 'cab',
  jobNoun: 'fare',
  jobNounPlural: 'fares',
  pickupLabel: 'PICK UP',
  dropLabel: 'SET DOWN',
  urgentLabel: 'URGENT',
  endLabel: 'End shift',
  depotLabel: 'RANK',
  stopNames: ['King’s Cross', 'Soho', 'the Barbican', 'Camden Town', 'the Haymarket', 'Bermondsey', 'Islington', 'the Waterloo arches'],
  attributes: ['coordination', 'stressTolerance', 'charisma'],
  palette: {
    bg: '#241f18',
    bgDeep: '#171310',
    panel: '#332b21',
    road: '#4c453a',
    roadEdge: '#6c6252',
    node: '#d9cdb6',
    ink: '#171310',
    text: '#f1e9da',
    dim: '#b3a48d',
    accent: '#e0a63a',
    accentSoft: '#f3d08a',
    good: '#6fbd7f',
    warn: '#e0b44a',
    bad: '#d0574c',
    line: '#5a4f40',
  },
};

const COURIER: RouteSkin = {
  id: 'courier',
  venue: 'COURIER HUB · PARCEL RUN',
  vehicle: 'van',
  jobNoun: 'parcel',
  jobNounPlural: 'parcels',
  pickupLabel: 'COLLECT',
  dropLabel: 'DELIVER',
  urgentLabel: 'EXPRESS',
  endLabel: 'End run',
  depotLabel: 'HUB',
  stopNames: ['the sorting office', 'Peckham', 'a print works', 'the market', 'a solicitor’s office', 'Deptford', 'the trading estate', 'a corner shop'],
  attributes: ['coordination', 'memory', 'stressTolerance'],
  palette: {
    bg: '#1e252b',
    bgDeep: '#141a1e',
    panel: '#2b353d',
    road: '#414d56',
    roadEdge: '#5e6d78',
    node: '#d8e2e8',
    ink: '#141a1e',
    text: '#eaf1f5',
    dim: '#9fb0bb',
    accent: '#4f9fd4',
    accentSoft: '#8fc7ea',
    good: '#57b37a',
    warn: '#d6a93e',
    bad: '#cf5648',
    line: '#46545f',
  },
};

const EMERGENCY: RouteSkin = {
  id: 'emergency',
  venue: 'AMBULANCE CONTROL · PRIORITY RUN',
  vehicle: 'ambulance',
  jobNoun: 'call',
  jobNounPlural: 'calls',
  pickupLabel: 'PATIENT',
  dropLabel: 'HOSPITAL',
  urgentLabel: 'CODE RED',
  endLabel: 'Hand over',
  depotLabel: 'STATION',
  stopNames: ['a back street', 'the works canteen', 'a terrace row', 'the sports ground', 'a bakery', 'the riverside', 'a school', 'the bus depot'],
  attributes: ['coordination', 'stressTolerance', 'empathy'],
  palette: {
    bg: '#241d1d',
    bgDeep: '#171111',
    panel: '#342727',
    road: '#4a3b3b',
    roadEdge: '#685252',
    node: '#e3d5d2',
    ink: '#171111',
    text: '#f4e9e7',
    dim: '#b8a3a0',
    accent: '#d5483f',
    accentSoft: '#ec8d84',
    good: '#5fb27a',
    warn: '#d9a33d',
    bad: '#c03028',
    line: '#5b4746',
  },
};

const FREIGHT: RouteSkin = {
  id: 'freight',
  venue: 'FREIGHT YARD · LOAD BOARD',
  vehicle: 'lorry',
  jobNoun: 'load',
  jobNounPlural: 'loads',
  pickupLabel: 'COLLECT',
  dropLabel: 'TIP',
  urgentLabel: 'HOT LOAD',
  endLabel: 'Clock off',
  depotLabel: 'YARD',
  stopNames: ['the bonded warehouse', 'the docks', 'a builder’s merchant', 'the brewery', 'the retail park', 'a farm supply depot', 'the rail head', 'a cold store'],
  attributes: ['coordination', 'analytical', 'stressTolerance'],
  palette: {
    bg: '#1e2421',
    bgDeep: '#141917',
    panel: '#2b342f',
    road: '#3f4b44',
    roadEdge: '#59685f',
    node: '#d9e2db',
    ink: '#141917',
    text: '#ecf2ee',
    dim: '#a2b0a8',
    accent: '#c58a34',
    accentSoft: '#e5bc78',
    good: '#5aa874',
    warn: '#cf9f3b',
    bad: '#c05243',
    line: '#44524a',
  },
};


const SCHOOL_SPORTS: RouteSkin = {
  id: 'school_sports',
  venue: 'CAMPUS PITCH · MATCH DESK',
  vehicle: 'team bus',
  jobNoun: 'play',
  jobNounPlural: 'plays',
  pickupLabel: 'SET PIECE',
  dropLabel: 'DRILL',
  urgentLabel: 'MATCH DAY',
  endLabel: 'Final whistle',
  depotLabel: 'PAVILION',
  stopNames: ['the north pitch', 'the sports hall', 'the running track', 'the away stand', 'the physio room', 'the varsity field', 'the changing rooms', 'the scoreboard'],
  attributes: ['coordination', 'stamina', 'stressTolerance'],
  palette: {
    bg: '#1d2a22',
    bgDeep: '#121b16',
    panel: '#2a3d31',
    road: '#41604b',
    roadEdge: '#5c7d63',
    node: '#dce8d8',
    ink: '#111a14',
    text: '#eff5e9',
    dim: '#a7bca9',
    accent: '#d4b14a',
    accentSoft: '#efd58c',
    good: '#5fbd75',
    warn: '#d9b34a',
    bad: '#cf5648',
    line: '#46654f',
  },
};

const GETAWAY: RouteSkin = {
  id: 'getaway',
  venue: 'DOCKS · 03:40',
  vehicle: 'getaway van',
  jobNoun: 'score',
  jobNounPlural: 'scores',
  pickupLabel: 'LOAD',
  dropLabel: 'STASH',
  urgentLabel: 'HEAT',
  endLabel: 'Kill the lights',
  depotLabel: 'SAFEHOUSE',
  stopNames: ['the container yard', 'a lock-up', 'the back alley', 'the fence’s shop', 'the marina', 'a disused depot', 'the scrapyard', 'the underpass'],
  attributes: ['coordination', 'stressTolerance', 'analytical'],
  palette: {
    bg: '#1d1b20',
    bgDeep: '#111014',
    panel: '#2b272f',
    road: '#3d3945',
    roadEdge: '#5a5264',
    node: '#d8d1dd',
    ink: '#100e12',
    text: '#eee9f1',
    dim: '#a99fb0',
    accent: '#c98338',
    accentSoft: '#e7b77a',
    good: '#67a873',
    warn: '#d3a13f',
    bad: '#c84d48',
    line: '#4d4554',
  },
};

export const ROUTE_SKINS: Readonly<Record<RouteSkinId, RouteSkin>> = {
  taxi: TAXI,
  courier: COURIER,
  emergency: EMERGENCY,
  freight: FREIGHT,
  school_sports: SCHOOL_SPORTS,
  getaway: GETAWAY,
};

/** Skin id/job id → the shift this session is set at. Unknown runs fall back to a cab rank. */
export function resolveRouteSkin(input: MinigameInput): RouteSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/school|sports?_day|varsity|coach|athlete|pe_teacher|match/.test(key)) return SCHOOL_SPORTS;
  if (/getaway|smuggl|heist|crime|gang|robbery|escape|wheelman/.test(key)) return GETAWAY;
  if (/freight|haul|lorry|truck|logistic|warehouse|shipping|cargo/.test(key)) return FREIGHT;
  if (/ambulance|paramedic|emergency|fire|dispatch|control/.test(key)) return EMERGENCY;
  if (/courier|parcel|post|messenger|delivery|errand/.test(key)) return COURIER;
  return TAXI;
}
