import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { multiply } from '../engine/money';
import { worldField } from '../engine/worldView';
import { billEffect, officeById, officeGate, officeLadder } from './politicsOffices';
import {
  abandonCampaign,
  bankrollCampaign,
  bribeOfficial,
  campaignSupport,
  canAttemptCoup,
  contestElection,
  coupReadiness,
  currentOffice,
  declareWar,
  defenceOrder,
  draftBill,
  endWar,
  fundCoup,
  lobbyGroup,
  martialLaw,
  officeChoices,
  politicsContext,
  politicsOf,
  purgeRivals,
  resignOffice,
  seekAppointment,
  stageCoup,
  startCampaign,
  tickPolitics,
  whipBill,
} from './politics';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2000 }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(40 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.health = 90;
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), 500);
  s.queue = [];
  return game;
}

/** Put the player in a chosen office with a workable political standing. */
function hold(game: Game, officeId: string): void {
  const s = game.state;
  s.politics = {
    bills: [],
    office: { officeId, party: 'Labour', from: s.day },
    terms: [{ officeId, party: 'Labour', from: s.day }],
    standing: { credibility: 70, approval: 55, party: 65, scandal: 0, rivals: 1 },
    forces: { troops: 40_000, readiness: 55, morale: 55, loyalty: 60, budgetWeeks: 8 },
  };
}

describe('country-specific offices', () => {
  it('offers a UK ladder of ward, constituency, cabinet and leadership', () => {
    const uk = officeLadder('UK');
    expect(uk.map((office) => office.id)).toEqual(
      expect.arrayContaining(['uk_councillor', 'uk_mp', 'uk_defence', 'uk_home', 'uk_treasury', 'uk_foreign', 'uk_pm']),
    );
    expect(officeById('uk_mp')).toMatchObject({ title: 'Member of Parliament', seat: 'constituency', entry: 'election' });
    expect(officeById('uk_defence')).toMatchObject({ portfolio: 'defence', entry: 'appointment' });
    expect(officeById('uk_pm')?.powers).toEqual(expect.arrayContaining(['executive', 'war']));
  });

  it('offers a US ladder of district, state, Congress, statehouse and the presidency', () => {
    const us = officeLadder('US');
    expect(us.map((office) => office.id)).toEqual(
      expect.arrayContaining(['us_council', 'us_state_rep', 'us_congress', 'us_senator', 'us_governor', 'us_defence', 'us_president']),
    );
    expect(officeById('us_congress')).toMatchObject({ title: 'U.S. Representative', seat: 'congressional district' });
    expect(officeById('us_mayor')).toMatchObject({ title: 'Mayor of New York City', seat: 'citywide' });
    expect(officeById('us_defence')).toMatchObject({ portfolio: 'defence' });
  });

  it('gates the next rung on rank, standing and backing, and rejects the other country’s seats', () => {
    const g = adult('gates');
    const ctx = politicsContext(g.sim);
    expect(officeGate(officeById('uk_mp')!, ctx).open).toBe(false);
    expect(officeGate(officeById('uk_mp')!, ctx).blockers).toEqual(expect.arrayContaining(['Credibility', 'Media']));
    expect(officeGate(officeById('uk_councillor')!, ctx).open).toBe(true);
    expect(() => startCampaign(g.sim, { officeId: 'us_congress' })).toThrow(/not a seat in this country/);
    expect(officeChoices(g.sim).map((choice) => choice.office.id)).toEqual(['uk_councillor', 'uk_mp']);
  });

  it('lets media reach or a crew of scale substitute for campaign money', () => {
    const g = adult('leverage');
    const s = g.state;
    s.player.paths.fame.active = true;
    s.player.paths.fame.clout = 80;
    s.politics = {
      bills: [],
      terms: [{ officeId: 'uk_councillor', party: 'Labour', from: s.day }],
      standing: { credibility: 40, approval: 45, party: 30, scandal: 0, rivals: 0 },
    };
    const ctx = politicsContext(g.sim);
    expect(ctx.media).toBe(80);
    const gate = officeGate(officeById('uk_mp')!, ctx);
    expect(gate.checks.find((check) => check.label === 'Backing')?.ok).toBe(true);
  });
});

describe('campaigns and elections', () => {
  it('runs a deterministic campaign and records the result on a win or a loss', () => {
    const run = () => {
      const g = adult('election');
      startCampaign(g.sim, { officeId: 'uk_councillor', district: 'Hackney', groundGame: 90, media: 60 });
      const support = campaignSupport(officeById('uk_councillor')!, { officeId: 'uk_councillor', groundGame: 90, media: 60 }, politicsContext(g.sim));
      expect(g.state.politics?.campaign?.support).toBeCloseTo(support, 6);
      const result = contestElection(g.sim);
      return { won: result.won, office: Boolean(g.state.politics?.office), district: g.state.politics?.campaign?.district, support: result.support };
    };
    const first = run();
    expect(run()).toEqual(first);
    expect(first.office).toBe(first.won);
    expect(first.district).toBeUndefined();
    expect(first.support).toBeGreaterThan(50);
  });

  it('installs the office on a win across seeds, and clears the campaign either way', () => {
    let winners = 0;
    for (let i = 0; i < 12; i++) {
      const g = adult(`election-${i}`);
      g.state.player.paths.fame.clout = 40;
      g.state.politics = {
        bills: [],
        standing: { credibility: 60, approval: 60, party: 60, scandal: 0, rivals: 0 },
      };
      startCampaign(g.sim, { officeId: 'uk_mp', district: 'Hackney', groundGame: 95, media: 90 });
      const result = contestElection(g.sim);
      expect(g.state.politics?.campaign).toBeUndefined();
      expect(Boolean(g.state.politics?.office)).toBe(result.won);
      if (result.won) {
        winners += 1;
        expect(currentOffice(g.state)?.id).toBe('uk_mp');
        expect(g.state.politics?.terms?.some((term) => term.officeId === 'uk_mp' && term.to === undefined)).toBe(true);
      }
    }
    expect(winners).toBeGreaterThan(0);
  });
});

describe('defence ministry', () => {
  it('recruits, buys kit and pays for it in budget, approval and scandal', () => {
    const g = adult('defence');
    hold(g, 'uk_defence');
    const p = politicsOf(g.sim);
    const troops = p.forces.troops;
    const budget = p.forces.budgetWeeks;
    const recruited = defenceOrder(g.sim, 'recruit');
    expect(recruited.ok).toBe(true);
    expect(p.forces.troops).toBeGreaterThan(troops);
    expect(p.forces.budgetWeeks).toBeGreaterThan(budget);
    expect(recruited.tags.some((tag) => tag.includes('readiness'))).toBe(true);

    const scandal = p.standing.scandal;
    const readiness = p.forces.readiness;
    const imported = defenceOrder(g.sim, 'import');
    expect(imported.ok).toBe(true);
    expect(p.forces.readiness).toBeGreaterThan(readiness);
    expect(p.standing.scandal).toBeGreaterThan(scandal);
    expect(g.state.headlines?.some((headline) => headline.title.includes('Defence order'))).toBe(true);
  });

  it('refuses defence orders outside the portfolio', () => {
    const g = adult('defence-none');
    hold(g, 'uk_councillor');
    expect(defenceOrder(g.sim, 'recruit').ok).toBe(false);
    expect(declareWar(g.sim, 'argentina').ok).toBe(false);
  });
});

describe('coups, dictatorship and war', () => {
  it('seizes power from the cabinet when the army, the street and the money are behind it', () => {
    let won = false;
    for (let i = 0; i < 12 && !won; i++) {
      const g = adult(`coup-${i}`);
      hold(g, 'uk_pm');
      const p = politicsOf(g.sim);
      p.forces.loyalty = 100;
      p.standing.party = 80;
      p.standing.approval = 60;
      g.state.policyModifiers.unrestBp = 3000;
      g.state.player.paths.crime.rank = 3;
      g.state.player.paths.crime.standing = 90;
      expect(canAttemptCoup(g.sim)).toBe(true);
      expect(coupReadiness(g.sim)).toBeGreaterThan(50);
      const result = stageCoup(g.sim);
      expect(result.attempted).toBe(true);
      if (result.won) {
        won = true;
        expect(result.fate).toBe('dictatorship');
        expect(g.state.politics?.regime?.kind).toBe('dictatorship');
        expect(g.state.world?.tension).toBeGreaterThan(20);
        expect(g.state.world?.sanctions?.length).toBeGreaterThan(0);
        expect(g.state.politics?.standing?.approval).toBe(42);
      } else {
        expect(g.state.politics?.office).toBeUndefined();
        expect(['counter_coup', 'prison', 'exile']).toContain(result.fate);
      }
    }
    expect(won).toBe(true);
  });

  it('declares war with executive power and updates tension, taxes, weariness and alliances', () => {
    const g = adult('war');
    hold(g, 'uk_pm');
    const war = declareWar(g.sim, 'argentina');
    expect(war.ok).toBe(true);
    expect(g.state.world?.wars).toHaveLength(1);
    expect(g.state.world?.tension).toBeGreaterThan(20);
    expect(g.state.policyModifiers.incomeTaxBp).toBeGreaterThan(0);
    expect(g.state.policyModifiers.wageBp).toBeGreaterThan(0);
    expect(politicsOf(g.sim).forces.budgetWeeks).toBeGreaterThan(8);
    expect(worldField(g.state, ['tension'])).toBe(g.state.world?.tension);
    expect(worldField(g.state, ['wars'])).toBe(1);

    tickPolitics(g.sim);
    const live = g.state.world!.wars![0]!;
    expect(live.weariness).toBeGreaterThan(4);
    expect(live.casualties).toBeGreaterThan(0);
    expect(worldField(g.state, ['warWeariness'])).toBe(live.weariness);

    const id = live.id;
    expect(endWar(g.sim, id).ok).toBe(true);
    expect(live.endedDay).toBeDefined();
    expect(worldField(g.state, ['wars'])).toBe(0);
  });

  it('drops an ally and sanctions a power that attacks a protected country without a vote', () => {
    const g = adult('war-alliance');
    hold(g, 'uk_pm');
    politicsOf(g.sim).standing.party = 20;
    politicsOf(g.sim).standing.approval = 20;
    expect(declareWar(g.sim, 'argentina')).toMatchObject({ ok: false });
    // A dictatorship needs no vote, and the world notices.
    politicsOf(g.sim).regime = { kind: 'dictatorship', since: g.state.day, martialLaw: false, purges: 0 };
    const result = declareWar(g.sim, 'balkan_state');
    expect(result.ok).toBe(true);
    expect(g.state.world?.alliances ?? []).not.toContain('NATO');
    expect(g.state.world?.sanctions?.some((entry) => entry.by === 'NATO')).toBe(true);
  });
});

describe('bills with real effects', () => {
  it('changes live systems when a bill passes, and costs the government when it fails', () => {
    const g = adult('bill');
    hold(g, 'uk_councillor');
    const p = politicsOf(g.sim);

    let passedId: string | undefined;
    for (let attempt = 0; attempt < 25 && !passedId; attempt++) {
      const id = draftBill(g.sim, { title: `Homes Bill ${attempt}`, area: 'housing', direction: 'tenants', lobby: ['unions'], discipline: 100 });
      p.bills.find((bill) => bill.id === id)!.approval = 95;
      if (whipBill(g.sim, id)) passedId = id;
    }
    expect(passedId).toBeDefined();
    expect(g.state.policyModifiers.housingCostBp).toBeLessThan(0);
    expect(g.state.policyModifiers.housingAccessBp).toBeGreaterThan(0);
    expect(g.state.headlines?.some((headline) => headline.title.includes('Bill passes'))).toBe(true);

    // A policing bill moves heat, sentencing and the player's own risk.
    const heatBefore = g.state.player.paths.crime.heat;
    let policingId: string | undefined;
    for (let attempt = 0; attempt < 25 && !policingId; attempt++) {
      const id = draftBill(g.sim, { title: `Sentencing Bill ${attempt}`, area: 'policing', direction: 'tough', lobby: ['police'], discipline: 100 });
      p.bills.find((bill) => bill.id === id)!.approval = 95;
      if (whipBill(g.sim, id)) policingId = id;
    }
    expect(policingId).toBeDefined();
    expect(g.state.policyModifiers.policeHeatBp).toBeGreaterThan(0);
    expect(g.state.policyModifiers.sentencingBp).toBeGreaterThan(0);
    expect(g.state.player.paths.crime.heat).toBeGreaterThan(heatBefore);
  });

  it('refuses a bill from someone with no seat, and previews real modifiers', () => {
    const g = adult('bill-none');
    expect(() => draftBill(g.sim, { title: 'No', area: 'health', direction: 'invest' })).toThrow(/office holder/);
    const effect = billEffect('health', 'invest');
    expect(effect.modifiers.healthBp).toBeGreaterThan(0);
    expect(effect.modifiers.welfareBp).toBeGreaterThan(0);
    expect(effect.winners).toContain('patients');
  });

  it('keeps background political rolls off the gameplay streams', () => {
    const g = adult('isolated');
    hold(g, 'uk_pm');
    declareWar(g.sim, 'iraq');
    const events = g.sim.rng.events.getState();
    const world = g.sim.rng.world.getState();
    const notes = tickPolitics(g.sim);
    expect(Array.isArray(notes)).toBe(true);
    expect(g.sim.rng.events.getState()).toEqual(events);
    expect(g.sim.rng.world.getState()).toEqual(world);
  });
});

describe('climbing from office', () => {
  it('an MP sees the rungs above and can seek a ministry without resigning; a refusal keeps the seat', () => {
    const g = adult('climb-from-office');
    hold(g, 'uk_mp');
    g.state.player.paths.fame.clout = 80; // the ministry also wants media reach
    const ids = officeChoices(g.sim).map((choice) => choice.office.id);
    expect(ids).toContain('uk_minister');
    expect(ids).not.toContain('uk_mp');
    expect(ids).not.toContain('uk_councillor');
    expect(() => startCampaign(g.sim, { officeId: 'uk_councillor' })).toThrow(/already sit as Member of Parliament/);
    vi.spyOn(g.sim.rng.political, 'chance').mockReturnValueOnce(false);
    expect(seekAppointment(g.sim, 'uk_minister').ok).toBe(false);
    expect(currentOffice(g.state)?.id).toBe('uk_mp');
    vi.spyOn(g.sim.rng.political, 'chance').mockReturnValueOnce(true);
    expect(seekAppointment(g.sim, 'uk_minister').ok).toBe(true);
    expect(currentOffice(g.state)?.id).toBe('uk_minister');
    expect(g.state.politics!.terms!.find((t) => t.officeId === 'uk_mp')?.to).toBe(g.state.day);
    vi.restoreAllMocks();
  });

  it('a cabinet minister can be reshuffled sideways, but not down', () => {
    const g = adult('reshuffle');
    hold(g, 'uk_home');
    expect(officeChoices(g.sim).map((choice) => choice.office.id)).toEqual(expect.arrayContaining(['uk_defence', 'uk_treasury']));
    expect(() => seekAppointment(g.sim, 'uk_minister')).toThrow(/not a step up/);
    expect(() => seekAppointment(g.sim, 'uk_home')).toThrow(/not a step up/);
  });
});

describe('politics actions leave ActionRecords (A-WS-02)', () => {
  it('routes campaigns, bills, defence, coups, martial law, purges and resignations through the action flow', () => {
    const g = adult('politics-action-flow');
    startCampaign(g.sim, { officeId: 'uk_councillor', district: 'Hackney', groundGame: 90, media: 60, funding: 'grassroots' });
    bankrollCampaign(g.sim, 10);
    bribeOfficial(g.sim, 'official', 12);
    contestElection(g.sim);
    abandonCampaign(g.sim);

    hold(g, 'uk_defence');
    const billId = draftBill(g.sim, { title: 'Defence Works Bill', area: 'policing', direction: 'tough', lobby: ['police'], discipline: 100 });
    lobbyGroup(g.sim, billId, 'unions');
    whipBill(g.sim, billId);
    defenceOrder(g.sim, 'readiness');
    fundCoup(g.sim, 10);
    const coupSpy = vi.spyOn(g.sim.rng.political, 'chance').mockReturnValue(false);
    stageCoup(g.sim);
    coupSpy.mockRestore();
    politicsOf(g.sim).regime = { kind: 'dictatorship', since: g.state.day, martialLaw: false, purges: 0 };
    martialLaw(g.sim, true);
    purgeRivals(g.sim);
    tickPolitics(g.sim);
    resignOffice(g.sim, 'test');

    hold(g, 'uk_mp');
    g.state.player.paths.fame.clout = 80;
    const appointmentSpy = vi.spyOn(g.sim.rng.political, 'chance').mockReturnValue(false);
    seekAppointment(g.sim, 'uk_minister');
    appointmentSpy.mockRestore();

    const history = actionFlow(g.sim).history.filter((record) => record.system === 'politics');
    const kinds = new Set(history.map((record) => record.kind));
    for (const kind of [
      'start_campaign',
      'bankroll_campaign',
      'bribe_official',
      'contest_election',
      'abandon_campaign',
      'draft_bill',
      'lobby_group',
      'whip_bill',
      'defence_order',
      'fund_coup',
      'stage_coup',
      'martial_law',
      'purge_rivals',
      'tick',
      'resign_office',
      'seek_appointment',
    ]) {
      expect(kinds.has(kind), `missing ActionRecord for ${kind}`).toBe(true);
    }
    expect(actionInbox(g.sim).length).toBeGreaterThan(10);

    expect(() => startCampaign(g.sim, { officeId: 'us_congress' })).toThrow(/not a seat in this country/);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'start_campaign', ok: false });
  });
});
