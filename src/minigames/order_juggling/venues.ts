/**
 * The Rush: the rooms you run, as data.
 *
 * A venue is a floor plan (where you stand to use each thing, where people wait), a shelf of goods, and the one bit of
 * trouble that room is famous for. The simulation in sim.ts plays any of them; the painters give each its own look.
 * Floor units: the picture is 1600 by 900, the back wall meets the floor at y = 360, and y grows towards the viewer.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type VenueId = 'shop' | 'cafe' | 'pub' | 'ward' | 'library' | 'field' | 'backstage' | 'studio' | 'creator' | 'corner';

export const VENUE_IDS: readonly VenueId[] = ['shop', 'cafe', 'pub', 'ward', 'library', 'field', 'backstage', 'studio', 'creator', 'corner'];

export type GoodId =
  | 'bear' | 'tin' | 'hat' | 'kettle'
  | 'tea' | 'bun' | 'fryup'
  | 'bitter' | 'stout' | 'pie' | 'crisps'
  | 'medicine' | 'pillow' | 'bottle' | 'water'
  | 'history' | 'globe' | 'flask' | 'cocoa'
  | 'baton' | 'sack' | 'squash' | 'ball'
  | 'guitar' | 'jacket' | 'towel' | 'sticks'
  | 'phone' | 'bouquet' | 'wig'
  | 'uke' | 'dog' | 'balloon' | 'popcorn'
  | 'watch' | 'radio' | 'perfume' | 'chestnuts';

/** Drinks and the like slop about if you dash with them. */
export const SLOPPY: ReadonlySet<GoodId> = new Set<GoodId>(['tea', 'bitter', 'stout', 'medicine', 'water', 'flask', 'cocoa', 'squash', 'perfume', 'fryup']);

/**
 * grab: take one. hold: keep the button down and let go at the line. cook: start it, walk away, come back before it
 * spoils. wrap: does up what you carry. sink: takes empties. till: takes the money of everyone waiting there.
 * camera: starts the self-timer. meter: puts the lights back on.
 */
export type StationKind = 'grab' | 'hold' | 'cook' | 'wrap' | 'sink' | 'till' | 'camera' | 'meter';

export interface StationDef {
  readonly id: string;
  readonly kind: StationKind;
  readonly good?: GoodId;
  /** Where you stand. */
  readonly x: number;
  readonly y: number;
  /** Where the thing itself is, for drawing and clicking. */
  readonly bx: number;
  readonly by: number;
}

export type SpotPose = 'stand' | 'sit' | 'bed';
export interface SpotDef {
  readonly x: number;
  readonly y: number;
  /** Where you stand to serve it. */
  readonly sx: number;
  readonly sy: number;
  readonly pose: SpotPose;
  /** Extra standing room, only used by a party or in the Crush. */
  readonly spare?: boolean;
}

export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** visit: people come and go. fixed: the same people all night. takes: a film set. shots: just you and a camera. */
export type Flow = 'visit' | 'fixed' | 'takes' | 'shots';
export type TwistId = 'thief' | 'party' | 'matron' | 'blackout' | 'dog' | 'fans' | 'star' | 'hoover' | 'copper';

export interface VenueDef {
  readonly id: VenueId;
  readonly flow: Flow;
  readonly twist: TwistId;
  readonly start: { readonly x: number; readonly y: number };
  readonly door: { readonly x: number; readonly y: number };
  /** Where people go when they are done, if not back out of the door. */
  readonly exit?: { readonly x: number; readonly y: number };
  readonly stations: readonly StationDef[];
  readonly spots: readonly SpotDef[];
  readonly solids: readonly Rect[];
  /** People leave crockery that has to be cleared before the seat can be used again. */
  readonly dishes?: boolean;
  /** Some things have to be wrapped first, and everybody pays. */
  readonly pays?: boolean;
  /** Slide a drink along the counter to this spot from anywhere behind it. */
  readonly slide?: { readonly spot: number; readonly x0: number; readonly x1: number; readonly y: number };
  /** Everybody here is a child. */
  readonly kids?: boolean;
  /** More steps for each person here, so they come more slowly and wait longer: 1 is usual. */
  readonly unhurried?: number;
  /** Seconds of work a steady hand needs for one customer. */
  readonly pace: number;
  readonly attributes: readonly VisibleAttributeId[];
  /** The one line shown at the start. */
  readonly hint: string;
}

const st = (id: string, kind: StationKind, x: number, y: number, bx: number, by: number, good?: GoodId): StationDef => ({ id, kind, x, y, bx, by, ...(good ? { good } : {}) });
const stand = (x: number, y: number, side = 88, spare = false): SpotDef => ({ x, y, sx: x + side, sy: y + 6, pose: 'stand', ...(spare ? { spare } : {}) });
/** A round table: they sit on its left, you serve from its right. */
const TABLE_W = 116;
const table = (x: number, y: number): SpotDef => ({ x: x - 66, y: y - 6, sx: x + 106, sy: y + 6, pose: 'sit' });
const tableRect = (x: number, y: number): Rect => ({ x: x - TABLE_W / 2, y: y - 24, w: TABLE_W, h: 40 });

export const CAFE_TABLES = [[440, 628], [790, 610], [1130, 640], [610, 800], [980, 812]] as const;
export const PUB_TABLES = [[430, 640], [800, 620], [600, 806], [1010, 800]] as const;
export const LIBRARY_TABLES = [[430, 620], [790, 606], [1130, 630], [610, 796], [985, 806]] as const;
export const BEDS = [360, 640, 920, 1200] as const;

export const VENUES: Readonly<Record<VenueId, VenueDef>> = {
  shop: {
    id: 'shop', flow: 'visit', twist: 'thief', pays: true, unhurried: 1.3, pace: 5.2,
    start: { x: 900, y: 540 }, door: { x: 1450, y: 410 },
    stations: [
      st('bear', 'hold', 290, 424, 290, 250, 'bear'), st('tin', 'grab', 520, 424, 520, 300, 'tin'),
      st('hat', 'grab', 740, 424, 740, 300, 'hat'), st('kettle', 'grab', 960, 424, 960, 300, 'kettle'),
      st('wrap', 'wrap', 450, 620, 300, 640), st('till', 'till', 460, 800, 310, 830),
    ],
    spots: [stand(640, 640), stand(890, 700), stand(1130, 630), stand(1360, 710), stand(760, 830), stand(1080, 840, 88, true), stand(1310, 856, 88, true)],
    solids: [{ x: 180, y: 590, w: 200, h: 70 }, { x: 180, y: 770, w: 210, h: 70 }],
    attributes: ['charisma', 'memory', 'coordination'],
    hint: 'Fetch it, wrap it if it has a bow, then ring it up',
  },
  cafe: {
    id: 'cafe', flow: 'visit', twist: 'party', dishes: true, pace: 3.8,
    start: { x: 640, y: 520 }, door: { x: 1480, y: 410 },
    stations: [
      st('tea', 'hold', 270, 456, 270, 330, 'tea'), st('bun', 'grab', 480, 456, 480, 330, 'bun'),
      st('fryup', 'cook', 720, 456, 720, 330, 'fryup'), st('sink', 'sink', 950, 456, 950, 330),
    ],
    spots: [...CAFE_TABLES.map(([x, y]) => table(x, y)), { x: 1215, y: 452, sx: 1100, sy: 470, pose: 'stand' }, stand(1330, 600, 88, true), stand(1290, 770, 88, true), stand(200, 700, 88, true)],
    solids: [...CAFE_TABLES.map(([x, y]) => tableRect(x, y)), { x: 150, y: 360, w: 960, h: 58 }],
    slide: { spot: 5, x0: 150, x1: 1080, y: 520 },
    attributes: ['charisma', 'memory', 'stamina'],
    hint: 'Hold to pour, let go at the line',
  },
  pub: {
    id: 'pub', flow: 'visit', twist: 'party', dishes: true, pace: 3.5,
    start: { x: 640, y: 520 }, door: { x: 1480, y: 410 },
    stations: [
      st('bitter', 'hold', 290, 456, 290, 330, 'bitter'), st('stout', 'hold', 470, 456, 470, 330, 'stout'),
      st('pie', 'cook', 680, 456, 680, 330, 'pie'), st('crisps', 'grab', 860, 456, 860, 330, 'crisps'),
      st('sink', 'sink', 1020, 456, 1020, 330),
    ],
    spots: [...PUB_TABLES.map(([x, y]) => table(x, y)), { x: 1240, y: 452, sx: 1125, sy: 470, pose: 'stand' }, stand(1190, 660), stand(1340, 780, 88, true), stand(190, 700, 88, true), stand(1340, 580, 88, true)],
    solids: [...PUB_TABLES.map(([x, y]) => tableRect(x, y)), { x: 170, y: 360, w: 960, h: 58 }],
    slide: { spot: 4, x0: 170, x1: 1100, y: 520 },
    attributes: ['charisma', 'memory', 'stamina'],
    hint: 'Hold to pull, let go at the line',
  },
  ward: {
    id: 'ward', flow: 'fixed', twist: 'matron', pace: 3.0,
    start: { x: 800, y: 640 }, door: { x: 1490, y: 420 },
    stations: [
      st('medicine', 'hold', 260, 700, 170, 780, 'medicine'), st('pillow', 'grab', 560, 740, 560, 830, 'pillow'),
      st('water', 'grab', 880, 740, 880, 830, 'water'), st('bottle', 'cook', 1230, 740, 1230, 830, 'bottle'),
    ],
    spots: [...BEDS.map((x): SpotDef => ({ x, y: 470, sx: x + 100, sy: 550, pose: 'bed' })), { x: 1450, y: 610, sx: 1350, sy: 640, pose: 'bed', spare: true }],
    solids: [...BEDS.map((x) => ({ x: x - 62, y: 360, w: 124, h: 150 })), { x: 1390, y: 540, w: 124, h: 110 }, { x: 60, y: 740, w: 210, h: 60 }, { x: 450, y: 790, w: 220, h: 60 }, { x: 780, y: 790, w: 200, h: 60 }, { x: 1120, y: 790, w: 220, h: 60 }],
    attributes: ['empathy', 'stressTolerance', 'stamina'],
    hint: 'Hold to measure the dose. No running past Matron',
  },
  library: {
    id: 'library', flow: 'fixed', twist: 'blackout', pace: 3.9,
    start: { x: 800, y: 520 }, door: { x: 1500, y: 430 },
    stations: [
      st('history', 'grab', 300, 424, 300, 300, 'history'), st('globe', 'grab', 530, 424, 530, 300, 'globe'),
      st('flask', 'hold', 860, 440, 860, 330, 'flask'), st('cocoa', 'cook', 1120, 440, 1120, 330, 'cocoa'),
      st('meter', 'meter', 1420, 470, 1370, 300),
    ],
    spots: LIBRARY_TABLES.map(([x, y]) => table(x, y)),
    solids: [...LIBRARY_TABLES.map(([x, y]) => tableRect(x, y)), { x: 760, y: 360, w: 460, h: 44 }],
    attributes: ['memory', 'analytical', 'resilience'],
    hint: 'Everyone is stuck. Bring what they need',
  },
  field: {
    id: 'field', flow: 'visit', twist: 'dog', kids: true, pace: 3.3,
    start: { x: 760, y: 560 }, door: { x: -40, y: 700 }, exit: { x: 1680, y: 720 },
    stations: [
      st('baton', 'grab', 300, 452, 300, 340, 'baton'), st('sack', 'grab', 560, 452, 560, 340, 'sack'),
      st('squash', 'cook', 840, 452, 840, 340, 'squash'), st('ball', 'hold', 1120, 452, 1120, 340, 'ball'),
    ],
    spots: [stand(330, 640), stand(620, 610), stand(930, 640), stand(480, 780), stand(800, 790), stand(1130, 780), stand(1240, 620, 88, true)],
    solids: [{ x: 190, y: 350, w: 1050, h: 58 }],
    attributes: ['stamina', 'memory', 'charisma'],
    hint: 'Kit them out, then watch them go',
  },
  backstage: {
    id: 'backstage', flow: 'visit', twist: 'fans', pace: 3.4,
    start: { x: 760, y: 540 }, door: { x: 90, y: 440 }, exit: { x: 1600, y: 560 },
    stations: [
      st('guitar', 'hold', 330, 436, 330, 330, 'guitar'), st('jacket', 'cook', 590, 436, 590, 330, 'jacket'),
      st('towel', 'grab', 850, 436, 850, 330, 'towel'), st('sticks', 'grab', 1080, 436, 1080, 330, 'sticks'),
    ],
    spots: [stand(390, 640), stand(680, 620), stand(980, 650), stand(520, 800), stand(840, 810), stand(1150, 790), stand(1240, 620, 88, true)],
    solids: [{ x: 480, y: 350, w: 720, h: 40 }],
    attributes: ['coordination', 'stressTolerance', 'charisma'],
    hint: 'Get them ready, get them on',
  },
  studio: {
    id: 'studio', flow: 'takes', twist: 'star', pace: 3.6,
    start: { x: 560, y: 620 }, door: { x: 60, y: 640 },
    stations: [
      st('phone', 'grab', 230, 436, 230, 330, 'phone'), st('bouquet', 'grab', 400, 436, 400, 330, 'bouquet'),
      st('wig', 'cook', 250, 640, 120, 660, 'wig'), st('tea', 'hold', 330, 790, 200, 830, 'tea'),
    ],
    // Three marks on the set, then the dressing-room door.
    spots: [
      { x: 840, y: 520, sx: 840, sy: 600, pose: 'stand' }, { x: 1080, y: 560, sx: 1080, sy: 640, pose: 'stand' }, { x: 1330, y: 520, sx: 1330, sy: 600, pose: 'stand' },
      { x: 590, y: 392, sx: 590, sy: 466, pose: 'stand', spare: true },
    ],
    solids: [{ x: 60, y: 610, w: 120, h: 60 }, { x: 100, y: 790, w: 170, h: 60 }, { x: 990, y: 790, w: 170, h: 70 }, { x: 560, y: 800, w: 110, h: 50 }],
    attributes: ['creativity', 'networking', 'stressTolerance'],
    hint: 'Props in hands before the clapper',
  },
  creator: {
    id: 'creator', flow: 'shots', twist: 'hoover', pace: 7.2,
    start: { x: 1060, y: 660 }, door: { x: 1500, y: 430 },
    stations: [
      st('uke', 'grab', 560, 430, 560, 310, 'uke'), st('dog', 'grab', 290, 740, 190, 780, 'dog'),
      st('balloon', 'hold', 1230, 440, 1230, 330, 'balloon'), st('popcorn', 'cook', 1390, 640, 1500, 640, 'popcorn'),
      st('camera', 'camera', 980, 790, 870, 850),
    ],
    spots: [{ x: 860, y: 560, sx: 860, sy: 590, pose: 'stand' }],
    solids: [{ x: 60, y: 360, w: 380, h: 170 }, { x: 1440, y: 600, w: 120, h: 70 }, { x: 830, y: 800, w: 70, h: 40 }],
    attributes: ['creativity', 'humour', 'charisma'],
    hint: 'Set the prop, start the timer, get in the shot',
  },
  corner: {
    id: 'corner', flow: 'visit', twist: 'copper', pace: 3.4,
    start: { x: 780, y: 540 }, door: { x: 1640, y: 640 }, exit: { x: -60, y: 700 },
    stations: [
      st('watch', 'grab', 360, 452, 360, 340, 'watch'), st('radio', 'grab', 590, 452, 590, 340, 'radio'),
      st('perfume', 'hold', 820, 452, 820, 340, 'perfume'), st('chestnuts', 'cook', 1090, 470, 1090, 380, 'chestnuts'),
    ],
    spots: [stand(420, 650), stand(700, 630), stand(990, 660), stand(560, 810), stand(870, 820), stand(1230, 780), stand(1290, 610, 88, true)],
    solids: [{ x: 250, y: 350, w: 680, h: 58 }, { x: 1040, y: 380, w: 100, h: 40 }],
    attributes: ['networking', 'courage', 'memory'],
    hint: 'Sell it, but not under his nose',
  },
};

export function goodsOf(venue: VenueDef): GoodId[] {
  return venue.stations.flatMap((s) => (s.good ? [s.good] : []));
}

/** What you are doing in this path action, before anything else is considered. */
const BY_ACTION: Readonly<Record<string, VenueId>> = {
  fame_upload: 'creator', fame_livestream: 'creator',
  fame_series: 'studio', fame_film: 'studio', fame_present: 'studio', fame_audition: 'studio',
  fame_single: 'backstage', fame_album: 'backstage', fame_gig: 'backstage', fame_tour: 'backstage', fame_domestic_tour: 'backstage', fame_comeback: 'backstage',
  fame_charity: 'cafe',
};

/** The room this shift is worked in: from the path action, then the job, then words in the skin id. */
export function venueFor(input: MinigameInput): VenueId {
  const action = typeof input.params.pathAction === 'string' ? input.params.pathAction : '';
  if (BY_ACTION[action]) return BY_ACTION[action];
  if (action.startsWith('crime_')) return 'corner';
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/sports.?day|varsity|athletics|match.?day|fixture|sports_coach/.test(key)) return 'field';
  if (/exam|revision|student|school|classroom|lesson|college|university|tutor|library/.test(key)) return 'library';
  if (/tv_|television|producer|film|studio|audition|broadcast/.test(key)) return 'studio';
  if (/creator|upload|livestream|influencer|vlog/.test(key)) return 'creator';
  if (/tour|backstage|stage|concert|festival|arena|roadie|gig|comeback/.test(key)) return 'backstage';
  if (/hospital|ward|nurse|clinic|medical|triage/.test(key)) return 'ward';
  if (/crime|hustle|fence/.test(key)) return 'corner';
  if (/pub|bar_|_bar|barmaid|barman|bartender|publican|tavern/.test(key)) return 'pub';
  if (/shop|retail|store|till|sales|market/.test(key)) return 'shop';
  return 'cafe';
}
