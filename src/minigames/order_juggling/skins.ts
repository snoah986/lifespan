/**
 * Order Juggling — job skins.
 *
 * One simulation, three workplaces: a diner/pub floor, a retail counter and a hospital ward. A skin
 * supplies the station names, the step wording and a palette for the canvas; it never changes the
 * rules, so the same balancing applies to every job that uses the `order_juggling` archetype.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type OrderSkinId = 'diner' | 'retail' | 'ward' | 'revision' | 'tour' | 'sports_day';

export interface OrderPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly card: string;
  readonly cardAlt: string;
  readonly ink: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly line: string;
}

export interface OrderSkin {
  readonly id: OrderSkinId;
  /** Sign over the counter/ward. */
  readonly venue: string;
  /** What arrives: an order, a customer, a patient. */
  readonly nounSingular: string;
  readonly nounPlural: string;
  readonly stationLabels: readonly [string, string, string];
  /** Wording variants for one step at each station. */
  readonly stepLabels: readonly [readonly string[], readonly string[], readonly string[]];
  readonly taskNames: readonly string[];
  readonly hint: string;
  /** Visible attributes this shift exercises. */
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: OrderPalette;
}

const POSTWAR: OrderPalette = {
  bg: '#efe4c8',
  bgDeep: '#ddceac',
  panel: '#e7dcc0',
  card: '#f7f0dd',
  cardAlt: '#eadfc6',
  ink: '#1b1710',
  text: '#241f16',
  dim: '#6f6553',
  accent: '#9a6b2f',
  accentSoft: '#c99a52',
  good: '#3f7d4d',
  warn: '#b9791f',
  bad: '#a93b2c',
  line: '#c2b394',
};

const EIGHTIES: OrderPalette = {
  bg: '#2f2115',
  bgDeep: '#22170e',
  panel: '#4a3018',
  card: '#5a3a1d',
  cardAlt: '#452b13',
  ink: '#140d07',
  text: '#f4e3c6',
  dim: '#c3a583',
  accent: '#f0a53c',
  accentSoft: '#ffd27a',
  good: '#69b35c',
  warn: '#e8a020',
  bad: '#d9453a',
  line: '#6f4a22',
};

const MODERN: OrderPalette = {
  bg: '#232a31',
  bgDeep: '#171c21',
  panel: '#313a43',
  card: '#3a454f',
  cardAlt: '#2c353d',
  ink: '#0d1114',
  text: '#e8eff5',
  dim: '#9aa9b6',
  accent: '#2f8fd1',
  accentSoft: '#79c6ff',
  good: '#4cc46a',
  warn: '#e5c33a',
  bad: '#e2483d',
  line: '#4a5661',
};

const DINER: OrderSkin = {
  id: 'diner',
  venue: 'THE COUNTER',
  nounSingular: 'order',
  nounPlural: 'orders',
  stationLabels: ['Drinks', 'Hot plate', 'Till'],
  stepLabels: [
    ['Pour the bitter', 'Pull the stout', 'Brew the tea', 'Top up the lemonade'],
    ['Plate the pie', 'Dish the chips', 'Butter the toast', 'Carve the roast'],
    ['Ring it up', 'Take the money', 'Write the tab', 'Sort the change'],
  ],
  taskNames: ['Table 4', 'Two at the bar', 'The corner booth', 'The lunch rush', 'The regular'],
  hint: 'Take drinks, plates and money in the right order. Keep every table waiting less than the last.',
  attributes: ['charisma', 'memory', 'stamina'],
  palette: POSTWAR,
};

const RETAIL: OrderSkin = {
  id: 'retail',
  venue: 'THE SHOP FLOOR',
  nounSingular: 'customer',
  nounPlural: 'customers',
  stationLabels: ['Till', 'Stockroom', 'Counter'],
  stepLabels: [
    ['Scan the item', 'Price the tin', 'Weigh the veg', 'Check the tag'],
    ['Fetch the size', 'Find the box', 'Restock the shelf', 'Check out back'],
    ['Bag it up', 'Take payment', 'Wrap the glass', 'Stamp the receipt'],
  ],
  taskNames: ['The queue at the till', 'A basket of shopping', 'The woman in the hat', 'A delivery slip', 'The Saturday rush'],
  hint: 'Ring up, fetch from the back and bag it before the queue gives up and walks out.',
  attributes: ['charisma', 'memory', 'coordination'],
  palette: EIGHTIES,
};

const WARD: OrderSkin = {
  id: 'ward',
  venue: 'THE WARD',
  nounSingular: 'patient',
  nounPlural: 'patients',
  stationLabels: ['Vitals', 'Meds', 'Notes'],
  stepLabels: [
    ['Take obs', 'Check the chart', 'Temperature and pulse', 'Blood pressure'],
    ['Draw up meds', 'Give the tablets', 'Change the drip', 'Sign for the drugs'],
    ['Update the notes', 'Record the dose', 'File the chart', 'Hand over'],
  ],
  taskNames: ['Bed 6', 'Bay 2', 'The side room', 'A new admission', 'The post-op bed'],
  hint: 'Obs, medication, then the notes. A patient left waiting is a patient in trouble.',
  attributes: ['empathy', 'stressTolerance', 'stamina'],
  palette: MODERN,
};


const REVISION_PALETTE: OrderPalette = {
  bg: '#1f2b24',
  bgDeep: '#151e19',
  panel: '#2a3a30',
  card: '#e8e2ce',
  cardAlt: '#d9d2b8',
  ink: '#121a15',
  text: '#edf3e8',
  dim: '#a8b8aa',
  accent: '#c5a24a',
  accentSoft: '#e6cb8d',
  good: '#5da974',
  warn: '#d4a544',
  bad: '#c25447',
  line: '#43554a',
};

const TOUR_PALETTE: OrderPalette = {
  bg: '#251a2d',
  bgDeep: '#17101d',
  panel: '#352541',
  card: '#4a3157',
  cardAlt: '#3a2745',
  ink: '#120d17',
  text: '#f3e9f7',
  dim: '#b6a3c0',
  accent: '#d76ba8',
  accentSoft: '#f0a8d0',
  good: '#70b68a',
  warn: '#d9b04a',
  bad: '#d24d68',
  line: '#554066',
};


const SPORTS_PALETTE: OrderPalette = {
  bg: '#20321f',
  bgDeep: '#152315',
  panel: '#2c452a',
  card: '#ecf0d9',
  cardAlt: '#dce4c6',
  ink: '#101a10',
  text: '#eef4e3',
  dim: '#b3c3a8',
  accent: '#d3a33c',
  accentSoft: '#f0cd73',
  good: '#5ba765',
  warn: '#d0a036',
  bad: '#bd4a3d',
  line: '#46633f',
};

const SPORTS_DAY: OrderSkin = {
  id: 'sports_day',
  venue: 'SPORTS FIELD · MATCH DAY',
  nounSingular: 'event',
  nounPlural: 'events',
  stationLabels: ['Track', 'Field', 'Results'],
  stepLabels: [
    ['Call the heat', 'Check the lane', 'Hand out bibs', 'Start the race'],
    ['Set the jump', 'Mark the throw', 'Spot the landing', 'Reset the bar'],
    ['Record the time', 'Post the score', 'Update the board', 'Call the next round'],
  ],
  taskNames: ['100m heat', 'Long jump', 'House relay', 'Varsity match', 'Sports day final'],
  hint: 'Keep races, field events and the results board moving together. A late result holds up the next heat.',
  attributes: ['stamina', 'memory', 'charisma'],
  palette: SPORTS_PALETTE,
};

const REVISION: OrderSkin = {
  id: 'revision',
  venue: 'REVISION ROOM · EXAM WEEK',
  nounSingular: 'topic',
  nounPlural: 'topics',
  stationLabels: ['Notes', 'Practice', 'Review'],
  stepLabels: [
    ['Read the source', 'Make the notes', 'Highlight the dates', 'Learn the terms'],
    ['Try a past paper', 'Work the equation', 'Plan the essay', 'Answer the question'],
    ['Mark the answer', 'Check the marks', 'Fix the gap', 'File the card'],
  ],
  taskNames: ['Past paper 1', 'The essay plan', 'Source question', 'The mock exam', 'Flashcard stack'],
  hint: 'Read, practise, then review. A topic revised is a topic you can afford to leave.',
  attributes: ['memory', 'analytical', 'resilience'],
  palette: REVISION_PALETTE,
};

const TOUR: OrderSkin = {
  id: 'tour',
  venue: 'ARENA · BACKSTAGE',
  nounSingular: 'cue',
  nounPlural: 'cues',
  stationLabels: ['Wardrobe', 'Soundcheck', 'Stage'],
  stepLabels: [
    ['Fit the costume', 'Quick-change', 'Press the jacket', 'Find the shoes'],
    ['Check the mic', 'Tune the monitors', 'Set the in-ears', 'Line check'],
    ['Call the entrance', 'Cue the lights', 'Start the set', 'Encore call'],
  ],
  taskNames: ['The opening act', 'The main stage', 'Meet and greet', 'The press line', 'The encore'],
  hint: 'Dress them, check the sound, then get them on stage. The crowd only waits so long.',
  attributes: ['coordination', 'stressTolerance', 'charisma'],
  palette: TOUR_PALETTE,
};

export const ORDER_SKINS: Readonly<Record<OrderSkinId, OrderSkin>> = {
  diner: DINER,
  retail: RETAIL,
  ward: WARD,
  revision: REVISION,
  tour: TOUR,
  sports_day: SPORTS_DAY,
};

/** Skin id/job id and palette decade → the workplace this shift is set in. */
export function resolveOrderSkin(input: MinigameInput): OrderSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/sports.?day|varsity|athletics|match.?day|fixture|sports_coach/.test(key)) return SPORTS_DAY;
  if (/exam|revision|study|student|school|primary|classroom|lesson|college|university|tutor/.test(key)) return REVISION;
  if (/tour|backstage|stage|concert|festival|arena|roadie/.test(key)) return TOUR;
  let skin: OrderSkin;
  if (/hospital|ward|nurse|clinic|medical|triage/.test(key)) skin = WARD;
  else if (/shop|retail|store|till|counter|sales/.test(key)) skin = RETAIL;
  else skin = DINER;

  const decade = /(19|20)\d{2}/.exec(input.skin.palette);
  const year = decade ? Number.parseInt(decade[0], 10) : input.year;
  const palette = year <= 1969 ? POSTWAR : year <= 1989 ? EIGHTIES : MODERN;
  return { ...skin, palette };
}
