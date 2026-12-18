/**
 * Words first, numbers on hover (docs/UI_DESIGN.md). Every stat the player sees maps its number onto one specific word
 * from a fixed band, so "strained" always means the same range wherever it appears. Pure: no React, no state.
 */

export type WordTone = 'good' | 'neutral' | 'warn' | 'bad';

export interface Band {
  /** Inclusive lower bound of the band. */
  from: number;
  word: string;
  tone: WordTone;
}

export interface StatWord {
  word: string;
  tone: WordTone;
  /** "Health 78/100" — for the title attribute and the drill-down. */
  exact: string;
  /** 0–100 for the bar. */
  fill: number;
}

/** Bands are listed low to high; the last band whose `from` is ≤ the value wins. */
function pick(bands: readonly Band[], value: number): Band {
  let found = bands[0]!;
  for (const b of bands) if (value >= b.from) found = b;
  return found;
}

export const HEALTH: readonly Band[] = [
  { from: 0, word: 'critically ill', tone: 'bad' },
  { from: 10, word: 'seriously unwell', tone: 'bad' },
  { from: 25, word: 'in poor health', tone: 'bad' },
  { from: 40, word: 'run down', tone: 'warn' },
  { from: 55, word: 'fair', tone: 'neutral' },
  { from: 70, word: 'in good health', tone: 'good' },
  { from: 85, word: 'fit and well', tone: 'good' },
  { from: 95, word: 'in peak condition', tone: 'good' },
];

export const HAPPINESS: readonly Band[] = [
  { from: 0, word: 'in despair', tone: 'bad' },
  { from: 10, word: 'miserable', tone: 'bad' },
  { from: 25, word: 'low', tone: 'warn' },
  { from: 40, word: 'getting by', tone: 'neutral' },
  { from: 55, word: 'content', tone: 'neutral' },
  { from: 70, word: 'happy', tone: 'good' },
  { from: 85, word: 'thriving', tone: 'good' },
  { from: 95, word: 'elated', tone: 'good' },
];

/** Stress reads the other way: low is good. */
export const STRESS: readonly Band[] = [
  { from: 0, word: 'serene', tone: 'good' },
  { from: 10, word: 'calm', tone: 'good' },
  { from: 25, word: 'settled', tone: 'neutral' },
  { from: 40, word: 'under pressure', tone: 'neutral' },
  { from: 55, word: 'strained', tone: 'warn' },
  { from: 70, word: 'stretched thin', tone: 'bad' },
  { from: 85, word: 'at breaking point', tone: 'bad' },
  { from: 95, word: 'in crisis', tone: 'bad' },
];

/** Opinion of the player, −100…100. */
export const OPINION: readonly Band[] = [
  { from: -100, word: 'hostile', tone: 'bad' },
  { from: -60, word: 'cold', tone: 'bad' },
  { from: -25, word: 'wary', tone: 'warn' },
  { from: 0, word: 'neutral', tone: 'neutral' },
  { from: 15, word: 'friendly', tone: 'neutral' },
  { from: 40, word: 'warm', tone: 'good' },
  { from: 65, word: 'close', tone: 'good' },
  { from: 85, word: 'devoted', tone: 'good' },
];

/** Visible attributes on the 1–20 scale. */
export const ATTRIBUTE: readonly Band[] = [
  { from: 0, word: 'very poor', tone: 'bad' },
  { from: 4, word: 'poor', tone: 'warn' },
  { from: 7, word: 'below average', tone: 'neutral' },
  { from: 10, word: 'average', tone: 'neutral' },
  { from: 13, word: 'good', tone: 'good' },
  { from: 15, word: 'very good', tone: 'good' },
  { from: 17, word: 'excellent', tone: 'good' },
  { from: 19, word: 'exceptional', tone: 'good' },
];

/** Generic 0–100 meters (loyalty, standing, momentum). */
export const LEVEL: readonly Band[] = [
  { from: 0, word: 'none', tone: 'bad' },
  { from: 10, word: 'very low', tone: 'bad' },
  { from: 25, word: 'low', tone: 'warn' },
  { from: 40, word: 'middling', tone: 'neutral' },
  { from: 55, word: 'fair', tone: 'neutral' },
  { from: 70, word: 'high', tone: 'good' },
  { from: 85, word: 'very high', tone: 'good' },
  { from: 95, word: 'total', tone: 'good' },
];

/** Police heat (0–100): low is good. */
export const HEAT: readonly Band[] = [
  { from: 0, word: 'unknown to police', tone: 'good' },
  { from: 10, word: 'a name on a list', tone: 'neutral' },
  { from: 25, word: 'noticed', tone: 'warn' },
  { from: 45, word: 'watched', tone: 'warn' },
  { from: 65, word: 'under investigation', tone: 'bad' },
  { from: 85, word: 'about to be lifted', tone: 'bad' },
];

export type Scale = 'health' | 'happiness' | 'stress' | 'opinion' | 'attribute' | 'level' | 'heat';

const SCALES: Record<Scale, { bands: readonly Band[]; min: number; max: number }> = {
  health: { bands: HEALTH, min: 0, max: 100 },
  happiness: { bands: HAPPINESS, min: 0, max: 100 },
  stress: { bands: STRESS, min: 0, max: 100 },
  opinion: { bands: OPINION, min: -100, max: 100 },
  attribute: { bands: ATTRIBUTE, min: 1, max: 20 },
  level: { bands: LEVEL, min: 0, max: 100 },
  heat: { bands: HEAT, min: 0, max: 100 },
};

export function statWord(scale: Scale, value: number, label = ''): StatWord {
  const { bands, min, max } = SCALES[scale];
  const v = Math.round(Math.max(min, Math.min(max, value)));
  const band = pick(bands, v);
  const fill = ((v - min) / (max - min)) * 100;
  return { word: band.word, tone: band.tone, exact: `${label ? `${label} ` : ''}${v}${max === 100 && min === 0 ? '/100' : max === 20 ? '/20' : ''}`, fill };
}

/** The bands for a scale, for the drill-down legend ("what does 'strained' mean?"). */
export function bandsFor(scale: Scale): readonly Band[] {
  return SCALES[scale].bands;
}
