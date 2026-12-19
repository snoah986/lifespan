import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { addCorrespondence } from '../engine/desk';
import { serialiseState } from '../engine/state';
import { log } from '../engine/events';
import { careerReceipts } from './careerOverview';

const content = loadContentDir('content');

function game(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  g.state.queue = [];
  return g;
}

describe('state that sticks (A-PT-08)', () => {
  it('a conviction and an arrest count as turning points, not zero', () => {
    const g = game('turning-points');
    log(g.sim, { kind: 'system', title: 'Arrested', text: 'Charged and bailed.', significance: 4, eventId: 'path_arrest' });
    log(g.sim, { kind: 'system', title: 'A record follows you', text: 'The conviction goes on file.', significance: 4, eventId: 'justice_record' });
    const receipts = careerReceipts(g.sim);
    expect(receipts.turningPoints.length).toBeGreaterThanOrEqual(2);
    expect(receipts.turningPoints.some((entry) => entry.title === 'A record follows you')).toBe(true);
  });

  it('a letter marked read stays read across a clock step and a save/load', () => {
    const g = game('letters-read');
    addCorrespondence(g.sim, { kind: 'letter', sender: 'Town hall', subject: 'A letter', body: 'Read me once.' });
    const letter = g.state.inbox.at(-1)!;
    letter.read = true;
    g.advance('step');
    expect(g.state.inbox.find((m) => m.id === letter.id)!.read).toBe(true);
    const loaded = Game.load(JSON.stringify(JSON.parse(serialiseState(g.state))), content);
    expect(loaded.state.inbox.find((m) => m.id === letter.id)!.read).toBe(true);
  });
});
