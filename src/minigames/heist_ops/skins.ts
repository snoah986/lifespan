/**
 * Heist Ops — four sides of the same city.
 *
 * Street crime, a syndicate vault job, a laundering network and the detective trying to close the
 * case. Nodes are floorplan/district points; crews are role slots whose match matters.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type HeistSkinId = 'street_hustle' | 'syndicate_heist' | 'turf_launder' | 'detective_case';
export type HeistCrewRole =
  | 'runner'
  | 'lookout'
  | 'hacker'
  | 'muscle'
  | 'driver'
  | 'accountant'
  | 'fixer'
  | 'analyst'
  | 'surveillance'
  | 'field'
  | 'legal';

export interface HeistNodeTemplate {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
  readonly role: HeistCrewRole;
  /** Progress points needed to secure the node. */
  readonly required: number;
  /** 0–1: how much noise and heat the work creates. */
  readonly risk: number;
  readonly loot: number;
  readonly evidence: number;
  /** Normalised floorplan coordinates. */
  readonly x: number;
  readonly y: number;
}

export interface HeistCrewTemplate {
  readonly role: HeistCrewRole;
  readonly label: string;
  readonly defaultName: string;
  readonly skill: number;
}

export interface HeistPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly panelAlt: string;
  readonly map: string;
  readonly mapAlt: string;
  readonly road: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly bad: string;
  readonly warn: string;
  readonly line: string;
  readonly grid: string;
}

export interface HeistSkin {
  readonly id: HeistSkinId;
  readonly venue: string;
  readonly role: string;
  readonly sideLabel: string;
  readonly subtitle: string;
  readonly minSeconds: number;
  readonly maxSeconds: number;
  readonly attributes: readonly VisibleAttributeId[];
  readonly nodes: readonly HeistNodeTemplate[];
  readonly crew: readonly HeistCrewTemplate[];
  readonly phaseLabels: readonly string[];
  readonly specialLabel: string;
  readonly abortLabel: string;
  readonly winLabel: string;
  readonly lossLabel: string;
  readonly caseThreshold: number;
  readonly palette: HeistPalette;
}

const STREET_PALETTE: HeistPalette = {
  bg: '#151311',
  bgDeep: '#0b0a09',
  panel: '#25211d',
  panelAlt: '#322b25',
  map: '#2d2922',
  mapAlt: '#3b342b',
  road: '#5a4d3c',
  text: '#f2e9dc',
  dim: '#b8a990',
  accent: '#d49b4d',
  accentSoft: '#f0ca86',
  good: '#7fb184',
  bad: '#cf6152',
  warn: '#d7ad4e',
  line: '#4b4034',
  grid: '#352e26',
};

const SYNDICATE_PALETTE: HeistPalette = {
  bg: '#11151b',
  bgDeep: '#080b0f',
  panel: '#1d2630',
  panelAlt: '#293641',
  map: '#23303b',
  mapAlt: '#314353',
  road: '#526b7e',
  text: '#edf3f7',
  dim: '#9bafbd',
  accent: '#6eb0d2',
  accentSoft: '#b3ddec',
  good: '#72b88d',
  bad: '#d15e58',
  warn: '#d6ae52',
  line: '#3b4c59',
  grid: '#2a3641',
};

const LAUNDER_PALETTE: HeistPalette = {
  bg: '#151711',
  bgDeep: '#0b0d08',
  panel: '#24291e',
  panelAlt: '#313827',
  map: '#303827',
  mapAlt: '#3e4931',
  road: '#6b7b4d',
  text: '#f0f2e4',
  dim: '#b0b596',
  accent: '#b8b15a',
  accentSoft: '#e2dc95',
  good: '#81b47d',
  bad: '#cd6652',
  warn: '#d6ae4f',
  line: '#4a5339',
  grid: '#343d2c',
};

const DETECTIVE_PALETTE: HeistPalette = {
  bg: '#12161b',
  bgDeep: '#090c10',
  panel: '#1e2832',
  panelAlt: '#2a3743',
  map: '#26333f',
  mapAlt: '#344859',
  road: '#5b7890',
  text: '#edf2f5',
  dim: '#9cacb8',
  accent: '#79a9c9',
  accentSoft: '#b7d8e9',
  good: '#77b18a',
  bad: '#d06458',
  warn: '#d5ad51',
  line: '#3d4e5b',
  grid: '#2b3843',
};

const STREET: HeistSkin = {
  id: 'street_hustle',
  venue: 'BERMONDSEY · NIGHT MARKET',
  role: 'street operator',
  sideLabel: 'CREW',
  subtitle: 'Pick a pocket, boost a van and make the drop before the patrol turns the corner.',
  minSeconds: 30,
  maxSeconds: 45,
  attributes: ['coordination', 'stressTolerance', 'charisma'],
  nodes: [
    { id: 'commuter', label: 'Commuter platform', kind: 'pickpocket', role: 'runner', required: 55, risk: 0.24, loot: 900, evidence: 0, x: 0.19, y: 0.36 },
    { id: 'courier', label: 'Courier van', kind: 'boost', role: 'runner', required: 72, risk: 0.46, loot: 2400, evidence: 0, x: 0.5, y: 0.6 },
    { id: 'drop', label: 'Dockside drop', kind: 'smuggle', role: 'lookout', required: 50, risk: 0.34, loot: 1700, evidence: 0, x: 0.82, y: 0.36 },
    { id: 'patrol', label: 'Patrol sightline', kind: 'sightline', role: 'lookout', required: 45, risk: 0.2, loot: 0, evidence: 0, x: 0.5, y: 0.22 },
  ],
  crew: [
    { role: 'runner', label: 'Runner', defaultName: 'Mara Voss', skill: 72 },
    { role: 'lookout', label: 'Lookout', defaultName: 'Teddy Shaw', skill: 66 },
  ],
  phaseLabels: ['SPOT', 'LIFT', 'DROP'],
  specialLabel: 'SNATCH',
  abortLabel: 'BAIL',
  winLabel: 'CLEAN GETAWAY',
  lossLabel: 'COLLARED',
  caseThreshold: 0,
  palette: STREET_PALETTE,
};

const SYNDICATE: HeistSkin = {
  id: 'syndicate_heist',
  venue: 'KESTREL HOUSE · PRIVATE VAULT',
  role: 'crew lead',
  sideLabel: 'CREW',
  subtitle: 'Four specialists, four security layers, one window before armed response seals the exits.',
  minSeconds: 90,
  maxSeconds: 150,
  attributes: ['analytical', 'coordination', 'stressTolerance', 'charisma'],
  nodes: [
    { id: 'perimeter', label: 'Service perimeter', kind: 'infiltrate', role: 'lookout', required: 70, risk: 0.25, loot: 0, evidence: 80, x: 0.14, y: 0.68 },
    { id: 'cameras', label: 'Camera loop', kind: 'security', role: 'hacker', required: 85, risk: 0.38, loot: 0, evidence: 140, x: 0.33, y: 0.32 },
    { id: 'vault', label: 'Vault door', kind: 'vault', role: 'muscle', required: 110, risk: 0.68, loot: 19000, evidence: 90, x: 0.58, y: 0.56 },
    { id: 'ledger', label: 'Ledger server', kind: 'data', role: 'hacker', required: 90, risk: 0.5, loot: 6500, evidence: 240, x: 0.77, y: 0.3 },
    { id: 'exit', label: 'Loading bay exit', kind: 'escape', role: 'driver', required: 65, risk: 0.3, loot: 0, evidence: 0, x: 0.88, y: 0.72 },
  ],
  crew: [
    { role: 'hacker', label: 'Hacker', defaultName: 'Iris Bell', skill: 82 },
    { role: 'lookout', label: 'Lookout', defaultName: 'Teddy Shaw', skill: 75 },
    { role: 'muscle', label: 'Muscle', defaultName: 'Nico Hale', skill: 78 },
    { role: 'driver', label: 'Driver', defaultName: 'Rook Adeyemi', skill: 70 },
  ],
  phaseLabels: ['SCOPE', 'INFILTRATE', 'CRACK', 'EXFIL'],
  specialLabel: 'CRACK LAYER',
  abortLabel: 'ABORT',
  winLabel: 'VAULT CLEAN',
  lossLabel: 'ARMED RESPONSE',
  caseThreshold: 0,
  palette: SYNDICATE_PALETTE,
};

const LAUNDER: HeistSkin = {
  id: 'turf_launder',
  venue: 'HARBOUR QUARTER · FRONT BUSINESSES',
  role: 'money mover',
  sideLabel: 'CREW',
  subtitle: 'Push dirty cash through the fronts, keep the ledger plausible and cool the heat before audit.',
  minSeconds: 60,
  maxSeconds: 90,
  attributes: ['analytical', 'charisma', 'stressTolerance'],
  nodes: [
    { id: 'takeaway', label: 'Harbour Grill', kind: 'front', role: 'accountant', required: 70, risk: 0.18, loot: 4200, evidence: 0, x: 0.2, y: 0.62 },
    { id: 'carwash', label: 'Blue Line Car Wash', kind: 'front', role: 'accountant', required: 85, risk: 0.32, loot: 7800, evidence: 0, x: 0.42, y: 0.34 },
    { id: 'club', label: 'The Lantern Club', kind: 'front', role: 'fixer', required: 90, risk: 0.48, loot: 11000, evidence: 70, x: 0.65, y: 0.62 },
    { id: 'property', label: 'Kestrel Property', kind: 'shell', role: 'accountant', required: 100, risk: 0.58, loot: 17000, evidence: 100, x: 0.84, y: 0.35 },
    { id: 'audit', label: 'Audit trail', kind: 'audit', role: 'fixer', required: 60, risk: 0.25, loot: 0, evidence: 0, x: 0.5, y: 0.2 },
  ],
  crew: [
    { role: 'accountant', label: 'Accountant', defaultName: 'Mara Voss', skill: 80 },
    { role: 'fixer', label: 'Fixer', defaultName: 'Mister Glass', skill: 74 },
    { role: 'muscle', label: 'Muscle', defaultName: 'Nico Hale', skill: 64 },
  ],
  phaseLabels: ['PLACE', 'LAYER', 'COOL'],
  specialLabel: 'BRIBE / COOL',
  abortLabel: 'CLOSE BOOKS',
  winLabel: 'LEDGER CLEAN',
  lossLabel: 'AUDIT SEIZED',
  caseThreshold: 0,
  palette: LAUNDER_PALETTE,
};

const DETECTIVE: HeistSkin = {
  id: 'detective_case',
  venue: 'METROPOLITAN POLICE · CASE ROOM',
  role: 'detective',
  sideLabel: 'UNIT',
  subtitle: 'Work the real case: surveillance, warrants and forensic matches until the file is arrestable.',
  minSeconds: 60,
  maxSeconds: 120,
  attributes: ['analytical', 'memory', 'empathy', 'stressTolerance'],
  nodes: [
    { id: 'cctv', label: 'CCTV canvass', kind: 'surveillance', role: 'surveillance', required: 75, risk: 0.14, loot: 0, evidence: 190, x: 0.18, y: 0.36 },
    { id: 'forensics', label: 'Forensic match', kind: 'forensics', role: 'analyst', required: 85, risk: 0.2, loot: 0, evidence: 250, x: 0.4, y: 0.66 },
    { id: 'informant', label: 'Informant tip', kind: 'informant', role: 'field', required: 70, risk: 0.42, loot: 0, evidence: 170, x: 0.63, y: 0.35 },
    { id: 'warrant', label: 'Warrant application', kind: 'warrant', role: 'legal', required: 80, risk: 0.3, loot: 0, evidence: 210, x: 0.8, y: 0.64 },
    { id: 'raid', label: 'Arrest raid', kind: 'raid', role: 'field', required: 100, risk: 0.66, loot: 0, evidence: 320, x: 0.51, y: 0.18 },
  ],
  crew: [
    { role: 'analyst', label: 'Analyst', defaultName: 'DS Voss', skill: 82 },
    { role: 'surveillance', label: 'Surveillance', defaultName: 'DC Reed', skill: 76 },
    { role: 'field', label: 'Field officer', defaultName: 'DS Hale', skill: 74 },
    { role: 'legal', label: 'Case lawyer', defaultName: 'Ms Bell', skill: 70 },
  ],
  phaseLabels: ['INTAKE', 'SURVEILLANCE', 'FORENSICS', 'WARRANT', 'ARREST'],
  specialLabel: 'FILE WARRANT',
  abortLabel: 'CLOSE CASE',
  winLabel: 'ARRESTABLE FILE',
  lossLabel: 'CASE COLLAPSED',
  caseThreshold: 520,
  palette: DETECTIVE_PALETTE,
};

export const HEIST_SKINS: Readonly<Record<HeistSkinId, HeistSkin>> = {
  street_hustle: STREET,
  syndicate_heist: SYNDICATE,
  turf_launder: LAUNDER,
  detective_case: DETECTIVE,
};

export function resolveHeistSkin(input: MinigameInput): HeistSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/detective|police|investigat|custody|case_room|met_|nypd/.test(key)) return DETECTIVE;
  if (/launder|turf|front|bookmak|account|money|shell/.test(key)) return LAUNDER;
  if (/heist|vault|syndicate|crew|art|warehouse|robbery/.test(key)) return SYNDICATE;
  if (/street|pickpocket|boost|smuggl|hustle|market|lookout/.test(key)) return STREET;
  return STREET;
}
