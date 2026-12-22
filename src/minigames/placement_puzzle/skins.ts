/**
 * Placement Puzzle — job skins.
 *
 * One bay-packing simulation, four workplaces: loading bay, shop window, composing room and
 * circuit bench. A skin supplies wording, item names, attributes and a decade palette; the rules
 * never change, so the same balancing applies to every job that uses `placement_puzzle`.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type PlacementSkinId = 'loading' | 'window' | 'layout' | 'board';

export interface PlacementPalette {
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

export interface PlacementSkin {
  readonly id: PlacementSkinId;
  readonly venue: string;
  readonly hint: string;
  readonly loadNames: readonly string[];
  readonly itemNames: readonly string[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: PlacementPalette;
}

const POSTWAR: PlacementPalette = {
  bg: '#e9e0c6', bgDeep: '#d6c9a6', panel: '#e1d6b8', card: '#f4edda', cardAlt: '#e7dcc2',
  ink: '#1b1710', text: '#241f16', dim: '#6f6553', accent: '#9a6b2f', accentSoft: '#c99a52',
  good: '#3f7d4d', warn: '#b9791f', bad: '#a93b2c', line: '#c2b394',
};

const SIXTIES: PlacementPalette = {
  bg: '#dfe4d8', bgDeep: '#c6d0be', panel: '#eef2e8', card: '#f7faf2', cardAlt: '#dde5d3',
  ink: '#141c14', text: '#1f2a1f', dim: '#5c6b5c', accent: '#3d6b52', accentSoft: '#6fa47f',
  good: '#2f7a45', warn: '#b2852a', bad: '#a34334', line: '#aebca6',
};

const SEVENTIES: PlacementPalette = {
  bg: '#3a2414', bgDeep: '#27170c', panel: '#52331b', card: '#6b4425', cardAlt: '#4c2e18',
  ink: '#160d06', text: '#f6e6ca', dim: '#c9a989', accent: '#e39032', accentSoft: '#ffc46b',
  good: '#70b061', warn: '#e6a52a', bad: '#d94f3c', line: '#7a5229',
};

const EIGHTIES: PlacementPalette = {
  bg: '#1f1f2e', bgDeep: '#14141f', panel: '#2e2e44', card: '#3a3a56', cardAlt: '#282840',
  ink: '#0b0b13', text: '#eceaf7', dim: '#a5a3c2', accent: '#e04f9b', accentSoft: '#ff8ac9',
  good: '#57c58f', warn: '#f0c23a', bad: '#f05454', line: '#48486b',
};

const NINETIES: PlacementPalette = {
  bg: '#1c2f33', bgDeep: '#111f22', panel: '#284247', card: '#325259', cardAlt: '#23393e',
  ink: '#0a1416', text: '#e4f1f2', dim: '#98b7ba', accent: '#22a6a6', accentSoft: '#63d6d2',
  good: '#5cc27e', warn: '#e0b84a', bad: '#e26054', line: '#3f5f65',
};

const MODERN: PlacementPalette = {
  bg: '#232a31', bgDeep: '#171c21', panel: '#313a43', card: '#3a454f', cardAlt: '#2c353d',
  ink: '#0d1114', text: '#e8eff5', dim: '#9aa9b6', accent: '#2f8fd1', accentSoft: '#79c6ff',
  good: '#4cc46a', warn: '#e5c33a', bad: '#e2483d', line: '#4a5661',
};

const LOADING: PlacementSkin = {
  id: 'loading',
  venue: 'THE LOADING BAY',
  hint: 'Pack valuable pieces into the bay: F must stay clear above, H must sit on the floor.',
  loadNames: ['Morning van', 'Market delivery', 'Return load', 'Export crate', 'Corner-shop order'],
  itemNames: ['Crate', 'Barrel', 'Sack of flour', 'Tool chest', 'Wire basket', 'Panel box', 'Cotton bale', 'Spare part'],
  attributes: ['coordination', 'resilience', 'analytical'],
  palette: NINETIES,
};

const WINDOW: PlacementSkin = {
  id: 'window',
  venue: 'THE SHOP WINDOW',
  hint: 'Fit the display pieces into the window: F must stay clear above, H must sit on the base.',
  loadNames: ['Spring display', 'Sale window', 'Christmas window', 'Back-to-school', 'Wedding list'],
  itemNames: ['Display stand', 'Hat box', 'Suitcase', 'Tea set', 'Radio set', 'Mannequin bust', 'Stack of tins', 'Gift hamper'],
  attributes: ['coordination', 'charisma', 'analytical'],
  palette: SIXTIES,
};

const LAYOUT: PlacementSkin = {
  id: 'layout',
  venue: 'THE COMPOSING ROOM',
  hint: 'Fit the blocks onto the page: F must stay clear above, H must sit on the foot.',
  loadNames: ['Front page', 'Classified page', 'Weekend supplement', 'Sports spread', 'Late edition'],
  itemNames: ['Headline block', 'Photo plate', 'Body column', 'Advert box', 'Caption block', 'Rule block', 'Index table', 'Pull quote'],
  attributes: ['analytical', 'memory', 'coordination'],
  palette: SEVENTIES,
};

const BOARD: PlacementSkin = {
  id: 'board',
  venue: 'THE CIRCUIT BENCH',
  hint: 'Fit the modules onto the board: F must stay clear above, H must sit on the lower edge.',
  loadNames: ['Control board', 'Radio chassis', 'Timer board', 'Meter board', 'Test rig'],
  itemNames: ['Power module', 'Capacitor bank', 'Relay block', 'Heat sink', 'Logic board', 'Transformer', 'Terminal strip', 'Display unit'],
  attributes: ['coordination', 'analytical', 'mathAptitude'],
  palette: EIGHTIES,
};

export const PLACEMENT_SKINS: Readonly<Record<PlacementSkinId, PlacementSkin>> = {
  loading: LOADING,
  window: WINDOW,
  layout: LAYOUT,
  board: BOARD,
};

export function resolvePlacementSkin(input: MinigameInput): PlacementSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: PlacementSkin;
  if (/warehouse|loading|cargo|freight|dock|lorry|packer|storeman|porter|hand/.test(key)) skin = LOADING;
  else if (/window|shop|retail|display|visual|stylist|window_dresser/.test(key)) skin = WINDOW;
  else if (/compos|type|print|newspaper|editor|layout|page|press/.test(key)) skin = LAYOUT;
  else if (/circuit|board|electron|assembl|solder|electric|radio|technician/.test(key)) skin = BOARD;
  else skin = LOADING;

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
