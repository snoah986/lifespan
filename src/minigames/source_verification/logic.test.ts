import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { CLAIM_BANK, FINDING_VERDICTS, type FindingVerdict, type VerificationClaim } from './claims';
import {
  LEAD_IN_MS,
  MAX_STEP_MS,
  SOURCE_VERIFICATION_ID,
  accuracyOf,
  advanceVerification,
  buildResult,
  computeScore,
  confirmSelection,
  createSourceConfig,
  createSourceState,
  evaluateClaim,
  evidenceRate,
  goBack,
  moveSelection,
  summarize,
  type SourceState,
} from './logic';
import { SOURCE_SKINS, resolveSourceSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function run(state: SourceState, ms: number, rng: ReturnType<typeof seeded>): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advanceVerification(state, dt, rng);
    left -= dt;
  }
}

function makeState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolveSourceSkin(input);
  const rng = seeded(seed);
  const state = createSourceState(createSourceConfig(input), skin, rng);
  return { state, rng, skin };
}

function selectSource(state: SourceState, desired: number): void {
  for (let guard = 0; guard < 4 && state.sourceSelection !== desired; guard++) moveSelection(state, 1);
}

function selectVerdict(state: SourceState, desired: number): void {
  for (let guard = 0; guard < 3 && state.verdictSelection !== desired; guard++) moveSelection(state, 1);
}

function play(
  state: SourceState,
  rng: ReturnType<typeof seeded>,
  policy: 'perfect' | 'careless',
): void {
  let guard = 0;
  while (!state.finished && guard++ < 20000) {
    advanceVerification(state, 50, rng);
    if (state.finished) break;
    if (state.leadInRemainingMs > 0) continue;
    if (state.claimElapsedMs < state.config.reviewMs) continue;
    if (state.phase === 'source') {
      const desired =
        policy === 'perfect' ? (state.currentClaim.keySource === -1 ? 3 : state.currentClaim.keySource) : 0;
      selectSource(state, desired);
      confirmSelection(state, rng);
    } else {
      const desired =
        policy === 'perfect' ? FINDING_VERDICTS.indexOf(state.currentClaim.truth) : 0;
      selectVerdict(state, desired);
      confirmSelection(state, rng);
    }
  }
}

describe('source verification config', () => {
  it('scales reading time and review lock with difficulty', () => {
    const easy = createSourceConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createSourceConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.claimSeconds).toBeLessThan(easy.claimSeconds);
    expect(hard.reviewMs).toBeLessThan(easy.reviewMs);
    expect(hard.expectedClaims).toBeGreaterThanOrEqual(easy.expectedClaims);
  });

  it('scales pace with intensity at the same target length', () => {
    const minimal = createSourceConfig(sampleInput({ intensity: 'minimal', targetDurationSec: 75 }));
    const standard = createSourceConfig(sampleInput({ intensity: 'standard', targetDurationSec: 75 }));
    const intense = createSourceConfig(sampleInput({ intensity: 'intense', targetDurationSec: 75 }));
    expect(minimal.claimSeconds).toBeGreaterThan(standard.claimSeconds);
    expect(intense.claimSeconds).toBeLessThan(standard.claimSeconds);
    expect(minimal.expectedClaims).toBeLessThan(standard.expectedClaims);
    expect(standard.expectedClaims).toBeLessThan(intense.expectedClaims);
  });

  it('honours target duration and clamps it into a playable window', () => {
    expect(createSourceConfig(sampleInput({ targetDurationSec: 30 })).sessionSeconds).toBe(30);
    expect(createSourceConfig(sampleInput({ targetDurationSec: 150 })).expectedClaims).toBeGreaterThan(
      createSourceConfig(sampleInput({ targetDurationSec: 30 })).expectedClaims,
    );
    expect(createSourceConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createSourceConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('claim bank', () => {
  it('has twenty fictional claims with three exhibits each and one decisive exhibit where one exists', () => {
    expect(CLAIM_BANK.length).toBe(20);
    expect(new Set(CLAIM_BANK.map((claim) => claim.id)).size).toBe(CLAIM_BANK.length);
    for (const claim of CLAIM_BANK) {
      expect(claim.sources).toHaveLength(3);
      const keys = claim.sources.filter((source) => source.key).length;
      if (claim.truth === 'unverifiable') expect(keys).toBe(0);
      else expect(keys).toBe(1);
    }
    const truths = new Set(CLAIM_BANK.map((claim) => claim.truth));
    expect(truths).toEqual(new Set<FindingVerdict>(['verified', 'false', 'unverifiable']));
  });

  it('draws a deterministic claim and shuffled exhibits for a given seed', () => {
    const a = makeState(sampleInput(), 7);
    const b = makeState(sampleInput(), 7);
    expect(a.state.currentClaim).toEqual(b.state.currentClaim);
    expect(a.state.deck).toEqual(b.state.deck);
    const { currentClaim } = a.state;
    expect(currentClaim.sources).toHaveLength(3);
    if (currentClaim.truth === 'unverifiable') expect(currentClaim.keySource).toBe(-1);
    else expect(currentClaim.keySource).toBeGreaterThanOrEqual(0);
  });
});

describe('desk flow', () => {
  it('blocks commits during the lead-in and the review lock', () => {
    const { state, rng } = makeState();
    expect(confirmSelection(state, rng).kind).toBe('blocked');
    expect(state.lastMessage).toMatch(/Setting up/);
    run(state, LEAD_IN_MS, rng);
    expect(state.leadInRemainingMs).toBe(0);
    expect(confirmSelection(state, rng).kind).toBe('blocked');
    expect(state.lastMessage).toMatch(/Reviewing/);
    run(state, state.config.reviewMs, rng);
    expect(confirmSelection(state, rng).kind).toBe('advance');
    expect(state.phase).toBe('verdict');
  });

  it('wraps selection in both steps and steps back from the verdict', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS + state.config.reviewMs, rng);
    expect(moveSelection(state, -1)).toBe(3);
    expect(moveSelection(state, 1)).toBe(0);
    state.sourceSelection = 2;
    confirmSelection(state, rng);
    expect(state.phase).toBe('verdict');
    expect(moveSelection(state, 1)).toBe(1);
    expect(moveSelection(state, 1)).toBe(2);
    expect(moveSelection(state, 1)).toBe(0);
    expect(goBack(state)).toBe(true);
    expect(state.phase).toBe('source');
    expect(state.sourceSelection).toBe(2);
    expect(goBack(state)).toBe(false);
  });

  it('files a correct verdict and moves to the next claim', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS + state.config.reviewMs, rng);
    const claim = state.currentClaim;
    const source = claim.keySource === -1 ? 3 : claim.keySource;
    const verdict = FINDING_VERDICTS.indexOf(claim.truth);
    state.sourceSelection = source;
    confirmSelection(state, rng);
    state.verdictSelection = verdict;
    const outcome = confirmSelection(state, rng);
    expect(outcome.kind).toBe('filed');
    expect(outcome.quality).toBe(1);
    expect(outcome.verdictCorrect).toBe(true);
    expect(outcome.sourceCorrect).toBe(true);
    expect(state.stats).toMatchObject({ filed: 1, verdictCorrect: 1, sourceCorrect: 1, qualitySum: 1 });
    expect(state.phase).toBe('source');
    expect(state.sourceSelection).toBe(0);
    expect(state.verdictSelection).toBe(0);
    expect(state.claimElapsedMs).toBe(0);
    expect(state.claimRemainingMs).toBe(state.config.claimSeconds * 1000);
    expect(state.currentClaim.sources).toHaveLength(3);
  });

  it('scores overclaims at zero and cautious underclaims at a token value', () => {
    const verified: VerificationClaim = {
      id: 'v',
      statement: 'A claim',
      truth: 'verified',
      sources: [{ title: 'a', text: 'a' }, { title: 'b', text: 'b' }, { title: 'c', text: 'c' }],
      keySource: 1,
    };
    const unclear: VerificationClaim = { ...verified, id: 'u', truth: 'unverifiable', keySource: -1 };

    expect(evaluateClaim(verified, 1, 'verified')).toMatchObject({ quality: 1, verdictCorrect: true, sourceCorrect: true });
    expect(evaluateClaim(verified, 0, 'verified').quality).toBeCloseTo(0.6, 5);
    expect(evaluateClaim(verified, 1, 'false').quality).toBeCloseTo(0.4, 5);
    expect(evaluateClaim(verified, 0, 'false').quality).toBe(0);

    const under = evaluateClaim(verified, 1, 'unverifiable');
    expect(under.underclaim).toBe(true);
    expect(under.overclaim).toBe(false);
    expect(under.quality).toBeCloseTo(0.1, 5);

    const over = evaluateClaim(unclear, -1, 'verified');
    expect(over.overclaim).toBe(true);
    expect(over.quality).toBe(0);
    expect(evaluateClaim(unclear, -1, 'unverifiable').quality).toBe(1);
  });

  it('calls time on a claim that sits too long and starts a fresh one', () => {
    const { state, rng } = makeState();
    run(state, 1000, rng);
    expect(state.stats.timeouts).toBe(0);
    run(state, state.config.claimSeconds * 1000, rng);
    expect(state.stats.timeouts).toBeGreaterThanOrEqual(1);
    expect(state.claimElapsedMs).toBeLessThan(state.config.claimSeconds * 1000);
    expect(state.phase).toBe('source');
    expect(state.lastMessage).toMatch(/Time called/);
  });

  it('ends at the session length and ignores later commits', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    run(state, 16000, rng);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
    expect(confirmSelection(state, rng).kind).toBe('idle');
    expect(moveSelection(state, 1)).toBe(0);
    expect(goBack(state)).toBe(false);
  });
});

describe('plays, scoring and result', () => {
  it('a careful verifier beats a careless one and an idle desk scores zero', () => {
    const input = sampleInput();
    const idle = makeState(input, 2).state;
    run(idle, 76000, seeded(2));
    expect(computeScore(summarize(idle))).toBe(0);

    const perfect = makeState(input, 2);
    play(perfect.state, perfect.rng, 'perfect');
    const careless = makeState(input, 2);
    play(careless.state, careless.rng, 'careless');
    expect(perfect.state.finished).toBe(true);
    expect(careless.state.finished).toBe(true);

    const perfectScore = computeScore(summarize(perfect.state));
    const carelessScore = computeScore(summarize(careless.state));
    expect(perfectScore).toBeGreaterThan(0.8);
    expect(perfectScore).toBeGreaterThan(carelessScore + 0.25);
    expect(carelessScore).toBeLessThan(0.6);
    expect(accuracyOf(summarize(perfect.state))).toBe(1);
    expect(evidenceRate(summarize(perfect.state))).toBe(1);
  });

  it('builds a schema-valid result with skin attributes and metrics', () => {
    const input = sampleInput();
    const { state, rng, skin } = makeState(input);
    play(state, rng, 'perfect');
    const result = buildResult(input, summarize(state), skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0);
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(Object.keys(result.attributeGains)).toEqual([...skin.attributes]);
    expect(result.metrics.filed).toBeGreaterThan(0);
    expect(result.metrics.evidence).toBeGreaterThan(0);
    expect(result.metrics.verdictCorrect).toBe(result.metrics.filed);
    expect(result.metrics.expectedClaims).toBe(state.config.expectedClaims);
    expect(SOURCE_VERIFICATION_ID).toBe('source_verification');
  });

  it('names incidents for a clean desk, overclaims, missed evidence, time calls and a sharp eye', () => {
    const base = makeState().state;
    const summaryWith = (stats: Partial<SourceState['stats']>) => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
    });

    const clean = buildResult(
      sampleInput(),
      summaryWith({ filed: 6, verdictCorrect: 6, sourceCorrect: 6, qualitySum: 6, bestQuality: 1 }),
      SOURCE_SKINS.press,
      { autoResolved: false },
    );
    expect(clean.incidents).toContain('clean_desk');
    expect(clean.incidents).toContain('sharp_eye');

    const messy = buildResult(
      sampleInput(),
      summaryWith({ filed: 6, verdictCorrect: 2, sourceCorrect: 1, overclaims: 2, underclaims: 2, timeouts: 2, qualitySum: 1.2 }),
      SOURCE_SKINS.press,
      { autoResolved: false },
    );
    expect(messy.incidents).toEqual(expect.arrayContaining(['overclaimed', 'missed_evidence', 'time_called']));
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1950s') =>
    resolveSourceSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

  it('routes desks to their own workplace', () => {
    expect(skinFor('press_desk_1950s', 'journalist').id).toBe('press');
    expect(skinFor('police_records_1960s', 'police_clerk', '1960s').id).toBe('police');
    expect(skinFor('archive_room_1970s', 'archivist', '1970s').id).toBe('archive');
    expect(skinFor('audit_office_1980s', 'auditor', '1980s').id).toBe('audit');
    expect(skinFor('archive_records_1990s', 'records_officer', '1990s').id).toBe('archive');
    expect(skinFor('compliance_desk_2020s', 'compliance_officer', '2020s').id).toBe('audit');
  });

  it('gives each desk its own wording and changes palette by decade', () => {
    const press = skinFor('press_desk_1950s', 'journalist', '1950s');
    const police = skinFor('police_records_1960s', 'police_clerk', '1960s');
    const archive = skinFor('archive_room_1970s', 'archivist', '1970s');
    const audit = skinFor('audit_office_1980s', 'auditor', '1980s');
    expect(press.venue).toBe('THE FACT-CHECK DESK');
    expect(police.venue).toBe('THE RECORDS OFFICE');
    expect(archive.venue).toBe('THE ARCHIVE ROOM');
    expect(audit.venue).toBe('THE AUDIT OFFICE');
    expect(press.sourceLabel).toBe('EXHIBIT');
    expect(archive.sourceLabel).toBe('DOCUMENT');
    expect(press.palette.bg).not.toBe(skinFor('compliance_desk_2020s', 'compliance_officer', '2020s').palette.bg);
    expect(press.hint).toMatch(/verdict/);
  });

  it('has four internal desks', () => {
    expect(Object.keys(SOURCE_SKINS).sort()).toEqual(['archive', 'audit', 'police', 'press']);
  });
});
