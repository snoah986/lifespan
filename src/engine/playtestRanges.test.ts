import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import type { City } from '../world/historyTypes';
import { createLifeState } from './creation';
import { Game, hashPolicy } from './game';

const content = loadContentDir('content');

/** Every percentage and every pile of cash a page can draw, by the name a player would know it by. */
function outOfRange(g: Game): string[] {
  const s = g.state;
  const p = s.player;
  const bad: string[] = [];
  const pct = (name: string, v: number | undefined) => { if (v !== undefined && !(v >= 0 && v <= 100)) bad.push(`${name} ${v}`); };
  pct('health', p.health); pct('mood', p.happiness); pct('stress', p.stress);
  for (const [id, path] of Object.entries(p.paths)) {
    pct(`${id} heat`, path.heat); pct(`${id} standing`, path.standing); pct(`${id} clout`, path.clout); pct(`${id} reputation`, path.reputation);
    if (path.stash && path.stash.units < 0n) bad.push(`${id} stash ${path.stash.units}`);
    if ((path.fanbase ?? 0) < 0) bad.push('fanbase');
  }
  for (const c of s.business?.companies ?? []) { pct('company clout', c.clout); pct('audit heat', c.auditHeat); if (c.treasury.units < 0n || c.debt.units < 0n || c.valuation.units < 0n) bad.push(`${c.name} money`); }
  pct('compliance heat', s.venture?.regulatoryHeat); pct('board control', s.venture?.boardControl);
  pct('confidence', s.world?.economy?.confidence);
  pct('clout', s.lifestyle?.clout); pct('scrutiny', s.lifestyle?.scrutiny);
  return bad;
}

describe('nothing on screen runs past its scale (playtest bugs 11, 12, 13 and 39)', () => {
  for (const [city, year, path] of [['london', 1985, 'crime'], ['new_york', 1980, 'fame'], ['berlin', 1984, 'crime'], ['london', 1990, 'fame']] as [City, number, 'crime' | 'fame'][]) {
    it(`holds through a hard-working ${path} life in ${city}`, { timeout: 120_000 }, () => {
      const g = Game.start(createLifeState(`ranges-${city}-${path}`, { year, city }, content), content);
      const policy = hashPolicy();
      let moves = 0;
      for (let month = 0; month < 12 * 45 && !g.state.ended; month++) {
        while (g.currentCard) {
          const card = g.currentCard;
          if (card.choices.length && !card.outcome) g.choose(policy(card, g));
          g.acknowledge();
        }
        const open = g.pathActions().filter((a) => a.available && a.path === path && !/quit|straight|leave|resign/.test(a.id));
        if (open.length && g.takePathAction(open[month % open.length]!.id)) moves++;
        expect(outOfRange(g), `month ${month}`).toEqual([]);
        // Prices outrunning pay and a cheerful public do not go together.
        const e = g.state.world?.economy;
        if (e?.cycle === 'inflation') expect(e.confidence, `month ${month}`).toBeLessThan(70);
        g.advance('month');
      }
      expect(moves).toBeGreaterThan(10);
    });
  }
});
