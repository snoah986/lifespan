/** Whole hearings without a screen: who wins, who should not, and whether the result says what happened. */
import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve } from './autoResolve';
import { buildResult, computeScore, createConfig, wonBy } from './logic';
import { COURT_SKINS, resolveCourtSkin, speaksForSelf } from './skins';
import { createSim, step } from './sim';
import { COURTS, courtInput, playThrough, sampleInput, seeded } from './testFixtures';

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const scores = (i: number, who: Parameters<typeof playThrough>[1], secs: number, n: number): number[] => Array.from({ length: n }, (_, k) => computeScore(playThrough(courtInput(i, { targetDurationSec: secs }), who, `w${k}`).sim.tally));

describe('a hearing', () => {
  it('is lost by sitting still, by one button and by mashing, in every court', () => {
    for (let i = 0; i < COURTS.length; i++) for (const secs of [30, 75]) {
      for (const who of ['idle', 'confirm', 'alt', 'down', 'right'] as const) for (const s of scores(i, who, secs, 3)) expect(s, `${COURTS[i]!.id} ${who}`).toBeLessThan(0.35);
      expect(mean(scores(i, 'masher', secs, 6)), `${COURTS[i]!.id} masher`).toBeLessThan(0.3);
    }
  }, 60000);
  it('is won by looking and listening, with room to do better', () => {
    for (let i = 0; i < COURTS.length; i++) for (const secs of [30, 75, 150]) { const m = mean(scores(i, 'sensible', secs, 8)); expect(m, `${COURTS[i]!.id} ${secs}`).toBeGreaterThan(0.6); expect(m).toBeLessThan(0.96); }
  }, 60000);
  it('has three acts, a closing and a verdict, and ends when it said it would', () => {
    for (let i = 0; i < COURTS.length; i++) for (const secs of [30, 75, 150]) {
      const acts = new Set<string>(); const { sim } = playThrough(courtInput(i, { targetDurationSec: secs }), 'sensible', 'acts', (s) => acts.add(s.play.kind));
      expect(Math.abs(sim.ms - secs * 1000)).toBeLessThan(secs * 50 + 40); expect(new Set(sim.turns.map((t) => t.act)).size).toBe(4); expect(acts.has('closing') && acts.has('verdict')).toBe(true);
    }
  });
  it('is the same hearing every time for the same start and the same presses', () => {
    for (let i = 0; i < COURTS.length; i++) { const a = playThrough(courtInput(i), 'masher', 'same').sim; const b = playThrough(courtInput(i), 'masher', 'same').sim; expect(b.tally).toEqual(a.tally); expect(b.theCase.id).toBe(a.theCase.id); }
  });
  it('gives a verdict, a win and a story that agree', () => {
    for (let i = 0; i < COURTS.length; i++) for (const who of ['idle', 'masher', 'sensible'] as const) {
      const input = courtInput(i); const { sim } = playThrough(input, who, 'agree'); const r = buildResult(input, sim.config, sim.tally, 1000); const skin = resolveCourtSkin(input); const won = r.metrics.won === 1;
      expect(() => MinigameResultSchema.parse(r)).not.toThrow(); expect(won).toBe(wonBy(sim.tally)); expect(r.incidents.includes('verdict_won')).toBe(won);
      if (won) expect(skin.mode === 'tribunal' ? ['settled', 'acquitted'] : [skin.verdictWin]).toContain(r.verdict); else expect(r.verdict).toBe(skin.verdictLoss);
      expect(r.reputationDelta! > 0).toBe(won); expect(who === 'sensible').toBe(won);
    }
  });
  it('can be settled for half a loaf, once, and is over soon after', () => {
    const input = courtInput(0); const sim = createSim(createConfig(input), createRng('deal', 'minigame'));
    while (sim.offer.state !== 'open') step(sim, { mx: 0, my: 0 }, 1000 / 60);
    const at = sim.ms; step(sim, { mx: 0, my: 0, back: true }, 1000 / 60); while (!sim.over) step(sim, { mx: 0, my: 0 }, 1000 / 60);
    const r = buildResult(input, sim.config, sim.tally, sim.ms); expect(sim.ms - at).toBeLessThan(6000); expect(r.verdict).toBe('settled'); expect(r.metrics.won).toBe(0); expect(r.incidents).toContain('plea_agreed'); expect(r.incidents).not.toContain('verdict_won'); expect(r.score).toBeLessThan(0.55);
  });
  it('makes the witness crack in stages and the judge lose patience in stages', () => {
    const stages: number[] = []; playThrough(courtInput(0, { targetDurationSec: 150 }), 'sensible', 'stages', (s) => { if (stages[stages.length - 1] !== s.stage.b) stages.push(s.stage.b); }); expect(stages).toEqual([0, 1, 2, 3]);
    let least = 1; let barred = false; playThrough(courtInput(0), 'masher', 'cross', (s) => { least = Math.min(least, s.patience); barred ||= s.barred; }); expect(least).toBeLessThan(0.1); expect(barred).toBe(true);
  });
});

describe('skins and shortcuts', () => {
  it('send every job to the right court', () => {
    const to = (id: string, jobId = 'x'): string => resolveCourtSkin(sampleInput({ skin: { id, jobId, label: 'x', palette: 'x' } })).id;
    expect(to('criminal_trial_1950s', 'barrister')).toBe('criminal_defense'); expect(to('prosecution_brief_1980s')).toBe('prosecution_brief'); expect(to('civil_negligence_2010s')).toBe('civil_regulatory');
    expect(to('parole_board_2020s')).toBe('prison_parole'); expect(to('prison_appeal_1990s')).toBe('prison_appeal'); for (const id of Object.keys(COURT_SKINS)) expect(to(id)).toBe(id);
    expect(speaksForSelf(courtInput(5))).toBe(true); expect(speaksForSelf(courtInput(3))).toBe(false);
  });
  it('stay capped when nobody plays, and lean on the attributes the case calls for', () => {
    for (let i = 0; i < COURTS.length; i++) for (let s = 0; s < 6; s++) { const r = autoResolve(courtInput(i), seeded(s)); expect(() => MinigameResultSchema.parse(r)).not.toThrow(); expect(r.autoResolved).toBe(true); expect(r.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP); expect(r.incidents.includes('verdict_won')).toBe(r.metrics.won === 1); expect(r.attributeGains).toEqual({}); }
    const auto = (v: number): number => mean(Array.from({ length: 30 }, (_, s) => autoResolve(sampleInput({ attributes: { analytical: v, publicSpeaking: v, stressTolerance: v } }), seeded(`a${s}`)).score)); expect(auto(18)).toBeGreaterThan(auto(4));
  });
});
