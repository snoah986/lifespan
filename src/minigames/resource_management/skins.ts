/**
 * Resource Management — job skins.
 *
 * One allocation board, five workplaces: a rationing shop, a farm, a hospital ward, a depot and a
 * control room. A skin supplies the venue, three need labels, a plain instruction sentence,
 * attributes and a decade palette.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type ResourceSkinId = 'shop' | 'farm' | 'ward' | 'depot' | 'control';

export interface ResourcePalette {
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

export interface ResourceSkin {
  readonly id: ResourceSkinId;
  readonly venue: string;
  readonly hint: string;
  readonly needLabels: readonly [string, string, string];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: ResourcePalette;
}

const POSTWAR: ResourcePalette = {
  bg: '#e9e0c6', bgDeep: '#d6c9a6', panel: '#e1d6b8', card: '#f4edda', cardAlt: '#e7dcc2',
  ink: '#1b1710', text: '#241f16', dim: '#6f6553', accent: '#9a6b2f', accentSoft: '#c99a52',
  good: '#3f7d4d', warn: '#b9791f', bad: '#a93b2c', line: '#c2b394',
};

const SIXTIES: ResourcePalette = {
  bg: '#dfe4d8', bgDeep: '#c6d0be', panel: '#eef2e8', card: '#f7faf2', cardAlt: '#dde5d3',
  ink: '#141c14', text: '#1f2a1f', dim: '#5c6b5c', accent: '#3d6b52', accentSoft: '#6fa47f',
  good: '#2f7a45', warn: '#b2852a', bad: '#a34334', line: '#aebca6',
};

const SEVENTIES: ResourcePalette = {
  bg: '#3a2414', bgDeep: '#27170c', panel: '#52331b', card: '#6b4425', cardAlt: '#4c2e18',
  ink: '#160d06', text: '#f6e6ca', dim: '#c9a989', accent: '#e39032', accentSoft: '#ffc46b',
  good: '#70b061', warn: '#e6a52a', bad: '#d94f3c', line: '#7a5229',
};

const EIGHTIES: ResourcePalette = {
  bg: '#1f1f2e', bgDeep: '#14141f', panel: '#2e2e44', card: '#3a3a56', cardAlt: '#282840',
  ink: '#0b0b13', text: '#eceaf7', dim: '#a5a3c2', accent: '#e04f9b', accentSoft: '#ff8ac9',
  good: '#57c58f', warn: '#f0c23a', bad: '#f05454', line: '#48486b',
};

const NINETIES: ResourcePalette = {
  bg: '#1c2f33', bgDeep: '#111f22', panel: '#284247', card: '#325259', cardAlt: '#23393e',
  ink: '#0a1416', text: '#e4f1f2', dim: '#98b7ba', accent: '#22a6a6', accentSoft: '#63d6d2',
  good: '#5cc27e', warn: '#e0b84a', bad: '#e26054', line: '#3f5f65',
};

const MODERN: ResourcePalette = {
  bg: '#232a31', bgDeep: '#171c21', panel: '#313a43', card: '#3a454f', cardAlt: '#2c353d',
  ink: '#0d1114', text: '#e8eff5', dim: '#9aa9b6', accent: '#2f8fd1', accentSoft: '#79c6ff',
  good: '#4cc46a', warn: '#e5c33a', bad: '#e2483d', line: '#4a5661',
};

const SHOP: ResourceSkin = {
  id: 'shop',
  venue: 'THE CORNER SHOP',
  hint: 'Choose a need, set the units, then press Serve before the beat ends. Leftover stock carries over.',
  needLabels: ['Tea and sugar', 'Tinned goods', 'Soap and candles'],
  attributes: ['analytical', 'mathAptitude', 'resilience'],
  palette: POSTWAR,
};

const FARM: ResourceSkin = {
  id: 'farm',
  venue: 'THE FARM',
  hint: 'Choose a need, set the units, then press Serve before the beat ends. Leftover stock carries over.',
  needLabels: ['Field hands', 'Livestock feed', 'Seed corn'],
  attributes: ['resilience', 'stamina', 'analytical'],
  palette: SIXTIES,
};

const WARD: ResourceSkin = {
  id: 'ward',
  venue: 'THE HOSPITAL WARD',
  hint: 'Choose a need, set the units, then press Serve before the beat ends. Leftover stock carries over.',
  needLabels: ['Dressings', 'Analgesics', 'Sterile packs'],
  attributes: ['analytical', 'stressTolerance', 'empathy'],
  palette: SEVENTIES,
};

const DEPOT: ResourceSkin = {
  id: 'depot',
  venue: 'THE DEPOT',
  hint: 'Choose a need, set the units, then press Serve before the beat ends. Leftover stock carries over.',
  needLabels: ['Night routes', 'Yard pickups', 'Bulk orders'],
  attributes: ['analytical', 'coordination', 'mathAptitude'],
  palette: EIGHTIES,
};

const CONTROL: ResourceSkin = {
  id: 'control',
  venue: 'THE CONTROL ROOM',
  hint: 'Choose a need, set the units, then press Serve before the beat ends. Leftover stock carries over.',
  needLabels: ['Hospitals', 'Homes', 'Industry'],
  attributes: ['analytical', 'stressTolerance', 'mathAptitude'],
  palette: MODERN,
};

export const RESOURCE_SKINS: Readonly<Record<ResourceSkinId, ResourceSkin>> = {
  shop: SHOP,
  farm: FARM,
  ward: WARD,
  depot: DEPOT,
  control: CONTROL,
};

export function resolveResourceSkin(input: MinigameInput): ResourceSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: ResourceSkin;
  if (/ward|hospital|nurse|clinic|medic|doctor|health/.test(key)) skin = WARD;
  else if (/farm|harvest|agri|farmer|estate|crop/.test(key)) skin = FARM;
  else if (/control|grid|energy|water|utility|network|dispatch|power/.test(key)) skin = CONTROL;
  else if (/depot|warehouse|logistic|store|supply|transport|yard/.test(key)) skin = DEPOT;
  else if (/shop|corner|ration|grocer|retail|storekeeper/.test(key)) skin = SHOP;
  else skin = SHOP;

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
