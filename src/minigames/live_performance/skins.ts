/**
 * The Show — where you are performing. Seven kinds of performance over a dozen rooms: which one is chosen by the booking
 * (`params.pathAction`), then by the words in the skin and the job.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import { byCity } from '../../world/countries';
import type { MinigameInput } from '../types';

/** The five books the rest of the game knows about. */
export type LiveSkinId = 'concert_tour' | 'film_set' | 'championship_match' | 'live_broadcast' | 'election_debate';
export type ModeId = 'gig' | 'sofa' | 'floor' | 'stream' | 'film' | 'debate' | 'match';
export type PlaceId = 'club' | 'studio' | 'church' | 'ballroom' | 'theatre' | 'stadium' | 'sofa' | 'floor' | 'bedroom' | 'filmset' | 'hustings' | 'football' | 'basketball';

export interface LiveSkin { readonly id: LiveSkinId; readonly attributes: readonly VisibleAttributeId[] }
export const LIVE_SKINS: Readonly<Record<LiveSkinId, LiveSkin>> = {
  concert_tour: { id: 'concert_tour', attributes: ['charisma', 'coordination', 'stamina', 'stressTolerance'] },
  film_set: { id: 'film_set', attributes: ['charisma', 'empathy', 'memory', 'stressTolerance'] },
  championship_match: { id: 'championship_match', attributes: ['coordination', 'stamina', 'resilience', 'stressTolerance'] },
  live_broadcast: { id: 'live_broadcast', attributes: ['publicSpeaking', 'charisma', 'memory', 'stressTolerance'] },
  election_debate: { id: 'election_debate', attributes: ['publicSpeaking', 'charisma', 'analytical', 'stressTolerance'] },
};

const words = (input: MinigameInput): string => `${input.skin.id} ${input.skin.jobId}`.toLowerCase();

export function resolveLiveSkin(input: MinigameInput): LiveSkin {
  const key = words(input);
  if (/election|debate|hustings|town_hall|candidate|mayor|councillor|mp_|politic|constituency/.test(key)) return LIVE_SKINS.election_debate;
  if (/film|studio|actor|actress|shoot|cinema|director/.test(key)) return LIVE_SKINS.film_set;
  if (/broadcast|talk_show|livestream|host|anchor|channel|radio/.test(key)) return LIVE_SKINS.live_broadcast;
  if (/championship|match|sport|athlet|final|varsity|league|cup|striker/.test(key)) return LIVE_SKINS.championship_match;
  return LIVE_SKINS.concert_tour;
}

export interface Place {
  readonly id: PlaceId; readonly mode: ModeId;
  /** Beats a minute, and whether the lights go in the middle rather than a string. */
  readonly bpm: number; readonly dark: boolean;
  /** The one line you are given at the start. */
  readonly hint: string;
  readonly keys: readonly (readonly [string, string])[];
}
const GIG_KEYS = [['Arrows', 'strings'], ['Enter', 'chord, clap']] as const;
const gig = (id: PlaceId, bpm: number, dark: boolean, hint: string): Place => ({ id, mode: 'gig', bpm, dark, hint, keys: GIG_KEYS });
const match = (id: PlaceId, hint: string, dodge: string): Place => ({ id, mode: 'match', bpm: 108, dark: false, hint, keys: [['← ↑ →', 'pass'], ['X', dodge], ['Enter', 'clap']] });
export const PLACES: Readonly<Record<PlaceId, Place>> = {
  club: gig('club', 124, false, 'Play the note as it reaches you.'),
  studio: gig('studio', 108, false, 'Red light’s on. Play it as it reaches you.'),
  church: gig('church', 100, false, 'One long take. Play it as it reaches you.'),
  ballroom: gig('ballroom', 122, true, 'Play the note as it reaches you.'),
  theatre: gig('theatre', 104, false, 'They remember you. Remind them why.'),
  stadium: gig('stadium', 126, true, 'Play the note as it reaches you.'),
  sofa: { id: 'sofa', mode: 'sofa', bpm: 100, dark: false, hint: 'Speak in the gap. Let them finish laughing.', keys: [['Enter', 'speak'], ['X', 'laugh it off'], ['← ↑ →', 'eye a heckler']] },
  floor: { id: 'floor', mode: 'floor', bpm: 120, dark: false, hint: 'Find the red light. Read as the line arrives.', keys: [['← ↑ →', 'camera'], ['Enter', 'read'], ['X', 'laugh it off']] },
  bedroom: { id: 'bedroom', mode: 'stream', bpm: 116, dark: false, hint: 'Look at whoever waves. Flick away the trolls.', keys: [['Arrows', 'look, dance'], ['Enter', 'catch'], ['X', 'flick']] },
  filmset: { id: 'filmset', mode: 'film', bpm: 94, dark: false, hint: 'Feel what the scene hands you. Hit the tape.', keys: [['Arrows', 'feeling'], ['Enter', 'mark'], ['X', 'cover']] },
  hustings: { id: 'hustings', mode: 'debate', bpm: 96, dark: false, hint: 'Defend the promise they attack. Ignore the bait.', keys: [['← ↑ →', 'promise'], ['Enter', 'answer'], ['X', 'let me finish']] },
  football: match('football', 'One touch, to whoever’s free.', 'ride the tackle'),
  basketball: match('basketball', 'Quick hands, to whoever’s open.', 'spin away'),
};

const BOOKED: Readonly<Record<string, PlaceId>> = { fame_single: 'studio', fame_album: 'church', fame_domestic_tour: 'ballroom', fame_world_tour: 'stadium', fame_gig: 'club', fame_comeback: 'theatre', fame_film: 'filmset', fame_livestream: 'bedroom', fame_tv_appearance: 'sofa', fame_present: 'floor' };

export function resolvePlace(input: MinigameInput): Place {
  const booked = BOOKED[String(input.params.pathAction ?? '')]; const key = words(input);
  // Nobody could broadcast from a bedroom before this; the same booking is an ordinary programme.
  const home = input.year >= 2005 ? 'bedroom' : 'floor';
  if (booked) return PLACES[booked === 'bedroom' ? home : booked];
  switch (resolveLiveSkin(input).id) {
    case 'election_debate': return PLACES.hustings;
    case 'film_set': return PLACES.filmset;
    case 'live_broadcast': return PLACES[/stream/.test(key) ? home : /talk|sofa|chat|guest/.test(key) ? 'sofa' : 'floor'];
    case 'championship_match': { const sport = String(input.params.sportId ?? ''); return PLACES[/basket/.test(`${sport} ${key}`) ? 'basketball' : /foot|soccer|rugby/.test(`${sport} ${key}`) ? 'football' : byCity(input.city, { london: 'football', new_york: 'basketball', berlin: 'football' } as const)]; }
    default: return PLACES[/band_session|single|record/.test(key) ? 'studio' : /album/.test(key) ? 'church' : /comeback|theatre/.test(key) ? 'theatre' : /club|pub|concert_stage|gig/.test(key) ? 'club' : /ballroom|domestic/.test(key) ? 'ballroom' : 'stadium'];
  }
}
/** The booking may name a match without naming the sport. */
export const MODES: readonly ModeId[] = ['gig', 'sofa', 'floor', 'stream', 'film', 'debate', 'match'];
