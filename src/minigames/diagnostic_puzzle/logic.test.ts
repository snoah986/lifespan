import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  CAUSE_COUNT,
  DIAGNOSTIC_PUZZLE_ID,
  MAX_STEP_MS,
  TEST_COUNT,
  TEST_SIGNATURES,
  warnings,
  accuracyOf,
  advanceDiagnostic,
  buildResult,
  careOf,
  commitDiagnosis,
  computeScore,
  createDiagnosticConfig,
  createDiagnosticState,
  currentSymptoms,
  runTest,
  summarize,
  testEfficiencyFor,
  timingRate,
  type DiagnosticState,
} from './logic';
import { DIAGNOSTIC_SKINS, resolveDiagnosticSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function makeState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolveDiagnosticSkin(input);
  const config = createDiagnosticConfig(input);
  return { state: createDiagnosticState(config, skin, seeded(seed)), rng: seeded(seed), skin };
}

function forceFault(state: DiagnosticState, faultIndex: number): void {
  state.faultIndex = faultIndex;
  state.tested = [false, false, false, false];
  state.results = [null, null, null, null];
  state.candidates = Array.from({ length: state.skin.causes.length }, (_, index) => index);
  for (const sign of state.currentCase.signs) sign.result = TEST_SIGNATURES[faultIndex]?.[sign.testIndex] ?? false;
  state.focus = 'tests';
  state.testSelected = 0;
  state.causeSelected = 0;
}

function run(state: DiagnosticState, ms: number): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advanceDiagnostic(state, dt);
    left -= dt;
  }
}

/** Test the fewest useful checks, then commit the one remaining cause. */
function bestTest(state: DiagnosticState): number {
  let best = -1;
  let bestScore = -1;
  for (let t = 0; t < TEST_COUNT; t++) {
    if (state.tested[t]) continue;
    const yes = state.candidates.filter((c) => TEST_SIGNATURES[c]?.[t] === true).length;
    const no = state.candidates.length - yes;
    const score = Math.min(yes, no) * 10 - Math.abs(yes - no);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function playSmart(state: DiagnosticState, rng: ReturnType<typeof seeded>): void {
  let guard = 0;
  while (!state.finished && guard++ < 5000) {
    while (state.candidates.length > 1 && !state.finished) {
      const t = bestTest(state);
      if (t < 0) break;
      runTest(state, t);
    }
    if (state.finished) break;
    commitDiagnosis(state, state.candidates[0] ?? 0, rng);
  }
}

function playAllTests(state: DiagnosticState, rng: ReturnType<typeof seeded>): void {
  let guard = 0;
  while (!state.finished && guard++ < 5000) {
    for (let t = 0; t < TEST_COUNT && !state.finished; t++) runTest(state, t);
    if (state.finished) break;
    commitDiagnosis(state, state.faultIndex, rng);
  }
}

function playGuesser(state: DiagnosticState, rng: ReturnType<typeof seeded>): void {
  let guard = 0;
  while (!state.finished && guard++ < 5000) {
    commitDiagnosis(state, 0, rng);
  }
}

describe('diagnostic puzzle config', () => {
  it('scales test cost and expected cases with difficulty', () => {
    const easy = createDiagnosticConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createDiagnosticConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.testCostMs).toBeLessThan(easy.testCostMs);
    expect(hard.commitCostMs).toBeLessThanOrEqual(easy.commitCostMs);
    expect(hard.expectedCases).toBeGreaterThan(easy.expectedCases);
  });

  it('scales pacing with intensity and honours the target duration', () => {
    const minimal = createDiagnosticConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createDiagnosticConfig(sampleInput({ intensity: 'standard' }));
    const intense = createDiagnosticConfig(sampleInput({ intensity: 'intense' }));
    expect(minimal.testCostMs).toBeLessThan(standard.testCostMs);
    expect(intense.testCostMs).toBeGreaterThan(standard.testCostMs);
    expect(standard.expectedCases).toBeGreaterThan(minimal.expectedCases);
    expect(intense.expectedCases).toBeGreaterThan(standard.expectedCases);
    expect(createDiagnosticConfig(sampleInput({ targetDurationSec: 30 })).sessionSeconds).toBe(30);
    expect(createDiagnosticConfig(sampleInput({ targetDurationSec: 150 })).sessionSeconds).toBe(150);
  });

  it('clamps session length into a playable window', () => {
    expect(createDiagnosticConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createDiagnosticConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });

  it('has five unique cause signatures across four tests', () => {
    const rows = TEST_SIGNATURES.map((row) => row.map((value) => (value ? '1' : '0')).join(''));
    expect(rows).toHaveLength(CAUSE_COUNT);
    expect(new Set(rows).size).toBe(CAUSE_COUNT);
    expect(TEST_SIGNATURES.every((row) => row.length === TEST_COUNT)).toBe(true);
  });
});

describe('case flow', () => {
  it('keeps session time accurate at normal 30 FPS frames', () => {
    const { state } = makeState(sampleInput({ targetDurationSec: 30 }));
    for (let elapsed = 0; elapsed < 30000; elapsed += 1000 / 30) advanceDiagnostic(state, 1000 / 30);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(30000);
  });

  it('guides the tool to a sign and renews a missed prompt', () => {
    const { state } = makeState();
    const first = state.currentCase.signs[0]!;
    state.toolX = first.x;
    state.toolY = first.y;
    const prompt = warnings(state)[0]!;
    expect(prompt.action).toBe('confirm');
    expect(prompt.id).toContain('test-sign-0');
    state.elapsedMs += 1200;
    expect(warnings(state)[0]!.id).not.toBe(prompt.id);
  });

  it('opens a case with symptoms, all causes possible and no tests run', () => {
    const { state, skin } = makeState();
    expect(state.caseIndex).toBe(1);
    expect(state.finished).toBe(false);
    expect(state.candidates).toEqual(Array.from({ length: state.skin.causes.length }, (_, index) => index));
    expect(state.tested).toEqual([false, false, false, false]);
    expect(state.focus).toBe('tests');
    expect(state.faultIndex).toBeGreaterThanOrEqual(0);
    expect(state.faultIndex).toBeLessThan(CAUSE_COUNT);
    expect(currentSymptoms(state)).toEqual(skin.causes[state.faultIndex]!.symptoms);
  });

  it('filters candidates from the test result and charges time', () => {
    const { state } = makeState();
    const before = state.elapsedMs;
    const fault = state.faultIndex;
    const outcome = runTest(state, 0);
    const expected = TEST_SIGNATURES[fault]![0]!;
    expect(outcome.kind).toBe('tested');
    expect(state.results[0]).toBe(expected);
    expect(state.stats.testsRun).toBe(1);
    expect(state.elapsedMs).toBe(before + state.config.testCostMs);
    expect(state.candidates.length).toBeGreaterThan(0);
    expect(state.candidates.length).toBeLessThan(CAUSE_COUNT);
    expect(state.candidates).toContain(fault);
    expect(state.candidates.every((c) => TEST_SIGNATURES[c]![0] === expected)).toBe(true);
    expect(outcome.message).toMatch(/cause/);
  });

  it('refuses a repeated test without charging time', () => {
    const { state } = makeState();
    runTest(state, 1);
    const elapsed = state.elapsedMs;
    const tests = state.stats.testsRun;
    const again = runTest(state, 1);
    expect(again.kind).toBe('already');
    expect(state.elapsedMs).toBe(elapsed);
    expect(state.stats.testsRun).toBe(tests);
  });

  it('isolates the fault after running every test', () => {
    for (let fault = 0; fault < CAUSE_COUNT; fault++) {
      const { state } = makeState();
      forceFault(state, fault);
      for (let t = 0; t < TEST_COUNT; t++) runTest(state, t);
      expect(state.candidates).toEqual([fault]);
    }
  });

  it('scores a confident correct call highest and moves to the next case', () => {
    const { state, rng } = makeState();
    forceFault(state, 1);
    for (let t = 0; t < TEST_COUNT; t++) runTest(state, t);
    expect(state.candidates).toEqual([1]);
    const caseBefore = state.caseIndex;
    const outcome = commitDiagnosis(state, 1, rng);
    expect(outcome.kind).toBe('correct');
    expect(outcome.certainty).toBeCloseTo(0.85, 5);
    expect(state.stats.casesSolved).toBe(1);
    expect(state.stats.casesWrong).toBe(0);
    expect(state.stats.qualitySum).toBeCloseTo(0.85, 5);
    expect(state.caseIndex).toBe(caseBefore + 1);
    expect(state.tested).toEqual([false, false, false, false]);
    expect(state.candidates).toEqual(Array.from({ length: state.skin.causes.length }, (_, index) => index));
    expect(state.lastMessage).toMatch(/Good call|Confirmed/);
  });

  it('penalises a wrong call and records the real fault', () => {
    const { state, rng } = makeState();
    forceFault(state, 2);
    const actual = state.skin.causes[2]!.name;
    const outcome = commitDiagnosis(state, 4, rng);
    expect(outcome.kind).toBe('wrong');
    expect(outcome.certainty).toBeCloseTo(0.4, 5);
    expect(state.stats.casesWrong).toBe(1);
    expect(state.stats.qualitySum).toBe(0);
    expect(state.stats.certaintySum).toBeCloseTo(0.4, 5);
    expect(outcome.message).toContain(actual);
  });

  it('reduces certainty when a call rests on three or four tests', () => {
    expect(testEfficiencyFor(2)).toBe(1);
    expect(testEfficiencyFor(3)).toBe(0.95);
    expect(testEfficiencyFor(4)).toBe(0.85);

    const three = makeState();
    forceFault(three.state, 3);
    runTest(three.state, 0);
    runTest(three.state, 1);
    runTest(three.state, 2);
    expect(three.state.candidates).toEqual([3, 9]);
    const outcomeThree = commitDiagnosis(three.state, 3, three.rng);
    expect(outcomeThree.certainty).toBeCloseTo(0.665, 5);
    expect(three.state.stats.qualitySum).toBeCloseTo(0.85, 5);

    const four = makeState();
    forceFault(four.state, 4);
    for (let t = 0; t < TEST_COUNT; t++) runTest(four.state, t);
    const outcomeFour = commitDiagnosis(four.state, 4, four.rng);
    expect(outcomeFour.certainty).toBeCloseTo(0.85, 5);
    expect(four.state.stats.qualitySum).toBeCloseTo(0.85, 5);
  });

  it('ends the session when time runs out and ignores further actions', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    run(state, 16000);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
    expect(runTest(state, 0).kind).toBe('idle');
    expect(commitDiagnosis(state, 0, rng).kind).toBe('idle');

    const late = makeState(sampleInput({ targetDurationSec: 15 }));
    late.state.elapsedMs = late.state.config.sessionSeconds * 1000 - 20;
    const caseBefore = late.state.caseIndex;
    const outcome = commitDiagnosis(late.state, 0, late.rng);
    expect(outcome.finished).toBe(true);
    expect(late.state.finished).toBe(true);
    expect(late.state.caseIndex).toBe(caseBefore);
  });

  it('a test can finish the shift before the next case is rolled', () => {
    const { state } = makeState(sampleInput({ targetDurationSec: 15 }));
    state.elapsedMs = state.config.sessionSeconds * 1000 - 20;
    const outcome = runTest(state, 0);
    expect(outcome.kind).toBe('tested');
    expect(state.finished).toBe(true);
  });
});

describe('plays, scoring and result', () => {
  it('rewards faster, steadier responses', () => {
    const { state } = makeState();
    state.stats.solved = 2;
    state.stats.missed = 1;
    state.stats.handsOn = 8;
    state.stats.bedside = 3;
    state.stats.responses = 4;
    state.stats.responseQualitySum = 1.2;
    const careful = computeScore(summarize(state));
    state.stats.responseQualitySum = 3.2;
    expect(computeScore(summarize(state))).toBeGreaterThan(careful);
  });

  it('a careful player beats a shotgun tester, who beats a guesser and an idler', () => {
    const input = sampleInput();
    const idleSkin = resolveDiagnosticSkin(input);
    const idle = createDiagnosticState(createDiagnosticConfig(input), idleSkin, seeded(5));
    run(idle, input.targetDurationSec * 1000 + 500);
    expect(computeScore(summarize(idle))).toBe(0);

    const smart = makeState(input, 7).state;
    playSmart(smart, seeded(7));
    const shotgun = makeState(input, 7).state;
    playAllTests(shotgun, seeded(7));
    const guesser = makeState(input, 7).state;
    playGuesser(guesser, seeded(7));
    expect(smart.finished && shotgun.finished && guesser.finished).toBe(true);

    const smartScore = computeScore(summarize(smart));
    const shotgunScore = computeScore(summarize(shotgun));
    const guesserScore = computeScore(summarize(guesser));
    expect(smart.stats.casesWrong).toBe(0);
    expect(smart.stats.qualitySum).toBeGreaterThan(0);
    expect(smartScore).toBeGreaterThan(shotgunScore);
    expect(shotgunScore).toBeGreaterThan(guesserScore);
    expect(guesserScore).toBeLessThan(0.5);
    expect(smartScore).toBeGreaterThan(0.65);
    expect(careOf(summarize(smart))).toBeGreaterThan(0.9);
    expect(accuracyOf(summarize(guesser))).toBeLessThan(0.5);
  });

  it('counts wrong calls against timing so guessing cannot farm points', () => {
    const base = makeState().state;
    const summary = (stats: Partial<DiagnosticState['stats']>) => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
    });
    const clean = summary({ solved: 20, missed: 0, qualitySum: 20 });
    const lucky = summary({ solved: 8, missed: 40, qualitySum: 8, certaintySum: 8 * 0.4 });
    expect(timingRate(clean)).toBeGreaterThan(timingRate(lucky));
    expect(computeScore(clean)).toBeGreaterThan(computeScore(lucky));
    expect(computeScore(clean)).toBeLessThanOrEqual(1);
  });

  it('builds a schema-valid result with skin attributes and incidents', () => {
    const input = sampleInput();
    const { state, rng, skin } = makeState(input, 9);
    playSmart(state, rng);
    const result = buildResult(input, summarize(state), skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0);
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(Object.keys(result.attributeGains)).toEqual([...skin.attributes]);
    expect(result.metrics.casesSolved).toBe(state.stats.casesSolved);
    expect(result.metrics.testsRun).toBe(state.stats.testsRun);
    expect(result.metrics.expectedCases).toBe(state.config.expectedCases);
    expect(result.incidents).toContain('clean_diagnosis');
    expect(DIAGNOSTIC_PUZZLE_ID).toBe('diagnostic_puzzle');
  });

  it('names incidents for missed calls and shotgun testing', () => {
    const base = makeState().state;
    const summaryWith = (stats: Partial<DiagnosticState['stats']>) => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
      steadiness: 1,
    });
    const messy = buildResult(
      sampleInput(),
      summaryWith({ casesSolved: 2, casesWrong: 3, testsRun: 20, certaintySum: 2, qualitySum: 1 }),
      DIAGNOSTIC_SKINS.garage,
      { autoResolved: false },
    );
    expect(messy.incidents).toContain('misdiagnosis');
    expect(messy.incidents).toContain('shotgun_testing');
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1950s') =>
    resolveDiagnosticSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

  it('routes each job to its own workplace', () => {
    expect(skinFor('garage_bay_1950s', 'mechanic').id).toBe('garage');
    expect(skinFor('radio_shop_1960s', 'radio_repairer', '1960s').id).toBe('radio_tv');
    expect(skinFor('clinic_room_1970s', 'doctor', '1970s').id).toBe('hospital');
    expect(skinFor('hospital_ward_1980s', 'doctor', '1980s').id).toBe('hospital');
    expect(skinFor('helpdesk_1990s', 'it_technician', '1990s').id).toBe('it_desk');
    expect(skinFor('clinic_2020s', 'doctor', '2020s').id).toBe('hospital');
  });

  it('gives each trade its own wording and a palette by decade', () => {
    const garage = skinFor('garage_bay_1950s', 'mechanic', '1950s');
    const desk = skinFor('helpdesk_1990s', 'it_technician', '1990s');
    expect(garage.venue).toBe('THE GARAGE');
    expect(desk.venue).toBe('THE HELPDESK');
    expect(garage.causes).toHaveLength(CAUSE_COUNT);
    expect(desk.tests).toHaveLength(TEST_COUNT);
    expect(garage.causes.map((c) => c.name).join(' ')).not.toMatch(/disk|certificate|valve/i);
    expect(garage.palette.bg).not.toBe(desk.palette.bg);
    expect(garage.hint).toMatch(/commit the diagnosis/i);
  });

  it('has four internal skins covering the decades from the 1950s to the 2020s', () => {
    expect(Object.keys(DIAGNOSTIC_SKINS).sort()).toEqual(['garage', 'hospital', 'it_desk', 'radio_tv']);
  });
});
