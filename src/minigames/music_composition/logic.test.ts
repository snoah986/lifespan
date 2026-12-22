import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  FIT_WEIGHT,
  MUSIC_COMPOSITION_ID,
  OPTIONS_PER_SECTION,
  PHRASE_NOTES,
  REGISTER_INFO,
  SECTIONS_PER_TUNE,
  SHAPE_WEIGHT,
  attributeGainsFor,
  buildResult,
  computeScore,
  continueFromReview,
  createMusicConfig,
  createMusicState,
  currentSection,
  cycleOption,
  evaluateChoice,
  evaluatePhrase,
  fitScore,
  generateOptions,
  generateTuneBrief,
  masteryGainFor,
  metricsFrom,
  placeSelected,
  qualityBand,
  selectOption,
  shapeScore,
  type MusicState,
  type ShapeId,
} from './logic';
import { MUSIC_SKIN_IDS, MUSIC_SKINS, resolveMusicSkin } from './skins';
import { sampleInput, seeded, TARGET_SECONDS } from './testFixtures';

function makeState(input = sampleInput(), seed: number | string = 1): { state: MusicState; rng: RandomStream } {
  const skin = resolveMusicSkin(input);
  const config = createMusicConfig(input);
  const rng = seeded(seed);
  return { state: createMusicState(config, skin, rng), rng };
}

function playWith(state: MusicState, rng: RandomStream, pick: (section: ReturnType<typeof currentSection>) => number): void {
  let guard = 0;
  while (!state.finished && guard < 100) {
    guard += 1;
    if (state.phase === 'review') {
      continueFromReview(state, rng);
      continue;
    }
    const section = currentSection(state);
    if (!section) break;
    selectOption(state, pick(section));
    placeSelected(state);
  }
}

function playBest(state: MusicState, rng: RandomStream): void {
  playWith(state, rng, (section) => section?.bestOption ?? 0);
}

function playWorst(state: MusicState, rng: RandomStream): void {
  playWith(state, rng, (section) => {
    if (!section) return 0;
    let worst = 0;
    let lowest = Number.POSITIVE_INFINITY;
    section.options.forEach((_, index) => {
      const quality = evaluateChoice(section, index).quality;
      if (quality < lowest) {
        lowest = quality;
        worst = index;
      }
    });
    return worst;
  });
}

describe('music composition config', () => {
  it('scales the set size with the target duration and clamps the session length', () => {
    const short = createMusicConfig(sampleInput({ targetDurationSec: 30 }));
    const standard = createMusicConfig(sampleInput({ targetDurationSec: 75 }));
    const long = createMusicConfig(sampleInput({ targetDurationSec: 150 }));

    expect(short.sessionSeconds).toBe(30);
    expect(standard.sessionSeconds).toBe(75);
    expect(long.sessionSeconds).toBe(150);
    expect(long.tuneCount).toBeGreaterThan(short.tuneCount);
    expect(long.tuneCount).toBeLessThanOrEqual(8);
    expect(createMusicConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(20);
    expect(createMusicConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
    expect(short.optionCount).toBe(OPTIONS_PER_SECTION);
  });

  it('makes briefs harder with difficulty and intensity', () => {
    const easy = createMusicConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createMusicConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.bestTargetQuality).toBeLessThan(easy.bestTargetQuality);
    expect(hard.distractorMinGap).toBeLessThan(easy.distractorMinGap);

    const minimal = createMusicConfig(sampleInput({ intensity: 'minimal' }));
    const intense = createMusicConfig(sampleInput({ intensity: 'intense' }));
    expect(minimal.bestTargetQuality).toBeGreaterThan(intense.bestTargetQuality);
    expect(TARGET_SECONDS.intense).toBe(150);
  });
});

describe('phrase scoring', () => {
  it('scores rise and fall contours in the right direction', () => {
    expect(shapeScore([0, 1, 2, 2], 'rise')).toBeGreaterThan(0.95);
    expect(shapeScore([2, 1, 0, 0], 'rise')).toBeLessThan(0.2);
    expect(shapeScore([2, 2, 1, 0], 'fall')).toBeGreaterThan(0.95);
    expect(shapeScore([0, 1, 2, 2], 'fall')).toBeLessThan(0.2);
  });

  it('rewards narrow holds, arching shapes and endings on the home note', () => {
    expect(shapeScore([1, 2, 1, 2], 'hold')).toBe(1);
    expect(shapeScore([0, 4, 0, 4], 'hold')).toBe(0);

    const goodArch = shapeScore([0, 2, 4, 2], 'arch');
    const badArch = shapeScore([4, 3, 2, 1], 'arch');
    expect(goodArch).toBeGreaterThan(0.95);
    expect(goodArch).toBeGreaterThan(badArch + 0.4);

    expect(shapeScore([1, 2, 1, 0], 'settle')).toBe(1);
    expect(shapeScore([2, 1, 0, 0], 'settle')).toBe(1);
    expect(shapeScore([0, 2, 3, 4], 'settle')).toBeLessThan(0.2);
  });

  it('measures range fit as the share of notes inside the brief', () => {
    expect(fitScore([0, 1, 2, 1], 'low')).toBe(1);
    expect(fitScore([0, 4, 0, 4], 'low')).toBe(0.5);
    expect(fitScore([2, 3, 4, 2], 'high')).toBe(1);
    expect(fitScore([3, 4, 3, 4], 'low')).toBe(0);
  });

  it('combines shape and range into one quality score', () => {
    const evaluation = evaluatePhrase({ degrees: [0, 1, 2, 2], beats: [1, 1, 1, 1] }, 'rise', 'low');
    expect(evaluation.shapeScore).toBeGreaterThan(0.95);
    expect(evaluation.fitScore).toBe(1);
    expect(evaluation.quality).toBeCloseTo(SHAPE_WEIGHT * evaluation.shapeScore + FIT_WEIGHT * evaluation.fitScore, 6);
    expect(SHAPE_WEIGHT + FIT_WEIGHT).toBeCloseTo(1, 6);
    expect(qualityBand(1)).toBe('perfect');
    expect(qualityBand(0.8)).toBe('close');
    expect(qualityBand(0.6)).toBe('partial');
    expect(qualityBand(0.2)).toBe('miss');
  });
});

describe('brief generation', () => {
  it('builds four parts, each with four valid phrases and one best fit', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const input = sampleInput({ difficulty: 0.55 });
      const { state } = makeState(input, seed);
      const brief = state.brief;
      expect(brief.title.length).toBeGreaterThan(0);
      expect(MUSIC_SKINS.dance_hall.tuneTitles).toContain(brief.title);
      expect(brief.sections).toHaveLength(SECTIONS_PER_TUNE);

      brief.sections.forEach((section, index) => {
        expect(section.index).toBe(index);
        expect(section.name).toBe(MUSIC_SKINS.dance_hall.sectionNames[index]);
        expect(section.options).toHaveLength(OPTIONS_PER_SECTION);
        const keys = new Set<string>();
        let bestQuality = -1;
        section.options.forEach((phrase, optionIndex) => {
          expect(phrase.degrees).toHaveLength(PHRASE_NOTES);
          expect(phrase.beats).toHaveLength(PHRASE_NOTES);
          for (const degree of phrase.degrees) {
            expect(Number.isInteger(degree)).toBe(true);
            expect(degree).toBeGreaterThanOrEqual(0);
            expect(degree).toBeLessThanOrEqual(4);
          }
          for (const beat of phrase.beats) expect([1, 2]).toContain(beat);
          keys.add(`${phrase.degrees.join('-')}/${phrase.beats.join('-')}`);
          const quality = evaluatePhrase(phrase, section.shape, section.register).quality;
          bestQuality = Math.max(bestQuality, quality);
        });
        expect(keys.size).toBe(OPTIONS_PER_SECTION);
        const chosen = evaluatePhrase(section.options[section.bestOption]!, section.shape, section.register).quality;
        expect(chosen).toBeCloseTo(bestQuality, 6);
        expect(chosen).toBeGreaterThan(0.7);
      });
    }
  });

  it('always gives settle briefs a range that includes the home note', () => {
    let settleSeen = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { state } = makeState(sampleInput(), seed);
      for (const section of state.brief.sections) {
        if (section.shape !== 'settle') continue;
        settleSeen += 1;
        expect(['low', 'wide']).toContain(section.register);
        expect(REGISTER_INFO[section.register].low).toBe(0);
      }
    }
    expect(settleSeen).toBeGreaterThan(0);
  });

  it('is deterministic for a seed and differs across seeds', () => {
    const input = sampleInput({ difficulty: 0.4 });
    const skin = resolveMusicSkin(input);
    const config = createMusicConfig(input);
    const first = generateTuneBrief(0, config, skin, seeded('brief'));
    const second = generateTuneBrief(0, config, skin, seeded('brief'));
    const other = generateTuneBrief(0, config, skin, seeded('other'));
    expect(first).toEqual(second);
    expect(JSON.stringify(first)).not.toBe(JSON.stringify(other));
  });

  it('packs closer distractors as difficulty rises', () => {
    const averageGap = (difficulty: number): number => {
      let sum = 0;
      let count = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const input = sampleInput({ difficulty });
        const brief = generateTuneBrief(0, createMusicConfig(input), resolveMusicSkin(input), seeded(`gap-${seed}`));
        for (const section of brief.sections) {
          const best = evaluatePhrase(section.options[section.bestOption]!, section.shape, section.register).quality;
          section.options.forEach((phrase, index) => {
            if (index === section.bestOption) return;
            sum += best - evaluatePhrase(phrase, section.shape, section.register).quality;
            count += 1;
          });
        }
      }
      return sum / Math.max(1, count);
    };
    expect(averageGap(0.1)).toBeGreaterThan(averageGap(0.9) + 0.15);
  });

  it('produces a full-scoring template option for every shape and valid range on an easy brief', () => {
    const shapes: ShapeId[] = ['rise', 'fall', 'hold', 'arch', 'settle'];
    const registers = ['low', 'mid', 'high', 'wide'] as const;
    const config = createMusicConfig(sampleInput({ difficulty: 0 }));
    for (const shape of shapes) {
      for (const register of registers) {
        if (shape === 'settle' && register !== 'low' && register !== 'wide') continue;
        const { options, bestOption } = generateOptions(shape, register, config, seeded(`${shape}-${register}`));
        expect(options).toHaveLength(OPTIONS_PER_SECTION);
        expect(bestOption).toBeGreaterThanOrEqual(0);
        expect(bestOption).toBeLessThan(OPTIONS_PER_SECTION);
        const qualities = options.map((phrase) => evaluatePhrase(phrase, shape, register).quality);
        const best = qualities[bestOption]!;
        expect(best).toBeGreaterThanOrEqual(0.98);
        for (let i = 0; i < qualities.length; i++) {
          if (i !== bestOption) expect(best).toBeGreaterThanOrEqual(qualities[i]! - 1e-9);
        }
      }
    }
  });
});

describe('session flow', () => {
  it('cycles and selects phrases only while composing', () => {
    const { state } = makeState();
    expect(state.phase).toBe('compose');
    expect(state.selectedOption).toBe(0);
    cycleOption(state, 1);
    expect(state.selectedOption).toBe(1);
    cycleOption(state, -1);
    cycleOption(state, -1);
    expect(state.selectedOption).toBe(3);
    expect(selectOption(state, 2)).toBe(true);
    expect(state.selectedOption).toBe(2);
    expect(selectOption(state, 9)).toBe(false);
  });

  it('places four phrases, then reviews the tune before the next brief', () => {
    const input = sampleInput({ targetDurationSec: 75, intensity: 'standard' });
    const { state, rng } = makeState(input, 2);
    expect(state.config.tuneCount).toBeGreaterThan(1);
    const planned = state.config.tuneCount;

    for (let step = 0; step < SECTIONS_PER_TUNE - 1; step++) {
      const outcome = placeSelected(state);
      expect(outcome.kind).toBe('placed');
      expect(state.phase).toBe('compose');
      expect(state.sectionIndex).toBe(step + 1);
    }
    const done = placeSelected(state);
    expect(done.kind).toBe('tune_done');
    expect(done.tuneScore).not.toBeNull();
    expect(state.phase).toBe('review');
    expect(state.tunes).toHaveLength(1);
    expect(state.currentResults).toHaveLength(SECTIONS_PER_TUNE);
    expect(state.completedSections).toBe(SECTIONS_PER_TUNE);

    // While reviewing, phrase actions do nothing and the tune cannot be re-scored.
    expect(placeSelected(state).kind).toBe('idle');
    selectOption(state, 1);
    cycleOption(state, 1);

    expect(continueFromReview(state, rng)).toBe('next');
    expect(state.phase).toBe('compose');
    expect(state.tuneIndex).toBe(1);
    expect(state.currentResults).toHaveLength(0);
    expect(state.sectionIndex).toBe(0);
    expect(state.tunes).toHaveLength(1);
    expect(planned).toBe(state.config.tuneCount);
  });

  it('finishes a set with the best phrases near full marks and then stops', () => {
    const input = sampleInput({ targetDurationSec: 30, intensity: 'minimal', difficulty: 0 });
    const { state, rng } = makeState(input, 4);
    expect(state.config.tuneCount).toBe(1);
    playBest(state, rng);
    expect(state.finished).toBe(true);
    expect(state.phase).toBe('finished');
    expect(state.tunes).toHaveLength(1);
    expect(computeScore(state)).toBeGreaterThan(0.95);
    expect(continueFromReview(state, rng)).toBe('idle');
    expect(placeSelected(state).kind).toBe('idle');
  });

  it('does not count a reviewed tune twice in the live score', () => {
    const input = sampleInput({ targetDurationSec: 30, intensity: 'minimal', difficulty: 0.35 });
    const { state, rng } = makeState(input, 6);
    playBest(state, rng);
    expect(state.tunes).toHaveLength(1);
    const tune = state.tunes[0]!;
    expect(tune.score).toBeGreaterThan(0.7);
    expect(tune.score).toBeLessThan(0.99);
    expect(computeScore(state)).toBeCloseTo(tune.score, 3);
    const result = buildResult(input, state, state.skin, { autoResolved: false });
    expect(result.score).toBeCloseTo(tune.score, 3);
  });

  it('plays a three-tune set to the end and averages every section', () => {
    const input = sampleInput({ targetDurationSec: 75, difficulty: 0.5 });
    const { state, rng } = makeState(input, 7);
    expect(state.config.tuneCount).toBe(3);
    playBest(state, rng);
    expect(state.tunes).toHaveLength(3);
    expect(state.completedSections).toBe(3 * SECTIONS_PER_TUNE);
    const mean = state.tunes.reduce((total, tune) => total + tune.score, 0) / state.tunes.length;
    expect(mean).toBeLessThan(0.99);
    expect(computeScore(state)).toBeCloseTo(mean, 3);
    expect(computeScore(state)).toBeGreaterThan(0.7);
    const titles = [...state.usedTitles, state.brief.title];
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('scores careless picks well below careful ones', () => {
    const input = sampleInput({ targetDurationSec: 30, intensity: 'minimal', difficulty: 0.4 });
    const best = makeState(input, 5);
    playBest(best.state, best.rng);
    const worst = makeState(input, 5);
    playWorst(worst.state, worst.rng);
    expect(computeScore(best.state)).toBeGreaterThan(computeScore(worst.state) + 0.25);
    expect(computeScore(worst.state)).toBeGreaterThanOrEqual(0);
    expect(computeScore(best.state)).toBeLessThanOrEqual(1);
  });
});

describe('results and skins', () => {
  it('builds a schema-valid result with skin-specific attribute gains and metrics', () => {
    const input = sampleInput({ difficulty: 0 });
    const { state, rng } = makeState(input, 9);
    playBest(state, rng);
    const result = buildResult(input, state, state.skin, { autoResolved: false, durationMs: 42000 });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0.95);
    expect(result.grade).toBe('excellent');
    expect(result.durationMs).toBe(42000);
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(Object.keys(result.attributeGains)).toEqual([...state.skin.attributes]);
    expect(result.metrics.tunesCompleted).toBe(state.config.tuneCount);
    expect(result.metrics.shapeScore).toBeGreaterThan(0.8);
    expect(result.metrics.perfectSections).toBeGreaterThan(0);
    expect(result.incidents).toContain('standout_tune');
    expect(result.incidents).toContain('clean_set');
    expect(result.masteryGain).toBeGreaterThanOrEqual(0.2);
    expect(result.masteryGain).toBeLessThanOrEqual(0.6);
    expect(MUSIC_COMPOSITION_ID).toBe('music_composition');
  });

  it('reports live metrics even before the first phrase is placed', () => {
    const { state } = makeState();
    const metrics = metricsFrom(state);
    expect(Object.keys(metrics).length).toBeGreaterThan(5);
    for (const value of Object.values(metrics)) expect(Number.isFinite(value)).toBe(true);
    expect(metrics.tunesCompleted).toBe(0);
    expect(metrics.tunesPlanned).toBe(state.config.tuneCount);
    expect(metrics.score).toBe(0);
  });

  it('flags a weak set and scales gains inside 0…1', () => {
    const input = sampleInput({ targetDurationSec: 30, intensity: 'minimal', difficulty: 0.1 });
    const { state, rng } = makeState(input, 12);
    playWorst(state, rng);
    const result = buildResult(input, state, state.skin, { autoResolved: false });
    expect(result.metrics.weakSections).toBeGreaterThan(0);
    expect(result.score).toBeLessThan(0.75);
    const gains = attributeGainsFor(1, MUSIC_SKINS.bedroom);
    expect(Object.keys(gains)).toEqual(['analytical', 'resilience', 'coordination']);
    for (const value of Object.values(gains)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(masteryGainFor(0)).toBe(0.2);
    expect(masteryGainFor(1)).toBe(0.6);
  });

  it('ships six skins from the 1950s to the 2020s and routes ids to the right room', () => {
    expect(MUSIC_SKIN_IDS).toHaveLength(6);
    const venues = new Set<string>();
    for (const id of MUSIC_SKIN_IDS) {
      const skin = MUSIC_SKINS[id];
      expect(skin.sectionNames).toHaveLength(SECTIONS_PER_TUNE);
      expect(skin.attributes).toHaveLength(3);
      expect(skin.tuneTitles.length).toBeGreaterThanOrEqual(5);
      venues.add(skin.venue);
    }
    expect(venues.size).toBe(6);

    const skinFor = (id: string, jobId: string, palette = '1950s') =>
      resolveMusicSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

    expect(skinFor('dance_hall_1950s', 'musician', '1950s').id).toBe('dance_hall');
    expect(skinFor('beat_group_1960s', 'musician', '1960s').id).toBe('beat_group');
    expect(skinFor('session_1970s', 'session_musician', '1970s').id).toBe('session');
    expect(skinFor('synth_studio_1980s', 'songwriter', '1980s').id).toBe('synth_studio');
    expect(skinFor('studio_demo_2000s', 'producer', '2000s').id).toBe('studio_demo');
    expect(skinFor('bedroom_producer_2020s', 'producer', '2020s').id).toBe('bedroom');
    expect(skinFor('unknown', 'musician').id).toBe('dance_hall');
    expect(skinFor('bedroom_producer_2020s', 'producer', '2020s').palette.bg).not.toBe(
      skinFor('dance_hall_1950s', 'musician', '1950s').palette.bg,
    );
  });
});
