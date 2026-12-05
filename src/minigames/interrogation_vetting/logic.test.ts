import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import { readWorldContext } from '../shared/worldContext';
import {
  INTERROGATION_ASSIST_SECONDS,
  INTERROGATION_VETTING_ID,
  MAX_INTERROGATION_SECONDS,
  MIN_INTERROGATION_SECONDS,
  availableStances,
  boldBluff,
  buildInterrogationResult,
  buildPrompts,
  calculatedBluff,
  createInterrogationConfig,
  createInterrogationState,
  deflect,
  executeStance,
  initialSuspicion,
  interrogationTagLine,
  interrogationScore,
  measuredTruth,
  noComment,
  summarizeInterrogation,
  tickInterrogation,
  toggleInterrogationSpeed,
  tradeFavor,
} from './logic';
import { INTERROGATION_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state(overrides: Record<string, unknown> = {}, seed = 1) {
  return createInterrogationState(sampleInput(overrides), INTERROGATION_SKINS.police_interview, seeded(seed));
}

function backroom(overrides: Record<string, unknown> = {}, seed = 1) {
  return createInterrogationState(sampleInput(overrides), INTERROGATION_SKINS.backroom_lobby, seeded(seed));
}

function setPrompt(court: ReturnType<typeof state>, id: string, seed = 1) {
  const template = court.prompts.find((prompt) => prompt.id === id)!;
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
    expect(a.suspicion).toBe(initialSuspicion(readWorldContext(sampleInput())));
    expect(a.quidProQuo).toBe(0);
    expect(a.speed).toBe(1);
    expect(availableStances()).toEqual([
      'no_comment',
      'measured_truth',
      'deflect',
      'calculated_bluff',
      'bluff',
      'trade_favor',
    ]);
    expect(a.risk.streak).toBe(0);
    expect(a.risk.gambles).toBe(0);
    expect(a.config.sessionSeconds).toBe(75);
    expect(a.config.speedEnabled).toBe(true);
  });

  it('scales prompt cadence and patience with difficulty and intensity', () => {
    const calm = createInterrogationConfig(sampleInput({ difficulty: 0, intensity: 'minimal' }));
    const hard = createInterrogationConfig(sampleInput({ difficulty: 1, intensity: 'intense' }));
    expect(calm.promptIntervalMs).toBeGreaterThan(hard.promptIntervalMs);
    expect(calm.patienceMs).toBeGreaterThan(hard.patienceMs);
    expect(calm.sessionSeconds).toBe(30);
    expect(hard.sessionSeconds).toBe(150);
  });

  it('clamps every session into 30–150s and only unlocks speed once it reaches a minute', () => {
    const short = createInterrogationConfig(sampleInput({ targetDurationSec: 15 }));
    const routine = createInterrogationConfig(sampleInput({ targetDurationSec: 45 }));
    const assisted = createInterrogationConfig(sampleInput({ targetDurationSec: INTERROGATION_ASSIST_SECONDS }));
    const epic = createInterrogationConfig(sampleInput({ targetDurationSec: 900 }));
    expect(short.sessionSeconds).toBe(MIN_INTERROGATION_SECONDS);
    expect(routine.sessionSeconds).toBe(45);
    expect(routine.speedEnabled).toBe(false);
    expect(assisted.sessionSeconds).toBe(60);
    expect(assisted.speedEnabled).toBe(true);
    expect(epic.sessionSeconds).toBe(MAX_INTERROGATION_SECONDS);
    expect(epic.speedEnabled).toBe(true);
  });

  it('keeps the record clean with no comment and builds consistency with measured truth', () => {
    const court = state();
    const start = court.suspicion;
    expect(noComment(court).ok).toBe(true);
    expect(court.consistency).toBe(69);
    expect(court.suspicion).toBe(start + 3);
    expect(court.stats.noComment).toBe(1);
    expect(noComment(court).ok).toBe(false);

    setPrompt(court, 'timeline');
    expect(measuredTruth(court).ok).toBe(true);
    expect(court.consistency).toBeGreaterThan(69);
    expect(court.suspicion).toBeLessThan(start + 3);
    expect(court.stats.measuredTruth).toBe(1);
  });

  it('turns a deflection into a contradiction when the investigator has proof', () => {
    const court = state();
    const start = court.suspicion;
    setPrompt(court, 'cell');
    const outcome = deflect(court);
    expect(outcome.ok).toBe(true);
    expect(outcome.contradiction).toBe(true);
    expect(court.stats.contradictions).toBe(1);
    expect(court.consistency).toBe(59);
    expect(court.suspicion).toBeGreaterThan(start);
    expect(court.history.at(-1)?.contradiction).toBe(true);
  });

  it('catches a bluff cold when proof is on the table', () => {
    const court = state();
    const start = court.suspicion;
    setPrompt(court, 'cell');
    const outcome = calculatedBluff(court, highRng);
    expect(outcome.ok).toBe(true);
    expect(outcome.contradiction).toBe(true);
    expect(court.stats.bluffs).toBe(1);
    expect(court.stats.bluffsCaught).toBe(1);
    expect(court.stats.bluffsLanded).toBe(0);
    expect(court.stats.contradictions).toBe(1);
    expect(court.suspicion).toBeGreaterThan(start);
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

  it('trades a favour for a cooler room and a longer quid-pro-quo trail', () => {
    const court = state();
    setPrompt(court, 'timeline');
    const suspicion = court.suspicion;
    const outcome = tradeFavor(court);
    expect(outcome.ok).toBe(true);
    expect(court.stats.favorsTraded).toBe(1);
    expect(court.suspicion).toBeLessThan(suspicion);
    expect(court.quidProQuo).toBeGreaterThan(0);
    expect(court.history.at(-1)?.stance).toBe('trade_favor');
    expect(tradeFavor(court).ok).toBe(false);
  });

  it('burns more of the ledger when the room already holds proof', () => {
    const clean = state();
    setPrompt(clean, 'timeline');
    tradeFavor(clean);

    const proved = state();
    setPrompt(proved, 'cell');
    const outcome = tradeFavor(proved);
    expect(outcome.contradiction).toBe(true);
    expect(proved.quidProQuo).toBeGreaterThan(clean.quidProQuo);
    expect(proved.stats.favorsTraded).toBe(1);
  });

  it('exposes the room once the favour ledger is full', () => {
    const court = backroom();
    for (let index = 0; index < 40 && !court.finished; index++) {
      setPrompt(court, 'donor');
      tradeFavor(court);
    }
    expect(court.finished).toBe(true);
    expect(court.reason).toBe('exposed');
    expect(court.quidProQuo).toBe(100);
    expect(court.status).toMatch(/ledger/);
  });

  it('executes all six stances through one entry point', () => {
    const court = state();
    expect(executeStance(court, 'no_comment', seeded(1)).ok).toBe(true);
    setPrompt(court, 'timeline');
    expect(executeStance(court, 'measured_truth', seeded(1)).ok).toBe(true);
    setPrompt(court, 'call');
    expect(executeStance(court, 'deflect', seeded(1)).ok).toBe(true);
    setPrompt(court, 'timeline');
    expect(executeStance(court, 'calculated_bluff', seeded(1)).ok).toBe(true);
    setPrompt(court, 'timeline');
    expect(executeStance(court, 'bluff', seeded(1)).ok).toBe(true);
    setPrompt(court, 'timeline');
    expect(executeStance(court, 'trade_favor', seeded(1)).ok).toBe(true);
  });

  it('lands the bold bluff as a streak-scaled gamble', () => {
    const court = state();
    setPrompt(court, 'timeline');
    const before = court.suspicion;
    const outcome = boldBluff(court, zeroRng);
    expect(outcome.ok).toBe(true);
    expect(outcome.contradiction).toBe(false);
    expect(court.stats.boldBluffs).toBe(1);
    expect(court.stats.boldLanded).toBe(1);
    expect(court.suspicion).toBeLessThan(before);
    expect(court.risk.streak).toBeGreaterThan(0);
    expect(court.risk.gambleWins).toBe(1);
    expect(court.risk.gambleLosses).toBe(0);
    expect(court.quidProQuo).toBeGreaterThan(0);
    const summary = summarizeInterrogation(court);
    expect(summary.metrics.boldLanded).toBe(1);
    expect(summary.metrics.boldCaught).toBe(0);
    expect(summary.metrics.gambleWins).toBe(1);
    expect(summary.metrics.gambleRate).toBe(1);
    expect(summary.metrics.bestStreak).toBeGreaterThanOrEqual(1);
    expect(summary.incidents).toContain('gamble_landed');
  });

  it('burns the room when the bold bluff misses', () => {
    const court = state();
    setPrompt(court, 'cell');
    const before = { suspicion: court.suspicion, consistency: court.consistency };
    const outcome = boldBluff(court, highRng);
    expect(outcome.ok).toBe(true);
    expect(outcome.contradiction).toBe(true);
    expect(court.stats.boldBluffs).toBe(1);
    expect(court.stats.boldLanded).toBe(0);
    expect(court.suspicion).toBeGreaterThan(before.suspicion);
    expect(court.consistency).toBeLessThan(before.consistency);
    expect(court.risk.streak).toBe(0);
    expect(court.risk.gambleLosses).toBe(1);
    const summary = summarizeInterrogation(court);
    expect(summary.metrics.boldCaught).toBe(1);
    expect(summary.metrics.gambleLosses).toBe(1);
    expect(summary.incidents).toContain('gamble_missed');
  });

  it('refuses the bold bluff without a live question or a thin account', () => {
    const idle = state();
    idle.activePrompt = null;
    expect(boldBluff(idle, zeroRng).ok).toBe(false);
    expect(idle.risk.gambles).toBe(0);

    const thin = state();
    setPrompt(thin, 'timeline');
    thin.consistency = 10;
    const refused = boldBluff(thin, zeroRng);
    expect(refused.ok).toBe(false);
    expect(refused.message).toMatch(/thin/);
    expect(thin.risk.gambles).toBe(0);
    expect(thin.stats.boldBluffs).toBe(0);

    const over = state();
    setPrompt(over, 'timeline');
    over.finished = true;
    expect(boldBluff(over, zeroRng).ok).toBe(false);
  });

  it('builds and breaks streaks across stances', () => {
    const court = state();
    setPrompt(court, 'timeline');
    measuredTruth(court);
    setPrompt(court, 'call');
    measuredTruth(court);
    expect(court.risk.streak).toBe(2);
    expect(court.risk.bestStreak).toBe(2);
    expect(court.risk.momentum).toBeGreaterThan(0);
    let summary = summarizeInterrogation(court);
    expect(summary.metrics.streak).toBe(2);
    expect(summary.metrics.tier).toBe(1);
    expect(summary.incidents).not.toContain('hot_streak');

    setPrompt(court, 'cell');
    deflect(court);
    expect(court.risk.streak).toBe(0);
    summary = summarizeInterrogation(court);
    expect(summary.metrics.streak).toBe(0);
    expect(summary.metrics.tier).toBe(0);
  });

  it('keeps the bold bluff deterministic and its result schema valid', () => {
    const run = (seed: number) => {
      const court = state({}, seed);
      setPrompt(court, 'call');
      boldBluff(court, seeded(seed));
      return buildInterrogationResult(court, sampleInput(), 4000, false);
    };
    const a = run(11);
    const b = run(11);
    expect(a).toEqual(b);
    expect(MinigameResultSchema.safeParse(a).success).toBe(true);
    expect(a.metrics.boldBluffs).toBe(1);
    expect(typeof a.metrics.streak).toBe('number');
    expect(typeof a.metrics.momentum).toBe('number');
  });

  it('locks the speed toggle on routine sessions and doubles the clock on long ones', () => {
    const routine = state({ targetDurationSec: 40 });
    expect(toggleInterrogationSpeed(routine).ok).toBe(false);
    expect(routine.speed).toBe(1);

    const long = state({ targetDurationSec: 120 });
    expect(toggleInterrogationSpeed(long).ok).toBe(true);
    expect(long.speed).toBe(2);
    tickInterrogation(long, 100, seeded(1));
    expect(Math.round(long.elapsedMs)).toBe(200);
    toggleInterrogationSpeed(long);
    expect(long.speed).toBe(1);
    tickInterrogation(long, 100, seeded(1));
    expect(Math.round(long.elapsedMs)).toBe(300);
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
    let result = tickInterrogation(court, 120, seeded(4));
    for (let index = 0; index < 400 && !result.finished; index++) result = tickInterrogation(court, 120, seeded(index));
    expect(result.finished).toBe(true);
    const summary = summarizeInterrogation(court);
    expect(summary.metrics.sessionSeconds).toBe(MIN_INTERROGATION_SECONDS);
    expect(summary.metrics.speed).toBe(1);
    const built = buildInterrogationResult(court, input, 30_500, false);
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

  it('keeps score bounded, penalises a dirty ledger and gives mastery only to played sessions', () => {
    const court = state();
    court.suspicion = 0;
    court.consistency = 100;
    court.stress = 0;
    const clean = interrogationScore(court);
    expect(clean).toBeLessThanOrEqual(1);
    expect(clean).toBeGreaterThan(0.6);
    court.quidProQuo = 100;
    expect(interrogationScore(court)).toBeLessThan(clean);

    court.quidProQuo = 0;
    const played = buildInterrogationResult(court, sampleInput(), 1000, false);
    const auto = buildInterrogationResult(court, sampleInput(), 1000, true);
    expect(Object.keys(played.attributeGains).length).toBeGreaterThan(0);
    expect(Object.keys(auto.attributeGains).length).toBe(0);
    expect(auto.score).toBeLessThanOrEqual(0.7);
    expect(INTERROGATION_VETTING_ID).toBe('interrogation_vetting');
  });

  it('pulls the case file and clause list into the question pool', () => {
    const input = sampleInput({
      context: {
        caseId: 'CASE-441',
        suspectId: 'suspect_kestrel',
        witnessIds: ['witness_driver', 'witness_barman'],
        forensicClues: ['burned ledger page'],
        city: 'new_york',
        year: 1977,
      },
      seedPayload: { billClauses: ['the licensing carve-out'] },
    });
    const court = createInterrogationState(input, INTERROGATION_SKINS.backroom_lobby, seeded(3));
    expect(court.caseRef).toBe('CASE-441 · suspect_kestrel');
    expect(court.sceneLabel).toContain('NEW YORK');
    expect(court.prompts.length).toBeGreaterThan(INTERROGATION_SKINS.backroom_lobby.prompts.length);
    expect(court.prompts.map((prompt) => prompt.text).join(' ')).toContain('burned ledger page');
    expect(court.prompts.map((prompt) => prompt.text).join(' ')).toContain('the licensing carve-out');
    expect(court.prompts.some((prompt) => prompt.proofHint === 'burned ledger page')).toBe(true);
    expect(court.prompts.every((prompt) => prompt.pressure >= 0 && prompt.pressure <= 1)).toBe(true);
    expect(summarizeInterrogation(court).metrics.witnesses).toBe(2);
  });

  it('scales the opening heat with clout, reputation and press heat', () => {
    const cool = initialSuspicion({ ...readWorldContext(sampleInput()), clout: 95, reputation: 95, pressHeat: 5 });
    const warm = initialSuspicion({ ...readWorldContext(sampleInput()), clout: 5, reputation: 10, pressHeat: 95 });
    expect(cool).toBeLessThan(warm);
    expect(cool).toBeGreaterThanOrEqual(10);
    expect(warm).toBeLessThanOrEqual(60);
    expect(buildPrompts(INTERROGATION_SKINS.police_interview, readWorldContext(sampleInput())).length).toBeGreaterThan(
      INTERROGATION_SKINS.police_interview.prompts.length,
    );
  });

  it('uses the supplied alibi, interviewer and constituency numbers without inventing a contradiction', () => {
    const input = sampleInput({
      context: {
        alibi: 'a signed night shift at the print works',
        counterpart: 'Detective Rowan',
        constituencyVotes: 12430,
        evidenceFacts: ['the time clock agrees'],
      },
    });
    const context = readWorldContext(input);
    const police = createInterrogationState(input, INTERROGATION_SKINS.police_interview, seeded(4));
    const alibi = police.prompts.find((prompt) => prompt.id === 'alibi_check')!;
    expect(alibi.text).toContain('signed night shift');
    expect(alibi.hasProof).toBe(false);
    expect(alibi.proofHint).toContain('corroborated');
    expect(interrogationTagLine(police)).toContain('Detective Rowan');
    expect(context.evidenceFacts).toEqual(['the time clock agrees']);

    const lobby = createInterrogationState(input, INTERROGATION_SKINS.backroom_lobby, seeded(4));
    expect(lobby.sceneLabel).toContain('12.4k');
  });

  it('moves press reputation and heat in opposite directions', () => {
    const press = createInterrogationState(
      sampleInput({ context: { reputation: 42, pressHeat: 68 } }),
      INTERROGATION_SKINS.press_sting,
      seeded(5),
    );
    expect(press.reputation).toBe(42);
    expect(press.pressHeat).toBe(68);
    const heat = press.pressHeat;
    measuredTruth(press);
    expect(press.reputation).toBeGreaterThan(42);
    expect(press.pressHeat).toBeLessThan(heat);
    expect(summarizeInterrogation(press).metrics).toMatchObject({ reputationNow: 43, pressHeatNow: 65 });
  });
});
