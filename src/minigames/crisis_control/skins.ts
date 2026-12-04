/**
 * Crisis Control — path and role skins.
 *
 * One incident board, four rooms: a getaway safehouse, a celebrity scandal, a military operations
 * room and a corporate war room. Skins change the vocabulary, the crew and the colours, never the
 * rules.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type CrisisSkinId = 'crime' | 'fame' | 'ops' | 'executive';
export type CrisisKind = 'heat' | 'press' | 'perimeter' | 'liquidity';
export const CRISIS_KINDS = ['heat', 'press', 'perimeter', 'liquidity'] as const;

export interface CrisisPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly panelAlt: string;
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

export interface CrisisSkin {
  readonly id: CrisisSkinId;
  readonly venue: string;
  readonly role: string;
  readonly crewNoun: string;
  readonly dispatchLabel: string;
  readonly recallLabel: string;
  readonly incidentLabels: Readonly<Record<CrisisKind, string>>;
  readonly roster: readonly string[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: CrisisPalette;
}

const CRIME: CrisisSkin = {
  id: 'crime',
  venue: 'SAFEHOUSE · 02:14',
  role: 'the crew',
  crewNoun: 'crew',
  dispatchLabel: 'Send them in',
  recallLabel: 'Pull them out',
  incidentLabels: {
    heat: 'Police heat',
    press: 'Loose lips',
    perimeter: 'Perimeter',
    liquidity: 'Getaway cash',
  },
  roster: ['Mags', 'Tiny', 'Nell', 'The Vicar', 'Sable'],
  attributes: ['coordination', 'stressTolerance', 'charisma'],
  palette: {
    bg: '#241b1b',
    bgDeep: '#171010',
    panel: '#332525',
    panelAlt: '#402d2d',
    ink: '#180f0f',
    text: '#f4e9e2',
    dim: '#b7a49a',
    accent: '#d8664a',
    accentSoft: '#efa88f',
    good: '#7fae6f',
    warn: '#d9ae45',
    bad: '#d24b3f',
    line: '#55403a',
  },
};

const FAME: CrisisSkin = {
  id: 'fame',
  venue: 'THE PENTHOUSE · AWARDS NIGHT',
  role: 'your publicist',
  crewNoun: 'fixers',
  dispatchLabel: 'Put them on it',
  recallLabel: 'Stand down',
  incidentLabels: {
    heat: 'Tabloid heat',
    press: 'Press leak',
    perimeter: 'Brand safety',
    liquidity: 'Sponsor flight',
  },
  roster: ['Jules', 'Priya', 'Marty', 'Sasha', 'Bea'],
  attributes: ['publicSpeaking', 'charisma', 'resilience'],
  palette: {
    bg: '#271c2b',
    bgDeep: '#18111c',
    panel: '#37273c',
    panelAlt: '#452f4b',
    ink: '#1a111d',
    text: '#f5e9f4',
    dim: '#bda7bf',
    accent: '#c86aa8',
    accentSoft: '#e9a8d1',
    good: '#8bb87f',
    warn: '#d9ae45',
    bad: '#d2526b',
    line: '#573f5c',
  },
};

const OPS: CrisisSkin = {
  id: 'ops',
  venue: 'OPS ROOM · 04:00',
  role: 'the duty officer',
  crewNoun: 'operators',
  dispatchLabel: 'Deploy',
  recallLabel: 'Recall',
  incidentLabels: {
    heat: 'Signal trace',
    press: 'Intel leak',
    perimeter: 'Perimeter breach',
    liquidity: 'Supply lines',
  },
  roster: ['Kestrel', 'Moss', 'Tarn', 'Vale', 'Wren'],
  attributes: ['analytical', 'stressTolerance', 'coordination'],
  palette: {
    bg: '#182225',
    bgDeep: '#0f1618',
    panel: '#233135',
    panelAlt: '#2c3d42',
    ink: '#0d1517',
    text: '#e4f1ef',
    dim: '#9db2af',
    accent: '#4fa89a',
    accentSoft: '#8fd4c7',
    good: '#78b58a',
    warn: '#d6b04c',
    bad: '#cf5d54',
    line: '#3b5054',
  },
};

const EXECUTIVE: CrisisSkin = {
  id: 'executive',
  venue: 'WAR ROOM · 07:30',
  role: 'the board',
  crewNoun: 'team',
  dispatchLabel: 'Assign',
  recallLabel: 'Stand down',
  incidentLabels: {
    heat: 'Regulatory heat',
    press: 'Press leak',
    perimeter: 'Security breach',
    liquidity: 'Liquidity run',
  },
  roster: ['Adeyemi', 'Roth', 'Kwan', 'Baptiste', 'Hale'],
  attributes: ['analytical', 'charisma', 'resilience'],
  palette: {
    bg: '#20211d',
    bgDeep: '#141511',
    panel: '#2c2e27',
    panelAlt: '#373a30',
    ink: '#14150f',
    text: '#f1f0e4',
    dim: '#adae9c',
    accent: '#c4a04e',
    accentSoft: '#e7cb8d',
    good: '#84ab6f',
    warn: '#d9ae45',
    bad: '#c8604d',
    line: '#4a4c3e',
  },
};

export const CRISIS_SKINS: Readonly<Record<CrisisSkinId, CrisisSkin>> = {
  crime: CRIME,
  fame: FAME,
  ops: OPS,
  executive: EXECUTIVE,
};

/** Skin id/job id → the room this session is set in. Unknown rooms fall back to an ops desk. */
export function resolveCrisisSkin(input: MinigameInput): CrisisSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/crime|heist|gang|thief|thieves|smuggl|mob|safehouse|getaway|burglar|fence|con_?artist/.test(key)) return CRIME;
  if (/fame|actor|actress|singer|celebrity|star|influencer|model|musician|publicist|media|showbiz/.test(key)) return FAME;
  if (/military|intel|spy|soldier|army|navy|pilot|operative|command|defen[cs]e|security|marine|agent/.test(key)) return OPS;
  if (/executive|finance|bank|ceo|cfo|invest|trader|board|corporate|market|fund|econom/.test(key)) return EXECUTIVE;
  return OPS;
}
