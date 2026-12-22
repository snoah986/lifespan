/**
 * Source Verification — job skins.
 *
 * Four desks share one verification simulation: a newspaper fact-check desk, a police records
 * office, an archive room and an audit office. Palettes vary by decade, 1950s to 2020s.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type SourceSkinId = 'press' | 'police' | 'archive' | 'audit';

export interface SourcePalette {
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

export interface SourceSkin {
  readonly id: SourceSkinId;
  readonly venue: string;
  readonly hint: string;
  readonly sourceLabel: string;
  readonly noSourceLabel: string;
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: SourcePalette;
}

const POSTWAR: SourcePalette = {
  bg: '#e9e0c6', bgDeep: '#d6c9a6', panel: '#e1d6b8', card: '#f4edda', cardAlt: '#e7dcc2',
  ink: '#1b1710', text: '#241f16', dim: '#6f6553', accent: '#9a6b2f', accentSoft: '#c99a52',
  good: '#3f7d4d', warn: '#b9791f', bad: '#a93b2c', line: '#c2b394',
};

const SIXTIES: SourcePalette = {
  bg: '#dfe4d8', bgDeep: '#c6d0be', panel: '#eef2e8', card: '#f7faf2', cardAlt: '#dde5d3',
  ink: '#141c14', text: '#1f2a1f', dim: '#5c6b5c', accent: '#3d6b52', accentSoft: '#6fa47f',
  good: '#2f7a45', warn: '#b2852a', bad: '#a34334', line: '#aebca6',
};

const SEVENTIES: SourcePalette = {
  bg: '#3a2414', bgDeep: '#27170c', panel: '#52331b', card: '#6b4425', cardAlt: '#4c2e18',
  ink: '#160d06', text: '#f6e6ca', dim: '#c9a989', accent: '#e39032', accentSoft: '#ffc46b',
  good: '#70b061', warn: '#e6a52a', bad: '#d94f3c', line: '#7a5229',
};

const EIGHTIES: SourcePalette = {
  bg: '#1f1f2e', bgDeep: '#14141f', panel: '#2e2e44', card: '#3a3a56', cardAlt: '#282840',
  ink: '#0b0b13', text: '#eceaf7', dim: '#a5a3c2', accent: '#e04f9b', accentSoft: '#ff8ac9',
  good: '#57c58f', warn: '#f0c23a', bad: '#f05454', line: '#48486b',
};

const NINETIES: SourcePalette = {
  bg: '#1c2f33', bgDeep: '#111f22', panel: '#284247', card: '#325259', cardAlt: '#23393e',
  ink: '#0a1416', text: '#e4f1f2', dim: '#98b7ba', accent: '#22a6a6', accentSoft: '#63d6d2',
  good: '#5cc27e', warn: '#e0b84a', bad: '#e26054', line: '#3f5f65',
};

const MODERN: SourcePalette = {
  bg: '#232a31', bgDeep: '#171c21', panel: '#313a43', card: '#3a454f', cardAlt: '#2c353d',
  ink: '#0d1114', text: '#e8eff5', dim: '#9aa9b6', accent: '#2f8fd1', accentSoft: '#79c6ff',
  good: '#4cc46a', warn: '#e5c33a', bad: '#e2483d', line: '#4a5661',
};

const PRESS: SourceSkin = {
  id: 'press',
  venue: 'THE FACT-CHECK DESK',
  hint: 'Read the claim and three exhibits. Pick the exhibit that settles it, then file your verdict.',
  sourceLabel: 'EXHIBIT',
  noSourceLabel: 'NO SOURCE',
  attributes: ['analytical', 'memory', 'stressTolerance'],
  palette: POSTWAR,
};

const POLICE: SourceSkin = {
  id: 'police',
  venue: 'THE RECORDS OFFICE',
  hint: 'Read the statement and three records. Pick the record that settles it, then file your finding.',
  sourceLabel: 'RECORD',
  noSourceLabel: 'NO RECORD',
  attributes: ['analytical', 'memory', 'resilience'],
  palette: SIXTIES,
};

const ARCHIVE: SourceSkin = {
  id: 'archive',
  venue: 'THE ARCHIVE ROOM',
  hint: 'Read the claim and three documents. Pick the document that settles it, then file your verdict.',
  sourceLabel: 'DOCUMENT',
  noSourceLabel: 'NO DOCUMENT',
  attributes: ['analytical', 'memory', 'resilience'],
  palette: SEVENTIES,
};

const AUDIT: SourceSkin = {
  id: 'audit',
  venue: 'THE AUDIT OFFICE',
  hint: 'Read the assertion and three records. Pick the record that settles it, then file your finding.',
  sourceLabel: 'RECORD',
  noSourceLabel: 'NO RECORD',
  attributes: ['analytical', 'mathAptitude', 'resilience'],
  palette: EIGHTIES,
};

export const SOURCE_SKINS: Readonly<Record<SourceSkinId, SourceSkin>> = {
  press: PRESS,
  police: POLICE,
  archive: ARCHIVE,
  audit: AUDIT,
};

export function resolveSourceSkin(input: MinigameInput): SourceSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: SourceSkin;
  if (/police|constab|court|solicitor|legal|custody|clerk\b/.test(key)) skin = POLICE;
  else if (/archive|library|museum|historian|records|archivist/.test(key)) skin = ARCHIVE;
  else if (/audit|account|finance|tax|compliance|assessor|treasur/.test(key)) skin = AUDIT;
  else if (/press|journal|newspaper|editor|fact.?check|reporter|verif/.test(key)) skin = PRESS;
  else skin = PRESS;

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
