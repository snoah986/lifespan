import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  LEAD_IN_MS,
  MAX_STEP_MS,
  START_ENERGY,
  START_FORM,
  TRAINING_CIRCUIT_ID,
  advanceTraining,
  buildResult,
  clamp01,
  computeScore,
  createTrainingConfig,
  createTrainingState,
  cycleAction,
  formAverageOf,
  incidentsFrom,
  metricsFrom,
  performAction,
  performSelected,
  selectedActionId,
  summarize,
  type TrainingState,
  type TrainingSummary,
} from './logic';
import { TRAINING_SKINS, resolveTrainingSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

/** Advance in host-sized frames so MAX_STEP_MS does not swallow the time. */
function run(state: TrainingState, ms: number): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advanceTraining(state, dt);
    left -= dt;
  }
}

function makeState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolveTrainingSkin(input);
  return { state: createTrainingState(createTrainingConfig(input), skin), rng: seeded(seed) };
}

/** Play a whole session with a discipline-based bot. */
function playBot(
  kind: 'good' | 'spam' | 'idle',
  input = sampleInput(),
  seed: number | string = 5,
): number {
  const { state, rng } = makeState(input, seed);
  while (!state.finished) {
    if (state.beatRemainingMs <= 0) {
      if (kind === 'good') {
        const action = state.energy < 0.28 ? 'rest' : state.form < 0.5 ? 'form' : 'push';
        performAction(state, action, rng);
      } else if (kind === 'spam') {
        performAction(state, 'push', rng);
      }
    }
    run(state, MAX_STEP_MS);
  }
  return computeScore(summarize(state));
}

describe('training circuit config', () => {
  it('scales the session with difficulty', () => {
    const easy = createTrainingConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createTrainingConfig(sampleInput({ difficulty: 0.95 }));

    expect(hard.beatMs).toBeLessThan(easy.beatMs);
    expect(hard.pushGain).toBeLessThan(easy.pushGain);
    expect(hard.energyDrain).toBeGreaterThan(easy.energyDrain);
    expect(hard.pushFormCost).toBeGreaterThan(easy.pushFormCost);
    expect(hard.formRecovery).toBeLessThan(easy.formRecovery);
    expect(hard.restRecovery).toBeLessThan(easy.restRecovery);
    expect(hard.injuryThreshold).toBeGreaterThan(easy.injuryThreshold);
  });

  it('scales the session with intensity', () => {
    const minimal = createTrainingConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createTrainingConfig(sampleInput({ intensity: 'standard' }));
    const intense = createTrainingConfig(sampleInput({ intensity: 'intense' }));

    expect(minimal.beatMs).toBeGreaterThan(standard.beatMs);
    expect(intense.beatMs).toBeLessThan(standard.beatMs);
    expect(minimal.energyDrain).toBeLessThan(standard.energyDrain);
    expect(intense.energyDrain).toBeGreaterThan(standard.energyDrain);
    expect(minimal.formRecovery).toBeGreaterThan(standard.formRecovery);
    expect(intense.formRecovery).toBeLessThan(standard.formRecovery);
  });

  it('honours the host session length and clamps it into a playable window', () => {
    const short = createTrainingConfig(sampleInput({ targetDurationSec: 30 }));
    const long = createTrainingConfig(sampleInput({ targetDurationSec: 150 }));
    expect(short.sessionSeconds).toBe(30);
    expect(long.sessionSeconds).toBe(150);
    expect(long.expectedBeats).toBeGreaterThan(short.expectedBeats);
    expect(long.progressGoal).toBeGreaterThan(short.progressGoal);

    expect(createTrainingConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createTrainingConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('training session', () => {
  it('holds the first rep until the short read-in ends', () => {
    const { state, rng } = makeState();
    const early = performSelected(state, rng);
    expect(early.kind).toBe('blocked');
    expect(state.stats.actions).toBe(0);
    expect(state.beatRemainingMs).toBe(LEAD_IN_MS);

    run(state, LEAD_IN_MS);
    expect(state.beatRemainingMs).toBe(0);
    const first = performSelected(state, rng);
    expect(first.kind).toBe('push');
    expect(state.stats.pushes).toBe(1);
    expect(state.beatRemainingMs).toBe(state.config.beatMs);
  });

  it('locks the next rep until the current beat has played out', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    performAction(state, 'push', rng);
    const blocked = performAction(state, 'push', rng);
    expect(blocked.kind).toBe('blocked');
    expect(state.stats.pushes).toBe(1);

    run(state, state.config.beatMs);
    const second = performAction(state, 'push', rng);
    expect(second.kind).toBe('push');
    expect(state.stats.pushes).toBe(2);
  });

  it('push adds work and costs energy and form', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    const energy = state.energy;
    const form = state.form;
    const outcome = performAction(state, 'push', rng);
    expect(outcome.kind).toBe('push');
    expect(outcome.injured).toBe(false);
    expect(outcome.wallHit).toBe(false);
    expect(state.progress).toBeGreaterThan(0);
    expect(state.energy).toBeLessThan(energy);
    expect(state.form).toBeLessThan(form);
    expect(state.stats.formSamples).toBe(1);
  });

  it('form rebuilds form with light work and a small energy cost', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.form = 0.4;
    state.energy = 0.8;
    const progress = state.progress;
    const outcome = performAction(state, 'form', rng);
    expect(outcome.kind).toBe('form');
    expect(state.form).toBeGreaterThan(0.4);
    expect(state.energy).toBeLessThan(0.8);
    expect(state.progress).toBeGreaterThan(progress);
    expect(state.stats.forms).toBe(1);
  });

  it('rest recovers energy and form and adds no work', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.energy = 0.4;
    state.form = 0.4;
    const progress = state.progress;
    const outcome = performAction(state, 'rest', rng);
    expect(outcome.kind).toBe('rest');
    expect(state.energy).toBeGreaterThan(0.4);
    expect(state.form).toBeGreaterThan(0.4);
    expect(state.progress).toBe(progress);
    expect(state.stats.rests).toBe(1);
  });

  it('a push on an empty tank is weak and counts as a wall hit', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.energy = 0;
    state.form = 0.9;
    const outcome = performAction(state, 'push', rng);
    expect(outcome.wallHit).toBe(true);
    expect(outcome.injured).toBe(false);
    expect(state.stats.wallHits).toBe(1);
    expect(state.progress).toBeCloseTo(state.config.pushGain * 0.35, 5);
  });

  it('a push on very low form causes a twinge and gives less work', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.energy = 1;
    state.form = 0.1;
    const outcome = performAction(state, 'push', rng);
    expect(outcome.injured).toBe(true);
    expect(state.stats.injuries).toBe(1);
    expect(state.progress).toBeCloseTo(state.config.pushGain * 0.5, 5);
  });

  it('cycles the action selection and performs the selected action', () => {
    const { state, rng } = makeState();
    expect(selectedActionId(state)).toBe('push');
    cycleAction(state, 1);
    expect(selectedActionId(state)).toBe('form');
    cycleAction(state, 1);
    expect(selectedActionId(state)).toBe('rest');
    cycleAction(state, 1);
    expect(selectedActionId(state)).toBe('push');
    cycleAction(state, -1);
    expect(selectedActionId(state)).toBe('rest');

    run(state, LEAD_IN_MS);
    const outcome = performSelected(state, rng);
    expect(outcome.kind).toBe('rest');
  });

  it('ends the session at the session length and then refuses work', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    run(state, 16000);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
    const after = performSelected(state, rng);
    expect(after.kind).toBe('idle');
  });
});

describe('scoring', () => {
  const base = makeState().state;
  const baseStats = base.stats;

  function summary(overrides: {
    progress?: number;
    formAverage?: number;
    samples?: number;
    injuries?: number;
    wallHits?: number;
  }): TrainingSummary {
    const samples = overrides.samples ?? 20;
    const formAverage = clamp01(overrides.formAverage ?? 0);
    return {
      stats: {
        ...baseStats,
        actions: samples,
        formSamples: samples,
        formSum: formAverage * samples,
        injuries: overrides.injuries ?? 0,
        wallHits: overrides.wallHits ?? 0,
      },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
      progress: overrides.progress ?? 0,
      energyLeft: 0.5,
      formLeft: formAverage,
    };
  }

  it('scores doing nothing as zero', () => {
    expect(computeScore(summary({ progress: 0, samples: 0 }))).toBe(0);
  });

  it('rewards a full circuit with good form and control', () => {
    const good = computeScore(
      summary({ progress: base.config.progressGoal, formAverage: 0.75, injuries: 0, wallHits: 0 }),
    );
    expect(good).toBeGreaterThan(0.8);
    expect(good).toBeLessThanOrEqual(1);
  });

  it('punishes a bruised, messy session', () => {
    const messy = computeScore(
      summary({ progress: base.config.progressGoal * 0.55, formAverage: 0.15, injuries: 3, wallHits: 10 }),
    );
    expect(messy).toBeLessThan(0.45);
  });

  it('does not reward a single action followed by idling', () => {
    const lazy = computeScore(summary({ progress: 0.02, formAverage: 0.9, samples: 1 }));
    expect(lazy).toBeLessThan(0.1);
  });

  it('a disciplined bot beats a spammer and an idle player', () => {
    const good = playBot('good');
    const spam = playBot('spam');
    const idle = playBot('idle');

    expect(good).toBeGreaterThan(0.6);
    expect(spam).toBeLessThan(good - 0.15);
    expect(idle).toBeLessThan(0.05);
  });

  it('builds a schema-valid result with skin-specific attribute gains', () => {
    const input = sampleInput();
    const { state, rng } = makeState(input);
    run(state, LEAD_IN_MS);
    performAction(state, 'push', rng);
    const result = buildResult(input, summarize(state), state.skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0);
    expect(result.grade).toBe(result.grade.toLowerCase());
    expect(Object.keys(result.attributeGains)).toEqual(['stamina', 'fitness', 'coordination']);
    expect(result.metrics.pushActions).toBe(1);
    expect(result.metrics.sessionSeconds).toBeGreaterThan(0);
  });

  it('names the module id and marks clean and messy sessions', () => {
    expect(TRAINING_CIRCUIT_ID).toBe('training_circuit');

    const clean = incidentsFrom(
      summary({ progress: base.config.progressGoal, formAverage: 0.7, injuries: 0, wallHits: 0 }),
    );
    expect(clean).toContain('trained_clean');
    expect(clean).toContain('finished_circuit');

    const hurt = incidentsFrom(
      summary({ progress: base.config.progressGoal * 0.5, formAverage: 0.2, injuries: 1, wallHits: 3 }),
    );
    expect(hurt).toContain('niggling_injury');
    expect(hurt).toContain('hit_the_wall');
    expect(hurt).not.toContain('trained_clean');
  });

  it('reports a live summary and averages form safely', () => {
    const { state, rng } = makeState();
    expect(formAverageOf(summarize(state))).toBe(0);
    run(state, LEAD_IN_MS);
    performAction(state, 'push', rng);
    const live = summarize(state);
    expect(live.progress).toBeGreaterThan(0);
    expect(live.energyLeft).toBeLessThan(START_ENERGY);
    expect(live.formLeft).toBeLessThan(START_FORM);
    expect(Object.keys(metricsFrom(live)).length).toBeGreaterThan(8);
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1960s', year = 1964) =>
    resolveTrainingSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette }, year }));

  it('routes military sessions to boot camp', () => {
    const boot = skinFor('military_course_1990s', 'officer', '1990s', 1994);
    expect(boot.id).toBe('boot_camp');
    expect(boot.venue).toContain('BOOT CAMP');
    expect(boot.attributes).toContain('resilience');
  });

  it('routes athlete and pre-season sessions to the training ground', () => {
    const athlete = skinFor('training_ground_1950s', 'athlete', '1950s', 1954);
    expect(athlete.id).toBe('pre_season');
    expect(athlete.attributes).toEqual(['stamina', 'fitness', 'coordination']);

    const coach = skinFor('squad_training_2020s', 'coach', '2020s', 2024);
    expect(coach.id).toBe('pre_season');
    expect(coach.attributes).toContain('empathy');
    expect(coach.attributes).toContain('publicSpeaking');
  });

  it('routes health club sessions to the class', () => {
    const club = skinFor('fitness_class_2000s', 'fitness_instructor', '2000s', 2004);
    expect(club.id).toBe('health_club');
    expect(club.exerciseNames.join(' ')).toMatch(/class|row|treadmill/i);
  });

  it('varies the palette by decade and keeps four skins', () => {
    expect(Object.keys(TRAINING_SKINS).length).toBeGreaterThanOrEqual(4);
    const fifties = skinFor('training_ground_1950s', 'athlete', '1950s', 1954);
    const nineties = skinFor('training_ground_1990s', 'athlete', '1990s', 1994);
    const modern = skinFor('fitness_class_2000s', 'fitness_instructor', '2000s', 2004);
    expect(fifties.palette.bg).not.toBe(nineties.palette.bg);
    expect(nineties.palette.bg).not.toBe(modern.palette.bg);
  });
});
