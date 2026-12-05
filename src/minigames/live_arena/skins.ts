/**
 * Live Arena — broadcast books.
 *
 * The arena runs the same crowd, timing window and composure loop as the stage and pitch books.
 * These four aliases are the arena's own booking names; each resolves onto a proven LiveSkin.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';
import { LIVE_SKINS, resolveLiveSkin, type LiveSkin, type LiveSkinId } from '../live_performance/skins';

export type LiveArenaSkinId = 'concert_tour' | 'film_broadcast' | 'pro_match' | 'election_debate';

export interface LiveArenaSkin {
  readonly id: LiveArenaSkinId;
  /** The LiveSkin whose crowd, cues and palette this booking reuses. */
  readonly base: LiveSkinId;
  readonly label: string;
  readonly venue: string;
  readonly jobId: string;
  readonly attributes: readonly VisibleAttributeId[];
}

export const LIVE_ARENA_SKINS: Readonly<Record<LiveArenaSkinId, LiveArenaSkin>> = {
  concert_tour: {
    id: 'concert_tour',
    base: 'concert_tour',
    label: 'Headliner',
    venue: 'CLUB TO ARENA · WORLD TOUR',
    jobId: 'musician',
    attributes: LIVE_SKINS.concert_tour.attributes,
  },
  film_broadcast: {
    id: 'film_broadcast',
    base: 'film_set',
    label: 'Lead / host',
    venue: 'STUDIO 4 · TAKE LIVE',
    jobId: 'actor',
    attributes: LIVE_SKINS.film_set.attributes,
  },
  pro_match: {
    id: 'pro_match',
    base: 'championship_match',
    label: 'Playmaker',
    venue: 'THE FIXTURE · SOLD OUT',
    jobId: 'athlete',
    attributes: LIVE_SKINS.championship_match.attributes,
  },
  election_debate: {
    id: 'election_debate',
    base: 'election_debate',
    label: 'Candidate',
    venue: 'TOWN HALL · LIVE DEBATE',
    jobId: 'candidate',
    attributes: LIVE_SKINS.election_debate.attributes,
  },
};

/** Resolve any arena booking, including dated harness skins such as `pro_match_1980s`. */
export function resolveLiveArenaSkin(input: MinigameInput): LiveSkin {
  return resolveLiveSkin(input);
}

/** The arena booking name for an input, used for copy and tests. */
export function liveArenaSkinId(input: MinigameInput): LiveArenaSkinId {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/debate|election|candidate|town_hall|hustings|politic/.test(key)) return 'election_debate';
  if (/film|studio|actor|broadcast|talk_show|host|livestream/.test(key)) return 'film_broadcast';
  if (/match|sport|athlet|final|fixture|league|cup|striker/.test(key)) return 'pro_match';
  return 'concert_tour';
}
