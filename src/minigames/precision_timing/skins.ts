/**
 * Precision Timing — job skins.
 *
 * One steady-hand simulation, four workplaces: surgery, craft joinery/watchmaking, machining and
 * electronics soldering. A skin supplies the venue, task wording, a plain instruction sentence,
 * attributes and a decade palette.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type PrecisionSkinId = 'surgery' | 'craft' | 'machining' | 'electronics' | 'carpenter' | 'hairdresser' | 'vet';

export interface PrecisionPalette {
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

export interface PrecisionSkin {
  readonly id: PrecisionSkinId;
  readonly venue: string;
  readonly hint: string;
  readonly taskNames: readonly string[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: PrecisionPalette;
}

const POSTWAR: PrecisionPalette = {
  bg: '#e9e0c6', bgDeep: '#d6c9a6', panel: '#e1d6b8', card: '#f4edda', cardAlt: '#e7dcc2',
  ink: '#1b1710', text: '#241f16', dim: '#6f6553', accent: '#9a6b2f', accentSoft: '#c99a52',
  good: '#3f7d4d', warn: '#b9791f', bad: '#a93b2c', line: '#c2b394',
};

const SIXTIES: PrecisionPalette = {
  bg: '#dfe4d8', bgDeep: '#c6d0be', panel: '#eef2e8', card: '#f7faf2', cardAlt: '#dde5d3',
  ink: '#141c14', text: '#1f2a1f', dim: '#5c6b5c', accent: '#3d6b52', accentSoft: '#6fa47f',
  good: '#2f7a45', warn: '#b2852a', bad: '#a34334', line: '#aebca6',
};

const SEVENTIES: PrecisionPalette = {
  bg: '#3a2414', bgDeep: '#27170c', panel: '#52331b', card: '#6b4425', cardAlt: '#4c2e18',
  ink: '#160d06', text: '#f6e6ca', dim: '#c9a989', accent: '#e39032', accentSoft: '#ffc46b',
  good: '#70b061', warn: '#e6a52a', bad: '#d94f3c', line: '#7a5229',
};

const EIGHTIES: PrecisionPalette = {
  bg: '#1f1f2e', bgDeep: '#14141f', panel: '#2e2e44', card: '#3a3a56', cardAlt: '#282840',
  ink: '#0b0b13', text: '#eceaf7', dim: '#a5a3c2', accent: '#e04f9b', accentSoft: '#ff8ac9',
  good: '#57c58f', warn: '#f0c23a', bad: '#f05454', line: '#48486b',
};

const NINETIES: PrecisionPalette = {
  bg: '#1c2f33', bgDeep: '#111f22', panel: '#284247', card: '#325259', cardAlt: '#23393e',
  ink: '#0a1416', text: '#e4f1f2', dim: '#98b7ba', accent: '#22a6a6', accentSoft: '#63d6d2',
  good: '#5cc27e', warn: '#e0b84a', bad: '#e26054', line: '#3f5f65',
};

const MODERN: PrecisionPalette = {
  bg: '#232a31', bgDeep: '#171c21', panel: '#313a43', card: '#3a454f', cardAlt: '#2c353d',
  ink: '#0d1114', text: '#e8eff5', dim: '#9aa9b6', accent: '#2f8fd1', accentSoft: '#79c6ff',
  good: '#4cc46a', warn: '#e5c33a', bad: '#e2483d', line: '#4a5661',
};

const SURGERY: PrecisionSkin = {
  id: 'surgery',
  venue: 'THE OPERATING THEATRE',
  hint: 'Steer the needle into the band with Left and Right, then press Commit. Hold Brace for fine control.',
  taskNames: ['Appendectomy', 'Suture line', 'Artery clamp', 'Skin graft', 'Fine stitch', 'Closing cut'],
  attributes: ['coordination', 'analytical', 'stressTolerance'],
  palette: POSTWAR,
};

const CRAFT: PrecisionSkin = {
  id: 'craft',
  venue: 'THE WORKBENCH',
  hint: 'Steer the tool into the band with Left and Right, then press Commit. Hold Brace for fine control.',
  taskNames: ['Dovetail joint', 'Mortise and tenon', 'Veneer cut', 'Watch gear', 'Fine stitch', 'Chisel edge'],
  attributes: ['coordination', 'analytical', 'resilience'],
  palette: SIXTIES,
};

const MACHINING: PrecisionSkin = {
  id: 'machining',
  venue: 'THE MACHINE SHOP',
  hint: 'Steer the cutter into the band with Left and Right, then press Commit. Hold Brace for fine control.',
  taskNames: ['Lathe facing', 'Boring cut', 'Thread cutting', 'Milling slot', 'Grinding edge', 'Parting off'],
  attributes: ['coordination', 'mathAptitude', 'analytical'],
  palette: EIGHTIES,
};

const ELECTRONICS: PrecisionSkin = {
  id: 'electronics',
  venue: 'THE SOLDER BENCH',
  hint: 'Steer the tip into the band with Left and Right, then press Commit. Hold Brace for fine control.',
  taskNames: ['Board rework', 'Pin bridge', 'Wire splice', 'Component fit', 'Fine trace', 'Connector crimp'],
  attributes: ['coordination', 'analytical', 'stressTolerance'],
  palette: MODERN,
};

const CARPENTER: PrecisionSkin = {
  id: 'carpenter',
  venue: 'THE WORKBENCH',
  hint: 'Steer the saw along the line with Left and Right. Press Commit at a knot.',
  taskNames: ['Chair leg', 'Table top', 'Shelf', 'Frame', 'Bench seat'],
  attributes: ['coordination', 'analytical', 'stressTolerance'],
  palette: CRAFT.palette,
};

const HAIRDRESSER: PrecisionSkin = {
  id: 'hairdresser',
  venue: 'THE SALON',
  hint: 'Steer with Left and Right. Press Commit to snip the lock.',
  taskNames: ['Bob', 'Fringe', 'Layer', 'Fade', 'Trim'],
  attributes: ['coordination', 'charisma', 'stressTolerance'],
  palette: ELECTRONICS.palette,
};

const VET: PrecisionSkin = {
  id: 'vet',
  venue: 'THE CLINIC',
  hint: 'Steer with Left and Right. Press Commit when the paw is still.',
  taskNames: ['Splinter', 'Bandage', 'Check-up', 'Nail', 'Stitch'],
  attributes: ['coordination', 'empathy', 'stressTolerance'],
  palette: SURGERY.palette,
};

export const PRECISION_SKINS: Readonly<Record<PrecisionSkinId, PrecisionSkin>> = {
  surgery: SURGERY,
  craft: CRAFT,
  machining: MACHINING,
  electronics: ELECTRONICS,
  carpenter: CARPENTER,
  hairdresser: HAIRDRESSER,
  vet: VET,
};

export function resolvePrecisionSkin(input: MinigameInput): PrecisionSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: PrecisionSkin;
  if (/surg|operat|doctor|nurse|theat|clinic|medic|dent/.test(key)) skin = SURGERY;
  else if (/machine|machinist|lathe|mill|engineer|tool|grind/.test(key)) skin = MACHINING;
  else if (/solder|electron|technician|repair|circuit|electric/.test(key)) skin = ELECTRONICS;
  else if (/hairdress|salon|scissor/.test(key)) skin = HAIRDRESSER;
  else if (/vet|clinic|dog|animal|splinter/.test(key)) skin = VET;
  else if (/craft|join|watch|tailor/.test(key)) skin = CRAFT;
  else if (/carpent|bench|saw|wood/.test(key)) skin = CARPENTER;
  else skin = CARPENTER;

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
