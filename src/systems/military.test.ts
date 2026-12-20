import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromIso } from '../engine/calendar';
import { Game } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { enlist, isCommander, militaryEra, militaryRanks, militarySummary, requestPosting, runPromotionBoard, serveOperation } from './military';

const content = loadContentDir('content');

function adult(seed: string, opts: { year?: number; city?: 'london' | 'new_york' | 'berlin' } = {}): Game {
  const g = Game.start(createLifeState(seed, { year: opts.year ?? 1985, city: opts.city ?? 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(28 * 365.25);
  s.queue = [];
  return g;
}

describe('military game (A-WS-06)', () => {
  it('enlists and rises through postings and boards to command in all four branches', () => {
    for (const branch of ['army', 'navy', 'air_force', 'intel'] as const) {
      const g = adult(`military-${branch}`);
      const s = g.state;
      const joined = enlist(g.sim, branch);
      expect(joined.outcome?.ok).toBe(true);
      expect(joined.outcome?.outcome).toBe('enlisted');
      expect(s.service?.branch).toBe(branch);
      expect(s.service?.rank).toBe(0);
      expect(joined.inbox?.title).toContain('Enlisted');
      expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'military', kind: 'enlist', ok: true });

      const nextPosting = { army: 'north_command', navy: 'carrier_group', air_force: 'tactical_wing', intel: 'berlin_station' }[branch];
      const posted = requestPosting(g.sim, nextPosting);
      expect(posted.outcome?.ok).toBe(true);
      expect(posted.outcome?.outcome).toBe('posted');
      expect(s.service?.station).toBeTruthy();
      expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'military', kind: 'request_posting', ok: true });

      const op = serveOperation(g.sim, 'training');
      expect(op.outcome?.ok).toBe(true);
      expect(s.service?.ops).toBe(1);
      expect(s.service?.evaluations).toBe(1);
      expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'military', kind: 'operation', ok: true });

      const passedOver = runPromotionBoard(g.sim);
      expect(passedOver.outcome?.ok).toBe(false);
      expect(passedOver.outcome?.outcome).toBe('board_not_due');

      for (let step = 0; step < 4; step++) {
        const svc = s.service!;
        svc.ops = 30;
        svc.evaluations = 20;
        svc.intel = 100;
        svc.loyalty = 80;
        svc.lastBoardDay = s.day - 400;
        const board = runPromotionBoard(g.sim);
        expect(board.outcome?.ok).toBe(true);
        expect(board.outcome?.outcome).toBe(step === 3 ? 'command_assumed' : 'promoted');
        expect(board.inbox).toBeDefined();
      }
      expect(s.service?.rank).toBe(4);
      expect(s.service?.command).toBe(true);
      expect(isCommander(g.sim)).toBe(true);
      expect(militarySummary(g.sim)).toMatchObject({ branch, command: true, rankIndex: 4 });
      expect(actionInbox(g.sim).filter((entry) => entry.system === 'military').length).toBeGreaterThanOrEqual(8);
    }
  });

  it('uses country and era ranks and service rules', () => {
    const ukWar = adult('military-uk-war', { year: 1945, city: 'london' });
    ukWar.state.day = dayFromIso('1940-06-01');
    expect(militaryEra(ukWar.state)).toBe('world_wars');
    expect(militaryRanks(ukWar.sim, 'army')[0]).toContain('wartime');
    const us = adult('military-us', { year: 1985, city: 'new_york' });
    expect(militaryRanks(us.sim, 'army')[0]).toBe('Private');
    expect(militaryRanks(us.sim, 'air_force')[4]).toBe('General');
    const de = adult('military-de', { year: 1985, city: 'berlin' });
    expect(militaryRanks(de.sim, 'army')[0]).toBe('Schütze');
    const tooOld = adult('military-old', { year: 1985 });
    tooOld.state.player.birthDay = tooOld.state.day - Math.round(40 * 365.25);
    const refused = enlist(tooOld.sim, 'army');
    expect(refused.outcome?.ok).toBe(false);
    expect(refused.outcome?.outcome).toBe('too_old');
    expect(refused.inbox).toBeDefined();
  });
});
