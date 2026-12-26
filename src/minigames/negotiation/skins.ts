/**
 * The Table — which bargain this is. The engine sends a skin id, a job and sometimes the action that led here; this turns
 * them into one of twenty places, each played as one of five quite different games.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type ModeId = 'house' | 'classroom' | 'deal' | 'audition' | 'back_room';
export type PlaceId =
  | 'house' | 'classroom'
  | 'office' | 'transfer' | 'brand' | 'label' | 'settlement' | 'union' | 'embassy' | 'study' | 'campus' | 'startup' | 'appeal' | 'feud'
  | 'theatre' | 'gala' | 'studio' | 'board'
  | 'fence' | 'launder' | 'fraud' | 'protection' | 'syndicate';

export interface NegotiationSkin { readonly id: PlaceId; readonly mode: ModeId; readonly attributes: readonly VisibleAttributeId[] }

const TALK: readonly VisibleAttributeId[] = ['charisma', 'assertiveness', 'empathy'];
const of = (mode: ModeId, attributes: readonly VisibleAttributeId[] = TALK): Omit<NegotiationSkin, 'id'> => ({ mode, attributes });
const PLACES: Readonly<Record<PlaceId, Omit<NegotiationSkin, 'id'>>> = {
  house: of('house', ['charisma', 'assertiveness', 'networking']), classroom: of('classroom', ['publicSpeaking', 'empathy', 'intelligence']),
  office: of('deal'), transfer: of('deal', ['charisma', 'networking', 'assertiveness']), brand: of('deal', ['charisma', 'networking', 'assertiveness']), label: of('deal', ['charisma', 'networking', 'assertiveness']),
  settlement: of('deal', ['languageAptitude', 'assertiveness', 'publicSpeaking']), union: of('deal', ['assertiveness', 'publicSpeaking', 'empathy']), embassy: of('deal', ['charisma', 'empathy', 'languageAptitude']),
  study: of('deal', ['publicSpeaking', 'charisma', 'empathy']), campus: of('deal', ['assertiveness', 'publicSpeaking', 'charisma']), startup: of('deal', ['charisma', 'publicSpeaking', 'networking']),
  appeal: of('deal', ['empathy', 'publicSpeaking', 'stressTolerance']), feud: of('deal', ['charisma', 'assertiveness', 'stressTolerance']),
  theatre: of('audition', ['charisma', 'appearance', 'empathy']), gala: of('audition', ['empathy', 'charisma', 'networking']), studio: of('audition', ['charisma', 'publicSpeaking', 'appearance']), board: of('audition', ['publicSpeaking', 'charisma', 'stressTolerance']),
  fence: of('back_room', ['charisma', 'assertiveness', 'analytical']), launder: of('back_room', ['mathAptitude', 'analytical', 'charisma']), fraud: of('back_room', ['charisma', 'analytical', 'stressTolerance']),
  protection: of('back_room', ['assertiveness', 'charisma', 'courage']), syndicate: of('back_room', ['charisma', 'assertiveness', 'courage']),
};
export const PLACE_IDS = Object.keys(PLACES) as readonly PlaceId[];

const BY_ACTION: Readonly<Record<string, PlaceId>> = {
  crime_launder: 'launder', crime_op_fence: 'fence', crime_op_fraud: 'fraud', crime_op_protection: 'protection', crime_op_syndicate: 'syndicate', prison_appeal: 'appeal',
  fame_audition: 'theatre', fame_comeback: 'theatre', fame_series: 'studio', fame_tv_appearance: 'studio', fame_interview: 'studio', fame_charity: 'gala',
  fame_transfer: 'transfer', fame_collab: 'brand', fame_endorse: 'brand', fame_feud: 'feud', military_commission: 'board', intel_apply: 'board', intel_vetting: 'board',
};
const BY_JOB: Readonly<Record<string, PlaceId>> = { teacher: 'classroom', estate_agent: 'house', lawyer: 'settlement', solicitor: 'settlement', defence_solicitor: 'settlement', docker: 'union', diplomat: 'embassy', fence: 'fence', label_executive: 'label', intern: 'startup', student_debater: 'study', student_councillor: 'study', student_union_officer: 'campus' };
const BY_WORD: readonly (readonly [RegExp, PlaceId])[] = [
  [/campus/, 'campus'], [/school|student|council|debate|prefect/, 'study'], [/class|teach|lesson/, 'classroom'], [/internship|pitch|startup|venture/, 'startup'], [/plea|settle|law|court|chambers/, 'settlement'],
  [/launder|books/, 'launder'], [/protection|rounds/, 'protection'], [/syndicate/, 'syndicate'], [/fraud|scam/, 'fraud'], [/fence|crime|heist|corner|smuggl/, 'fence'], [/appeal|parole|prison/, 'appeal'],
  [/audition|theatre|casting|comeback/, 'theatre'], [/charity|fundrais|gala/, 'gala'], [/tv|series|studio|interview/, 'studio'], [/board|commission|vetting|intel/, 'board'], [/feud/, 'feud'],
  [/record|label|music|showbiz/, 'label'], [/transfer|club|football|sport/, 'transfer'], [/brand|endors|sponsor|collab/, 'brand'], [/union|dock|strike|wage/, 'union'], [/diplom|embassy|treaty/, 'embassy'], [/estate|house|deal_|property/, 'house'],
];
function placeOf(input: Pick<MinigameInput, 'skin' | 'params'>): PlaceId {
  for (const key of ['pathAction', 'card'] as const) { const named = input.params[key]; if (typeof named === 'string' && BY_ACTION[named]) return BY_ACTION[named]; }
  const job = BY_JOB[input.skin.jobId]; if (job) return job;
  for (const words of [input.skin.id, input.skin.jobId]) for (const [pattern, place] of BY_WORD) if (pattern.test(words.toLowerCase())) return place;
  return 'office';
}
export function resolveNegotiationSkin(input: Pick<MinigameInput, 'skin' | 'params'>): NegotiationSkin { const id = placeOf(input); return { id, ...PLACES[id] }; }
