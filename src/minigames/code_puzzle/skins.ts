/**
 * Code Puzzle — job and era skins.
 *
 * One simulation, six decades of work: a 1950s punch room, a 1960s mainframe terminal, a 1980s
 * micro desk, a 1990s office PC, a 2000s web studio and a 2020s laptop. A skin supplies the era
 * dressing and a palette for the canvas; it never changes the instructions or the scoring, so the
 * same balancing applies to every career that uses the `code_puzzle` archetype.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type CodeSkinId = 'punch_room' | 'mainframe' | 'micro_desk' | 'office_pc' | 'web_studio' | 'laptop';

export interface CodePalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly card: string;
  readonly cardAlt: string;
  /** Heading text on the background. */
  readonly ink: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  /** Text drawn on top of `accent` (the RUN button). */
  readonly onAccent: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly line: string;
}

export interface CodeSkin {
  readonly id: CodeSkinId;
  /** Sign over the desk or room, with its decade. */
  readonly venue: string;
  /** What the pile of lines is called on this desk. */
  readonly deckLabel: string;
  /** One plain sentence that explains the game. */
  readonly hint: string;
  /** Visible attributes this work exercises. */
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: CodePalette;
}

const HINT = 'Put the lines in order so the machine prints the target output.';

const PUNCH_ROOM: CodeSkin = {
  id: 'punch_room',
  venue: 'PUNCH ROOM · 1958',
  deckLabel: 'CARD DECK',
  hint: HINT,
  attributes: ['analytical', 'memory', 'resilience'],
  palette: {
    bg: '#efe6cf',
    bgDeep: '#d9cfb4',
    panel: '#e6dcc3',
    card: '#f8f2e2',
    cardAlt: '#e4dac2',
    ink: '#1d1a12',
    text: '#221e15',
    dim: '#6b624f',
    accent: '#7a5a24',
    accentSoft: '#b08a45',
    onAccent: '#fbf7ec',
    good: '#336b3f',
    warn: '#a4691a',
    bad: '#9c3528',
    line: '#bfb191',
  },
};

const MAINFRAME: CodeSkin = {
  id: 'mainframe',
  venue: 'MAINFRAME TERMINAL · 1966',
  deckLabel: 'JOB DECK',
  hint: HINT,
  attributes: ['analytical', 'memory', 'mathAptitude'],
  palette: {
    bg: '#16211f',
    bgDeep: '#0e1615',
    panel: '#223230',
    card: '#2c403d',
    cardAlt: '#1f2e2c',
    ink: '#d7f0e6',
    text: '#d7f0e6',
    dim: '#8fada2',
    accent: '#4ad39a',
    accentSoft: '#8df0c4',
    onAccent: '#0a1110',
    good: '#4ad39a',
    warn: '#e6c14e',
    bad: '#f06a5a',
    line: '#3a5450',
  },
};

const MICRO_DESK: CodeSkin = {
  id: 'micro_desk',
  venue: 'MICRO DESK · 1984',
  deckLabel: 'PROGRAM LINES',
  hint: HINT,
  attributes: ['analytical', 'memory', 'resilience'],
  palette: {
    bg: '#2d2116',
    bgDeep: '#1f160e',
    panel: '#46311d',
    card: '#573c22',
    cardAlt: '#3f2b18',
    ink: '#f6e6ca',
    text: '#f6e6ca',
    dim: '#c5a883',
    accent: '#f2a93b',
    accentSoft: '#ffd27a',
    onAccent: '#160e07',
    good: '#7cc06a',
    warn: '#e8a020',
    bad: '#e05a4a',
    line: '#6c4a25',
  },
};

const OFFICE_PC: CodeSkin = {
  id: 'office_pc',
  venue: 'OFFICE PC · 1996',
  deckLabel: 'SCRIPT LINES',
  hint: HINT,
  attributes: ['analytical', 'memory', 'resilience'],
  palette: {
    bg: '#d9e2e4',
    bgDeep: '#c3d0d4',
    panel: '#e9eff0',
    card: '#f8fbfb',
    cardAlt: '#dde7e9',
    ink: '#102326',
    text: '#12292d',
    dim: '#5a7176',
    accent: '#1c7f8c',
    accentSoft: '#4fb0bc',
    onAccent: '#f5fbfb',
    good: '#2c7a48',
    warn: '#a86f14',
    bad: '#ad3a30',
    line: '#a9bec2',
  },
};

const WEB_STUDIO: CodeSkin = {
  id: 'web_studio',
  venue: 'WEB STUDIO · 2003',
  deckLabel: 'BUILD SCRIPT',
  hint: HINT,
  attributes: ['analytical', 'creativity', 'resilience'],
  palette: {
    bg: '#26282c',
    bgDeep: '#1a1c1f',
    panel: '#33373c',
    card: '#3e434a',
    cardAlt: '#2e3237',
    ink: '#eef1f4',
    text: '#eef1f4',
    dim: '#a3adb6',
    accent: '#f08a3c',
    accentSoft: '#ffb77a',
    onAccent: '#1a1c1f',
    good: '#58c070',
    warn: '#e6c84a',
    bad: '#ee5c4f',
    line: '#4c535b',
  },
};

const LAPTOP: CodeSkin = {
  id: 'laptop',
  venue: 'LAPTOP · 2023',
  deckLabel: 'SOURCE LINES',
  hint: HINT,
  attributes: ['analytical', 'mathAptitude', 'resilience'],
  palette: {
    bg: '#1d2433',
    bgDeep: '#131824',
    panel: '#293247',
    card: '#33405a',
    cardAlt: '#242d40',
    ink: '#e9eefb',
    text: '#e9eefb',
    dim: '#9fabcb',
    accent: '#6ea8ff',
    accentSoft: '#a3c8ff',
    onAccent: '#0b0f17',
    good: '#5ed18b',
    warn: '#f0c756',
    bad: '#ff6b6b',
    line: '#40507a',
  },
};

export const CODE_SKINS: Readonly<Record<CodeSkinId, CodeSkin>> = {
  punch_room: PUNCH_ROOM,
  mainframe: MAINFRAME,
  micro_desk: MICRO_DESK,
  office_pc: OFFICE_PC,
  web_studio: WEB_STUDIO,
  laptop: LAPTOP,
};

function byYear(year: number): CodeSkin {
  if (year < 1960) return PUNCH_ROOM;
  if (year < 1980) return MAINFRAME;
  if (year < 1990) return MICRO_DESK;
  if (year < 2000) return OFFICE_PC;
  if (year < 2020) return WEB_STUDIO;
  return LAPTOP;
}

/** Skin id/job id keywords and decade palette → the desk this shift is set at. */
export function resolveCodeSkin(input: MinigameInput): CodeSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/punch|card|tabulat|key.?punch/.test(key)) return PUNCH_ROOM;
  if (/mainframe|operator|system.?analyst/.test(key)) return MAINFRAME;
  if (/micro|home.?computer|8.?bit|arcade|hacker/.test(key)) return MICRO_DESK;
  if (/office|desktop|it.?support|pc_/.test(key)) return OFFICE_PC;
  if (/web|dot.?com|internet|studio|game.?dev/.test(key)) return WEB_STUDIO;
  if (/laptop|app_|cloud|startup/.test(key)) return LAPTOP;

  const idDecade = /(19|20)\d{2}/.exec(input.skin.id);
  const paletteDecade = /(19|20)\d{2}/.exec(input.skin.palette);
  const raw = idDecade?.[0] ?? paletteDecade?.[0];
  const year = raw ? Number.parseInt(raw, 10) : input.year;
  return byYear(Number.isFinite(year) ? year : 1990);
}
