import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { HIDDEN_ATTRIBUTE_IDS, attributeLabel } from '../../engine/attributes';
import { personDossier, statDrill } from './dossier';

const content = loadContentDir('content');

function grownLife(seed: string, months: number): Game {
  const game = Game.start(createLifeState(seed, { year: 1990 }, content), content);
  for (let i = 0; i < months; i++) {
    while (game.currentCard) {
      const c = game.currentCard;
      if (c.choices.length && !c.outcome) game.choose(c.choices.find((x) => !x.disabled)!.id);
      game.acknowledge();
    }
    game.advance('month');
  }
  return game;
}

describe('dossiers', () => {
  it('gives every known person a file without ever naming a hidden trait', () => {
    const game = grownLife('dossier-life', 60);
    const hidden = new Set(HIDDEN_ATTRIBUTE_IDS.map((a) => attributeLabel(a)));
    const ids = Object.keys(game.state.npcs);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const d = personDossier(game.state, id)!;
      expect(d.name.length).toBeGreaterThan(0);
      for (const f of [...d.facts, ...d.impressions]) expect(hidden.has(f.label)).toBe(false);
      for (let i = 1; i < d.history.length; i++) expect(d.history[i - 1]!.day).toBeGreaterThanOrEqual(d.history[i]!.day);
    }
    expect(personDossier(game.state, 'nobody')).toBeUndefined();
  });

  it('drills a stat into its word bands and a birthday-by-birthday series', () => {
    const game = grownLife('drill-life', 60);
    const d = statDrill(game.state, 'health', game.state.player.health);
    expect(d.bands.filter((b) => b.current)).toHaveLength(1);
    expect(d.series.length).toBe((game.state.annals ?? []).length);
    expect(d.trend.length).toBeGreaterThan(0);
    const money = statDrill(game.state, 'money', 0, '£1');
    expect(money).toMatchObject({ unit: 'money', now: '£1', bands: [] });
  });
});
