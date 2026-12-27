import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { recordCrimeCase } from '../engine/justiceLedger';
import { chooseTactic, resolveLawCase, startLawCareer, takeLawCase } from './law';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2005, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - 30 * 365;
  game.state.player.money = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 100);
  game.state.queue = [];
  return game;
}

describe('law career uses shared case files', () => {
  it('takes a real NPC case from the justice ledger and applies the legal outcome to that same file', () => {
    const game = adult('law-linked-case');
    const [suspect, victim, witness] = Object.values(game.state.npcs).filter((npc) => npc.deathDay === undefined);
    expect(suspect && victim && witness).toBeTruthy();
    const shared = recordCrimeCase(game.sim, {
      crimeType: 'assault',
      perpetratorIds: [suspect!.id],
      victimIds: [victim!.id],
      witnessIds: [witness!.id],
      forensicClues: ['shop camera footage'],
    });
    expect(startLawCareer(game.sim).ok).toBe(true);

    const brief = takeLawCase(game.sim, 'criminal');
    expect(brief.ok).toBe(true);
    expect(game.state.law?.activeCase).toMatchObject({
      justiceCaseId: shared.caseId,
      clientNpcId: suspect!.id,
      charge: 'assault',
    });
    expect(shared.status).toBe('charged');
    expect(game.state.law?.activeCase?.evidence.map((item) => item.label)).toEqual([
      'Forensics: shop camera footage',
      `Witness statement: ${witness!.firstName} ${witness!.surname}`,
    ]);

    chooseTactic(game.sim, 'plea');
    expect(resolveLawCase(game.sim).ok).toBe(true);
    expect(shared.status).toBe('convicted');
    expect(shared.sentenceYears).toBeGreaterThan(0);
    expect(shared.recordIds).toContain(`record_${shared.caseId}`);
    expect(game.state.law?.wins).toBe(0);
    expect(game.state.law?.losses).toBe(1);
  });

  it('records settlement from a linked brief on the shared case instead of leaving it charged', () => {
    const game = adult('law-linked-settlement');
    const suspect = Object.values(game.state.npcs).find((npc) => npc.deathDay === undefined)!;
    const shared = recordCrimeCase(game.sim, { crimeType: 'burglary', perpetratorIds: [suspect.id], forensicClues: ['a recovered tool'] });
    startLawCareer(game.sim);
    expect(takeLawCase(game.sim, 'criminal').ok).toBe(true);
    chooseTactic(game.sim, 'settle');
    expect(resolveLawCase(game.sim).ok).toBe(true);
    expect(shared.status).toBe('settled');
  });
});
