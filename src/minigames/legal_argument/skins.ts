/**
 * Legal Argument — job skins.
 *
 * One hearing room, five decades: a 1950s magistrates' court, a 1970s legal aid office, 1980s
 * commercial chambers, a 2000s employment tribunal and a 2020s data practice. A skin supplies the
 * case pool, wording and palette; it never changes the rules, so the same scoring applies to every
 * skin that uses the `legal_argument` archetype.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';
import { MAGISTRATES_1954 } from './cases1950s';
import { LEGAL_AID_1976 } from './cases1970s';
import { COMMERCIAL_1987 } from './cases1980s';
import { TRIBUNAL_2004 } from './cases2000s';
import { DATA_PRACTICE_2023 } from './cases2020s';

export type LegalSkinId =
  | 'magistrates_1950s'
  | 'legal_aid_1970s'
  | 'commercial_1980s'
  | 'tribunal_2000s'
  | 'digital_2020s';

export interface LegalPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly text: string;
  readonly dim: string;
  readonly card: string;
  readonly cardAlt: string;
  readonly cardText: string;
  readonly cardDim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly line: string;
}

/** One candidate rule or one piece of proof. Exactly one option per list carries `correct`. */
export interface LegalOption {
  readonly title: string;
  readonly detail: string;
  readonly correct?: boolean;
}

export interface LegalChallenge {
  readonly id: string;
  /** Short kind label shown above the case: CHARGE, CLAIM, SUMMONS, DISPUTE, COMPLAINT. */
  readonly issue: string;
  /** The case, charge or opposing claim the player must answer. */
  readonly challenge: string;
  readonly laws: readonly [LegalOption, LegalOption, LegalOption, LegalOption];
  readonly evidence: readonly [LegalOption, LegalOption, LegalOption, LegalOption];
  /** One plain sentence explaining the right rule and the right proof. */
  readonly why: string;
}

export interface LegalSkin {
  readonly id: LegalSkinId;
  readonly venue: string;
  readonly jobId: string;
  readonly jobLabel: string;
  readonly paletteKey: string;
  /** One plain sentence that explains the game. */
  readonly hint: string;
  /** Heading over the rule column. */
  readonly lawLabel: string;
  /** Heading over the evidence column. */
  readonly proofLabel: string;
  /** Label on the submit button. */
  readonly submitLabel: string;
  /** Visible attributes this work exercises. */
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: LegalPalette;
  readonly challenges: readonly LegalChallenge[];
}

const POSTWAR: LegalPalette = {
  bg: '#efe4c8',
  bgDeep: '#dccba6',
  panel: '#e3d5b4',
  text: '#241f16',
  dim: '#6f6553',
  card: '#fbf5e6',
  cardAlt: '#eee3cc',
  cardText: '#1b1710',
  cardDim: '#5d5343',
  accent: '#9a6b2f',
  accentSoft: '#c99a52',
  good: '#2f7d4d',
  warn: '#a8681a',
  bad: '#a93b2c',
  line: '#c2b394',
};

const SEVENTIES: LegalPalette = {
  bg: '#26301f',
  bgDeep: '#1a2115',
  panel: '#333f2a',
  text: '#eef3e2',
  dim: '#b4c0a2',
  card: '#f1ecd8',
  cardAlt: '#e4dec4',
  cardText: '#1b1f14',
  cardDim: '#555c44',
  accent: '#e58f2a',
  accentSoft: '#f2b15c',
  good: '#3f8a54',
  warn: '#c98a1f',
  bad: '#c04a36',
  line: '#4c5a3d',
};

const EIGHTIES: LegalPalette = {
  bg: '#1b2333',
  bgDeep: '#111827',
  panel: '#283349',
  text: '#eef2f8',
  dim: '#a3b0c4',
  card: '#f3f1e8',
  cardAlt: '#e6e2d2',
  cardText: '#171c26',
  cardDim: '#555f70',
  accent: '#d9a13a',
  accentSoft: '#f4c97a',
  good: '#2f7f5c',
  warn: '#b9821f',
  bad: '#c4463b',
  line: '#40506c',
};

const NAUGHTIES: LegalPalette = {
  bg: '#1d2b2f',
  bgDeep: '#131d20',
  panel: '#2a3d42',
  text: '#eaf3f4',
  dim: '#a2b8bc',
  card: '#f2f5f1',
  cardAlt: '#e3eae4',
  cardText: '#14201f',
  cardDim: '#51625f',
  accent: '#2f8fa3',
  accentSoft: '#72c4d4',
  good: '#2f8353',
  warn: '#a87a1f',
  bad: '#bf4537',
  line: '#40585d',
};

const TWENTIES: LegalPalette = {
  bg: '#14181c',
  bgDeep: '#0c0f12',
  panel: '#222a31',
  text: '#eef3f6',
  dim: '#9dabb6',
  card: '#1f272e',
  cardAlt: '#2a343d',
  cardText: '#eef3f6',
  cardDim: '#a9b6c1',
  accent: '#4fb7a8',
  accentSoft: '#8fe0d2',
  good: '#5cc07a',
  warn: '#e0b84a',
  bad: '#e26050',
  line: '#3a4854',
};

export const LEGAL_SKINS: Readonly<Record<LegalSkinId, LegalSkin>> = {
  magistrates_1950s: { ...MAGISTRATES_1954, palette: POSTWAR },
  legal_aid_1970s: { ...LEGAL_AID_1976, palette: SEVENTIES },
  commercial_1980s: { ...COMMERCIAL_1987, palette: EIGHTIES },
  tribunal_2000s: { ...TRIBUNAL_2004, palette: NAUGHTIES },
  digital_2020s: { ...DATA_PRACTICE_2023, palette: TWENTIES },
};

export const LEGAL_SKIN_LIST: readonly LegalSkin[] = Object.values(LEGAL_SKINS);

const DEFAULT_SKIN: LegalSkinId = 'legal_aid_1970s';

/** Choose the workplace from the skin id first, then the job id; unknown ids fall back safely. */
export function resolveLegalSkin(input: Pick<MinigameInput, 'skin'>): LegalSkin {
  const id = input.skin.id.toLowerCase();
  const job = input.skin.jobId.toLowerCase();

  for (const key of Object.keys(LEGAL_SKINS) as LegalSkinId[]) {
    if (id === key || id.startsWith(`${key}_`) || id.endsWith(key)) return LEGAL_SKINS[key];
  }
  const decades: ReadonlyArray<readonly [string, LegalSkinId]> = [
    ['195', 'magistrates_1950s'],
    ['196', 'magistrates_1950s'],
    ['197', 'legal_aid_1970s'],
    ['198', 'commercial_1980s'],
    ['199', 'commercial_1980s'],
    ['200', 'tribunal_2000s'],
    ['201', 'tribunal_2000s'],
    ['202', 'digital_2020s'],
  ];
  for (const [prefix, key] of decades) {
    if (id.includes(prefix)) return LEGAL_SKINS[key];
  }
  if (job === 'barrister' || job === 'commercial_lawyer' || job === 'corporate_lawyer') {
    return LEGAL_SKINS.commercial_1980s;
  }
  if (job === 'duty_solicitor' || job === 'magistrates_clerk') return LEGAL_SKINS.magistrates_1950s;
  if (job === 'employment_lawyer' || job === 'tribunal_advocate') return LEGAL_SKINS.tribunal_2000s;
  if (job === 'data_lawyer' || job === 'privacy_lawyer') return LEGAL_SKINS.digital_2020s;
  return LEGAL_SKINS[DEFAULT_SKIN];
}
