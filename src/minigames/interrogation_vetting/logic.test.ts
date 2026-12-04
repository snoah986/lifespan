import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  INTERROGATION_VETTING_ID,
  availableStances,
  buildInterrogationResult,
  calculatedBluff,
  createInterrogationConfig,
  createInterrogationState,
  deflect,
  executeStance,
  interrogationScore,
  measuredTruth,
  noComment,
  summarizeInterrogation,
  tickInterrogation,
} from './logic';
import { INTERROGATION_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state(overrides: Record<string, unknown> = {}, seed = 1) {
  return createInterrogationState(sampleInput(overrides), INTERROGATION_SKINS.police_interview, seeded(seed));
}

function setPrompt(court: ReturnType<typeof state>, id: string, seed = 1) {
  const template = INTERROGATION_SKINS.police_interview.prompts.find((prompt) => prompt.id === id)!;
  court.activePrompt = {
    ...template,
    instanceId: 99,
    patienceTotalMs: court.config.patienceMs,
    patienceMs: court.config.patienceMs,
  };
  return template;
}

const zeroRng = { next: () => 0 } as unknown as RandomStream;
const highRng = { next: () => 0.99 } as unknown as RandomStream;

describe('interrogation logic', () => {
  it('starts deterministically with a live question and the three meters', () => {
    const a = state({}, 7);
    const b = state({}, 7);
    expect(a.activePrompt?.text).toBe(b.activePrompt?.text);
    expect(a.consistency).toBe(68);
    expect(a.stress).toBe(38);
    expect(a.suspicion).toBe(30);
    expect(availableStances()).toEqual(['no_comment', 'measured_truth', 'deflect', 'calculated_bluff']);
    expect(a.config.sessionSeconds).toBe(75);
  });

  it('scales prompt cadence and patience with difficulty and intensity', () => {
    const calm = createInterrogationConfig(sampleInput({ difficulty: 0, intensity: 'minimal' }));
    const hard = createInterrogationConfig(sampleInput({ difficulty: 1, intensity: 'intense' }));
    expect(calm.promptIntervalMs).toBeGreaterThan(hard.promptIntervalMs);
    expect(calm.patienceMs).toBeGreaterThan(hard.patienceMs);
    expect(calm.sessionSeconds).toBe(30);
    expect(hard.sessionSeconds).toBe(150);
  });

  it('keeps the record clean with no comment and builds consistency with measured truth', () => {
    const court = state();
    expect(noComment(court).ok).toBe(true);
    expect(court.consistency).toBe(69);
    expect(court.suspicion).toBe(33);
    expect(court.stats.noComment).toBe(1);
    expect(noComment(court).ok).toBe(false);

    setPrompt(court, 'timeline');
    expect(measuredTruth(court).ok).toBe(true);
    expect(court.consistency).toBeGreaterThan(69);
    expect(court.suspicion).toBeLessThan(33);
    expect(court.stats.measuredTruth).toBe(1);
  });

  it('turns a deflection into a contradiction when the investigator has proof', () => {
    const court = state();
    setPrompt(court, 'cell');
    const outcome = deflect(court);
    expect(outcome.ok).toBe(true);
    expect(outcome.contradiction).toBe(true);
    expect(court.stats.contradictions).toBe(1);
    expect(court.consistency).toBe(59);
    expect(court.suspicion).toBeGreaterThan(30);
    expect(court.history.at(-1)?.contradiction).toBe(true);
  });

  it('catches a bluff cold when proof is on the table', () => {
    const court = state();
    setPrompt(court, 'cell');
    const outcome = calculatedBluff(court, highRng);
    expect(outcome.ok).toBe(true);
    expect(outcome.contradiction).toBe(true);
    expect(court.stats.bluffs).toBe(1);
    expect(court.stats.bluffsCaught).toBe(1);
    expect(court.stats.bluffsLanded).toBe(0);
    expect(court.stats.contradictions).toBe(1);
    expect(court.suspicion).toBeGreaterThan(30);
  });

  it('lands a bluff when there is no hard proof', () => {
    const court = state();
    setPrompt(court, 'timeline');
    const before = court.suspicion;
    const outcome = calculatedBluff(court, zeroRng);
    expect(outcome.ok).toBe(true);
    expect(outcome.contradiction).toBe(false);
    expect(court.stats.bluffsLanded).toBe(1);
    expect(court.stats.bluffsCaught).toBe(0);
    expect(court.suspicion).toBeLessThan(before);
  });

  it('executes all four stances through one entry point', () => {
    const court = state();
    expect(executeStance(court, 'no_comment', seeded(1)).ok).toBe(true);
    setPrompt(court, 'timeline');
    expect(executeStance(court, 'measured_truth', seeded(1)).ok).toBe(true);
    setPrompt(court, 'call');
    expect(executeStance(court, 'deflect', seeded(1)).ok).toBe(true);
    setPrompt(court, 'timeline');
    expect(executeStance(court, 'calculated_bluff', seeded(1)).ok).toBe(true);
  });

  it('raises suspicion when the answer window closes', () => {
    const court = state();
    court.activePrompt!.patienceMs = 100;
    court.activePrompt!.patienceTotalMs = 100;
    const before = court.suspicion;
    tickInterrogation(court, 120, seeded(2));
    expect(court.stats.timedOut).toBe(1);
    expect(court.suspicion).toBeGreaterThan(before);
    expect(court.activePrompt).toBeNull();
  });

  it('ends at the session clock with a valid result', () => {
    const input = sampleInput({ targetDurationSec: 20 });
    const court = createInterrogationState(input, INTERROGATION_SKINS.police_interview, seeded(4));
    let result = tickInterrogation(court, 20_500, seeded(4));
    for (let index = 0; index < 220 && !result.finished; index++) result = tickInterrogation(court, 100, seeded(index));
    expect(result.finished).toBe(true);
    const summary = summarizeInterrogation(court);
    expect(summary.metrics.sessionSeconds).toBe(20);
    const built = buildInterrogationResult(court, input, 20_500, false);
    expect(MinigameResultSchema.safeParse(built).success).toBe(true);
    expect(built.score).toBeGreaterThanOrEqual(0);
    expect(built.score).toBeLessThanOrEqual(1);
    expect(built.incidents.length).toBeGreaterThan(0);
  });

  it('exposes the subject at maximum suspicion and collapses at zero consistency', () => {
    const exposed = state();
    exposed.suspicion = 100;
    expect(tickInterrogation(exposed, 16, seeded(5)).reason).toBe('exposed');

    const collapsed = state();
    collapsed.consistency = 0;
    expect(tickInterrogation(collapsed, 16, seeded(5)).reason).toBe('collapse');
  });

  it('keeps score bounded and gives mastery only to played sessions', () => {
    const court = state();
    court.suspicion = 0;
    court.consistency = 100;
    court.stress = 0;
    expect(interrogationScore(court)).toBeLessThanOrEqual(1);
    expect(interrogationScore(court)).toBeGreaterThan(0.6);
    const played = buildInterrogationResult(court, sampleInput(), 1000, false);
    const auto = buildInterrogationResult(court, sampleInput(), 1000, true);
    expect(Object.keys(played.attributeGains).length).toBeGreaterThan(0);
    expect(Object.keys(auto.attributeGains).length).toBe(0);
    expect(auto.score).toBeLessThanOrEqual(0.7);
    expect(INTERROGATION_VETTING_ID).toBe('interrogation_vetting');
  });
});
