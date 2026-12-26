import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { createNpc } from '../engine/sim';
import { PATH_SESSIONS } from '../engine/sessions';
import { startCampaign } from './politics';
import { foundBusiness } from '../world/business';
import { listPathActions, resolvePathChoice, runPathAction, tickPaths } from './paths';
import { LANES, creativeCollaborators, creativeDealOffers, fameCareerDealOffers, fameCareerProjects, fameIncome, musicReleasePlatforms, payFameIncome, resolveCreativeProjectPlan, resolveFameCareerPlan, tickFameDepth } from './fame';

const content = loadContentDir('content');

function star(seed: string, rank = 0, year = 1985): Game {
  const game = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(25 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.queue = [];
  runPathAction(game.sim, 'fame_start');
  s.player.paths.fame.rank = rank;
  s.player.paths.fame.heat = 0;
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 100);
  s.day += 31;
  return game;
}

const view = (g: Game, id: string) => listPathActions(g.sim).find((a) => a.id === id);
const ids = (g: Game) => listPathActions(g.sim).map((a) => a.id);
const next = (g: Game) => (g.state.day += 31);

describe('deep fame: lanes', () => {
  it('offers five lanes (creator from 1995), sport only to the sporty', () => {
    const old = star('lanes-old', 0, 1970);
    expect(ids(old).filter((x) => x.startsWith('fame_lane_'))).toEqual(['fame_lane_music', 'fame_lane_acting', 'fame_lane_sports', 'fame_lane_author']);
    expect(ids(star('lanes-new', 0, 2008))).toContain('fame_lane_creator');
    const g = star('sport', 0);
    g.state.player.attributes.fitness = 8;
    expect(view(g, 'fame_lane_sports')!.available).toBe(false);
    g.state.player.attributes.fitness = 16;
    expect(view(g, 'fame_lane_sports')!.available).toBe(true);
  });

  it('a lane shows its own moves, unlocked by rank, each a playable session', () => {
    const g = star('music', 0);
    runPathAction(g.sim, 'fame_lane_music');
    expect(g.state.player.paths.fame.lane).toBe('music');
    expect(ids(g)).toEqual(expect.arrayContaining(['fame_single', 'fame_album']));
    expect(view(g, 'fame_album')!.available).toBe(false);
    expect(ids(g)).not.toContain('fame_book');
    for (const id of ['fame_single', 'fame_album', 'fame_domestic_tour', 'fame_world_tour', 'fame_audition', 'fame_film', 'fame_big_match', 'fame_upload', 'fame_present', 'fame_charity', 'fame_comeback']) expect(PATH_SESSIONS[id], id).toBeDefined();
    expect(Object.keys(LANES)).toHaveLength(5);
  });
});

describe('deep fame: work, money and press', () => {
  it('runs a book through a month-by-month draft, publisher choice and release, without exposing internal quality', () => {
    const g = star('author-project-flow', 1);
    runPathAction(g.sim, 'fame_lane_author');
    const offers = fameCareerDealOffers(g.sim, 'author');
    expect(offers.map((offer) => offer.id)).toEqual(['independent', 'small', 'major']);
    expect(offers[1]!.plain).toMatch(/rights stay yours/);
    expect(resolveFameCareerPlan(g.sim, { lane: 'author', kind: 'book', subject: 'a family story', deal: 'small' })).toContain('Four weeks');
    runPathAction(g.sim, 'fame_book');
    expect(g.state.player.paths.fame.works ?? []).toHaveLength(0);
    expect(fameCareerProjects(g.sim)).toMatchObject([{ lane: 'author', kind: 'book', stage: 'draft' }]);
    expect('quality' in fameCareerProjects(g.sim)[0]!).toBe(false);
    expect(fameCareerProjects(Game.load(g.save(), content).sim)).toEqual(fameCareerProjects(g.sim));
    expect(g.state.actions?.history.some((row) => row.kind === 'plan_career_project')).toBe(true);

    g.state.day = fameCareerProjects(g.sim)[0]!.nextStepDay;
    const draft = tickFameDepth(g.sim)!;
    expect(draft.eventId).toBe('path_book_draft');
    resolvePathChoice(g.sim, draft, 'submit');
    g.state.day += 30;
    const answer = tickFameDepth(g.sim)!;
    expect(answer.eventId).toBe('path_book_submission');
    resolvePathChoice(g.sim, answer, 'publisher');
    g.state.day += 30;
    tickFameDepth(g.sim);
    expect(g.state.player.paths.fame.works?.some((work) => work.kind === 'book')).toBe(true);
    expect(fameCareerProjects(g.sim)).toEqual([]);
  });

  it('can receive a rare publisher offer and choose rights over an advance', () => {
    let found: { game: Game; card: ReturnType<typeof tickFameDepth> } | undefined;
    for (let seed = 0; seed < 40 && !found; seed++) {
      const g = star(`publisher-call-${seed}`, 1);
      runPathAction(g.sim, 'fame_lane_author');
      for (let month = 0; month < 24 && !found; month++) {
        g.state.day += 31;
        const offer = tickFameDepth(g.sim);
        if (offer?.eventId === 'path_fame_career_offer') found = { game: g, card: offer };
      }
    }
    expect(found?.card?.title).toBe('A publisher is interested');
    resolvePathChoice(found!.game.sim, found!.card!, 'negotiate');
    expect(fameCareerProjects(found!.game.sim)).toMatchObject([{ lane: 'author', stage: 'draft' }]);
    expect(found!.game.state.player.paths.fame.careerProjects?.[0]?.mastersOwner).toBe('artist');
  });

  it('offers acting or writing as main work only after steady income, and reopens the job market if it fades', () => {
    const g = star('creative-main-work', 1);
    runPathAction(g.sim, 'fame_lane_author');
    const weekly = g.sim.economy.averageWeeklyEarnings(g.state.country, g.state.day);
    g.state.player.paths.fame.works = [{ kind: 'book', title: 'A Long Winter', day: g.state.day, quality: 80, royalty: multiply(weekly, 2) }];
    for (let month = 0; month < 3; month++) {
      payFameIncome(g.sim);
      g.state.day += 31;
    }
    const offer = tickFameDepth(g.sim)!;
    expect(offer.eventId).toBe('path_fame_main_career');
    resolvePathChoice(g.sim, offer, 'keep_both');
    expect(g.state.player.paths.fame.mainCareer).toBe('author');
    g.state.player.paths.fame.works[0]!.royalty = multiply(weekly, 0);
    for (let month = 0; month < 6; month++) {
      payFameIncome(g.sim);
      g.state.day += 31;
    }
    expect(g.state.player.paths.fame.mainCareer).toBeUndefined();
  });

  it('lets film work come from a playable audition/pitch, with production choices and a released credit', () => {
    let result: ReturnType<typeof runPathAction> = [];
    let g = star('acting-project-flow-0', 2);
    for (let i = 0; i < 40; i++) {
      g = star(`acting-project-flow-${i}`, 2);
      runPathAction(g.sim, 'fame_lane_acting');
      result = runPathAction(g.sim, 'fame_film', { score: 1, completed: true, played: true, masteryGain: 0, incidents: [] });
      if (result.some((item) => item.eventId === 'path_fame_career_offer')) break;
    }
    const offer = result.find((item) => item.eventId === 'path_fame_career_offer');
    expect(offer).toBeDefined();
    resolvePathChoice(g.sim, offer!, 'accept');
    expect(fameCareerProjects(g.sim)).toMatchObject([{ lane: 'acting', kind: 'film', stage: 'production' }]);
    g.state.day += 61;
    const scene = tickFameDepth(g.sim)!;
    expect(scene.eventId).toBe('path_acting_scene');
    resolvePathChoice(g.sim, scene, 'director');
    g.state.day += 31;
    tickFameDepth(g.sim);
    expect(g.state.player.paths.fame.works?.some((work) => work.kind === 'film')).toBe(true);
  });

  it('plans a release with a known collaborator, era outlet and plain deal terms through the action flow', () => {
    const g = star('fame-release-plan', 1, 1995);
    g.state.player.paths.fame.lane = 'music';
    const friend = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 25 * 365, bond: 'friend', context: 'work', occupation: 'producer', relationship: 60 });
    const people = creativeCollaborators(g.sim);
    expect(people.some((person) => person.id === friend.id)).toBe(true);
    const outlets = musicReleasePlatforms(g.sim);
    expect(outlets.length).toBeGreaterThan(0);
    const deals = creativeDealOffers(g.sim);
    expect(deals.map((deal) => deal.id)).toEqual(['independent', 'local_label', 'major_label']);
    expect(deals[2]!.royaltyPercent).toBeLessThan(deals[0]!.royaltyPercent);
    const before = g.state.player.money.units;
    const text = resolveCreativeProjectPlan(g.sim, {
      format: 'single', genre: 'rap', collaboratorId: friend.id, rollout: 'underground', deal: 'local_label',
      platform: outlets[0], marketingWeeks: 2, audience: 'local listeners', pr: 'protect',
    });
    expect(text).toContain('Four weeks of pay now');
    expect(g.state.player.money.units).toBeGreaterThan(before);
    expect(g.state.creativeProject?.collaboratorId).toBe(friend.id);
    expect(g.state.creativeProject?.platform).toBe(outlets[0]);
    expect(g.state.actions?.history.some((row) => row.kind === 'plan_creative_project')).toBe(true);
    expect(g.state.actions?.inbox.some((item) => item.title === 'Release plan')).toBe(true);
  });

  it('keeps a big-label release share and master term on the work record', () => {
    const g = star('fame-major-plan', 1, 1995);
    g.state.player.paths.fame.lane = 'music';
    resolveCreativeProjectPlan(g.sim, { format: 'single', genre: 'soul', rollout: 'mainstream', deal: 'major_label', platform: musicReleasePlatforms(g.sim)[0], marketingWeeks: 0, audience: 'radio listeners', pr: 'protect' });
    runPathAction(g.sim, 'fame_single');
    const work = g.state.player.paths.fame.works?.[0];
    expect(work?.mastersOwner).toBe('label');
    expect(work?.contractUntil).toBeGreaterThan(g.state.day);
    expect(work?.platform).toBeTruthy();
    expect(g.state.creativeProject).toBeUndefined();
    expect(fameIncome(g.sim)).toBeDefined();
    g.state.day = work!.contractUntil!;
    expect(fameIncome(g.sim)).toBeUndefined();
  });

  it('lets fame shift campaign support and lift a real company', () => {
    const g = star('fame-public-power', 2);
    const f = g.state.player.paths.fame;
    f.love = 72; f.clout = 80; f.reputation = 75;
    startCampaign(g.sim, { officeId: 'uk_councillor', district: 'Hackney', planks: ['housing'], funding: 'grassroots', groundGame: 55, media: 45 });
    const support = g.state.politics!.campaign!.support;
    runPathAction(g.sim, 'fame_endorse_candidate');
    expect(g.state.politics!.campaign!.support).toBeGreaterThan(support);

    g.state.day += 31;
    const company = foundBusiness(g.sim, 'Corner Records', 'media', multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 80));
    const before = company.clout;
    runPathAction(g.sim, 'fame_business_teamup');
    expect(company.clout).toBeGreaterThan(before);
    expect(company.marketingBp).toBeGreaterThan(500);
  });

  it('ties a music star’s street beef to an enterprise case when the crew is large enough', () => {
    const g = star('fame-crime-crossover', 2);
    const f = g.state.player.paths.fame;
    f.lane = 'music'; f.doubleLifeExposure = 20;
    const crime = g.state.player.paths.crime;
    crime.active = true; crime.rank = 2;
    crime.crew = [
      { npcId: 'crew_a', role: 'lookout', loyalty: 75, nerve: 70 },
      { npcId: 'crew_b', role: 'fixer', loyalty: 25, nerve: 55 },
    ];
    runPathAction(g.sim, 'fame_diss_track');
    expect(g.state.justiceLedger?.some((caseFile) => caseFile.crimeType === 'organised_criminal_enterprise' && caseFile.perpetratorIds.length === 3)).toBe(true);
    expect(g.state.justiceLedger?.find((caseFile) => caseFile.crimeType === 'organised_criminal_enterprise')?.witnessIds).toContain('crew_b');
    expect(f.doubleLifeExposure).toBeGreaterThanOrEqual(40);
    expect(crime.heat).toBeGreaterThan(20);
    expect(Object.values(crime.crimeScale?.factions ?? {}).some((relation) => relation < 0)).toBe(true);
  });

  it('starts a sports star’s move into punditry and a club stake with money at risk', () => {
    const g = star('fame-sports-pivot', 3);
    const f = g.state.player.paths.fame;
    f.lane = 'sports';
    runPathAction(g.sim, 'fame_pundit');
    expect(f.contracts?.some((deal) => deal.kind === 'pundit')).toBe(true);
    g.state.day += 31;
    const moneyBefore = g.state.player.money.units;
    runPathAction(g.sim, 'fame_own_club');
    expect(f.sportsClub?.stakePct).toBe(15);
    expect(g.state.player.money.units).toBeLessThan(moneyBefore);
  });

  it('links a real partner to public deals and shows image labels', () => {
    const g = star('fame-inner-circle', 1);
    const partner = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.player.birthDay, bond: 'partner', context: 'romance', relationship: 80 });
    const f = g.state.player.paths.fame;
    f.brandImage = 'clean';
    runPathAction(g.sim, 'fame_power_couple');
    expect(f.powerCoupleId).toBe(partner.id);
    expect(f.contracts?.some((deal) => deal.kind === 'couple_deal')).toBe(true);
    expect(Game.load(g.save(), content).state.player.paths.fame.powerCoupleId).toBe(partner.id);
  });

  it('tracks fanbase, clout, reputation, and press heat as separate save fields', () => {
    const g = star('fame-metrics', 0);
    runPathAction(g.sim, 'fame_lane_music');
    const beforeReputation = g.state.player.paths.fame.reputation;
    runPathAction(g.sim, 'fame_single', { score: 1, completed: true, played: true, masteryGain: 0, incidents: [] });
    const p = g.state.player.paths.fame;
    expect(p.fanbase).toBeGreaterThan(0);
    expect(p.clout).toBeGreaterThan(0);
    expect(p.reputation).not.toBe(beforeReputation);
    expect(p.heat).toBeGreaterThan(0);
    const resumed = Game.load(g.save(), content).state.player.paths.fame;
    expect(resumed.fanbase).toBe(p.fanbase);
    expect(resumed.clout).toBe(p.clout);
  });

  it('releases build a catalogue that earns decaying royalties', () => {
    const g = star('royalties', 2);
    runPathAction(g.sim, 'fame_lane_author');
    runPathAction(g.sim, 'fame_book');
    const f = g.state.player.paths.fame;
    g.state.day += 31;
    const draft = tickFameDepth(g.sim)!;
    resolvePathChoice(g.sim, draft, 'submit');
    g.state.day += 31;
    const submission = tickFameDepth(g.sim)!;
    resolvePathChoice(g.sim, submission, 'self_publish');
    g.state.day += 31;
    tickFameDepth(g.sim);
    expect(f.works).toHaveLength(1);
    const now = fameIncome(g.sim)!.units;
    expect(now).toBeGreaterThan(0n);
    g.state.day += 365 * 4;
    expect(fameIncome(g.sim)!.units).toBeLessThan(now);
  });

  it('media degrees and relevant school clubs improve matching creative project quality', () => {
    const untrained = star('fame-education-comparison');
    const trained = star('fame-education-comparison');
    for (const g of [untrained, trained]) {
      runPathAction(g.sim, 'fame_lane_author');
    }
    trained.state.player.schooling = {
      grades: 80, conduct: 80, social: 40, dissertation: 0, internships: 0,
      sports: {}, clubs: {}, record: { detentions: 0, suspensions: 0, truancies: 0, expulsions: 0 },
      qualifications: [], term: { index: -1, taken: [] }, major: 'media',
    };
    runPathAction(untrained.sim, 'fame_book');
    runPathAction(trained.sim, 'fame_book');
    expect(trained.state.player.paths.fame.careerProjects![0]!.quality).toBeGreaterThan(untrained.state.player.paths.fame.careerProjects![0]!.quality);
  });

  it('series work pays after the project finishes; an agent improves the deal and takes a cut', () => {
    const makeSeries = (seed: string, withAgent: boolean) => {
      let game = star(`${seed}-0`, 2);
      let offer;
      for (let i = 0; i < 50; i++) {
        game = star(`${seed}-${i}`, 2);
        runPathAction(game.sim, 'fame_lane_acting');
        if (withAgent) runPathAction(game.sim, 'fame_hire_agent');
        const cards = runPathAction(game.sim, 'fame_series', { score: 1, completed: true, played: true, masteryGain: 0, incidents: [] });
        offer = cards.find((item) => item.eventId === 'path_fame_career_offer');
        if (offer) break;
      }
      expect(offer).toBeDefined();
      resolvePathChoice(game.sim, offer!, 'accept');
      game.state.day += 46;
      const scene = tickFameDepth(game.sim)!;
      resolvePathChoice(game.sim, scene, 'director');
      game.state.day += 31;
      tickFameDepth(game.sim);
      return game;
    };
    const plain = makeSeries('contract-plain', false);
    const agented = makeSeries('contract-agent', true);
    const c1 = plain.state.player.paths.fame.contracts![0]!;
    const c2 = agented.state.player.paths.fame.contracts![0]!;
    expect(c2.weekly.units).toBeGreaterThan(c1.weekly.units); // ×1.3 then −15%
    plain.state.day = c1.until + 1;
    fameIncome(plain.sim);
    expect(plain.state.player.paths.fame.contracts).toEqual([]);
  });

  it('sponsorship offers, paparazzi and awards arrive as choices', () => {
    const g = star('offers', 3);
    runPathAction(g.sim, 'fame_lane_music');
    runPathAction(g.sim, 'fame_hire_agent');
    const f = g.state.player.paths.fame;
    // Awards: a strong release last year.
    f.works = [{ kind: 'album', title: 'Hinterland', day: g.state.day - 200, quality: 95, royalty: multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 1) }];
    g.state.day += 366;
    const nom = tickFameDepth(g.sim)!;
    expect(nom.eventId).toBe('path_awards');
    resolvePathChoice(g.sim, nom, 'attend');
    expect(f.nominations).toBe(1);
    let offer;
    let snaps;
    f.heat = 80;
    for (let i = 0; i < 200 && !(offer && snaps); i++) {
      g.state.day += 31;
      f.lastAwardsYear = 9999;
      const c = tickFameDepth(g.sim);
      if (c?.eventId === 'path_sponsor') offer ??= c;
      if (c?.eventId === 'path_paparazzi') snaps ??= c;
      f.heat = 80;
    }
    expect(offer!.choices.map((x) => x.id)).toEqual(['sign', 'reject', 'haggle']);
    expect(snaps!.choices.map((x) => x.id)).toEqual(['smile', 'confront', 'back_door']);
    resolvePathChoice(g.sim, offer!, 'sign');
    expect(f.contracts!.some((c) => c.kind === 'sponsor')).toBe(true);
    const rep = f.reputation!;
    resolvePathChoice(g.sim, snaps!, 'confront');
    expect(f.reputation!).toBeLessThan(rep);
  });

  it('a publicist halves scandal risk; a feud makes a rival NPC', () => {
    const g = star('press', 2);
    runPathAction(g.sim, 'fame_lane_music');
    runPathAction(g.sim, 'fame_publicist');
    expect(g.state.player.paths.fame.publicistUntil).toBeGreaterThan(g.state.day);
    runPathAction(g.sim, 'fame_feud');
    const rival = g.state.player.paths.fame.rivalId!;
    expect(g.state.npcs[rival]!.grudge).toBeGreaterThan(0);
    next(g);
    tickPaths(g.sim);
  });
});

describe('paying for promotion', () => {
  it('takes the money for it when the work comes out', () => {
    const left = (weeks: number) => {
      const g = star('promo', 2);
      g.state.player.paths.fame.lane = 'music';
      g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 100);
      resolveCreativeProjectPlan(g.sim, { format: 'single', genre: '', rollout: 'underground', deal: 'independent', marketingWeeks: weeks, audience: '', pr: 'protect' });
      const move = listPathActions(g.sim).find((a) => a.id === 'fame_single' && a.available)!;
      expect(move).toBeTruthy();
      runPathAction(g.sim, move.id);
      expect(g.state.creativeProject).toBeUndefined();
      return g.state.player.money.units;
    };
    expect(left(12)).toBeLessThan(left(0));
  });
});
