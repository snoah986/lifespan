import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { fileIncident, tickIncidentInvestigations } from '../systems/investigation';
import { offenceName } from '../systems/youthJustice';
import { arrestCard, trialCard } from './crime';
import { arrest, resolvePathChoice } from './paths';

const content = loadContentDir('content');
function teen(seed: string, age = 15): Game {
  const g = Game.start(createLifeState(seed, { year: 2010, city: 'london' }, content), content);
  g.state.player.birthDay = g.state.day - Math.round(age * 365.25); g.state.queue = [];
  return g;
}
const seen = (g: Game, offenderIds: string[]) => fileIncident(g.sim, {
  kind: 'violence', place: { where: 'london', neighbourhood: 'Poplar', country: 'UK' }, offenderIds, severity: 2, summary: 'Two groups met at the edge of Poplar.',
  evidence: [{ kind: 'witness', strength: 24, heldBy: 'police', note: 'A woman at a bus stop picked one face out of the group.' }],
});

describe('a charge always has a name and a reason', () => {
  it('names the offence, the night and the evidence when only an incident is on file', () => {
    const g = teen('named'); seen(g, [g.state.player.id]);
    const card = arrest(g.sim);
    expect(card.title).toBe('Charged: assault'); expect(card.body).toContain('Two groups met at the edge of Poplar.'); expect(card.body).toContain('bus stop');
    expect(trialCard(g.sim).title).toBe('The case against you: assault');
    expect(g.state.justiceLedger!.filter((c) => c.status === 'charged')).toHaveLength(1);
  });
  it('never puts the player on the file for something nobody saw them do', () => {
    const g = teen('stranger'); const x = seen(g, []); x.evidence[0]!.strength = 90;
    tickIncidentInvestigations(g.sim);
    expect(g.state.courtCases ?? []).toHaveLength(0); expect(x.status).toBe('investigating');
  });
  it('drops an old arrest card with nothing behind it instead of inventing a trial', () => {
    const g = teen('empty', 13); const card = arrestCard(g.sim); g.state.queue = [card];
    expect(resolvePathChoice(g.sim, card, 'duty')).toContain('nothing in it');
    expect(g.state.queue).toHaveLength(1); expect(g.state.justiceLedger ?? []).toHaveLength(0);
  });
  it('gives a name to a file an older save called "the offence"', () => {
    const g = teen('old'); seen(g, [g.state.player.id]); arrest(g.sim); g.state.justiceLedger![0]!.crimeType = 'the offence';
    expect(offenceName(g.sim)).toBe('assault');
  });
});
