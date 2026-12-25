import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  MAX_STEP_MS,
  TACTICS,
  acceptableQuality,
  buildNegotiationResult,
  closeDeal,
  createNegotiationConfig,
  createNegotiationState,
  dealScore,
  packageQuality,
  playTactic,
  selectIssue,
  summarizeNegotiation,
  tickNegotiation,
  type NegotiationState,
} from './logic';
import { NEGOTIATION_SKINS, resolveNegotiationSkin, type NegotiationSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function setup(overrides: Parameters<typeof sampleInput>[0] = {}, seed: number | string = 7) {
  const input = sampleInput(overrides);
  const skin = resolveNegotiationSkin(input);
  const rng = seeded(seed);
  return { input, skin, rng, state: createNegotiationState(input, skin, rng) };
}

function run(state: NegotiationState, ms: number): void {
  let left = ms;
  while (left > 0) {
    tickNegotiation(state, Math.min(MAX_STEP_MS, left));
    left -= MAX_STEP_MS;
  }
}

describe('negotiation scaling', () => {
  it('raises resistance, target margin and pressure with difficulty and intensity', () => {
    const easy = createNegotiationConfig(sampleInput({ difficulty: 0.05, intensity: 'minimal' }));
    const hard = createNegotiationConfig(sampleInput({ difficulty: 0.95, intensity: 'intense' }));

    expect(hard.targetQuality).toBeGreaterThan(easy.targetQuality);
    expect(hard.resistance).toBeGreaterThan(easy.resistance);
    expect(hard.bluffFrequency).toBeGreaterThan(easy.bluffFrequency);
    expect(hard.baseDrain).toBeGreaterThanOrEqual(easy.baseDrain);
    expect(hard.patienceMax).toBeLessThanOrEqual(easy.patienceMax);
    expect(hard.rounds).toBeGreaterThanOrEqual(easy.rounds);
  });

  it('uses the target duration for the round budget', () => {
    const minimal = createNegotiationConfig(sampleInput({ intensity: 'minimal', targetDurationSec: 30 }));
    const standard = createNegotiationConfig(sampleInput({ intensity: 'standard', targetDurationSec: 75 }));
    const intense = createNegotiationConfig(sampleInput({ intensity: 'intense', targetDurationSec: 150 }));
    expect(standard.rounds).toBeGreaterThan(minimal.rounds);
    expect(intense.rounds).toBeGreaterThanOrEqual(standard.rounds);
  });
});

describe('negotiation table setup', () => {
  it('deals four hidden issues with 3-2-1-1 weights and a counterpart', () => {
    const { state, skin } = setup({}, 5);
    expect(state.issues).toHaveLength(4);
    expect(state.issues.map((issue) => issue.weight).sort()).toEqual([1, 1, 2, 3]);
    expect(state.issues.every((issue) => !issue.revealed)).toBe(true);
    expect(state.issues.every((issue) => issue.share === 0.5)).toBe(true);
    expect(packageQuality(state)).toBe(0.5);
    expect(state.patience).toBe(state.patienceMax);
    expect(state.resolve).toBeGreaterThanOrEqual(0.1);
    expect(state.resolve).toBeLessThanOrEqual(0.95);
    expect(skin.counterparts).toContain(state.counterpartName);
    expect(state.accepted).toBe(false);
    expect(state.finished).toBe(false);
  });

  it('starts with a lower acceptance threshold than the target margin', () => {
    const { state } = setup();
    expect(acceptableQuality(state)).toBeLessThan(state.config.targetQuality);
    expect(state.leverage).toBeGreaterThan(0);
    expect(state.trust).toBeGreaterThan(0);
  });
});

describe('negotiation tactics', () => {
  it('probe reveals the focused issue and costs a little patience', () => {
    const { state, rng } = setup();
    const patience = state.patience;
    playTactic(state, 'probe', rng);
    expect(state.issues[state.selectedIssue]!.revealed).toBe(true);
    expect(state.patience).toBeLessThan(patience);
    expect(state.stats.probes).toBe(1);
  });

  it('anchor wins more on an issue the counterpart cares less about', () => {
    const a = setup({}, 3).state;
    a.issues[0]!.weight = 3;
    a.issues[1]!.weight = 2;
    a.issues[2]!.weight = 1;
    a.issues[3]!.weight = 1;
    a.selectedIssue = 0;
    const beforeA = a.issues[0]!.share;
    playTactic(a, 'anchor', seeded(31));
    const gainA = a.issues[0]!.share - beforeA;

    const b = setup({}, 3).state;
    b.issues[1]!.weight = 3;
    b.issues[0]!.weight = 1;
    b.issues[2]!.weight = 2;
    b.issues[3]!.weight = 1;
    b.selectedIssue = 0;
    const beforeB = b.issues[0]!.share;
    playTactic(b, 'anchor', seeded(31));
    const gainB = b.issues[0]!.share - beforeB;

    expect(gainB).toBeGreaterThan(gainA);
    expect(a.leverage).toBeGreaterThan(12);
  });

  it('concede buys more trust on their priority issue', () => {
    const a = setup({}, 4).state;
    a.issues[0]!.weight = 3;
    a.selectedIssue = 0;
    const trustA = a.trust;
    playTactic(a, 'concede', seeded(41));

    const b = setup({}, 4).state;
    b.issues[0]!.weight = 1;
    b.issues[1]!.weight = 3;
    b.selectedIssue = 0;
    const trustB = b.trust;
    playTactic(b, 'concede', seeded(41));

    expect(a.trust - trustA).toBeGreaterThan(b.trust - trustB);
    expect(a.issues[0]!.share).toBeLessThan(0.5);
  });

  it('pressure builds leverage at the cost of patience and trust', () => {
    const { state, rng } = setup();
    const { leverage, patience, trust } = state;
    playTactic(state, 'pressure', rng);
    expect(state.leverage).toBeGreaterThan(leverage);
    expect(state.patience).toBeLessThan(patience);
    expect(state.trust).toBeLessThan(trust);
    expect(state.stats.pressures).toBe(1);
  });

  it('a bluff wins against weak resolve and backfires against strong resolve', () => {
    const weak = setup({}, 6).state;
    weak.resolve = 0.2;
    weak.selectedIssue = 0;
    const weakShare = weak.issues[0]!.share;
    const weakLeverage = weak.leverage;
    playTactic(weak, 'bluff', seeded(61));
    expect(weak.issues[0]!.share).toBeGreaterThan(weakShare);
    expect(weak.leverage).toBeGreaterThan(weakLeverage);
    expect(weak.stats.bluffsCalled).toBe(1);

    const strong = setup({}, 6).state;
    strong.resolve = 0.9;
    strong.selectedIssue = 0;
    const strongTrust = strong.trust;
    const strongPatience = strong.patience;
    playTactic(strong, 'bluff', seeded(61));
    expect(strong.trust).toBeLessThan(strongTrust);
    expect(strong.patience).toBeLessThan(strongPatience);
    expect(strong.stats.bluffsCalled).toBe(0);
  });

  it('moves the issue focus around the table', () => {
    const { state } = setup();
    selectIssue(state, 1);
    expect(state.selectedIssue).toBe(1);
    selectIssue(state, -1);
    expect(state.selectedIssue).toBe(0);
    selectIssue(state, -1);
    expect(state.selectedIssue).toBe(3);
  });
});

describe('negotiation endings', () => {
  it('closes when the package fits what the counterpart will sign', () => {
    const { state, input } = setup();
    state.leverage = 100;
    state.trust = 100;
    state.line = 0.3;
    expect(packageQuality(state)).toBeLessThanOrEqual(acceptableQuality(state));

    expect(closeDeal(state)).toBe('closed');
    expect(state.finished).toBe(true);
    expect(state.accepted).toBe(true);
    expect(state.reason).toBe('agreed');

    const summary = summarizeNegotiation(state);
    expect(summary.incidents).toContain('deal_closed');
    expect(summary.score).toBeGreaterThan(0.5);
    expect(summary.score).toBeLessThanOrEqual(1);

    const result = buildNegotiationResult(state, input, state.elapsedMs, false);
    expect(MinigameResultSchema.safeParse(result).success).toBe(true);
    expect(result.attributeGains.publicSpeaking).toBeGreaterThan(0);
  });

  it('refuses a greedy package and costs patience', () => {
    const { state } = setup();
    const patience = state.patience;
    const rejected = state.stats.rejectedOffers;
    expect(closeDeal(state)).toBe('rejected');
    expect(state.finished).toBe(false);
    expect(state.patience).toBeLessThan(patience);
    expect(state.lastOutcome).toBe('bad');
    expect(state.stats.rejectedOffers).toBe(rejected + 1);
    expect(state.line).toBeGreaterThan(state.opponentWalkaway);
    expect(dealScore(state)).toBeLessThan(0.1);
  });

  it('walks out when patience reaches zero', () => {
    const { state, rng } = setup();
    state.patience = 1;
    const outcome = playTactic(state, 'probe', rng);
    expect(outcome).toBe('walkout');
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('walkout');
    expect(state.accepted).toBe(false);
    expect(summarizeNegotiation(state).incidents).toContain('walked_out');
  });

  it('runs out of rounds', () => {
    const { state, rng } = setup();
    let outcome = playTactic(state, 'probe', rng);
    for (let i = 0; i < 12 && !state.finished; i++) {
      outcome = playTactic(state, 'probe', rng);
    }
    expect(outcome).toBe('exhausted');
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('exhausted');
    expect(state.round).toBeGreaterThan(state.config.rounds);
  });

  it('times out on the session clock and never overshoots a frame', () => {
    const { state } = setup();
    run(state, state.config.sessionSeconds * 1000 + 2000);
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('timeout');
    const before = state.elapsedMs;
    tickNegotiation(state, MAX_STEP_MS * 20);
    expect(state.elapsedMs).toBe(before);
  });

  it('keeps scores inside 0..1 for accepted and failed deals', () => {
    const accepted = setup().state;
    accepted.leverage = 100;
    accepted.trust = 100;
    accepted.issues.forEach((issue) => (issue.share = 0.3));
    closeDeal(accepted);
    expect(dealScore(accepted)).toBeGreaterThanOrEqual(0);
    expect(dealScore(accepted)).toBeLessThanOrEqual(1);

    const failed = setup().state;
    failed.patience = 1;
    playTactic(failed, 'pressure', seeded(9));
    expect(dealScore(failed)).toBeGreaterThanOrEqual(0);
    expect(dealScore(failed)).toBeLessThanOrEqual(0.1);
  });
});

describe('negotiation skins', () => {
  const rooms = [
    { id: 'classroom_1950s', jobId: 'teacher', expect: 'salary' },
    { id: 'union_1970s', jobId: 'docker', expect: 'union' },
    { id: 'deal_1980s', jobId: 'estate_agent', expect: 'deal' },
    { id: 'diplomacy_1960s', jobId: 'diplomat', expect: 'diplomacy' },
  ] as const;

  it('resolves the four rooms from skin id and job', () => {
    for (const room of rooms) {
      const input = sampleInput({ skin: { id: room.id, jobId: room.jobId, label: room.id, palette: 'x' } });
      const skin = resolveNegotiationSkin(input);
      expect(skin.id).toBe(room.expect);
      expect(skin.counterparts.length).toBeGreaterThan(0);
      expect(Object.keys(skin.issueLabels)).toHaveLength(4);
    }
  });

  it('gives each room its own vocabulary and palette', () => {
    const tables = Object.values(NEGOTIATION_SKINS);
    expect(tables).toHaveLength(8);
    expect(new Set(tables.map((skin) => skin.id)).size).toBe(8);
    expect(tables[0]!.issueLabels.pay).not.toBe(tables[1]!.issueLabels.pay);
    expect(new Set(tables.map((skin) => skin.palette.accent)).size).toBe(8);
    expect(new Set(tables.map((skin) => skin.venue)).size).toBe(8);
  });

  it("builds the table with the room's issue labels", () => {
    const skin = resolveNegotiationSkin(
      sampleInput({ skin: { id: 'union_1970s', jobId: 'docker', label: 'Docker', palette: 'x' } }),
    );
    const state = createNegotiationState(sampleInput(), skin, seeded(12));
    expect(state.issues.map((issue) => issue.key)).toEqual(['pay', 'terms', 'timeline', 'prestige']);
    const labels = Object.values(skin.issueLabels);
    for (const issue of state.issues) expect(labels).toContain(issue.label);
    expect(skin.attributes.length).toBeGreaterThan(0);
    void (TACTICS satisfies readonly string[]);
  });
});
