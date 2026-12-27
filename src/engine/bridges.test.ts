import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { multiply } from './money';
import { recordCrimeCase, setCaseStatus } from './justiceLedger';
import { autoBridgeResult, bridgeSessionInput, CARD_SESSIONS, type BridgeSpec } from './bridges';
import { MAJOR_SECONDS, ROUTINE_SECONDS, pathSessionInput } from './sessions';
import { capAutoResolve, gradeForScore, MinigameResultSchema, type MinigameInput, type MinigameResult } from '../minigames/types';
import { resolveHeistSkin } from '../minigames/heist_ops/skins';
import { resolveCourtSkin } from '../minigames/courtroom_trial/skins';
import { resolveInterrogationSkin } from '../minigames/interrogation_vetting/skins';
import { resolveLiveSkin } from '../minigames/live_performance/skins';
import { resolveMarketSkin } from '../minigames/market_terminal/skins';
import { foundBusiness } from '../world/business';
import { draftBill, startCampaign } from '../paths/politics';
import { imprison, runPathAction } from '../paths/paths';
import { arrestCard } from '../paths/crime';
import { recordInjury } from '../systems/medical';

const content = loadContentDir('content');

function adult(seed: string, city: 'london' | 'new_york' = 'london', year = 1995): Game {
  const game = Game.start(createLifeState(seed, { year, city }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.health = 90;
  s.queue = [];
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), 400);
  return game;
}

/** A played result for an open session: the module's own shape, with the score the test wants. */
function played(input: MinigameInput, score: number, extra: Partial<MinigameResult> = {}): MinigameResult {
  return { ...capAutoResolve(input, 0.5), score, grade: gradeForScore(score), autoResolved: false, ...extra };
}

function npcId(game: Game): string {
  return Object.keys(game.state.npcs)[0]!;
}

describe('justice bridge', () => {
  function paroleHearing(g: Game, tag: string) {
    imprison(g.sim, 12);
    g.state.player.paths.crime.prison!.monthsServed = 7;
    g.state.queue = [{ id: `parole-${tag}`, day: g.state.day, source: 'system', eventId: 'path_parole', category: 'path', interrupt: 'danger', title: 'Parole board', body: '', choices: [{ id: 'remorse', label: 'Show remorse' }], roles: {} }];
    const begun = g.beginBridgeSession({ kind: 'card', eventId: 'path_parole', choiceId: 'remorse' })!;
    return { input: begun.input, spec: { kind: 'card', eventId: 'path_parole', choiceId: 'remorse' } as const };
  }

  it('releases a winning parole hearing onto licence even when the result label still says denied', () => {
    const g = adult('parole-win');
    const { input, spec } = paroleHearing(g, 'win');
    const text = g.recordBridgeSession(played(input, 0.82, { verdict: 'denied', metrics: { won: 1 } }));
    expect(spec.eventId).toBe('path_parole');
    expect(text).toMatch(/^Parole granted/);
    expect(g.state.player.paths.crime.busy).toBeUndefined();
    expect(g.state.player.paths.crime.prison?.paroleApproved).toBe(true);
    expect(g.state.player.paths.crime.licence?.monthsRemaining).toBeGreaterThan(0);
    expect(g.state.inbox.some((item) => item.subject === 'Conditions of release')).toBe(true);
    expect(g.state.log.some((entry) => entry.eventId === 'prison_release')).toBe(true);
  });

  it('keeps a losing parole hearing in custody with no licence', () => {
    const g = adult('parole-loss');
    const { input } = paroleHearing(g, 'loss');
    const text = g.recordBridgeSession(played(input, 0.2, { verdict: 'denied', metrics: { won: 0 } }));
    expect(text).toMatch(/^Parole refused/);
    expect(g.state.player.paths.crime.busy).toBe('prison');
    expect(g.state.player.paths.crime.prison?.paroleApproved).toBe(false);
    expect(g.state.player.paths.crime.licence).toBeUndefined();
  });

  it('keeps player convictions and case status in sync without double counting', () => {
    const g = adult('case-conviction-sync');
    const c = recordCrimeCase(g.sim, { crimeType: 'fraud' });
    setCaseStatus(g.sim, c.caseId, 'charged');
    setCaseStatus(g.sim, c.caseId, 'convicted', { sentenceYears: 1, recordIds: [`record_${c.caseId}`] });
    setCaseStatus(g.sim, c.caseId, 'convicted');
    expect(c.status).toBe('convicted');
    expect(g.state.player.paths.crime.convictions).toBe(1);
    expect(g.state.player.flags).toContain('criminal_record');
  });

  it('sends an open case to heist_ops as a detective file, with the case-file context', () => {
    const g = adult('case-ctx');
    const suspect = npcId(g);
    const victim = Object.keys(g.state.npcs).find((id) => id !== suspect)!;
    const c = recordCrimeCase(g.sim, { crimeType: 'burglary', perpetratorIds: [suspect], victimIds: [victim], forensicClues: ['glove print'], witnessIds: [], stolenAmount: 48000n });
    recordInjury(g.sim, victim, 'Hurt during the break-in', 2, 60, c.caseId);
    const input = bridgeSessionInput(g.sim, { kind: 'case', caseId: c.caseId, mode: 'investigate' }, 's1');
    expect(input.archetype).toBe('heist_ops');
    expect(resolveHeistSkin(input).id).toBe('detective_case');
    expect(input.context).toMatchObject({ caseId: c.caseId, incidentId: c.caseId, suspectId: suspect, victimIds: [victim], victimMedical: [{ personId: victim, label: 'Hurt during the break-in', status: 'recovering' }], forensicClues: ['glove print'], stolenAmount: 10, city: 'london', year: c.year });
    expect(input.targetDurationSec).toBe(ROUTINE_SECONDS);
    // Hidden traits never reach a module.
    expect(JSON.stringify(input)).not.toMatch(/karma|ambition|manipulation|addictive/);
  });

  it('routes every court mode to the matching courtroom_trial skin', () => {
    const g = adult('case-skins', 'new_york');
    const other = recordCrimeCase(g.sim, { crimeType: 'robbery', perpetratorIds: [npcId(g)] });
    setCaseStatus(g.sim, other.caseId, 'charged');
    const mine = recordCrimeCase(g.sim, { crimeType: 'burglary' });
    setCaseStatus(g.sim, mine.caseId, 'charged');
    const fraud = recordCrimeCase(g.sim, { crimeType: 'fraud' });
    setCaseStatus(g.sim, fraud.caseId, 'charged');
    const skin = (spec: BridgeSpec) => resolveCourtSkin(bridgeSessionInput(g.sim, spec, 'x')).id;
    expect(skin({ kind: 'case', caseId: other.caseId, mode: 'prosecution' })).toBe('prosecution_brief');
    expect(skin({ kind: 'case', caseId: mine.caseId, mode: 'defence' })).toBe('criminal_defense');
    expect(skin({ kind: 'case', caseId: fraud.caseId, mode: 'civil' })).toBe('civil_regulatory');
    expect(g.bridgeUnavailable({ kind: 'case', caseId: mine.caseId, mode: 'prosecution' })).toMatch(/yourself/);
    expect(g.bridgeUnavailable({ kind: 'case', caseId: mine.caseId, mode: 'civil' })).toMatch(/criminal matter/);
  });

  it('applies a prosecution verdict, sentence multiplier and reputation', () => {
    const g = adult('prosecute');
    const c = recordCrimeCase(g.sim, { crimeType: 'robbery', perpetratorIds: [npcId(g)] });
    setCaseStatus(g.sim, c.caseId, 'charged');
    g.state.player.paths.fame.active = true;
    g.state.player.paths.fame.reputation = 50;
    const begun = g.beginBridgeSession({ kind: 'case', caseId: c.caseId, mode: 'prosecution' })!;
    g.recordBridgeSession(played(begun.input, 0.8, { verdict: 'convicted', sentenceMultiplier: 2, payoutMultiplier: 1, reputationDelta: 0.5 }));
    expect(c.status).toBe('convicted');
    expect(c.sentenceYears).toBe(4);
    expect(g.state.player.paths.fame.reputation).toBe(60);
    expect(g.state.sessions?.at(-1)).toMatchObject({ ref: 'bridge_case', archetype: 'courtroom_trial', played: true });
  });

  it('sends the player to prison on a defence conviction, scaled by the sentence multiplier', () => {
    const g = adult('defend');
    const c = recordCrimeCase(g.sim, { crimeType: 'burglary' });
    setCaseStatus(g.sim, c.caseId, 'charged');
    g.state.player.paths.crime.heat = 60;
    const begun = g.beginBridgeSession({ kind: 'case', caseId: c.caseId, mode: 'defence' })!;
    g.recordBridgeSession(played(begun.input, 0.2, { verdict: 'convicted', sentenceMultiplier: 2, payoutMultiplier: 0.2, reputationDelta: -0.2 }));
    expect(c.status).toBe('convicted');
    expect(g.state.player.paths.crime.busy).toBe('prison');
    expect(g.state.player.flags).toContain('criminal_record');
  });

  it('settles a regulatory case for a fine scaled by the payout multiplier', () => {
    const g = adult('civil');
    const c = recordCrimeCase(g.sim, { crimeType: 'fraud' });
    setCaseStatus(g.sim, c.caseId, 'charged');
    const before = g.state.player.money.units;
    const begun = g.beginBridgeSession({ kind: 'case', caseId: c.caseId, mode: 'civil' })!;
    g.recordBridgeSession(played(begun.input, 0.45, { verdict: 'settled', sentenceMultiplier: 0.55, payoutMultiplier: 1.5, reputationDelta: 0 }));
    expect(c.status).toBe('settled');
    expect(c.settlement!.units).toBeGreaterThan(0n);
    expect(g.state.player.money.units).toBe(before - c.settlement!.units);
  });

  it('a detective session moves a case from investigating to charged', () => {
    const g = adult('detective');
    const c = recordCrimeCase(g.sim, { crimeType: 'fraud', perpetratorIds: [npcId(g)] });
    setCaseStatus(g.sim, c.caseId, 'investigating');
    const begun = g.beginBridgeSession({ kind: 'case', caseId: c.caseId, mode: 'investigate' })!;
    g.recordBridgeSession(played(begun.input, 0.75, { metrics: { caseOpened: 1, evidence: 9 }, incidents: ['warrant_filed'] }));
    expect(c.status).toBe('charged');
    expect(c.forensicClues).toContain('warrant filed');
  });

  it('plays the trial card as a courtroom session and answers it with the verdict', () => {
    const g = adult('trial-card');
    const c = recordCrimeCase(g.sim, { crimeType: 'burglary' });
    runPathAction(g.sim, 'crime_join');
    g.state.queue = [arrestCard(g.sim)];
    setCaseStatus(g.sim, c.caseId, 'charged');
    g.state.player.paths.crime.charge = 30;
    g.choose('duty');
    g.acknowledge();
    expect(g.currentCard?.eventId).toBe('path_trial');
    const spec = g.cardSession('fight')!;
    expect(spec).toEqual({ kind: 'card', eventId: 'path_trial', choiceId: 'fight' });
    expect(g.cardSession('plead_guilty')).toBeUndefined();
    const begun = g.beginBridgeSession(spec)!;
    expect(resolveCourtSkin(begun.input).id).toBe('criminal_defense');
    expect(begun.input.targetDurationSec).toBe(MAJOR_SECONDS);
    expect(begun.input.context).toMatchObject({ caseId: c.caseId });
    const text = g.recordBridgeSession(played(begun.input, 0.8, { verdict: 'acquitted', sentenceMultiplier: 0, payoutMultiplier: 1, reputationDelta: 0.3 }));
    expect(g.currentCard?.outcome?.text).toBe(text);
    expect(c.status).toBe('acquitted');
    expect(g.state.player.paths.crime.busy).not.toBe('prison');
  });

  it('every card session maps to the intended skin', () => {
    expect(Object.keys(CARD_SESSIONS).sort()).toEqual(['path_paparazzi', 'path_parole', 'path_scandal', 'path_trial']);
    const g = adult('cards');
    const card = (eventId: string, choiceId: string) => {
      g.state.queue = [{ id: 'c1', eventId, source: 'system', title: '', body: '', choices: [{ id: choiceId, label: '' }], significance: 3 } as never];
      return bridgeSessionInput(g.sim, { kind: 'card', eventId, choiceId }, 'x');
    };
    expect(resolveCourtSkin(card('path_parole', 'remorse')).id).toBe('prison_parole');
    const scandal = card('path_scandal', 'apologise');
    expect(resolveInterrogationSkin(scandal).id).toBe('press_sting');
    expect(scandal.targetDurationSec).toBe(MAJOR_SECONDS);
    expect(scandal.context).toMatchObject({ pressHeat: expect.any(Number), reputation: expect.any(Number) });
    const snap = card('path_paparazzi', 'smile');
    expect(resolveInterrogationSkin(snap).id).toBe('press_sting');
    expect(snap.targetDurationSec).toBe(ROUTINE_SECONDS);
  });
});

describe('business bridge', () => {
  it('passes company financials and due-diligence clues to market_terminal', () => {
    const g = adult('biz');
    const c = foundBusiness(g.sim, 'Harbour Coffee', 'hospitality', multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 52));
    const input = bridgeSessionInput(g.sim, { kind: 'market', target: { kind: 'company', id: c.id }, deal: 'board' }, 'm1');
    expect(resolveMarketSkin(input).id).toBe('venture_equity');
    expect(input.context).toMatchObject({ companyId: c.id, companyName: 'Harbour Coffee', sector: 'hospitality', partnerTrust: 50 });
    expect(Array.isArray(input.context!.dueDiligence)).toBe(true);
    expect(input.params).toMatchObject({ deal: 'board', regime: expect.any(String) });
    expect(input.targetDurationSec).toBe(MAJOR_SECONDS);
    const ipo = bridgeSessionInput(g.sim, { kind: 'market', target: { kind: 'company', id: c.id }, deal: 'ipo' }, 'm2');
    expect(resolveMarketSkin(ipo).id).toBe('equities');
    const trade = bridgeSessionInput(g.sim, { kind: 'market', target: { kind: 'asset', id: 'digital_token' }, deal: 'trade' }, 'm3');
    expect(resolveMarketSkin(trade).id).toBe('memecoin');
    expect(trade.targetDurationSec).toBe(ROUTINE_SECONDS);
  });

  it('an IPO roadshow floats the company on a good book and is pulled on a bad one', () => {
    const g = adult('ipo');
    const c = foundBusiness(g.sim, 'Northern Parcels', 'logistics', multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 52));
    c.treasury = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 60);
    c.reputation = 60;
    const spec: BridgeSpec = { kind: 'market', target: { kind: 'company', id: c.id }, deal: 'ipo' };
    let begun = g.beginBridgeSession(spec)!;
    expect(g.recordBridgeSession(played(begun.input, 0.2))).toMatch(/postpone/);
    expect(c.public).toBe(false);
    begun = g.beginBridgeSession(spec)!;
    g.recordBridgeSession(played(begun.input, 0.9));
    expect(c.public).toBe(true);
    expect(c.ticker).toBeDefined();
    expect(c.publicFloatPct).toBe(28);
  });

  it('a buyout negotiation buys the listing and knocks money off a good deal', () => {
    const g = adult('buyout');
    const before = g.state.player.money.units;
    const asking = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 34).units;
    const begun = g.beginBridgeSession({ kind: 'buyout', listingId: 'borough_cafe' })!;
    expect(resolveMarketSkin(begun.input).id).toBe('venture_equity');
    g.recordBridgeSession(played(begun.input, 0.9));
    expect(g.state.business!.companies.some((x) => x.name.includes('café'))).toBe(true);
    expect(before - g.state.player.money.units).toBeLessThan(asking);
  });

  it('a venture pitch writes a private stake to the portfolio', () => {
    const g = adult('venture');
    const begun = g.beginBridgeSession({ kind: 'venture', listingId: 'creator_tools' })!;
    g.recordBridgeSession(played(begun.input, 0.6));
    expect(g.state.business!.positions.at(-1)).toMatchObject({ kind: 'private_equity', equityPct: 7 });
  });
});

describe('fame and politics triggers', () => {
  it('fame live actions use live_performance and interviews use the press sting, with adaptive length', () => {
    const g = adult('fame-live');
    const world = pathSessionInput(g.sim, 'fame_world_tour', 'fame', 'live_performance', 'a');
    expect(resolveLiveSkin(world).id).toBe('concert_tour');
    expect(world.targetDurationSec).toBe(MAJOR_SECONDS);
    const gig = pathSessionInput(g.sim, 'fame_gig', 'fame', 'live_performance', 'b');
    expect(gig.targetDurationSec).toBe(ROUTINE_SECONDS);
    expect(resolveLiveSkin(pathSessionInput(g.sim, 'fame_big_match', 'fame', 'live_performance', 'c')).id).toBe('championship_match');
    expect(resolveLiveSkin(pathSessionInput(g.sim, 'fame_tv_appearance', 'fame', 'live_performance', 'd')).id).toBe('live_broadcast');
    expect(resolveLiveSkin(pathSessionInput(g.sim, 'fame_present', 'fame', 'live_performance', 'd2')).id).toBe('live_broadcast');
    expect(resolveLiveSkin(pathSessionInput(g.sim, 'fame_livestream', 'fame', 'live_performance', 'd3')).id).toBe('live_broadcast');
    expect(resolveLiveSkin(gig).id).toBe('concert_tour');
    expect(resolveInterrogationSkin(pathSessionInput(g.sim, 'fame_interview', 'fame', 'interrogation_vetting', 'e')).id).toBe('press_sting');
    // Other archetypes keep their original skin and length.
    expect(pathSessionInput(g.sim, 'fame_world_tour', 'fame', 'route_optimiser', 'f').targetDurationSec).toBe(150);
  });

  it('a debate is the election-debate skin whose length follows the office, and it moves support', () => {
    const g = adult('debate');
    startCampaign(g.sim, { officeId: 'uk_councillor', district: 'Hackney', planks: ['housing'], funding: 'grassroots', groundGame: 60, media: 40 });
    const routine = bridgeSessionInput(g.sim, { kind: 'debate' }, 'd1');
    expect(resolveLiveSkin(routine).id).toBe('election_debate');
    expect(routine.context).toMatchObject({ constituency: 'Hackney', policyPlanks: ['housing'] });
    expect(routine.targetDurationSec).toBe(ROUTINE_SECONDS);
    g.state.politics!.campaign!.officeId = 'uk_mp';
    const begun = g.beginBridgeSession({ kind: 'debate' })!;
    expect(begun.input.targetDurationSec).toBe(MAJOR_SECONDS);
    const before = g.state.politics!.campaign!.support;
    g.recordBridgeSession(played(begun.input, 0.9, { metrics: { finale: 1 } }));
    expect(g.state.politics!.campaign!.support).toBeGreaterThan(before);
    expect(g.bridgeUnavailable({ kind: 'debate' })).toMatch(/season/);
  });

  it('backroom lobbying uses the backroom_lobby skin and shifts the bill', () => {
    const g = adult('lobby');
    g.state.politics = { bills: [], office: { officeId: 'uk_councillor', party: 'Labour', from: g.state.day } };
    const id = draftBill(g.sim, { title: 'Homes bill', area: 'housing', direction: 'tenants', lobby: [], discipline: 50 });
    const begun = g.beginBridgeSession({ kind: 'lobby', billId: id })!;
    expect(resolveInterrogationSkin(begun.input).id).toBe('backroom_lobby');
    expect(begun.input.context).toMatchObject({ billClauses: ['housing', 'tenants'] });
    const bill = g.state.politics!.bills[0]!;
    const approval = bill.approval;
    g.recordBridgeSession(played(begun.input, 0.9, { metrics: { cleared: 1 } }));
    expect(bill.approval).toBeGreaterThan(approval);
    expect(g.bridgeUnavailable({ kind: 'lobby', billId: id })).toMatch(/already/);
  });

  it('auto-resolves every bridge deterministically with a valid, capped result', () => {
    const run = () => {
      const g = adult('auto-all');
      const c = recordCrimeCase(g.sim, { crimeType: 'robbery', perpetratorIds: [npcId(g)] });
      startCampaign(g.sim, { officeId: 'uk_councillor', district: 'City', planks: [], funding: 'grassroots', groundGame: 50, media: 50 });
      const specs: BridgeSpec[] = [{ kind: 'case', caseId: c.caseId, mode: 'investigate' }, { kind: 'debate' }, { kind: 'buyout', listingId: 'parcel_route' }];
      return specs.map((spec) => {
        const r = autoBridgeResult(g.sim, spec);
        expect(MinigameResultSchema.parse(r).autoResolved).toBe(true);
        expect(r.score).toBeLessThanOrEqual(0.7);
        return r.score;
      });
    };
    expect(run()).toEqual(run());
  });

  it('a paparazzi card resolves the ordinary way when not played', () => {
    const g = adult('pap');
    g.state.player.paths.fame.active = true;
    g.state.queue = [{ id: 'p1', eventId: 'path_paparazzi', source: 'system', title: '', body: '', choices: [{ id: 'smile', label: '' }], significance: 2 } as never];
    expect(g.cardSession('smile')).toBeDefined();
    expect(g.autoBridgeSession(g.cardSession('smile')!)).toMatch(/\w/);
    expect(g.currentCard!.outcome).toBeDefined();
  });
});
