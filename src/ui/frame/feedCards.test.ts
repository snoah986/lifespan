import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { dayFromIso } from '../../engine/calendar';
import { Game } from '../../engine/game';
import { buildFeed, groupFeed, splitDecision, type FeedItem } from './feedModel';
import { shiftChips } from './Feed';

const content = loadContentDir('content');

describe('feed cards', () => {
  it('splits a logged decision into set-up, choice and outcome, old saves included', () => {
    expect(splitDecision('The drilling starts. — Knock and ask. The foreman apologises.')).toEqual({ setup: 'The drilling starts.', choice: 'Knock and ask', outcome: 'The foreman apologises.' });
    expect(splitDecision('No choice here.')).toEqual({ setup: 'No choice here.' });
    expect(splitDecision('Set-up. — Go. It went.', 'Go', 'It went.')).toEqual({ setup: 'Set-up.', choice: 'Go', outcome: 'It went.' });
  });

  it('runs thin months together and keeps busy ones apart', () => {
    const today = dayFromIso('2019-11-02');
    const at = (iso: string, id: string): FeedItem => ({ id, day: dayFromIso(iso), kind: 'moment', title: id, text: '', section: 'you', label: '' });
    const groups = groupFeed([at('2019-08-10', 'a'), at('2019-06-01', 'b'), at('2019-05-03', 'c'), at('2015-02-01', 'd')], today);
    expect(groups.map((g) => g.label)).toEqual(['May to August 2019', '2015']);
    expect(groups.flatMap((g) => g.items).length).toBe(4);
  });

  it('records what each choice changed, and the feed words it', () => {
    const game = Game.start(createLifeState('feed-cards', { year: 1990 }, content), content);
    let decided = 0;
    for (let i = 0; i < 12 * 20 && decided < 15; i++) {
      while (game.currentCard) {
        const c = game.currentCard;
        if (c.choices.length && !c.outcome) {
          game.choose(c.choices.find((x) => !x.disabled)!.id);
          decided++;
        }
        game.acknowledge();
      }
      game.advance('month');
    }
    const choices = game.state.log.filter((l) => l.choice);
    expect(choices.length).toBeGreaterThan(0);
    for (const l of choices) expect(l.text).toContain(`— ${l.choice}. `);
    const changed = buildFeed(game.state, 400).filter((f) => f.shift);
    expect(changed.length).toBeGreaterThan(0);
    for (const f of changed) for (const chip of shiftChips(game.state, f)) expect(chip.text).not.toMatch(/NaN|undefined/);
  });
});
