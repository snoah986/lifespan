/**
 * Every minigame against the standard (docs/MINIGAME_STANDARD.md). `npm run minigames` prints the full report.
 *
 * STILL_FAILING is a list that may only shrink. A game that breaks a rule it used to keep fails here, and so does one
 * that now keeps a rule it is still excused from: take the excuse out.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MinigameInput, MinigameModule } from './types';
import { buildHarnessInput, HARNESS_GAMES } from './harness/catalog';
import { registeredModules } from './harness/registry';
import { judge, RULES, type Finding } from './harness/standard';
import { GAMES_UNDER_TEST, STILL_FAILING } from './harness/standardList';

const REPORT = process.env.MINIGAME_REPORT === '1';
const ONLY = process.env.MINIGAME;
const report: string[] = [];

async function moduleOf(id: string): Promise<MinigameModule<HTMLElement>> {
  return registeredModules().find((m) => m.moduleId === id)!.load();
}

describe('the minigame standard', () => {
  // The factory line says so out loud when it falls back from WebGL, which it always does here.
  beforeAll(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterAll(() => { vi.restoreAllMocks(); });

  it('covers every game there is', () => {
    expect([...new Set(GAMES_UNDER_TEST.map((g) => g.module))].sort()).toEqual(HARNESS_GAMES.map((g) => g.moduleId).sort());
    for (const g of GAMES_UNDER_TEST) expect(STILL_FAILING, g.name).toHaveProperty([g.name]);
  });

  for (const g of GAMES_UNDER_TEST.filter((x) => !ONLY || x.name.toLowerCase().includes(ONLY.toLowerCase()) || x.module === ONLY)) {
    it(g.name, async () => {
      const game = HARNESS_GAMES.find((x) => x.moduleId === g.module)!;
      const skins = game.skins.filter((k) => !g.skins || g.skins.includes(k.id));
      const input = (skinId: string): MinigameInput => ({ ...buildHarnessInput(game, skinId, { intensity: 'standard', difficulty: 0.5, targetDurationSec: 30, mastery: 6 }), params: g.params ?? {} });
      const all = skins.map((k) => input(k.id));
      const far = skins.reduce((m, k) => (Math.abs(k.year - skins[0]!.year) > Math.abs(m.year - skins[0]!.year) ? k : m));
      const year = far.year === skins[0]!.year ? (far.year < 1985 ? 2015 : 1955) : far.year;
      const findings: Finding[] = await judge(await moduleOf(g.module), { all, otherDecade: { ...input(far.id), year }, moment: g.moment });
      const failing = findings.filter((f) => !f.pass).map((f) => f.rule).sort();
      if (REPORT) report.push(`${g.name} — ${findings.length - failing.length} of ${findings.length}`, ...findings.map((f) => `  ${f.pass ? 'pass' : 'FAIL'}  ${RULES[f.rule]}: ${f.why}`), '');
      else expect(failing, findings.filter((f) => !f.pass).map((f) => `${f.rule}: ${f.why}`).join('\n')).toEqual([...(STILL_FAILING[g.name] ?? [])].sort());
    }, 240_000); // Whole games are played here; a busy machine needs the room.
  }

  if (REPORT) it('reports', () => { console.log(`\n${report.join('\n')}`); });
});
