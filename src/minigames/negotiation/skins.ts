/**
 * Negotiation — context skins.
 *
 * One leverage-and-patience table, four rooms: a pay review, a union bargaining table, a property
 * deal and a diplomatic summit. Skins change the counterpart, the four issues and the colours.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type NegotiationSkinId = 'salary' | 'union' | 'deal' | 'diplomacy' | 'school_politics' | 'campus_pitch' | 'crime_deal' | 'showbiz';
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


const SCHOOL_POLITICS: NegotiationSkin = {
  id: 'school_politics',
  venue: 'DEBATE HALL · LUNCH BREAK',
  counterpartRole: 'the head prefect',
  counterparts: ['Priya Shah', 'Tom Bexley', 'Aisha Noor', 'Ben Clary'],
  issueLabels: {
    pay: 'Committee seat',
    terms: 'Motion wording',
    timeline: 'Speaking order',
    prestige: 'Badge & title',
  },
  packageNoun: 'motion',
  closeLabel: 'Call the vote',
  attributes: ['charisma', 'publicSpeaking', 'analytical'],
  palette: {
    bg: '#1d2633',
    bgDeep: '#131a23',
    panel: '#293443',
    panelAlt: '#344253',
    ink: '#111821',
    text: '#eaf0f7',
    dim: '#9eafc1',
    accent: '#c7a34d',
    accentSoft: '#e8ce91',
    good: '#5fa77d',
    warn: '#d4a944',
    bad: '#c4544a',
    line: '#405064',
  },
};

const CAMPUS_PITCH: NegotiationSkin = {
  id: 'campus_pitch',
  venue: 'STUDENT UNION · PITCH PACK',
  counterpartRole: 'the union officer',
  counterparts: ['Maya Osei', 'Liam Frost', 'Noor Haddad', 'Kit Danvers'],
  issueLabels: {
    pay: 'Bursary',
    terms: 'Internship terms',
    timeline: 'Start date',
    prestige: 'Mentor & desk',
  },
  packageNoun: 'pitch',
  closeLabel: 'Sign the offer',
  attributes: ['charisma', 'analytical', 'publicSpeaking'],
  palette: {
    bg: '#182b2c',
    bgDeep: '#0f1c1d',
    panel: '#233b3c',
    panelAlt: '#2d494a',
    ink: '#0c1819',
    text: '#e7f4f2',
    dim: '#9ab6b3',
    accent: '#4fb0a3',
    accentSoft: '#8fd9cd',
    good: '#64b57d',
    warn: '#d4b04a',
    bad: '#c85a4c',
    line: '#365455',
  },
};

const CRIME_DEAL: NegotiationSkin = {
  id: 'crime_deal',
  venue: 'BACK ROOM · NO NAMES',
  counterpartRole: 'the fence',
  counterparts: ['Margo Vane', 'Silas Crowe', 'Nadia Pike', 'Uncle Ray'],
  issueLabels: {
    pay: 'Your cut',
    terms: 'Protection',
    timeline: 'Drop date',
    prestige: 'Territory',
  },
  packageNoun: 'arrangement',
  closeLabel: 'Shake on it',
  attributes: ['charisma', 'stressTolerance', 'analytical'],
  palette: {
    bg: '#291b1c',
    bgDeep: '#190f10',
    panel: '#3a2728',
    panelAlt: '#483132',
    ink: '#170d0e',
    text: '#f3e6e3',
    dim: '#bda19d',
    accent: '#c17a3d',
    accentSoft: '#e2b084',
    good: '#6ba774',
    warn: '#d3a13f',
    bad: '#ce4b43',
    line: '#553b3a',
  },
};

const SHOWBIZ: NegotiationSkin = {
  id: 'showbiz',
  venue: 'LABEL OFFICE · AFTER HOURS',
  counterpartRole: 'the label executive',
  counterparts: ['Viv Mercer', 'Dorian Blake', 'Tess Aluko', 'Marty Gold'],
  issueLabels: {
    pay: 'Advance',
    terms: 'Royalties',
    timeline: 'Release date',
    prestige: 'Creative control',
  },
  packageNoun: 'contract',
  closeLabel: 'Sign the deal',
  attributes: ['charisma', 'publicSpeaking', 'empathy'],
  palette: {
    bg: '#2a1b2f',
    bgDeep: '#1a101e',
    panel: '#3b2742',
    panelAlt: '#4a3153',
    ink: '#180e1c',
    text: '#f4e8f6',
    dim: '#c0a6c6',
    accent: '#d06aa4',
    accentSoft: '#efa9cf',
    good: '#6fb18a',
    warn: '#d8b04a',
    bad: '#d24d6b',
    line: '#563c60',
  },
};

export const NEGOTIATION_SKINS: Readonly<Record<NegotiationSkinId, NegotiationSkin>> = {
  salary: SALARY,
  union: UNION,
  deal: DEAL,
  diplomacy: DIPLOMACY,
  school_politics: SCHOOL_POLITICS,
  campus_pitch: CAMPUS_PITCH,
  crime_deal: CRIME_DEAL,
  showbiz: SHOWBIZ,
};

/** Skin id/job id → the room this session is set in. Unknown rooms fall back to a pay review. */
export function resolveNegotiationSkin(input: MinigameInput): NegotiationSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/fence|cartel|plea|crime|racket|launder|smuggl|heist/.test(key)) return CRIME_DEAL;
  if (/record|label|brand|endorse|studio|tour|film|music|showbiz/.test(key)) return SHOWBIZ;
  if (/campus|college|university|internship|graduate/.test(key)) return CAMPUS_PITCH;
  if (/debate|student_council|school|pupil|prefect/.test(key)) return SCHOOL_POLITICS;
  if (/union|strike|worker|steward|labour|labor|collective/.test(key)) return UNION;
  if (/estate|property|business|deal|agent|developer|merger|sale|broker|vendor/.test(key)) return DEAL;
  if (/diplomat|politic|ministry|embassy|envoy|ambassador|summit|foreign|states?man/.test(key)) return DIPLOMACY;
  return SALARY;
}
