/**
 * Negotiation — context skins.
 *
 * One leverage-and-patience table, four rooms: a pay review, a union bargaining table, a property
 * deal and a diplomatic summit. Skins change the counterpart, the four issues and the colours.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type NegotiationSkinId = 'salary' | 'union' | 'deal' | 'diplomacy';
export type IssueKey = 'pay' | 'terms' | 'timeline' | 'prestige';
export const ISSUE_KEYS = ['pay', 'terms', 'timeline', 'prestige'] as const;

export interface NegotiationPalette {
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

export interface NegotiationSkin {
  readonly id: NegotiationSkinId;
  readonly venue: string;
  readonly counterpartRole: string;
  readonly counterparts: readonly string[];
  readonly issueLabels: Readonly<Record<IssueKey, string>>;
  readonly packageNoun: string;
  readonly closeLabel: string;
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: NegotiationPalette;
}

const SALARY: NegotiationSkin = {
  id: 'salary',
  venue: 'PAY REVIEW · STAFF OFFICE',
  counterpartRole: 'your head of department',
  counterparts: ['Mr Pettifer', 'Mrs Achebe', 'Dr Hollis', 'Miss Bray'],
  issueLabels: {
    pay: 'Salary',
    terms: 'Grade & title',
    timeline: 'Start date',
    prestige: 'Office & perks',
  },
  packageNoun: 'package',
  closeLabel: 'Shake on it',
  attributes: ['charisma', 'empathy', 'publicSpeaking'],
  palette: {
    bg: '#20261f',
    bgDeep: '#151a15',
    panel: '#2d352b',
    panelAlt: '#374033',
    ink: '#151a15',
    text: '#eef2e6',
    dim: '#a6b09b',
    accent: '#c9a24a',
    accentSoft: '#e7cd91',
    good: '#6fae74',
    warn: '#d9ae45',
    bad: '#c96050',
    line: '#48543f',
  },
};

const UNION: NegotiationSkin = {
  id: 'union',
  venue: 'BARGAINING ROOM · UNION HALL',
  counterpartRole: 'the management negotiator',
  counterparts: ['Mr Cadwallader', 'Ms Rennie', 'Mr Okonjo', 'Mrs Tull'],
  issueLabels: {
    pay: 'Wages',
    terms: 'Hours & conditions',
    timeline: 'Back pay date',
    prestige: 'Recognition',
  },
  packageNoun: 'settlement',
  closeLabel: 'Sign the terms',
  attributes: ['charisma', 'publicSpeaking', 'stressTolerance'],
  palette: {
    bg: '#241d1b',
    bgDeep: '#171211',
    panel: '#342926',
    panelAlt: '#40322e',
    ink: '#171211',
    text: '#f2e9e5',
    dim: '#b5a09a',
    accent: '#c56a3d',
    accentSoft: '#e7a47f',
    good: '#66a971',
    warn: '#d4a342',
    bad: '#c34b3d',
    line: '#55423d',
  },
};

const DEAL: NegotiationSkin = {
  id: 'deal',
  venue: 'DEAL ROOM · ESTATE OFFICE',
  counterpartRole: 'the vendor’s agent',
  counterparts: ['Mr Vance', 'Ms Okafor', 'Mr Lyle', 'Mrs Danforth'],
  issueLabels: {
    pay: 'Price',
    terms: 'Inclusions',
    timeline: 'Completion date',
    prestige: 'Publicity',
  },
  packageNoun: 'deal',
  closeLabel: 'Exchange contracts',
  attributes: ['charisma', 'analytical', 'stressTolerance'],
  palette: {
    bg: '#1c2530',
    bgDeep: '#121920',
    panel: '#283441',
    panelAlt: '#334150',
    ink: '#121920',
    text: '#e9f0f6',
    dim: '#9cadbd',
    accent: '#b08a52',
    accentSoft: '#dcc094',
    good: '#5da67e',
    warn: '#d0a544',
    bad: '#c35447',
    line: '#41505e',
  },
};

const DIPLOMACY: NegotiationSkin = {
  id: 'diplomacy',
  venue: 'SUMMIT ROOM · FOREIGN OFFICE',
  counterpartRole: 'the opposing envoy',
  counterparts: ['Ambassador Voss', 'Minister Arian', 'Envoy Kade', 'Secretary Ilan'],
  issueLabels: {
    pay: 'Sanctions relief',
    terms: 'Border terms',
    timeline: 'Withdrawal timetable',
    prestige: 'Joint communiqué',
  },
  packageNoun: 'accord',
  closeLabel: 'Initial the accord',
  attributes: ['charisma', 'publicSpeaking', 'intelligence'],
  palette: {
    bg: '#1a2827',
    bgDeep: '#101a19',
    panel: '#253634',
    panelAlt: '#304542',
    ink: '#101a19',
    text: '#e8f1ef',
    dim: '#9eb2ae',
    accent: '#b99754',
    accentSoft: '#deca98',
    good: '#5ba68e',
    warn: '#d2a847',
    bad: '#c15448',
    line: '#3f5450',
  },
};

export const NEGOTIATION_SKINS: Readonly<Record<NegotiationSkinId, NegotiationSkin>> = {
  salary: SALARY,
  union: UNION,
  deal: DEAL,
  diplomacy: DIPLOMACY,
};

/** Skin id/job id → the room this session is set in. Unknown rooms fall back to a pay review. */
export function resolveNegotiationSkin(input: MinigameInput): NegotiationSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/union|strike|worker|steward|labour|labor|collective/.test(key)) return UNION;
  if (/estate|property|business|deal|agent|developer|merger|sale|broker|vendor/.test(key)) return DEAL;
  if (/diplomat|politic|ministry|embassy|envoy|ambassador|summit|foreign|states?man/.test(key)) return DIPLOMACY;
  return SALARY;
}
