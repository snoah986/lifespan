/** Which job this is: the place, how it plays, and the few words said about it. */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';
import { FLAT, HOUSE } from './places/homes';
import { CORNER, DOCKS, LAUNDRY, PRISON, SIDINGS } from './places/outside';
import { ARCHES, JEWELLER, MARKET, SHOP } from './places/shops';
import { CLUB, COUNTING, GARAGE, INSURANCE, VAULT, WAREHOUSE } from './places/works';
import type { Plan } from './plan';

export const VENUE_IDS = ['shop', 'market', 'mugging', 'house', 'jeweller', 'vault', 'warehouse', 'club', 'robbery', 'prison', 'laundry', 'counting', 'insurance', 'arches', 'garage', 'docks', 'sidings', 'corner', 'flat'] as const;
export type VenueId = (typeof VENUE_IDS)[number];
/** Six ways to play: a shop full of eyes, a long street, a dark house, two pairs of hands, a frightened room, a wall. */
export type HeistMode = 'lift' | 'tail' | 'house' | 'crew' | 'holdup' | 'wall';

export interface Venue {
  readonly id: VenueId; readonly mode: HeistMode; readonly plan: Plan | null;
  /** One line for the first few seconds. */
  readonly hint: string;
  /** What the first trouble is, in a few words. */
  readonly twist: string;
  /** Fair takings for each second of work, and a head start for the short ones. */
  readonly pace: number;
  readonly attributes: readonly VisibleAttributeId[];
  /** Locks that shout if you are clumsy with them. */
  readonly bells?: boolean;
}
const v = (id: VenueId, mode: HeistMode, plan: Plan | null, hint: string, twist: string, pace: number, attributes: readonly VisibleAttributeId[], bells = false): Venue => ({ id, mode, plan, hint, twist, pace, attributes, bells });

export const VENUES: Readonly<Record<VenueId, Venue>> = {
  shop: v('shop', 'lift', SHOP, 'Take it when no one is looking. Stroll out.', 'Store detective', 0.95, ['coordination', 'courage', 'memory']),
  market: v('market', 'lift', MARKET, 'Collect the parcels. Look like a shopper.', 'Another constable', 0.5, ['coordination', 'courage', 'memory']),
  mugging: v('mugging', 'tail', null, 'Follow. Don’t be noticed.', 'Somebody is walking behind you', 1, ['courage', 'coordination', 'stressTolerance']),
  house: v('house', 'house', HOUSE, 'They are asleep. Keep it that way.', 'Someone’s home', 0.36, ['coordination', 'analytical', 'courage']),
  jeweller: v('jeweller', 'house', JEWELLER, 'In by the yard, out by the yard.', 'A second watchman', 0.5, ['coordination', 'courage', 'analytical'], true),
  vault: v('vault', 'crew', VAULT, 'One holds the gate. One goes through.', 'Cut the alarm!', 0.5, ['analytical', 'coordination', 'stressTolerance', 'charisma'], true),
  warehouse: v('warehouse', 'crew', WAREHOUSE, 'One holds the gate. One goes through.', 'Cut the alarm!', 0.3, ['analytical', 'assertiveness', 'networking']),
  club: v('club', 'house', CLUB, 'His ledger is in the back office.', 'The lights have gone', 0.34, ['assertiveness', 'networking', 'analytical']),
  robbery: v('robbery', 'holdup', null, 'Keep them calm till the car comes.', 'Someone’s walked in', 1, ['courage', 'stressTolerance', 'coordination']),
  prison: v('prison', 'wall', PRISON, 'Gather what you need by the wall.', 'Extra patrol', 0.42, ['analytical', 'coordination', 'courage']),
  laundry: v('laundry', 'lift', LAUNDRY, 'Pick it up when the officer turns.', 'Spot check', 0.42, ['charisma', 'coordination', 'stressTolerance', 'analytical']),
  counting: v('counting', 'house', COUNTING, 'Get the real books out before the audit.', 'The partner’s back', 0.55, ['mathAptitude', 'analytical', 'charisma']),
  insurance: v('insurance', 'house', INSURANCE, 'Headed paper, stamps, names. Quietly.', 'Night porter', 0.55, ['analytical', 'mathAptitude', 'charisma']),
  arches: v('arches', 'house', ARCHES, 'Shift the goods before they look inside.', 'They’re getting out of the car', 0.55, ['charisma', 'networking', 'mathAptitude']),
  garage: v('garage', 'house', GARAGE, 'Keys, bags, radios. Mind the attendant.', 'Another attendant', 0.42, ['coordination', 'courage', 'stressTolerance']),
  docks: v('docks', 'house', DOCKS, 'Load the lorry. Mind the light.', 'Customs are here', 0.5, ['analytical', 'networking', 'stressTolerance']),
  sidings: v('sidings', 'house', SIDINGS, 'Yours are the parcels. Load up.', 'Railway police', 0.5, ['networking', 'assertiveness', 'stressTolerance']),
  corner: v('corner', 'house', CORNER, 'Fetch the packets. Mind the patrol.', 'Another patrol', 0.34, ['networking', 'courage', 'memory']),
  flat: v('flat', 'house', FLAT, 'Search it. Leave no trace.', 'His brother’s back', 0.48, ['analytical', 'memory', 'empathy', 'stressTolerance']),
};

/** The six kinds of job the rest of the game knows by name. */
export type HeistSkinId = 'street_hustle' | 'syndicate_heist' | 'turf_launder' | 'detective_case' | 'prison_break' | 'yard_contraband';
export interface HeistSkin { readonly id: HeistSkinId; readonly venue: VenueId }
export const HEIST_SKINS: Readonly<Record<HeistSkinId, HeistSkin>> = {
  street_hustle: { id: 'street_hustle', venue: 'shop' }, syndicate_heist: { id: 'syndicate_heist', venue: 'vault' }, turf_launder: { id: 'turf_launder', venue: 'counting' },
  detective_case: { id: 'detective_case', venue: 'flat' }, prison_break: { id: 'prison_break', venue: 'prison' }, yard_contraband: { id: 'yard_contraband', venue: 'laundry' },
};
export function resolveHeistSkin(input: Pick<MinigameInput, 'skin'>): HeistSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/contraband|smuggl|yard|black_market|shakedown|prison_trade/.test(key)) return HEIST_SKINS.yard_contraband;
  if (/prison_break|escape|jailbreak|cellblock|inmate|tunnel|breakout|warden/.test(key)) return HEIST_SKINS.prison_break;
  if (/detective|police|investigat|custody|case_room|met_|nypd/.test(key)) return HEIST_SKINS.detective_case;
  if (/launder|turf|front|bookmak|account|money|shell/.test(key)) return HEIST_SKINS.turf_launder;
  if (/heist|vault|syndicate|crew|art|warehouse|robbery/.test(key)) return HEIST_SKINS.syndicate_heist;
  return HEIST_SKINS.street_hustle;
}

/** What led here decides first; failing that, the words in the skin's name. */
const BY_ACTION: Readonly<Record<string, VenueId>> = {
  crime_join: 'market', crime_job: 'jeweller', crime_operation: 'warehouse', crime_launder: 'counting', crime_op_shoplift: 'shop', crime_op_mugging: 'mugging', crime_op_fence: 'arches', crime_op_deal: 'corner', crime_op_burglary: 'house',
  crime_op_car_theft: 'garage', crime_op_fraud: 'insurance', crime_op_armed_robbery: 'robbery', crime_op_heist: 'vault', crime_op_smuggling: 'docks', crime_op_supply_line: 'sidings', crime_op_syndicate: 'club', prison_escape: 'prison',
};
const BY_WORD: readonly (readonly [RegExp, VenueId])[] = [
  [/mugg/, 'mugging'], [/burgl/, 'house'], [/robbery|holdup/, 'robbery'], [/fence/, 'arches'], [/fraud|scam/, 'insurance'], [/getaway|car_theft|motor/, 'garage'], [/corner|deal/, 'corner'], [/_table/, 'club'], [/hustle_smuggl/, 'docks'], [/supply/, 'sidings'], [/_drop|market/, 'market'], [/hustle_job/, 'jeweller'], [/warehouse/, 'warehouse'],
];
export function resolveVenue(input: Pick<MinigameInput, 'skin'> & { params?: Record<string, unknown> }): Venue {
  const action = input.params?.pathAction;
  const known = typeof action === 'string' ? BY_ACTION[action] : undefined;
  if (known) return VENUES[known];
  const word = BY_WORD.find(([re]) => re.test(input.skin.id.toLowerCase()));
  return VENUES[word ? word[1] : resolveHeistSkin(input).venue];
}
