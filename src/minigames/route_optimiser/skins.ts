/**
 * The Run — who is driving, what, and why.
 *
 * Nine jobs share the streets and the handling. What changes is the vehicle under you, who is sitting behind you, what
 * going well looks like, and who is trying to spoil it. Nothing here is shown as a label: words are only ever spoken.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';
import type { VehicleId } from './vehicle';

export type RunMode = 'bus' | 'delivery' | 'getaway' | 'quiet';
export type RouteSkinId =
  | 'bus' | 'taxi' | 'courier' | 'emergency' | 'freight' | 'school_sports' | 'tour' | 'getaway' | 'smuggling';

/** What a stop is for: it decides who is waiting there and what happens when the doors open. */
export type StopKind = 'shelter' | 'hail' | 'setdown' | 'doorstep' | 'patient' | 'hospital' | 'yard' | 'school' | 'venue' | 'gate' | 'mate' | 'backdoor' | 'lockup' | 'quay';

export interface RouteSkin {
  readonly id: RouteSkinId;
  readonly mode: RunMode;
  readonly vehicle: VehicleId;
  readonly night: boolean;
  readonly attributes: readonly VisibleAttributeId[];
  /** Stops along the way, in turn, and the one it all ends at. */
  readonly stops: readonly StopKind[];
  readonly finish: StopKind;
  /** The one line shown in the first six seconds. */
  readonly brief: string;
  readonly say: {
    readonly served: readonly string[];
    readonly late: readonly string[];
    readonly jolt: readonly string[];
    readonly last: string;
    readonly won: string;
    readonly soso: string;
    readonly lost: string;
  };
}

export const ROUTE_SKINS: Readonly<Record<RouteSkinId, RouteSkin>> = {
  bus: {
    id: 'bus', mode: 'bus', vehicle: 'bus', night: false,
    attributes: ['coordination', 'stressTolerance', 'charisma'],
    stops: ['shelter'], finish: 'shelter',
    brief: 'Get them there on time, and on their feet',
    say: {
      served: ['Room upstairs!', 'Hold very tight, please', 'Move along inside'],
      late: ['We’ve been here since Tuesday', 'Three come at once, they said'],
      jolt: ['My shopping!', 'I had a seat a moment ago', 'That was my good hat'],
      last: 'Last stop. Beat him to it!', won: 'Three cheers for the driver!', soso: 'Well. We got here.', lost: 'I’ll walk, thank you',
    },
  },
  taxi: {
    id: 'taxi', mode: 'delivery', vehicle: 'cab', night: false,
    attributes: ['coordination', 'stressTolerance', 'charisma'],
    stops: ['hail', 'setdown'], finish: 'setdown',
    brief: 'Quick, but don’t spill the passenger',
    say: {
      served: ['Follow that tram. Joking', 'Keep the change', 'I know a short cut. So do you, I see'],
      late: ['I could have walked it', 'I’ll take the next one'],
      jolt: ['Is this your first day?', 'My tea!', 'Both sides of the road, is it?'],
      last: 'My wedding. Ten minutes ago!', won: 'You’re a miracle. Come in for cake!', soso: 'She said yes. Just about.', lost: 'She’s marrying the best man',
    },
  },
  courier: {
    id: 'courier', mode: 'delivery', vehicle: 'van', night: false,
    attributes: ['coordination', 'memory', 'stressTolerance'],
    stops: ['doorstep'], finish: 'doorstep',
    brief: 'Every parcel to its door, in one piece',
    say: {
      served: ['Sign here. Lovely', 'It’s ticking? It’s a clock', 'Careful, that’s my aunt'],
      late: ['Try next door, they said', 'It was a birthday present'],
      jolt: ['That one said FRAGILE', 'It rattles now', 'Was that the china?'],
      last: 'One left. And it’s the cake', won: 'Not a crumb out of place!', soso: 'It’s a flat cake now', lost: 'Is it meant to be soup?',
    },
  },
  emergency: {
    id: 'emergency', mode: 'delivery', vehicle: 'ambulance', night: false,
    attributes: ['coordination', 'stressTolerance', 'empathy'],
    stops: ['patient', 'hospital'], finish: 'hospital',
    brief: 'Fast there. Gently back',
    say: {
      served: ['You’re doing fine, love', 'Mind the step', 'Doors! Go!'],
      late: ['Where have they got to?', 'She rang an hour ago'],
      jolt: ['Easy! Easy!', 'Mind the drip!', 'He felt that one'],
      last: 'She’s having it. Now!', won: 'It’s a girl! Both well!', soso: 'We made it. Someone sit down', lost: 'Born in the back, then',
    },
  },
  freight: {
    id: 'freight', mode: 'delivery', vehicle: 'lorry', night: false,
    attributes: ['coordination', 'analytical', 'stressTolerance'],
    stops: ['yard'], finish: 'yard',
    brief: 'Mind the trailer. It has its own ideas',
    say: {
      served: ['Back a bit. Bit more. Whoa', 'Sign for twelve barrels', 'Tea’s in the hut'],
      late: ['The gate shuts at five', 'Gaffer’s been out twice'],
      jolt: ['There goes a barrel', 'That’s coming out of someone’s wages', 'Oi! Your load!'],
      last: 'The ship won’t wait. Go on!', won: 'All aboard, not one lost!', soso: 'Most of it’s here', lost: 'That’s your ship. Waving',
    },
  },
  school_sports: {
    id: 'school_sports', mode: 'bus', vehicle: 'team_bus', night: false,
    attributes: ['coordination', 'stamina', 'stressTolerance'],
    stops: ['school'], finish: 'school',
    brief: 'Collect the team. Keep their breakfasts down',
    say: {
      served: ['Boots, everyone? Boots?', 'Sir, he’s in my seat', 'We’re the best! We’re the best!'],
      late: ['Has he forgotten us?', 'Miss kick-off, will we?'],
      jolt: ['Sir, I feel sick', 'Who’s got the bucket?', 'Do that again, sir!'],
      last: 'Kick-off in one minute, sir!', won: 'We’re here! Come on, you lot!', soso: 'Second half, then', lost: 'They’ve given it to the other lot',
    },
  },
  tour: {
    id: 'tour', mode: 'delivery', vehicle: 'tour_van', night: true,
    attributes: ['stamina', 'charisma', 'analytical'],
    stops: ['venue'], finish: 'venue',
    brief: 'The band, the van, and every date on the tour',
    say: {
      served: ['Thank you, and good night!', 'Load out! Drums first', 'Who’s got the bassist?'],
      late: ['They’ve put the support on again', 'The crowd’s singing it themselves'],
      jolt: ['My good guitar!', 'The drummer’s on the floor', 'That was a cymbal'],
      last: 'The big one. They’re on their feet!', won: 'Listen to that. That’s for you!', soso: 'We’ll skip the first song', lost: 'They’ve all gone home',
    },
  },
  getaway: {
    id: 'getaway', mode: 'getaway', vehicle: 'car', night: true,
    attributes: ['coordination', 'stressTolerance', 'analytical'],
    stops: ['mate', 'gate'], finish: 'lockup',
    brief: 'Corners and alleys. Get out of their sight',
    say: {
      served: ['Drive! Drive!', 'I’m in. Why aren’t we moving?', 'Left! The other left!'],
      late: ['He left without me', 'I’ll get the bus, then'],
      jolt: ['My knees!', 'You learned this where?', 'I want my mum'],
      last: 'The lock-up. Before they see it!', won: 'Lights off. Not a word', soso: 'They saw the door shut', lost: 'Evening, all',
    },
  },
  smuggling: {
    id: 'smuggling', mode: 'quiet', vehicle: 'dark_van', night: true,
    attributes: ['analytical', 'networking', 'stressTolerance'],
    stops: ['quay', 'backdoor'], finish: 'lockup',
    brief: 'Drive like a saint. Slow past the lamps',
    say: {
      served: ['Never seen you before', 'That’s heavier than last week', 'Mind the paint'],
      late: ['He’ll have been nicked', 'Lights off. Go home'],
      jolt: ['Quietly!', 'It clinked. Did you hear it clink?', 'Why are you whistling?'],
      last: 'Nearly home. Don’t hurry', won: 'What van? What night?', soso: 'They took down the number', lost: 'What’s in the back, sir?',
    },
  },
};

const QUIET = /smuggl|supply|contraband|bootleg|crime_join|op_deal|launder|quiet/;
const CRIME = /getaway|heist|crime|gang|robbery|escape|wheelman|theft|burglar|path_crime/;

/** Path action first, then sport, then job, then the words in the skin id (docs/MINIGAME_REBUILDS.md §2). */
export function resolveRouteSkin(input: Pick<MinigameInput, 'skin' | 'params'>): RouteSkin {
  const asText = (v: unknown): string => (typeof v === 'string' ? v.toLowerCase() : '');
  for (const key of [asText(input.params?.pathAction), asText(input.params?.sportId), input.skin.jobId.toLowerCase(), input.skin.id.toLowerCase()]) {
    if (!key) continue;
    if (/tour|roadie|band_van|gig/.test(key)) return ROUTE_SKINS.tour;
    if (QUIET.test(key)) return ROUTE_SKINS.smuggling;
    // "path_crime" says only that it is crime; the skin id knows which sort.
    if (key === 'path_crime' && QUIET.test(input.skin.id)) return ROUTE_SKINS.smuggling;
    if (CRIME.test(key)) return ROUTE_SKINS.getaway;
    if (/prison/.test(key)) return ROUTE_SKINS.getaway;
    if (/ambulance|paramedic|emergency|fire_|medic/.test(key)) return ROUTE_SKINS.emergency;
    if (/school|sports?_|varsity|coach|athlete|pe_teacher|team_bus|football|cricket|rugby/.test(key)) return ROUTE_SKINS.school_sports;
    if (/freight|haul|lorry|truck|logistic|warehouse|shipping|cargo|docker/.test(key)) return ROUTE_SKINS.freight;
    if (/courier|parcel|post|messenger|delivery|errand|van_driver|milk/.test(key)) return ROUTE_SKINS.courier;
    if (/taxi|cab|chauffeur|minicab/.test(key)) return ROUTE_SKINS.taxi;
    if (/bus|coach_driver|tram|conductor/.test(key)) return ROUTE_SKINS.bus;
  }
  return ROUTE_SKINS.taxi;
}
