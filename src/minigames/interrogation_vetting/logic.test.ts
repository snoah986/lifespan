import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import { resolveInterrogationSkin } from './skins';
import {
  INTERROGATION_VETTING_ID,
  INTERROGATION_ASSIST_SECONDS,
  MAX_INTERROGATION_SECONDS,
  MIN_INTERROGATION_SECONDS,
  buildInterrogationResult,
  callBluff,
  createInterrogationConfig,
  createInterrogationState,
  interrogationScore,
  spawnQuestion,
  startReply,
  summarizeInterrogation,
  tickInterrogation,
  toggleInterrogationSpeed,
} from './logic';
import { INTERROGATION_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

const STEP = 1000 / 120;

function runToFinish(state: ReturnType<typeof createInterrogationState>, rng: RandomStream, maxSeconds = 300): void {
  let steps = 0;
  const maxSteps = Math.ceil((maxSeconds * 1000) / STEP) + 100;
  while (!state.finished && steps < maxSteps) {
    tickInterrogation(state, STEP, rng);
    steps++;
  }
}

describe('interrogation logic', () => {
  it('registers the expected module id and constants', () => {
    expect(INTERROGATION_VETTING_ID).toBe('interrogation_vetting');
    expect(MIN_INTERROGATION_SECONDS).toBe(30);
    expect(MAX_INTERROGATION_SECONDS).toBe(150);
    expect(INTERROGATION_ASSIST_SECONDS).toBe(60);
  });

  it('is deterministic for the same seed', () => {
    const input = sampleInput();
    const skin = resolveInterrogationSkin(input);
    const a = createInterrogationState(input, skin, seeded(7));
    const b = createInterrogationState(input, skin, seeded(7));
    const rngA = seeded(7);
    const rngB = seeded(7);
    runToFinish(a, rngA);
    runToFinish(b, rngB);
    expect(b.consistency).toBe(a.consistency);
    expect(b.stress).toBe(a.stress);
    expect(b.suspicion).toBe(a.suspicion);
    expect(b.stats).toEqual(a.stats);
    expect(b.reason).toBe(a.reason);
  });

  it('clamps configuration into the supported range', () => {
    const short = createInterrogationConfig(sampleInput({ targetDurationSec: 10 }));
    const long = createInterrogationConfig(sampleInput({ targetDurationSec: 999 }));
    const assisted = createInterrogationConfig(sampleInput({ targetDurationSec: 60 }));
    expect(short.sessionSeconds).toBe(MIN_INTERROGATION_SECONDS);
    expect(long.sessionSeconds).toBe(MAX_INTERROGATION_SECONDS);
    expect(assisted.speedEnabled).toBe(true);
    expect(short.questionIntervalMs).toBeGreaterThan(0);
    expect(long.patienceMs).toBeGreaterThan(0);
  });

  it('starts with a live question and sensible meters', () => {
    const input = sampleInput();
    const skin = resolveInterrogationSkin(input);
    const state = createInterrogationState(input, skin, seeded(1));
    expect(state.activeQuestion).not.toBeNull();
    expect(state.consistency).toBe(68);
    expect(state.stress).toBe(38);
    expect(state.suspicion).toBeGreaterThanOrEqual(0);
    expect(state.suspicion).toBeLessThanOrEqual(100);
    expect(state.speed).toBe(1);
  });

  it('spawns questions with acts, proof and patience', () => {
    const input = sampleInput();
    const skin = resolveInterrogationSkin(input);
    const state = createInterrogationState(input, skin, seeded(1));
    const question = spawnQuestion(state, state.elapsedMs);
    expect(question.act).toBeGreaterThanOrEqual(1);
    expect(question.act).toBeLessThanOrEqual(3);
    expect(question.replies.length).toBeGreaterThanOrEqual(3);
    expect(question.patienceMs).toBeGreaterThan(0);
    expect(typeof question.hasProof).toBe('boolean');
  });

  it('handles replies and updates meters', () => {
    const input = sampleInput();
    const skin = resolveInterrogationSkin(input);
    const state = createInterrogationState(input, skin, seeded(1));
    const before = state.consistency;
    const result = startReply(state, 'truth');
    expect(result.ok).toBe(true);
    expect(state.speaking).toBe(true);
    const rng = seeded(2);
    let guard = 0;
    while (state.speaking && guard < 1000) {
      tickInterrogation(state, 16, rng);
      guard++;
    }
    expect(state.activeQuestion).toBeNull();
    expect(state.stats.truth).toBe(1);
    expect(state.consistency).not.toBe(before);
  });

  it('can call a bluff and reports correctness', () => {
    const input = sampleInput();
    const skin = resolveInterrogationSkin(input);
    const state = createInterrogationState(input, skin, seeded(1));
    const outcome = callBluff(state);
    expect(typeof outcome.ok).toBe('boolean');
    expect(typeof outcome.right).toBe('boolean');
    if (outcome.ok) expect(state.stats.calledBluffs).toBe(1);
  });

  it('toggles speed only when enabled', () => {
    const input = sampleInput({ targetDurationSec: 30 });
    const skin = resolveInterrogationSkin(input);
    const state = createInterrogationState(input, skin, seeded(1));
    const before = state.speed;
    const result = toggleInterrogationSpeed(state);
    if (state.config.speedEnabled) {
      expect(result.ok).toBe(true);
      expect(state.speed).not.toBe(before);
    } else {
      expect(result.ok).toBe(false);
      expect(state.speed).toBe(before);
    }
  });

  it('finishes within the session and produces a valid result', () => {
    const input = sampleInput();
    const skin = resolveInterrogationSkin(input);
    const state = createInterrogationState(input, skin, seeded(1));
    const rng = seeded(1);
    runToFinish(state, rng);
    expect(state.finished).toBe(true);
    expect(state.reason).not.toBeNull();
    const result = buildInterrogationResult(state, input, state.elapsedMs, false);
    expect(MinigameResultSchema.safeParse(result).success).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(1);
  });

  it('finishes every skin across every supported length', () => {
    const skins = Object.values(INTERROGATION_SKINS);
    const durations = [30, 35, 60, 75, 90, 105, 120, 150];
    for (const skin of skins) {
      for (const duration of durations) {
        const input = sampleInput({ targetDurationSec: duration, skin: { id: skin.id + '_1950s', jobId: 'solicitor', label: skin.id, palette: '1950s' } });
        const resolved = resolveInterrogationSkin(input);
        const state = createInterrogationState(input, resolved, seeded(skin.id + '-' + duration));
        const rng = seeded(skin.id + '-' + duration + '-run');
        runToFinish(state, rng);
        expect(state.finished).toBe(true);
        const result = buildInterrogationResult(state, input, state.elapsedMs, false);
        expect(MinigameResultSchema.safeParse(result).success).toBe(true);
      }
    }
  });

  it('summarizes metrics and cleared state', () => {
    const input = sampleInput();
    const skin = resolveInterrogationSkin(input);
    const state = createInterrogationState(input, skin, seeded(1));
    const rng = seeded(1);
    runToFinish(state, rng);
    const summary = summarizeInterrogation(state);
    expect(typeof summary.score).toBe('number');
    expect(summary.metrics.cleared === 0 || summary.metrics.cleared === 1).toBe(true);
  });
});
