/**
 * Training Circuit — job skins.
 *
 * One simulation, four workplaces: an academy training ground, an army boot camp, a boxing gym and
 * a health club class. A skin supplies the venue, the exercise wording, a sentence of instruction
 * and a palette; the rules are identical for every job that uses `training_circuit`.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type TrainingSkinId = 'academy' | 'boot_camp' | 'pre_season' | 'health_club';

export interface TrainingPalette {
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

export interface TrainingSkin {
  readonly id: TrainingSkinId;
  /** Sign over the gym / field / depot. Parody names only. */
  readonly venue: string;
  /** One plain sentence that explains the game. */
  readonly hint: string;
  /** Names of the reps; one is shown at a time. */
  readonly exerciseNames: readonly string[];
  /** Visible attributes this session exercises. */
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: TrainingPalette;
}

const POSTWAR: TrainingPalette = {
  bg: '#e9e0c6',
  bgDeep: '#d6c9a6',
  panel: '#e1d6b8',
  card: '#f4edda',
  cardAlt: '#e7dcc2',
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

const SIXTIES: TrainingPalette = {
  bg: '#dfe4d8',
  bgDeep: '#c6d0be',
  panel: '#eef2e8',
  card: '#f7faf2',
  cardAlt: '#dde5d3',
  ink: '#141c14',
  text: '#1f2a1f',
  dim: '#5c6b5c',
  accent: '#3d6b52',
  accentSoft: '#6fa47f',
  good: '#2f7a45',
  warn: '#b2852a',
  bad: '#a34334',
  line: '#aebca6',
};

const SEVENTIES: TrainingPalette = {
  bg: '#3a2414',
  bgDeep: '#27170c',
  panel: '#52331b',
  card: '#6b4425',
  cardAlt: '#4c2e18',
  ink: '#160d06',
  text: '#f6e6ca',
  dim: '#c9a989',
  accent: '#e39032',
  accentSoft: '#ffc46b',
  good: '#70b061',
  warn: '#e6a52a',
  bad: '#d94f3c',
  line: '#7a5229',
};

const EIGHTIES: TrainingPalette = {
  bg: '#1f1f2e',
  bgDeep: '#14141f',
  panel: '#2e2e44',
  card: '#3a3a56',
  cardAlt: '#282840',
  ink: '#0b0b13',
  text: '#eceaf7',
  dim: '#a5a3c2',
  accent: '#e04f9b',
  accentSoft: '#ff8ac9',
  good: '#57c58f',
  warn: '#f0c23a',
  bad: '#f05454',
  line: '#48486b',
};

const NINETIES: TrainingPalette = {
  bg: '#1c2f33',
  bgDeep: '#111f22',
  panel: '#284247',
  card: '#325259',
  cardAlt: '#23393e',
  ink: '#0a1416',
  text: '#e4f1f2',
  dim: '#98b7ba',
  accent: '#22a6a6',
  accentSoft: '#63d6d2',
  good: '#5cc27e',
  warn: '#e0b84a',
  bad: '#e26054',
  line: '#3f5f65',
};

const MODERN: TrainingPalette = {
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

const ACADEMY: TrainingSkin = {
  id: 'academy',
  venue: 'THE CLUB ACADEMY',
  hint: 'Each beat, choose Push, Form or Rest: finish the circuit with good form and energy left.',
  exerciseNames: ['Shuttle runs', 'Press-ups', 'Squat jumps', 'Sprint drill', 'Ball work', 'Bag work'],
  attributes: ['stamina', 'fitness', 'coordination'],
  palette: POSTWAR,
};

const BOOT_CAMP: TrainingSkin = {
  id: 'boot_camp',
  venue: 'BOOT CAMP',
  hint: 'Each beat, choose Push, Form or Rest: finish the circuit without breaking down.',
  exerciseNames: ['Burpees', 'Log carry', 'Rope climb', 'Kit run', 'Hill sprints', 'Beast run'],
  attributes: ['stamina', 'resilience', 'strength'],
  palette: SIXTIES,
};

const PRE_SEASON: TrainingSkin = {
  id: 'pre_season',
  venue: 'PRE-SEASON TRAINING',
  hint: 'Each beat, choose Push, Form or Rest: finish the session with something left in the tank.',
  exerciseNames: ['Lap of the pitch', 'Bleep test', 'Group sprints', 'Gym circuit', 'Cross-country run', 'Five-a-side'],
  attributes: ['stamina', 'fitness', 'coordination'],
  palette: EIGHTIES,
};

const HEALTH_CLUB: TrainingSkin = {
  id: 'health_club',
  venue: 'THE HEALTH CLUB',
  hint: 'Each beat, choose Push, Form or Rest: keep your form and finish the class.',
  exerciseNames: ['Rowing machine', 'Spin class', 'Step class', 'Kettlebell set', 'Treadmill run', 'Free weights'],
  attributes: ['stamina', 'coordination', 'fitness'],
  palette: MODERN,
};

export const TRAINING_SKINS: Readonly<Record<TrainingSkinId, TrainingSkin>> = {
  academy: ACADEMY,
  boot_camp: BOOT_CAMP,
  pre_season: PRE_SEASON,
  health_club: HEALTH_CLUB,
};

/** Skin id / job id and palette decade → the workplace this session is set in. */
export function resolveTrainingSkin(input: MinigameInput): TrainingSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();

  let skin: TrainingSkin;
  if (/military|army|navy|raf|boot|recruit|officer|course|marine|paratroop/.test(key)) skin = BOOT_CAMP;
  else if (/health|fitness|gym|aerobics|instructor|boxer|circuit/.test(key)) skin = HEALTH_CLUB;
  else if (/training|pre.?season|squad|team|athlete|coach|football|sport|match|academy/.test(key)) skin = PRE_SEASON;
  else skin = ACADEMY;

  // A coach's session is a coaching session, so it practices the people-facing attributes.
  const attributes: readonly VisibleAttributeId[] = /coach/.test(key)
    ? ['fitness', 'empathy', 'publicSpeaking']
    : skin.attributes;

  const decade = /(19|20)\d{2}/.exec(input.skin.palette);
  const year = decade ? Number.parseInt(decade[0], 10) : input.year;
  const palette =
    year <= 1959
      ? POSTWAR
      : year <= 1969
        ? SIXTIES
        : year <= 1979
          ? SEVENTIES
          : year <= 1989
            ? EIGHTIES
            : year <= 1999
              ? NINETIES
              : MODERN;

  return { ...skin, attributes, palette };
}
