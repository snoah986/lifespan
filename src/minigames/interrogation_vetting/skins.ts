/**
 * Interrogation & Vetting — room books.
 *
 * One pressure model, four rooms: a police caution interview, a security clearance board, a press
 * ambush and a parliamentary back room where votes are traded for favours. Prompts can carry proof;
 * stances trade consistency, stress and suspicion.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type InterrogationSkinId =
  | 'police_interview'
  | 'security_vetting'
  | 'press_sting'
  | 'backroom_lobby'
  | 'parole_board';
export type InterrogationStance =
  | 'no_comment'
  | 'measured_truth'
  | 'deflect'
  | 'calculated_bluff'
  | 'bluff'
  | 'trade_favor';

export interface InterrogationPrompt {
  readonly id: string;
  readonly text: string;
  readonly kind: string;
  /** True when the investigator can produce hard proof, making a bluff very likely to fail. */
  readonly hasProof: boolean;
  /** 0–1: how hard the question is to deflect or bluff past. */
  readonly pressure: number;
  /** What the investigator is holding, shown as a tag in the room. */
  readonly proofHint: string;
}

export interface InterrogationPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly panelAlt: string;
  readonly wall: string;
  readonly wallLight: string;
  readonly table: string;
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

export interface InterrogationSkin {
  readonly id: InterrogationSkinId;
  readonly venue: string;
  readonly role: string;
  readonly subjectLabel: string;
  readonly subtitle: string;
  readonly winLabel: string;
  readonly lossLabel: string;
  readonly attributes: readonly VisibleAttributeId[];
  readonly prompts: readonly InterrogationPrompt[];
  readonly palette: InterrogationPalette;
}

const PAROLE_PALETTE: InterrogationPalette = {
  bg: '#131714',
  bgDeep: '#0a0d0b',
  panel: '#1f2721',
  panelAlt: '#2b352e',
  wall: '#33413a',
  wallLight: '#5a6a61',
  table: '#4a3f30',
  text: '#edf2ec',
  dim: '#9fb0a4',
  accent: '#8aa79b',
  accentSoft: '#c3d7cd',
  good: '#7fb08a',
  bad: '#c96355',
  warn: '#d5ad55',
  line: '#3a4a41',
  grid: '#28332d',
};

const POLICE_PALETTE: InterrogationPalette = {
  bg: '#12161b',
  bgDeep: '#0a0d10',
  panel: '#202831',
  panelAlt: '#2b3641',
  wall: '#34404a',
  wallLight: '#55636d',
  table: '#4a3d32',
  text: '#eef2f4',
  dim: '#9aabb6',
  accent: '#6fa8c9',
  accentSoft: '#b2d7e8',
  good: '#78b28b',
  bad: '#cc6457',
  warn: '#d3ab55',
  line: '#3a4852',
  grid: '#27323b',
};

const VETTING_PALETTE: InterrogationPalette = {
  bg: '#121814',
  bgDeep: '#0a0f0b',
  panel: '#1e2a22',
  panelAlt: '#2a392f',
  wall: '#35453a',
  wallLight: '#5a6d5d',
  table: '#4a4231',
  text: '#edf4ec',
  dim: '#9fb3a2',
  accent: '#7bb48d',
  accentSoft: '#bce0c6',
  good: '#78b28b',
  bad: '#c96455',
  warn: '#d2ad55',
  line: '#3a4c3f',
  grid: '#28382e',
};

const PRESS_PALETTE: InterrogationPalette = {
  bg: '#18120f',
  bgDeep: '#0e0a08',
  panel: '#2a1f19',
  panelAlt: '#382a22',
  wall: '#4a352b',
  wallLight: '#765345',
  table: '#4a3a2d',
  text: '#f7ede4',
  dim: '#bca797',
  accent: '#d47a4d',
  accentSoft: '#f0b88e',
  good: '#7fb18a',
  bad: '#cf5b50',
  warn: '#d6ad54',
  line: '#4c392e',
  grid: '#34261e',
};

const BACKROOM_PALETTE: InterrogationPalette = {
  bg: '#17120f',
  bgDeep: '#0c0907',
  panel: '#2a211a',
  panelAlt: '#3a2d22',
  wall: '#43301f',
  wallLight: '#6d5231',
  table: '#3f2b1c',
  text: '#f6eee2',
  dim: '#b9a68b',
  accent: '#c9a03c',
  accentSoft: '#efd08c',
  good: '#7fb08a',
  bad: '#c95c4c',
  warn: '#d4a746',
  line: '#4a3724',
  grid: '#31261a',
};

const POLICE: InterrogationSkin = {
  id: 'police_interview',
  venue: 'METROPOLITAN POLICE · INTERVIEW ROOM 3',
  role: 'duty solicitor',
  subjectLabel: 'client',
  subtitle: 'A caution interview under the Met or NYPD: protect the record without lying for it.',
  winLabel: 'RELEASED WITHOUT CHARGE',
  lossLabel: 'CHARGED',
  attributes: ['analytical', 'stressTolerance', 'memory', 'publicSpeaking'],
  prompts: [
    { id: 'timeline', text: 'Where were you between 22:40 and 23:20?', kind: 'timeline', hasProof: false, pressure: 0.5, proofHint: 'timeline' },
    { id: 'cell', text: 'Your phone puts you at the lock-up. Explain.', kind: 'evidence', hasProof: true, pressure: 0.82, proofHint: 'cell-site records' },
    { id: 'call', text: 'Why did you call your brother at 23:12?', kind: 'motive', hasProof: false, pressure: 0.62, proofHint: 'call log' },
    { id: 'witness', text: 'A witness says you ran from the yard.', kind: 'witness', hasProof: true, pressure: 0.76, proofHint: 'witness statement' },
    { id: 'closing', text: 'Is there anything you want to add?', kind: 'closing', hasProof: false, pressure: 0.34, proofHint: 'open question' },
  ],
  palette: POLICE_PALETTE,
};

const VETTING: InterrogationSkin = {
  id: 'security_vetting',
  venue: 'CABINET OFFICE · DEVELOPED VETTING',
  role: 'vetting officer',
  subjectLabel: 'candidate',
  subtitle: 'MI5-style clearance interviews: explain the gaps before the board fills them in.',
  winLabel: 'CLEARANCE GRANTED',
  lossLabel: 'CLEARANCE REFUSED',
  attributes: ['analytical', 'memory', 'stressTolerance', 'charisma'],
  prompts: [
    { id: 'istanbul', text: 'You omitted a 2019 trip to Istanbul.', kind: 'travel', hasProof: true, pressure: 0.8, proofHint: 'border records' },
    { id: 'partner', text: 'Who introduced you to your current partner?', kind: 'association', hasProof: false, pressure: 0.5, proofHint: 'associations' },
    { id: 'deposits', text: 'Your accounts show unexplained deposits.', kind: 'finance', hasProof: true, pressure: 0.86, proofHint: 'bank statements' },
    { id: 'approach', text: 'Have you ever been approached by a foreign service?', kind: 'loyalty', hasProof: false, pressure: 0.7, proofHint: 'disclosure' },
    { id: 'gap', text: 'Explain the gap in your employment history.', kind: 'timeline', hasProof: false, pressure: 0.56, proofHint: 'CV and references' },
  ],
  palette: VETTING_PALETTE,
};

const PRESS: InterrogationSkin = {
  id: 'press_sting',
  venue: 'PARK LANE HOTEL · AMBUSH',
  role: 'media target',
  subjectLabel: 'you',
  subtitle: 'An investigative journalist has the documents and the door is already closing.',
  winLabel: 'STORY KILLED',
  lossLabel: 'SPLASHED ACROSS PAGE ONE',
  attributes: ['publicSpeaking', 'charisma', 'stressTolerance', 'memory'],
  prompts: [
    { id: 'recording', text: 'We have a recording of the meeting.', kind: 'evidence', hasProof: true, pressure: 0.9, proofHint: 'audio recording' },
    { id: 'payment', text: 'Did you approve the payment?', kind: 'money', hasProof: false, pressure: 0.7, proofHint: 'payment trail' },
    { id: 'colleague', text: 'Your colleague says you knew.', kind: 'witness', hasProof: false, pressure: 0.66, proofHint: 'source' },
    { id: 'form', text: 'Why did you lie on the disclosure form?', kind: 'evidence', hasProof: true, pressure: 0.84, proofHint: 'signed form' },
    { id: 'last', text: 'Last chance to comment.', kind: 'closing', hasProof: false, pressure: 0.4, proofHint: 'deadline' },
  ],
  palette: PRESS_PALETTE,
};

const BACKROOM: InterrogationSkin = {
  id: 'backroom_lobby',
  venue: 'COMMITTEE ROOM 14 · WHIP’S OFFICE',
  role: 'party whip',
  subjectLabel: 'whip',
  subtitle: 'A back room, a draft bill and a vote that has to be found by Thursday.',
  winLabel: 'VOTE WHIPPED',
  lossLabel: 'REFERRED TO THE COMMISSIONER',
  attributes: ['publicSpeaking', 'charisma', 'analytical', 'stressTolerance'],
  prompts: [
    { id: 'clause', text: 'Clause four was rewritten overnight. Who asked?', kind: 'clause', hasProof: true, pressure: 0.78, proofHint: 'draft bill with tracked changes' },
    { id: 'whipcount', text: 'Your whipping list does not match the division record.', kind: 'vote', hasProof: true, pressure: 0.84, proofHint: 'division list' },
    { id: 'donor', text: 'The donor was in the room before the vote. Why?', kind: 'money', hasProof: false, pressure: 0.72, proofHint: 'donation register' },
    { id: 'union', text: 'The union delivered its block. What did you promise?', kind: 'favour', hasProof: false, pressure: 0.66, proofHint: 'union delegation note' },
    { id: 'quid', text: 'A colleague says there was a trade. Was there?', kind: 'quid_pro_quo', hasProof: false, pressure: 0.8, proofHint: 'colleague statement' },
    { id: 'press', text: 'The lobby correspondent has the ledger. Comment?', kind: 'closing', hasProof: true, pressure: 0.9, proofHint: 'ledger copy' },
  ],
  palette: BACKROOM_PALETTE,
};

const PAROLE_BOARD: InterrogationSkin = {
  id: 'parole_board',
  venue: 'PAROLE BOARD · HEARING ROOM 2',
  role: "prisoner's advocate",
  subjectLabel: 'applicant',
  subtitle: 'A release hearing: hold the applicant’s story together while the board tests the plan.',
  winLabel: 'RELEASE GRANTED',
  lossLabel: 'PAROLE DENIED',
  attributes: ['empathy', 'publicSpeaking', 'stressTolerance', 'memory'],
  prompts: [
    { id: 'contact', text: 'The victim asked for no contact. Why should we lift that?', kind: 'contact', hasProof: false, pressure: 0.5, proofHint: 'victim statement' },
    { id: 'address', text: 'You have no approved address. Where do you sleep on release?', kind: 'support', hasProof: true, pressure: 0.78, proofHint: 'hostel letter' },
    { id: 'tests', text: 'Two missed drug tests in six months. Explain the gaps.', kind: 'compliance', hasProof: true, pressure: 0.84, proofHint: 'testing log' },
    { id: 'associate', text: 'Your co-defendant has been writing to you.', kind: 'association', hasProof: true, pressure: 0.8, proofHint: 'mail log' },
    { id: 'work', text: 'The garage offer is still unconfirmed. What happens if it falls through?', kind: 'work', hasProof: false, pressure: 0.62, proofHint: 'employer reference' },
    { id: 'why', text: 'Why should the board believe you will not reoffend?', kind: 'closing', hasProof: false, pressure: 0.44, proofHint: 'risk assessment' },
  ],
  palette: PAROLE_PALETTE,
};

export const INTERROGATION_SKINS: Readonly<Record<InterrogationSkinId, InterrogationSkin>> = {
  police_interview: POLICE,
  security_vetting: VETTING,
  press_sting: PRESS,
  backroom_lobby: BACKROOM,
  parole_board: PAROLE_BOARD,
};

export function resolveInterrogationSkin(input: MinigameInput): InterrogationSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/parole|release_board|resettlement|probation|prison_board|licence_hearing/.test(key)) return PAROLE_BOARD;
  if (/press|sting|journalist|ambush|reporter|media|hotel|tabloid/.test(key)) return PRESS;
  if (/vetting|mi5|cabinet|clearance|security|official_secret|dv_|background/.test(key)) return VETTING;
  if (/backroom|lobby|whip|parliament|westminster|minister|committee|union_vote|donor|vote|bill|clause|councillor/.test(key))
    return BACKROOM;
  if (/police|met_|nypd|interview|caution|solicitor|detective|custody/.test(key)) return POLICE;
  return POLICE;
}

export function stanceLabel(stance: InterrogationStance): string {
  switch (stance) {
    case 'no_comment':
      return 'NO COMMENT';
    case 'measured_truth':
      return 'MEASURED TRUTH';
    case 'deflect':
      return 'DEFLECT';
    case 'calculated_bluff':
      return 'CALCULATED BLUFF';
    case 'bluff':
      return 'BOLD BLUFF';
    case 'trade_favor':
      return 'TRADE FAVOR';
  }
}
