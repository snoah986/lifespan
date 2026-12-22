/**
 * Athletic Match — job skins.
 *
 * One timing-and-energy simulation, four events: sprint, distance, field and boxing. A skin gives
 * the venue, event wording, a plain instruction sentence, attributes and a decade palette.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type AthleticSkinId = 'sprint' | 'distance' | 'field' | 'boxing';

export interface AthleticPalette {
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

export interface AthleticSkin {
  readonly id: AthleticSkinId;
  readonly venue: string;
  readonly hint: string;
  readonly eventNames: readonly string[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: AthleticPalette;
}

const POSTWAR: AthleticPalette = {
  bg: '#e9e0c6', bgDeep: '#d6c9a6', panel: '#e1d6b8', card: '#f4edda', cardAlt: '#e7dcc2',
  ink: '#1b1710', text: '#241f16', dim: '#6f6553', accent: '#9a6b2f', accentSoft: '#c99a52',
  good: '#3f7d4d', warn: '#b9791f', bad: '#a93b2c', line: '#c2b394',
};

const SIXTIES: AthleticPalette = {
  bg: '#dfe4d8', bgDeep: '#c6d0be', panel: '#eef2e8', card: '#f7faf2', cardAlt: '#dde5d3',
  ink: '#141c14', text: '#1f2a1f', dim: '#5c6b5c', accent: '#3d6b52', accentSoft: '#6fa47f',
  good: '#2f7a45', warn: '#b2852a', bad: '#a34334', line: '#aebca6',
};

const SEVENTIES: AthleticPalette = {
  bg: '#3a2414', bgDeep: '#27170c', panel: '#52331b', card: '#6b4425', cardAlt: '#4c2e18',
  ink: '#160d06', text: '#f6e6ca', dim: '#c9a989', accent: '#e39032', accentSoft: '#ffc46b',
  good: '#70b061', warn: '#e6a52a', bad: '#d94f3c', line: '#7a5229',
};

const EIGHTIES: AthleticPalette = {
  bg: '#1f1f2e', bgDeep: '#14141f', panel: '#2e2e44', card: '#3a3a56', cardAlt: '#282840',
  ink: '#0b0b13', text: '#eceaf7', dim: '#a5a3c2', accent: '#e04f9b', accentSoft: '#ff8ac9',
  good: '#57c58f', warn: '#f0c23a', bad: '#f05454', line: '#48486b',
};

const NINETIES: AthleticPalette = {
  bg: '#1c2f33', bgDeep: '#111f22', panel: '#284247', card: '#325259', cardAlt: '#23393e',
  ink: '#0a1416', text: '#e4f1f2', dim: '#98b7ba', accent: '#22a6a6', accentSoft: '#63d6d2',
  good: '#5cc27e', warn: '#e0b84a', bad: '#e26054', line: '#3f5f65',
};

const MODERN: AthleticPalette = {
  bg: '#232a31', bgDeep: '#171c21', panel: '#313a43', card: '#3a454f', cardAlt: '#2c353d',
  ink: '#0d1114', text: '#e8eff5', dim: '#9aa9b6', accent: '#2f8fd1', accentSoft: '#79c6ff',
  good: '#4cc46a', warn: '#e5c33a', bad: '#e2483d', line: '#4a5661',
};

const SPRINT: AthleticSkin = {
  id: 'sprint',
  venue: 'THE CINDER TRACK',
  hint: 'Press GO as the marker crosses the zone; breathe to recover energy between efforts.',
  eventNames: ['100m heat', '200m final', 'Relay leg', '60m dash', 'Block start', 'Photo finish'],
  attributes: ['coordination', 'stamina', 'fitness'],
  palette: POSTWAR,
};

const DISTANCE: AthleticSkin = {
  id: 'distance',
  venue: 'THE ROAD RACE',
  hint: 'Press GO as the marker crosses the zone; breathe to recover energy before the next split.',
  eventNames: ['Mile lap', '5k split', '10k circuit', 'Hill climb', 'Final lap', 'Sprint finish'],
  attributes: ['stamina', 'resilience', 'fitness'],
  palette: EIGHTIES,
};

const FIELD: AthleticSkin = {
  id: 'field',
  venue: 'THE FIELD EVENT',
  hint: 'Press GO as the marker crosses the zone; breathe to recover energy between attempts.',
  eventNames: ['Long jump run-up', 'High jump bar', 'Shot put', 'Javelin throw', 'Triple jump', 'Discus turn'],
  attributes: ['coordination', 'strength', 'fitness'],
  palette: SEVENTIES,
};

const BOXING: AthleticSkin = {
  id: 'boxing',
  venue: 'THE RING',
  hint: 'Press GO as the marker crosses the zone; breathe to recover energy between exchanges.',
  eventNames: ['Opening round', 'Jab and move', 'Body shot', 'Counter right', 'Guard up', 'Final bell'],
  attributes: ['coordination', 'resilience', 'stamina'],
  palette: SIXTIES,
};

export const ATHLETIC_SKINS: Readonly<Record<AthleticSkinId, AthleticSkin>> = {
  sprint: SPRINT,
  distance: DISTANCE,
  field: FIELD,
  boxing: BOXING,
};

export function resolveAthleticSkin(input: MinigameInput): AthleticSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: AthleticSkin;
  if (/box|ring|fight|round|pugil/.test(key)) skin = BOXING;
  else if (/field|jump|throw|shot|javelin|discus/.test(key)) skin = FIELD;
  else if (/distance|mile|marathon|endurance|cross.?country|runner/.test(key)) skin = DISTANCE;
  else if (/sprint|track|hurdle|relay|athlet|race|stadium|match|final/.test(key)) skin = SPRINT;
  else skin = SPRINT;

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

  return { ...skin, palette };
}
