/** What the standard is run on, and what each game is still excused from. The excuses may only shrink. */
import type { Rule } from './standard';

export interface GameUnderTest { name: string; module: string; skins?: string[]; params?: Record<string, unknown>; /** One chance inside a bigger match, not a session. */ moment?: boolean }

export const GAMES_UNDER_TEST: readonly GameUnderTest[] = [
  { name: 'Boxing', module: 'athletic_match', skins: ['boxing_ring_1960s', 'boxing_night_2020s'], params: { sportId: 'boxing' } },
  { name: 'Track and field', module: 'athletic_match', skins: ['sprint_track_1950s', 'field_event_1970s', 'distance_race_1980s', 'sprint_meet_2000s'], params: { sportId: 'athletics' } },
  { name: 'Team play', module: 'athletic_match', skins: ['sprint_track_1950s', 'sprint_meet_2000s'], params: { sportId: 'basketball' } },
  { name: 'Swipe moment', module: 'swipe_moment', moment: true },
  { name: 'Factory line', module: 'factory_conveyor' },
  { name: 'Packing', module: 'placement_puzzle' },
  { name: 'Fuse board', module: 'node_logic' },
  { name: 'Driving', module: 'route_optimiser' },
  { name: 'Serving', module: 'order_juggling' },
  { name: 'Negotiation', module: 'negotiation' },
  { name: 'Trading', module: 'market_terminal' },
  { name: 'Break-in', module: 'heist_ops' },
  { name: 'Trial', module: 'courtroom_trial' },
  { name: 'Performance', module: 'live_performance' },
  { name: 'Interview room', module: 'interrogation_vetting' },
  { name: 'Diagnosis', module: 'diagnostic_puzzle' },
];

export const STILL_FAILING: Readonly<Record<string, readonly Rule[]>> = {
  'Boxing': [],
  'Track and field': ['alive', 'answers', 'skill'],
  'Team play': ['alive', 'answers', 'skill'],
  'Swipe moment': ['alive', 'skill'],
  'Factory line': ['answers', 'skill', 'few_words'],
  'Packing': ['alive', 'answers', 'not_mashing', 'skill', 'few_words'],
  'Fuse board': ['alive', 'skill', 'few_words'],
  'Driving': ['alive', 'answers', 'skill', 'length', 'few_words'],
  'Serving': ['alive', 'answers', 'skill', 'few_words'],
  'Negotiation': ['alive', 'answers', 'not_one_button', 'skill', 'length', 'few_words'],
  'Trading': ['alive', 'not_waiting', 'not_one_button', 'not_mashing', 'skill', 'length', 'few_words'],
  'Break-in': ['opens', 'alive', 'answers', 'not_one_button', 'not_mashing', 'skill', 'length', 'few_words'],
  'Trial': ['alive', 'answers', 'not_waiting', 'not_one_button', 'not_mashing', 'skill', 'few_words'],
  'Performance': ['not_waiting', 'not_one_button', 'not_mashing', 'skill', 'few_words'],
  'Interview room': ['alive', 'answers', 'not_waiting', 'not_one_button', 'not_mashing', 'skill', 'few_words'],
  'Diagnosis': ['alive', 'answers', 'skill', 'length', 'few_words'],
};
