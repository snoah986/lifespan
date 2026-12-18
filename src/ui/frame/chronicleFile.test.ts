import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { lifeSeries } from '../Analytics';
import { buildChronicle } from '../../engine/chronicle';
import { chronicleCast, facesThroughLife, lifeLines, timelineByDecade, traitWord } from './chronicleFile';

const content = loadContentDir('content');

function lived(seed: string, months: number): Game {
  const game = Game.start(createLifeState(seed, { year: 1960 }, content), content);
  for (let i = 0; i < months && !game.state.ended; i++) {
    while (game.currentCard) {
      const c = game.currentCard;
      if (c.choices.length && !c.outcome) game.choose(c.choices.find((x) => !x.disabled)!.id);
      game.acknowledge();
    }
    game.advance('month');
  }
  return game;
}

describe('the complete file', () => {
  const game = lived('chronicle-file', 12 * 30);
  const s = game.state;

  it('shows a face at each age lived, oldest last, ageing as it goes', () => {
    const faces = facesThroughLife(s);
    expect(faces.length).toBeGreaterThan(2);
    for (let i = 1; i < faces.length; i++) expect(faces[i]!.age).toBeGreaterThan(faces[i - 1]!.age);
    expect(faces.at(-1)!.age).toBe(game.age);
  });

  it('puts family first and includes everyone exactly once', () => {
    const cast = chronicleCast(s);
    expect(new Set(cast.map((c) => c.npc.id)).size).toBe(Object.keys(s.npcs).length);
    const firstOutsider = cast.findIndex((c) => !c.family);
    if (firstOutsider >= 0) expect(cast.slice(firstOutsider).every((c) => !c.family)).toBe(true);
  });

  it('draws only the lines that moved, one point per birthday', () => {
    const lines = lifeLines(lifeSeries(s));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(new Set(l.points.map((p) => p.value)).size).toBeGreaterThan(1);
  });

  it('groups the timeline by decade of age, in order', () => {
    const groups = timelineByDecade(buildChronicle(s).timeline);
    expect(groups[0]!.label).toBe('Childhood');
    expect(groups.flatMap((g) => g.entries).length).toBe(buildChronicle(s).timeline.length);
  });

  it('words hidden traits as strength, not as a grade', () => {
    expect(traitWord(1).word).toBe('barely there');
    expect(traitWord(10).word).toBe('middling');
    expect(traitWord(20).word).toBe('defining');
  });
});
