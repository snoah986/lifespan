import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { recordIncident } from './justiceLedger';

const content = loadContentDir('content');

describe('shared incident intake', () => {
  it('merges later evidence, witnesses and victims onto one stable case', () => {
    const game = Game.start(createLifeState('incident-intake', { year: 2005, city: 'london' }, content), content);
    const [suspect, victim, witness] = Object.values(game.state.npcs);
    const first = recordIncident(game.sim, {
      incidentId: 'rideout-1', crimeType: 'assault', perpetratorIds: [suspect!.id], victimIds: [victim!.id], forensicClues: ['camera nearby'],
    });
    const second = recordIncident(game.sim, {
      incidentId: 'rideout-1', crimeType: 'assault', perpetratorIds: [suspect!.id, game.state.player.id], victimIds: [victim!.id], witnessIds: [witness!.id], forensicClues: ['camera nearby', 'phone message'], stolenAmount: 45n,
    });

    expect(second).toBe(first);
    expect(game.state.justiceLedger).toHaveLength(1);
    expect(first.incidentId).toBe('rideout-1');
    expect(first.perpetratorIds).toEqual([suspect!.id, game.state.player.id]);
    expect(first.victimIds).toEqual([victim!.id]);
    expect(first.witnessIds).toEqual([witness!.id]);
    expect(first.forensicClues).toEqual(['camera nearby', 'phone message']);
  });
});
