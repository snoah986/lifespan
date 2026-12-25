/**
 * The Room — which conversation this is. The engine sends a skin id, a job and sometimes the action that led here;
 * this turns them into one of nine occasions, each played in one of four quite different modes.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type ModeId = 'room' | 'press' | 'doorstep' | 'corridor';
export type VenueId = 'police' | 'vetting' | 'intel' | 'board' | 'parole' | 'sting' | 'feud' | 'junket' | 'doorstep' | 'corridor';
/** The five rooms the rest of the game knows by name. */
export type InterrogationSkinId = 'police_interview' | 'security_vetting' | 'press_sting' | 'backroom_lobby' | 'parole_board';

export interface InterrogationSkin {
  readonly id: InterrogationSkinId;
  readonly venue: VenueId;
  readonly mode: ModeId;
  /** You sit beside somebody else and steer them: their sleeve, their wrist, their answers. */
  readonly beside: boolean;
  readonly attributes: readonly VisibleAttributeId[];
}

const OF_VENUE: Readonly<Record<VenueId, Omit<InterrogationSkin, 'venue' | 'beside'>>> = {
  police: { id: 'police_interview', mode: 'room', attributes: ['analytical', 'stressTolerance', 'memory', 'publicSpeaking'] },
  vetting: { id: 'security_vetting', mode: 'room', attributes: ['analytical', 'memory', 'stressTolerance', 'charisma'] },
  intel: { id: 'security_vetting', mode: 'room', attributes: ['analytical', 'memory', 'stressTolerance', 'charisma'] },
  board: { id: 'security_vetting', mode: 'room', attributes: ['memory', 'stressTolerance', 'charisma', 'publicSpeaking'] },
  parole: { id: 'parole_board', mode: 'room', attributes: ['empathy', 'publicSpeaking', 'stressTolerance', 'memory'] },
  sting: { id: 'press_sting', mode: 'press', attributes: ['publicSpeaking', 'charisma', 'stressTolerance', 'memory'] },
  feud: { id: 'press_sting', mode: 'press', attributes: ['publicSpeaking', 'charisma', 'stressTolerance', 'memory'] },
  junket: { id: 'press_sting', mode: 'press', attributes: ['publicSpeaking', 'charisma', 'stressTolerance', 'memory'] },
  doorstep: { id: 'press_sting', mode: 'doorstep', attributes: ['charisma', 'stressTolerance', 'publicSpeaking', 'memory'] },
  corridor: { id: 'backroom_lobby', mode: 'corridor', attributes: ['publicSpeaking', 'charisma', 'analytical', 'stressTolerance'] },
};
export const VENUES = Object.keys(OF_VENUE) as readonly VenueId[];

const BY_ACTION: Readonly<Record<string, VenueId>> = {
  military_commission: 'board', intel_apply: 'intel', intel_vetting: 'vetting', fame_interview: 'junket', fame_feud: 'feud',
  path_paparazzi: 'doorstep', path_scandal: 'sting',
};
const BY_WORD: readonly (readonly [RegExp, VenueId])[] = [
  [/parole|release_board|resettlement|probation|prison_(board|release)|licence_hearing/, 'parole'],
  [/ambush|doorstep|paparazzi/, 'doorstep'],
  [/feud/, 'feud'],
  [/press_interview|junket/, 'junket'],
  [/press|sting|journalist|reporter|media|hotel|tabloid/, 'sting'],
  [/military|commission|officer_board|selection/, 'board'],
  [/intel|mi5|spy/, 'intel'],
  [/vetting|cabinet|clearance|security|official_secret|dv_|background/, 'vetting'],
  [/backroom|lobby|whip|parliament|westminster|minister|committee|union_vote|donor|vote|bill|clause|councillor/, 'corridor'],
  [/police|met_|nypd|interview|caution|solicitor|detective|custody/, 'police'],
];

function venueOf(input: Pick<MinigameInput, 'skin' | 'params'>): VenueId {
  for (const key of ['pathAction', 'card'] as const) {
    const named = input.params[key];
    if (typeof named === 'string' && BY_ACTION[named]) return BY_ACTION[named];
  }
  // The skin first: the same job is sent to a press conference and to a doorstep.
  for (const words of [input.skin.id, input.skin.jobId]) for (const [pattern, venue] of BY_WORD) if (pattern.test(words.toLowerCase())) return venue;
  return 'police';
}

export function resolveInterrogationSkin(input: Pick<MinigameInput, 'skin' | 'params'>): InterrogationSkin {
  const venue = venueOf(input);
  const beside = (venue === 'police' || venue === 'parole') && /solicitor|lawyer|advocate|attorney|officer|counsel/.test(input.skin.jobId);
  return { ...OF_VENUE[venue], venue, beside };
}
