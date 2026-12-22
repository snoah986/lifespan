import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';

const content = loadContentDir('content');

describe('saves from before the invented career boards were removed', () => {
  it('load, lose the boards and the fame a made-up politician was handed, and keep playing', () => {
    const g = Game.start(createLifeState('old-boards', { year: 2000 }, content), content);
    const raw = JSON.parse(g.save()) as Record<string, any>;
    const root = raw.state ?? raw;
    root.notable = { tracks: { politician: { career: 'politician', active: true, tier: 2 }, founder: { active: true, metrics: { valuation: 63, equity: 84 } } }, scenarios: {} };
    root.careerDevelopment = { careers: {}, outreachSeen: [] };
    root.player.paths.fame.active = true;
    const loaded = Game.load(JSON.stringify(raw), content);
    expect('notable' in loaded.state).toBe(false);
    expect('careerDevelopment' in loaded.state).toBe(false);
    expect(loaded.state.player.paths.fame.active).toBe(false);
    expect(loaded.state.venture).toBeUndefined();
    expect(() => loaded.save()).not.toThrow();
  });
});
