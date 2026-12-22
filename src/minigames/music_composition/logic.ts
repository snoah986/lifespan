/**
 * Music Composition — pure tune-building rules.
 *
 * A session is a short set of tunes. Each tune brief has four parts, and each part asks for a
 * melodic shape (rise, fall, hold, arch or settle) inside a note range. The player picks one of
 * four written phrases for each part; the phrase is scored on how well its shape matches and how
 * far it stays inside the range. Nothing here touches the DOM, a clock or Pixi: the host feeds
 * input, and the seeded rng decides the briefs and the distractors.
 */
import type { RandomStream } from '../../engine/rng';
import {
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import type { MusicSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function average(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export const MUSIC_COMPOSITION_ID = 'music_composition';

/** Four parts per tune: an opening, two middle parts and an ending. */
export const SECTIONS_PER_TUNE = 4;
/** Four written phrases to choose from at each part. */
export const OPTIONS_PER_SECTION = 4;
/** Each phrase is four notes on a five-note scale (degrees 0–4). */
export const PHRASE_NOTES = 4;
export const MIN_SESSION_SECONDS = 20;
export const MAX_SESSION_SECONDS = 300;
export const MAX_TUNES_PER_SET = 8;

/* ------------------------------------------------------------------ shapes and ranges */

export type ShapeId = 'rise' | 'fall' | 'hold' | 'arch' | 'settle';
export type RegisterId = 'low' | 'mid' | 'high' | 'wide';

export interface ShapeInfo {
  readonly label: string;
  readonly blurb: string;
}

export const SHAPE_INFO: Readonly<Record<ShapeId, ShapeInfo>> = {
  rise: { label: 'RISE', blurb: 'climbs from low to high' },
  fall: { label: 'FALL', blurb: 'drops from high to low' },
  hold: { label: 'HOLD', blurb: 'stays on one or two notes' },
  arch: { label: 'ARCH', blurb: 'rises, then comes back down' },
  settle: { label: 'SETTLE', blurb: 'ends on the home note' },
};

export interface RegisterInfo {
  readonly label: string;
  /** Lowest degree allowed, 0–4. */
  readonly low: number;
  /** Highest degree allowed, 0–4. */
  readonly high: number;
}

export const REGISTER_INFO: Readonly<Record<RegisterId, RegisterInfo>> = {
  low: { label: 'LOW (notes 1–3)', low: 0, high: 2 },
  mid: { label: 'MIDDLE (notes 2–4)', low: 1, high: 3 },
  high: { label: 'HIGH (notes 3–5)', low: 2, high: 4 },
  wide: { label: 'FULL (notes 1–5)', low: 0, high: 4 },
};

/** Shape takes 60% of a section's score, range fit takes 40%. */
export const SHAPE_WEIGHT = 0.6;
export const FIT_WEIGHT = 0.4;

/* ------------------------------------------------------------------ phrases and briefs */

export interface Phrase {
  /** Four scale degrees, 0 (home) to 4 (top note). */
  readonly degrees: readonly number[];
  /** Four note lengths in beats, 1 or 2. */
  readonly beats: readonly number[];
}

export interface SectionSpec {
  readonly index: number;
  readonly name: string;
  readonly shape: ShapeId;
  readonly register: RegisterId;
  readonly options: readonly Phrase[];
  /** Index of the phrase that best fits the brief. */
  readonly bestOption: number;
}

export interface TuneBrief {
  readonly index: number;
  readonly title: string;
  readonly sections: readonly SectionSpec[];
}

export interface SectionResult {
  readonly sectionIndex: number;
  readonly optionIndex: number;
  readonly shapeScore: number;
  readonly fitScore: number;
  readonly quality: number;
}

export interface TuneResult {
  readonly tuneIndex: number;
  readonly title: string;
  readonly sections: readonly SectionResult[];
  readonly shapeAvg: number;
  readonly fitAvg: number;
  readonly score: number;
}

export type MusicPhase = 'compose' | 'review' | 'finished';
export type QualityBand = 'perfect' | 'close' | 'partial' | 'miss';

export function qualityBand(quality: number): QualityBand {
  if (quality >= 0.95) return 'perfect';
  if (quality >= 0.75) return 'close';
  if (quality >= 0.5) return 'partial';
  return 'miss';
}

/* ------------------------------------------------------------------ config */

export interface MusicConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  /** How many tune briefs the set holds; paced so the set roughly matches targetDurationSec. */
  readonly tuneCount: number;
  readonly optionCount: number;
  /** Highest quality any option may reach; falls as difficulty rises, so hard briefs have no perfect phrase. */
  readonly bestTargetQuality: number;
  /** Distractor quality sits in [best − distractorMaxGap, best − distractorMinGap]. */
  readonly distractorMinGap: number;
  readonly distractorMaxGap: number;
}

/** Seconds of composing time one tune is expected to take, by intensity. */
export const MUSIC_PACING: Readonly<Record<Intensity, { secondsPerTune: number; gapBias: number }>> = {
  minimal: { secondsPerTune: 38, gapBias: -0.12 },
  standard: { secondsPerTune: 32, gapBias: 0 },
  intense: { secondsPerTune: 26, gapBias: 0.1 },
};

export function createMusicConfig(input: MinigameInput): MusicConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = MUSIC_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, MIN_SESSION_SECONDS, MAX_SESSION_SECONDS));
  const tuneCount = Math.round(clamp(sessionSeconds / pacing.secondsPerTune, 1, MAX_TUNES_PER_SET));
  const tuning = clamp01(difficulty + pacing.gapBias);
  return {
    difficulty,
    intensity,
    sessionSeconds,
    tuneCount,
    optionCount: OPTIONS_PER_SECTION,
    bestTargetQuality: lerp(1, 0.78, tuning),
    distractorMinGap: lerp(0.6, 0.25, tuning),
    distractorMaxGap: lerp(0.95, 0.5, tuning),
  };
}

/* ------------------------------------------------------------------ scoring */

/** How well a four-note contour matches the shape the brief asks for, 0–1. */
export function shapeScore(degrees: readonly number[], shape: ShapeId): number {
  const first = degrees[0] ?? 0;
  const last = degrees[degrees.length - 1] ?? 0;
  const previous = degrees[degrees.length - 2] ?? last;
  const highest = Math.max(...degrees);
  const lowest = Math.min(...degrees);
  switch (shape) {
    case 'rise': {
      const climb = clamp01((last - first) / 2);
      let upward = 0;
      for (let i = 1; i < degrees.length; i++) {
        if ((degrees[i] ?? 0) >= (degrees[i - 1] ?? 0)) upward += 1;
      }
      return 0.6 * climb + 0.4 * (upward / Math.max(1, degrees.length - 1));
    }
    case 'fall': {
      const drop = clamp01((first - last) / 2);
      let downward = 0;
      for (let i = 1; i < degrees.length; i++) {
        if ((degrees[i] ?? 0) <= (degrees[i - 1] ?? 0)) downward += 1;
      }
      return 0.6 * drop + 0.4 * (downward / Math.max(1, degrees.length - 1));
    }
    case 'hold': {
      const spread = highest - lowest;
      return 1 - clamp01((spread - 1) / 2.5);
    }
    case 'arch': {
      let peakIndex = 0;
      for (let i = 1; i < degrees.length; i++) {
        if ((degrees[i] ?? 0) > (degrees[peakIndex] ?? 0)) peakIndex = i;
      }
      const climb = clamp01((highest - first) / 2);
      const fallBack = clamp01((highest - last) / 2);
      const middle = peakIndex > 0 && peakIndex < degrees.length - 1 ? 1 : 0.4;
      return 0.4 * climb + 0.4 * fallBack + 0.2 * middle;
    }
    case 'settle': {
      if (last === 0) return previous <= 1 ? 1 : 0.75;
      return Math.max(0, 0.35 - last * 0.08);
    }
  }
}

/** Share of the phrase's notes that sit inside the brief's range, 0–1. */
export function fitScore(degrees: readonly number[], register: RegisterId): number {
  const range = REGISTER_INFO[register];
  if (degrees.length === 0) return 0;
  let inside = 0;
  for (const degree of degrees) {
    if (degree >= range.low && degree <= range.high) inside += 1;
  }
  return inside / degrees.length;
}

export interface PhraseEvaluation {
  readonly shapeScore: number;
  readonly fitScore: number;
  readonly quality: number;
}

export function evaluatePhrase(phrase: Phrase, shape: ShapeId, register: RegisterId): PhraseEvaluation {
  const shapePart = shapeScore(phrase.degrees, shape);
  const fitPart = fitScore(phrase.degrees, register);
  return { shapeScore: shapePart, fitScore: fitPart, quality: SHAPE_WEIGHT * shapePart + FIT_WEIGHT * fitPart };
}

/* ------------------------------------------------------------------ brief generation */

const TUNE_PATTERNS: ReadonlyArray<readonly [ShapeId, ShapeId, ShapeId, ShapeId]> = [
  ['rise', 'hold', 'arch', 'settle'],
  ['hold', 'rise', 'fall', 'settle'],
  ['arch', 'rise', 'fall', 'settle'],
  ['rise', 'fall', 'arch', 'fall'],
  ['hold', 'arch', 'rise', 'settle'],
  ['fall', 'hold', 'rise', 'settle'],
  ['rise', 'arch', 'hold', 'fall'],
  ['arch', 'hold', 'fall', 'settle'],
  ['rise', 'arch', 'fall', 'settle'],
  ['hold', 'rise', 'arch', 'settle'],
];

/** A phrase that fully matches the shape inside a register; always present in the candidate pool. */
function templateDegrees(shape: ShapeId, register: RegisterId): number[] {
  const { low, high } = REGISTER_INFO[register];
  switch (shape) {
    case 'rise':
      return [low, low + 1, high, high];
    case 'fall':
      return [high, high, low + 1, low];
    case 'hold': {
      const base = Math.min(low + 1, high - 1);
      return [base, base + 1, base, base + 1];
    }
    case 'arch':
      return [low, high, low + 1, low];
    case 'settle':
      return [1, 2, 1, 0];
  }
}

interface Candidate {
  readonly phrase: Phrase;
  readonly quality: number;
  readonly key: string;
}

function phraseKey(phrase: Phrase): string {
  return `${phrase.degrees.join('-')}/${phrase.beats.join('-')}`;
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function shuffle<T>(items: T[], rng: RandomStream): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const a = items[i];
    const b = items[j];
    if (a !== undefined && b !== undefined) {
      items[i] = b;
      items[j] = a;
    }
  }
  return items;
}

export interface OptionsResult {
  readonly options: Phrase[];
  readonly bestOption: number;
}

/**
 * Build four phrases for one section: the template match, three distractors whose closeness
 * depends on difficulty, and a shuffled order so the right answer never sits in a fixed place.
 */
export function generateOptions(
  shape: ShapeId,
  register: RegisterId,
  config: MusicConfig,
  rng: RandomStream,
): OptionsResult {
  const pool = new Map<string, Candidate>();
  const add = (phrase: Phrase) => {
    const key = phraseKey(phrase);
    if (pool.has(key)) return;
    const evaluation = evaluatePhrase(phrase, shape, register);
    pool.set(key, { phrase, quality: evaluation.quality, key });
  };

  const base = templateDegrees(shape, register);
  add({ degrees: base, beats: [1, 1, 1, 1] });
  add({ degrees: base, beats: [1, 1, 2, 2] });
  add({ degrees: base, beats: [2, 1, 1, 1] });
  // Enumerate every four-note contour on the five-note scale, so the best option under the
  // difficulty ceiling is as close to that ceiling as the scoring allows.
  for (let code = 0; code < 625; code++) {
    const degrees = [Math.floor(code / 125) % 5, Math.floor(code / 25) % 5, Math.floor(code / 5) % 5, code % 5];
    add({ degrees, beats: code % 3 === 0 ? [1, 1, 2, 2] : [1, 1, 1, 1] });
  }

  const sorted = [...pool.values()].sort((a, b) => b.quality - a.quality || compareKeys(a.key, b.key));
  const ceiling = config.bestTargetQuality + 1e-9;
  const eligible = sorted.filter((candidate) => candidate.quality <= ceiling);
  const best = eligible[0] ?? sorted[0]!;
  const bestQuality = best.quality;

  const chosenKeys = new Set<string>([best.key]);

  // Two near-miss distractors inside the configured gap band (relaxed only if the pool is thin).
  const near: Candidate[] = [];
  const nearBands: ReadonlyArray<readonly [number, number]> = [
    [config.distractorMinGap, config.distractorMaxGap],
    [Math.max(0.02, config.distractorMinGap * 0.5), 1],
    [0.02, 1],
  ];
  for (const [minGap, maxGap] of nearBands) {
    if (near.length >= 2) break;
    const candidates = sorted.filter(
      (candidate) =>
        !chosenKeys.has(candidate.key) &&
        candidate.quality <= bestQuality - minGap &&
        candidate.quality >= bestQuality - maxGap,
    );
    for (const candidate of shuffle(candidates, rng)) {
      if (near.length >= 2) break;
      if (chosenKeys.has(candidate.key)) continue;
      near.push(candidate);
      chosenKeys.add(candidate.key);
    }
  }

  // One plainly wrong phrase: far below the best, so a careless pick costs marks at every difficulty.
  const farThreshold = bestQuality - Math.max(0.55, config.distractorMinGap + 0.15);
  const farCandidates = sorted.filter(
    (candidate) => !chosenKeys.has(candidate.key) && candidate.quality <= farThreshold,
  );
  let far = shuffle(farCandidates, rng)[0];
  if (!far) {
    const rest = sorted.filter((candidate) => !chosenKeys.has(candidate.key));
    far = rest[rest.length - 1];
  }
  const distractors: Candidate[] = far ? [...near, far] : [...near];
  if (far) chosenKeys.add(far.key);
  while (distractors.length < 3) {
    const rest = sorted.filter((candidate) => !chosenKeys.has(candidate.key));
    const extra = rest[0];
    if (!extra) break;
    distractors.push(extra);
    chosenKeys.add(extra.key);
  }

  const options: Phrase[] = shuffle([best.phrase, ...distractors.map((candidate) => candidate.phrase)], rng);
  return { options, bestOption: options.indexOf(best.phrase) };
}

function chooseRegister(shape: ShapeId, config: MusicConfig, rng: RandomStream): RegisterId {
  // Settle needs the home note (degree 0), so it only pairs with low or full range.
  if (shape === 'settle') return rng.chance(0.75) ? 'low' : 'wide';
  const wideWeight = config.difficulty < 0.5 ? 2 : 1;
  return rng.weighted<RegisterId>([
    { item: 'low', weight: 3 },
    { item: 'mid', weight: 3 },
    { item: 'high', weight: 3 },
    { item: 'wide', weight: wideWeight },
  ]);
}

export function generateTuneBrief(
  tuneIndex: number,
  config: MusicConfig,
  skin: MusicSkin,
  rng: RandomStream,
  usedTitles: readonly string[] = [],
): TuneBrief {
  const unused = skin.tuneTitles.filter((title) => !usedTitles.includes(title));
  const titlePool = unused.length > 0 ? unused : skin.tuneTitles;
  const title = titlePool[rng.int(0, titlePool.length - 1)]!;
  const pattern = TUNE_PATTERNS[rng.int(0, TUNE_PATTERNS.length - 1)]!;

  const sections: SectionSpec[] = pattern.map((shape, index) => {
    const register = chooseRegister(shape, config, rng);
    const { options, bestOption } = generateOptions(shape, register, config, rng);
    return {
      index,
      name: skin.sectionNames[index] ?? `Part ${index + 1}`,
      shape,
      register,
      options,
      bestOption,
    };
  });

  return { index: tuneIndex, title, sections };
}

/* ------------------------------------------------------------------ state */

export interface MusicState {
  readonly config: MusicConfig;
  readonly skin: MusicSkin;
  phase: MusicPhase;
  tuneIndex: number;
  sectionIndex: number;
  selectedOption: number;
  brief: TuneBrief;
  currentResults: SectionResult[];
  tunes: TuneResult[];
  completedSections: number;
  usedTitles: string[];
  finished: boolean;
  lastMessage: string | null;
}

export function createMusicState(config: MusicConfig, skin: MusicSkin, rng: RandomStream): MusicState {
  const brief = generateTuneBrief(0, config, skin, rng, []);
  return {
    config,
    skin,
    phase: 'compose',
    tuneIndex: 0,
    sectionIndex: 0,
    selectedOption: 0,
    brief,
    currentResults: [],
    tunes: [],
    completedSections: 0,
    usedTitles: [],
    finished: false,
    lastMessage: null,
  };
}

export function currentSection(state: MusicState): SectionSpec | null {
  return state.brief.sections[state.sectionIndex] ?? null;
}

export function cycleOption(state: MusicState, delta: 1 | -1): void {
  if (state.phase !== 'compose') return;
  const count = currentSection(state)?.options.length ?? 0;
  if (count <= 0) return;
  state.selectedOption = (state.selectedOption + delta + count) % count;
}

export function selectOption(state: MusicState, index: number): boolean {
  const count = currentSection(state)?.options.length ?? 0;
  if (state.phase !== 'compose' || index < 0 || index >= count) return false;
  state.selectedOption = index;
  return true;
}

export function evaluateChoice(section: SectionSpec, optionIndex: number): SectionResult {
  const option = section.options[optionIndex] ?? section.options[0]!;
  const evaluation = evaluatePhrase(option, section.shape, section.register);
  return {
    sectionIndex: section.index,
    optionIndex,
    shapeScore: round3(evaluation.shapeScore),
    fitScore: round3(evaluation.fitScore),
    quality: round3(evaluation.quality),
  };
}

export interface PlaceOutcome {
  readonly kind: 'placed' | 'tune_done' | 'idle';
  readonly sectionIndex: number;
  readonly quality: number;
  readonly shapeScore: number;
  readonly fitScore: number;
  readonly tuneScore: number | null;
  readonly finished: boolean;
}

function finalizeTune(state: MusicState): TuneResult {
  const results = state.currentResults;
  return {
    tuneIndex: state.brief.index,
    title: state.brief.title,
    sections: results.map((result) => ({ ...result })),
    shapeAvg: round3(average(results.map((result) => result.shapeScore))),
    fitAvg: round3(average(results.map((result) => result.fitScore))),
    score: round3(average(results.map((result) => result.quality))),
  };
}

/**
 * Place the selected phrase for the current section. On the last section the tune is scored and
 * the state waits in review until the player continues.
 */
export function placeSelected(state: MusicState): PlaceOutcome {
  const section = currentSection(state);
  if (state.finished || state.phase !== 'compose' || !section) {
    return {
      kind: 'idle',
      sectionIndex: state.sectionIndex,
      quality: 0,
      shapeScore: 0,
      fitScore: 0,
      tuneScore: null,
      finished: state.finished,
    };
  }

  const result = evaluateChoice(section, state.selectedOption);
  state.currentResults.push(result);
  state.completedSections += 1;

  if (state.sectionIndex < SECTIONS_PER_TUNE - 1) {
    state.sectionIndex += 1;
    state.selectedOption = 0;
    state.lastMessage = `${section.name}: ${Math.round(result.quality * 100)}%`;
    return {
      kind: 'placed',
      sectionIndex: result.sectionIndex,
      quality: result.quality,
      shapeScore: result.shapeScore,
      fitScore: result.fitScore,
      tuneScore: null,
      finished: false,
    };
  }

  const tune = finalizeTune(state);
  state.tunes.push(tune);
  state.phase = 'review';
  state.lastMessage = `${tune.title}: ${Math.round(tune.score * 100)}%`;
  return {
    kind: 'tune_done',
    sectionIndex: result.sectionIndex,
    quality: result.quality,
    shapeScore: result.shapeScore,
    fitScore: result.fitScore,
    tuneScore: tune.score,
    finished: false,
  };
}

/** Leave the review card: start the next brief, or finish the set after the last tune. */
export function continueFromReview(state: MusicState, rng: RandomStream): 'next' | 'finished' | 'idle' {
  if (!state.finished && state.phase === 'review') {
    if (state.tunes.length >= state.config.tuneCount) {
      state.phase = 'finished';
      state.finished = true;
      state.lastMessage = 'Set complete';
      return 'finished';
    }
    state.tuneIndex += 1;
    state.usedTitles.push(state.brief.title);
    state.currentResults = [];
    state.sectionIndex = 0;
    state.selectedOption = 0;
    state.brief = generateTuneBrief(state.tuneIndex, state.config, state.skin, rng, state.usedTitles);
    state.phase = 'compose';
    state.lastMessage = `${state.brief.title}: ${state.brief.sections[0]?.name ?? 'Opening'}`;
    return 'next';
  }
  return 'idle';
}

/* ------------------------------------------------------------------ scoring, metrics, result */

/** Sections placed in the tune being composed; in review the same results already sit in `tunes`. */
function pendingSections(state: MusicState): SectionResult[] {
  return state.phase === 'compose' ? state.currentResults : [];
}

function allSections(state: MusicState): SectionResult[] {
  const list: SectionResult[] = [];
  for (const tune of state.tunes) for (const section of tune.sections) list.push(section);
  for (const section of pendingSections(state)) list.push(section);
  return list;
}

/** Live score: total quality of placed sections over every section in the planned set, 0–1. */
export function computeScore(state: MusicState): number {
  const totalSections = Math.max(1, state.config.tuneCount * SECTIONS_PER_TUNE);
  let sum = 0;
  for (const tune of state.tunes) for (const section of tune.sections) sum += section.quality;
  for (const section of pendingSections(state)) sum += section.quality;
  return clamp01(sum / totalSections);
}

export function masteryGainFor(score: number): number {
  return Math.round(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6) * 1000) / 1000;
}

export function metricsFrom(state: MusicState): Record<string, number> {
  const all = allSections(state);
  const tuneScores = state.tunes.map((tune) => tune.score);
  return {
    tunesCompleted: state.tunes.length,
    tunesPlanned: state.config.tuneCount,
    sectionsPlaced: state.completedSections,
    shapeScore: round3(average(all.map((section) => section.shapeScore))),
    fitScore: round3(average(all.map((section) => section.fitScore))),
    bestTune: round3(tuneScores.length > 0 ? Math.max(...tuneScores) : 0),
    weakestTune: round3(tuneScores.length > 0 ? Math.min(...tuneScores) : 0),
    strongSections: all.filter((section) => section.quality >= 0.85).length,
    perfectSections: all.filter((section) => section.quality >= 0.995).length,
    weakSections: all.filter((section) => section.quality < 0.5).length,
    score: round3(computeScore(state)),
    targetSeconds: state.config.sessionSeconds,
    optionsPerSection: state.config.optionCount,
  };
}

export function incidentsFrom(state: MusicState, score: number): string[] {
  const incidents: string[] = [];
  const all = allSections(state);
  const fullSet = state.tunes.length >= state.config.tuneCount;
  if (state.tunes.some((tune) => tune.score >= 0.95)) incidents.push('standout_tune');
  if (fullSet && all.length > 0 && all.every((section) => section.quality >= 0.75) && score >= 0.82) {
    incidents.push('clean_set');
  }
  if (fullSet && score < 0.35) incidents.push('unfinished_demo');
  return incidents;
}

export function attributeGainsFor(score: number, skin: MusicSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(clamp01(0.2 - index * 0.05 + 0.3 * s));
  });
  return gains as MinigameResult['attributeGains'];
}

export function buildResult(
  input: MinigameInput,
  state: MusicState,
  skin: MusicSkin,
  options: { autoResolved: boolean; completed?: boolean; durationMs?: number; score?: number },
): MinigameResult {
  const score = round3(clamp01(options.score ?? computeScore(state)));
  const durationMs = Math.max(0, Math.round(options.durationMs ?? 0));
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: options.completed ?? true,
    autoResolved: options.autoResolved,
    durationMs,
    attributeGains: options.autoResolved ? {} : attributeGainsFor(score, skin),
    masteryGain: masteryGainFor(score),
    metrics: metricsFrom(state),
    incidents: incidentsFrom(state, score),
  });
}
