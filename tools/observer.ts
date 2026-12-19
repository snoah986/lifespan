/**
 * Headless observer (DESIGN.md §16): simulate many lives with an automatic choice policy and report balance numbers.
 *
 *   npm run observe -- --lives 200 --from 1945 --to 2010 --seed demo
 *   npm run observe -- --lives 1 --chronicle        # print one full Chronicle
 */
import type { City } from '../src/world/historyTypes';
import { loadContentDir } from '../src/content/loader';
import { dayFromYmd, ymdFromDay } from '../src/engine/calendar';
import { createLifeState } from '../src/engine/creation';
import { buildChronicle, chronicleToText } from '../src/engine/chronicle';
import { Game, hashActionPolicy, hashPolicy, hashSchoolPolicy, playToEnd, type ActionPolicy } from '../src/engine/game';
import { ageOf } from '../src/engine/sim';
import { money, multiply } from '../src/engine/money';
import { CAREERS } from '../src/data/careers';
import { causeLabel } from '../src/systems/health';
import { Economy } from '../src/world/economy';
import { buyMarketAsset, buyPosition, foundBusiness, ipo, linkCrimeFront, marketPortfolioResult, sellPosition } from '../src/world/business';
import { buyProperty, setPropertyManager } from '../src/world/property';
import { chooseYouthTrack, takeYouthMoment, youthStage } from '../src/systems/youth';
import { buyStatus, hostParty } from '../src/systems/lifestyle';
import { groomHeir, heirSummary, memoirEligible, releaseWork } from '../src/systems/memoir';
import { makeWill } from '../src/systems/estate';
import { relocate } from '../src/systems/travel';
import { recordCrimeCase, setCaseStatus } from '../src/engine/justiceLedger';
import { bankrollCampaign, contestElection, draftBill, startCampaign, whipBill } from '../src/paths/politics';
import { startScheme } from '../src/paths/fraud';
import { startSyndicate, syndicateMove } from '../src/paths/syndicate';
import { jobMarket } from '../src/systems/jobMarket';
import { createNpc } from '../src/engine/sim';
import { purchasePlan, rentHome, takeMortgage } from '../src/systems/housing';
import { sub } from '../src/engine/money';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const lives = Number(arg('lives', '100'));
const from = Number(arg('from', '1945'));
const to = Number(arg('to', '2010'));
const seed = arg('seed', 'observer');
const contentDir = arg('content', 'content');
/** Optional: run every life in one city (e.g. --city berlin) instead of alternating London and New York. */
const onlyCity = arg('city', '');
const showChronicle = process.argv.includes('--chronicle');

const content = loadContentDir(contentDir);
const economy = new Economy(content.economics);
const started = performance.now();

/** Rotating observer personas deliberately exercise one newer system per life without editing engine/path code. */
function personaActions(personaIndex: number, salt: string): ActionPolicy {
  const fallback = hashActionPolicy(`${salt}:${personaIndex}`);
  return (game) => {
    const s = game.state;
    const age = ageOf(s.player, s.day);
    if (age >= 12 && age <= 17 && s.player.schooling) {
      const stage = youthStage(game.sim);
      if (stage === 'pick') chooseYouthTrack(game.sim, (['academics', 'academy', 'street', 'trades'] as const)[personaIndex % 4]!);
      else if (stage === 'moment1' || stage === 'moment2') takeYouthMoment(game.sim, 'balance');
    }
    // Housing persona: sign a tenancy at 19–30, then buy when a lender would have them, so the home lifecycle runs
    // inside real lives and not only in its own tests.
    if (personaIndex % 4 === 3 && s.player.assets) {
      const house = s.player.assets.housing;
      if (age >= 19 && age <= 30 && house.tenure === 'renting' && !house.tenancy) rentHome(game.sim);
      if (age >= 26 && house.tenure === 'renting') {
        const plan = purchasePlan(game.sim, { termYears: 25 });
        if (plan.canBuy) takeMortgage(game.sim, { termYears: 25, rateType: 'variable', depositCash: sub(plan.price, plan.maxLoan) });
      }
    }
    // Football persona: a quarter of lives join a club between U6 and U11, pick a focus, and half of those also play
    // for school; matchday, trial and release cards are then answered by the choice policy like any other card.
    if (personaIndex % 4 === 1 && age >= 5 && age <= 10 && !s.player.football) {
      game.footballAction('join');
      game.footballAction('focus', (['finishing', 'pace', 'composure', 'engine'] as const)[(personaIndex >> 2) % 4]!);
    }
    if (personaIndex % 8 === 1 && age >= 7 && age <= 17 && s.player.football && !s.player.football.stopped && !s.player.football.doubleUp) game.footballAction('double_up');
    if (age < 18) return fallback(game);
    // Exercise the context-filtered event engine: offers are earned by the life, and consecutive lives de-prioritise
    // what the last one already saw (recentLifeEvents is threaded through Game.start).
    const offered = game.lifeEventOffers(3);
    if (offered.length > 0 && game.sim.rng.events.chance(0.12)) game.takeLifeEvent(offered[0]!.id);
    const flags = s.player.flags;
    if (!flags.includes('observer_job_market_persona')) {
      const market = jobMarket(game.sim);
      const vacancy = market.vacancies.find((item) => item.eligible);
      if (vacancy && !market.closedReason && market.waitDays === 0) {
        game.applyForJob(vacancy.career.id, vacancy.level);
        flags.push('observer_job_market_persona');
      }
    }
    if (personaIndex % 5 === 0) {
      let company = s.business?.companies.find((candidate) => candidate.playerManaged && candidate.status === 'operating');
      if (!company) {
        const weekly = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
        s.player.money = multiply(weekly, 220);
        company = foundBusiness(game.sim, 'Observer Neighbourhood Works', 'hospitality', multiply(weekly, 100));
        flags.push('observer_business_persona');
      } else if (!company.public) {
        try { ipo(game.sim, company.id, 20); } catch { /* A weak balance sheet remains a valid business outcome. */ }
      } else if (!flags.includes('observer_portfolio_persona')) {
        const weekly = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
        const position = buyPosition(game.sim, company.id, 'public_stock', multiply(weekly, 5));
        marketPortfolioResult(game.sim, 'uk_broad_market', { score: 0.62, metrics: { returnPct: 4, positionCount: 1 } });
        sellPosition(game.sim, position.id);
        const fund = buyMarketAsset(game.sim, 'uk_broad_market', multiply(weekly, 3));
        sellPosition(game.sim, fund.id);
        flags.push('observer_portfolio_persona');
      }
      if (company && !s.player.paths.crime.active) {
        const join = game.pathActions().find((action) => action.id === 'crime_join' && action.available);
        if (join) return join.id;
      }
      if (company && s.player.paths.crime.active && !flags.includes('observer_front_persona')) {
        try { linkCrimeFront(game.sim, company.id); flags.push('observer_front_persona'); } catch { /* Not every location/cash state can sustain a front. */ }
      }
      if (!flags.includes('observer_syndicate_persona')) {
        const weekly = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
        s.player.money = multiply(weekly, 900);
        startSyndicate(game.sim, 'found');
        syndicateMove(game.sim, 'route');
        // Flagged only when it opened: under-21s and closed crime doors leave the life to markets and business.
        if (s.syndicate) flags.push('observer_syndicate_persona');
      }
      if (flags.includes('observer_portfolio_persona')) {
        const fame = s.player.paths.fame;
        const desired = !fame.active ? 'fame_start' : !fame.lane ? 'fame_lane_music' : !(fame.works?.length) ? 'fame_single' : undefined;
        if (desired && game.pathActions().some((action) => action.id === desired && action.available)) return desired;
      }
      if (!flags.includes('observer_property_persona') && age >= 25) {
        const text = buyProperty(game.sim, 'flat');
        if (!text.startsWith('Not enough')) {
          setPropertyManager(game.sim, true);
          flags.push('observer_property_persona');
        }
      }
      if (!flags.includes('observer_party_persona') && age >= 30) {
        buyStatus(game.sim, 'watch');
        const text = hostParty(game.sim, { guestTier: 'power', security: 'nda', vibe: 'networking', wildness: 2 });
        if (!text.includes('more weight')) flags.push('observer_party_persona');
      }
      if (!flags.includes('observer_relocate_persona') && age >= 35) {
        if (!relocate(game.sim, 'marbella').includes('needs')) flags.push('observer_relocate_persona');
      }
      if (!flags.includes('observer_memoir_persona') && age >= 60 && memoirEligible(game.sim) === undefined) {
        releaseWork(game.sim, 'memoir');
        flags.push('observer_memoir_persona');
      }
      if (!flags.includes('observer_heir_persona') && age >= 55) {
        const heir = heirSummary(game.sim);
        if (heir.child && heir.ready) {
          groomHeir(game.sim, heir.child.id);
          makeWill(game.sim, [heir.child.id]);
          flags.push('observer_heir_persona');
        }
      }
      return fallback(game);
    }
    if (personaIndex % 5 === 1) {
      const fame = s.player.paths.fame;
      const actions = game.pathActions().filter((action) => action.available);
      if (age >= 45 && fame.active && fame.peakRank >= 2 && actions.some((action) => action.id === 'fame_quit')) return 'fame_quit';
      const desired = !fame.active ? 'fame_start' : !fame.lane ? 'fame_lane_music' : undefined;
      if (desired && actions.some((action) => action.id === desired)) return desired;
      const fameMoves = fame.rank >= 2 ? ['fame_domestic_tour', 'fame_album', 'fame_single'] : fame.rank >= 1 ? ['fame_album', 'fame_domestic_tour', 'fame_single'] : ['fame_single'];
      const nextMove = fameMoves.find((id) => actions.some((action) => action.id === id));
      if (nextMove) return nextMove;
      return fallback(game);
    }
    if (personaIndex % 5 === 2) {
      const politics = s.politics ??= { bills: [] };
      const officeId = s.country === 'UK' ? 'uk_councillor' : 'us_council';
      if (!politics.office && !politics.campaign && !politics.regime) {
        try {
          startCampaign(game.sim, { officeId, district: s.player.neighbourhood, planks: ['housing', 'business'], funding: 'grassroots', groundGame: 88, media: 65 });
          flags.push('observer_campaign_persona');
        } catch {
          // The life was not eligible for a seat yet; the ordinary policy carries on.
        }
      }
      if (politics.campaign) {
        const weekly = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
        s.player.money = multiply(weekly, 100);
        try { bankrollCampaign(game.sim, 20); flags.push('observer_political_donor'); } catch { /* Keep the election attempt if cash is short. */ }
        contestElection(game.sim);
      }
      if (politics.office && !politics.bills.some((bill) => bill.status === 'passed')) {
        const id = draftBill(game.sim, { title: 'Observer local enterprise and housing bill', area: 'housing', direction: 'tenants', lobby: ['unions'], discipline: 100 });
        whipBill(game.sim, id);
      }
      return fallback(game);
    }
    if (personaIndex % 5 === 3 && !flags.includes('observer_justice_persona')) {
      const npcPerpetrator = Object.values(s.npcs).find((person) => person.deathDay === undefined)?.id;
      const record = recordCrimeCase(game.sim, { crimeType: 'observer fraud case', perpetratorIds: npcPerpetrator ? [npcPerpetrator] : [], stolenAmount: 2500n, forensicClues: ['ledger entry'], witnessIds: ['observer-witness'] });
      setCaseStatus(game.sim, record.caseId, 'investigating');
      setCaseStatus(game.sim, record.caseId, 'charged');
      setCaseStatus(game.sim, record.caseId, 'acquitted');
      flags.push('observer_justice_persona');
      return fallback(game);
    }
    // Schemes open at 21, so the same persona comes back for one once it is old enough.
    if (personaIndex % 5 === 3 && age >= 21 && !flags.includes('observer_fraud_attempt')) {
      flags.push('observer_fraud_attempt');
      s.player.money = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), 100);
      startScheme(game.sim, 'tax_grant', 1, 0.7);
      if (s.schemes?.length) flags.push('observer_fraud_persona');
      return fallback(game);
    }
    if (personaIndex % 5 === 4) {
      const intel = s.player.paths.intelligence;
      // This is a deliberately qualified long-career persona, so the observer samples intelligence and family events
      // instead of waiting for the ordinary random school/path mix to produce a rare graduate.
      if (age >= 21 && age <= 40 && s.player.education.level < 3 && !flags.includes('observer_intelligence_education')) {
        s.player.education = { ...s.player.education, level: 3, stage: 'finished' };
        flags.push('observer_intelligence_education');
      }
      const actions = game.pathActions().filter((action) => action.available);
      if (!intel.active && actions.some((action) => action.id === 'intel_apply')) return 'intel_apply';
      if (intel.active && !Object.values(s.npcs).some((person) => person.deathDay === undefined && ['partner', 'spouse'].includes(person.bond))) {
        createNpc(game.sim, game.sim.rng.npc, { birthDay: s.day - Math.round(30 * 365.25), sex: s.player.sex === 'female' ? 'male' : 'female', bond: 'partner', context: 'other' });
      }
    }
    return fallback(game);
  };
}

const ages: number[] = [];
const causes = new Map<string, number>();
const eventCounts = new Map<string, number>();
let karma = 0;
let nemeses = 0;
let missing = 0;
let employed = 0;
let graduates = 0;
let married = 0;
let willsSigned = 0;
let descendantRecords = 0;
const PATHS = ['crime', 'fame', 'military', 'intelligence'] as const;
const pathStats = Object.fromEntries(PATHS.map((id) => [id, { joined: 0, peakSum: 0, top: 0 }])) as Record<(typeof PATHS)[number], { joined: number; peakSum: number; top: number }>;
let convicted = 0;
let imprisoned = 0;
let scandals = 0;
let deployed = 0;
let wounded = 0;
let burned = 0;
let anchors = 0;
let shiftSessions = 0;
let counterfactuals = 0;
let schooled = 0;
let crewed = 0;
const laneCounts = new Map<string, number>();
let fameWorks = 0;
let fameHits = 0;
let fameAwards = 0;
let fronted = 0;
let bribed = 0;
let informers = 0;
const opsDone = new Map<string, number>();
const pipelineJobs = new Map<string, number>();
const pipelineTitles = CAREERS.filter((c) => c.opens).flatMap((c) => c.titles.map((t) => [t.toLowerCase(), c.id] as const));
let qualifications = 0;
let sportsStars = 0;
let expelled = 0;
let honoursFirst = 0;
let reactiveEvents = 0;
let pathSessions = 0;
let observerBusinesses = 0;
let observerPublicListings = 0;
let observerPortfolios = 0;
let observerCrimeFronts = 0;
let observerFameReleases = 0;
let observerCampaigns = 0;
let observerPassedBills = 0;
let observerJusticeCases = 0;
let observerJobApplicants = 0;
let observerSyndicates = 0;
let observerFraudSchemes = 0;
let observerDonorCampaigns = 0;
const wealth: number[] = [];
const cityCounts = new Map<string, number>();
const eraCoverage = new Map<string, number>();
/** Laws that actually took effect in a run, and offices a life actually held: both are era-gated content. */
const lawsSeen = new Map<string, number>();
const officesSeen = new Map<string, number>();
/** What happened to the home each life ended in: the housing lifecycle is a system, so it is reported like one. */
const homes = { owned: 0, mortgaged: 0, renting: 0, tenanted: 0, repossessed: 0, evicted: 0, moves: 0 };
/** Event ids from the lives already run: each new life de-prioritises them, so consecutive lives read differently. */
const recentLifeEvents: string[] = [];
const lifeEventIds = new Set<string>();
let lifeEventTotal = 0;
let propertyOwners = 0;
let propertiesOwned = 0;
let paranoiaSum = 0;
let hostedParties = 0;
let memoirs = 0;
let relocations = 0;
let heirPackets = 0;
const youthTracks = new Set<string>();
const footy = { joined: 0, apps: 0, trials: 0, missed: 0, releases: 0, nonLeague: 0, academy: 0, pro: 0 };

for (let i = 0; i < lives; i++) {
  const city = (onlyCity || (i % 2 === 0 ? 'london' : 'new_york')) as City;
  const year = from + ((i - (city === 'new_york' ? 1 : 0) + (to - from + 1)) % (to - from + 1));
  const state = createLifeState(`${seed}:${i}`, { year, city }, content, economy);
  cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
  const game = playToEnd(Game.start(state, content, { economy, recentLifeEvents }), hashPolicy(seed), 20000, personaActions(i, seed), hashSchoolPolicy(seed));
  const s = game.state;
  recentLifeEvents.push(...(s.lifeEvents?.recent ?? []).slice(-8));
  if (recentLifeEvents.length > 48) recentLifeEvents.splice(0, recentLifeEvents.length - 48);
  for (const id of Object.keys(s.lifeEvents?.fired ?? {})) lifeEventIds.add(id);
  lifeEventTotal += Object.keys(s.lifeEvents?.fired ?? {}).length;
  const owned = s.property?.owned.length ?? 0;
  if (owned > 0) propertyOwners++;
  propertiesOwned += owned;
  paranoiaSum += s.vice?.paranoia ?? 0;
  hostedParties += (s.lifestyle?.parties ?? []).filter((party) => party.kind === 'hosted').length;
  memoirs += s.memoir?.works.length ?? 0;
  relocations += s.travel?.moves ?? 0;
  heirPackets += s.legacy.filter((member) => member.willSplit !== undefined || member.stash !== undefined).length;
  if (s.player.schooling?.youthTrack) youthTracks.add(s.player.schooling.youthTrack);
  const fb = s.player.football;
  if (fb) {
    footy.joined++;
    footy.apps += fb.apps;
    footy.trials += fb.trials;
    footy.missed += fb.trialsMissed;
    footy.releases += fb.releases;
    const signed = s.log.filter((entry) => entry.eventId === 'football_signed').map((entry) => entry.title);
    if (signed.some((t) => /Non-league|Semi-pro/.test(t))) footy.nonLeague++;
    if (signed.some((t) => /Academy|forms|centre|squad|Development|club/i.test(t))) footy.academy++;
    if (signed.some((t) => /Professional/.test(t))) footy.pro++;
  }
  const lifeEndYear = ymdFromDay(s.player.deathDay ?? s.day).year;
  for (const [era, start, end] of [['postwar 1945–1959', 1945, 1959], ['1960s–1980s', 1960, 1989], ['1990s', 1990, 1999], ['2000s–2010s', 2000, 2019], ['2020s+', 2020, 2200]] as const) {
    if (year <= end && lifeEndYear >= start) eraCoverage.set(era, (eraCoverage.get(era) ?? 0) + 1);
  }
  if (s.business?.companies.some((c) => c.playerManaged)) observerBusinesses++;
  if (s.business?.companies.some((c) => c.playerManaged && c.public)) observerPublicListings++;
  if (s.player.flags.includes('observer_portfolio_persona')) observerPortfolios++;
  if (s.player.flags.includes('observer_front_persona')) observerCrimeFronts++;
  if (s.player.paths.fame.works?.length) observerFameReleases++;
  if (s.player.flags.includes('observer_campaign_persona')) observerCampaigns++;
  if (s.politics?.bills.some((bill) => bill.status === 'passed')) observerPassedBills++;
  if (s.justiceLedger?.some((record) => record.perpetratorIds.length > 0)) observerJusticeCases++;
  if ((s.eventHistory.job_application?.length ?? 0) > 0) observerJobApplicants++;
  if (s.player.flags.includes('observer_syndicate_persona')) observerSyndicates++;
  if (s.player.flags.includes('observer_fraud_persona')) observerFraudSchemes++;
  if (s.player.flags.includes('observer_political_donor')) observerDonorCampaigns++;
  ages.push(ageOf(s.player, s.player.deathDay ?? s.day));
  const cause = s.player.deathCause ? causeLabel(s.player.deathCause) : 'alive';
  causes.set(cause, (causes.get(cause) ?? 0) + 1);
  for (const [id, days] of Object.entries(s.eventHistory)) eventCounts.set(id, (eventCounts.get(id) ?? 0) + days.length);
  const house = s.player.assets?.housing;
  if (house) {
    if (house.tenure === 'owned') homes.owned++;
    else if (house.tenure === 'mortgaged') homes.mortgaged++;
    else homes.renting++;
    if (house.tenancy) homes.tenanted++;
    homes.repossessed += house.history?.repossessions ?? 0;
    homes.evicted += house.history?.evictions ?? 0;
    homes.moves += house.history?.moves ?? 0;
  }
  for (const law of s.activeLaws) lawsSeen.set(law, (lawsSeen.get(law) ?? 0) + 1);
  for (const term of s.politics?.terms ?? []) officesSeen.set(term.officeId, (officesSeen.get(term.officeId) ?? 0) + 1);
  const topOffice = s.politics?.office?.officeId ?? s.player.office?.office;
  if (topOffice) officesSeen.set(topOffice, (officesSeen.get(topOffice) ?? 0) + 1);
  karma += s.stats.karmaEvents;
  nemeses += s.stats.nemesesCreated;
  missing += s.stats.missingText;
  if (s.log.some((l) => l.title === 'New job')) employed++;
  if (s.player.education.level === 3) graduates++;
  if (s.log.some((l) => l.title === 'Married')) married++;
  if (s.player.will) willsSigned++;
  descendantRecords += s.legacy.filter((member) => member.generation > 0).length;
  for (const id of PATHS) {
    const path = s.player.paths[id];
    if (path.joinedDay === undefined) continue;
    pathStats[id].joined++;
    pathStats[id].peakSum += path.peakRank;
    if (path.peakRank >= 4) pathStats[id].top++;
  }
  const { crime, fame, military, intelligence } = s.player.paths;
  if ((crime.convictions ?? 0) > 0) convicted++;
  if (s.log.some((l) => l.eventId === 'path_prison')) imprisoned++;
  scandals += fame.scandals ?? 0;
  if ((military.deployments ?? 0) > 0) deployed++;
  if ((military.injuries ?? 0) > 0) wounded++;
  if (intelligence.burned) burned++;
  for (const r of s.sessions ?? []) r.kind === 'shift' ? shiftSessions++ : pathSessions++;
  const held = new Set<string>();
  for (const entry of s.log) if (entry.title === 'New job') for (const [title, id] of pipelineTitles) if (entry.text.includes(` ${title}.`)) held.add(id);
  for (const id of held) pipelineJobs.set(id, (pipelineJobs.get(id) ?? 0) + 1);
  const fp = s.player.paths.fame;
  if (fp.lane) laneCounts.set(fp.lane, (laneCounts.get(fp.lane) ?? 0) + 1);
  fameWorks += fp.works?.length ?? 0;
  fameHits += (fp.works ?? []).filter((w) => w.quality >= 75).length;
  fameAwards += fp.awards ?? 0;
  const deep = s.player.paths.crime;
  if ((deep.crew?.length ?? 0) > 0) crewed++;
  if ((deep.fronts?.length ?? 0) > 0) fronted++;
  if ((deep.contacts?.length ?? 0) > 0) bribed++;
  if (s.player.flags.includes('informer')) informers++;
  for (const [op, n] of Object.entries(deep.expertise ?? {})) opsDone.set(op, (opsDone.get(op) ?? 0) + n);
  if (s.player.schooling) {
    schooled++;
    qualifications += s.player.schooling.qualifications.length;
    if (Object.values(s.player.schooling.sports).some((r) => r.level >= 4)) sportsStars++;
    if (s.player.schooling.record.expulsions > 0) expelled++;
    if (/First|summa/.test(s.player.schooling.honours ?? '')) honoursFirst++;
  }
  counterfactuals += (s.headlines ?? []).filter((h) => h.kind === 'counterfactual').length;
  reactiveEvents += Object.keys(s.eventHistory).filter((id) => id.startsWith('world_')).length;
  anchors += s.brokenAnchors.filter((a) => /^(crime_|public_|military_|intel_)/.test(a)).length;
  // Net worth at death in 2023 pounds, so lives from different eras compare.
  const end = s.player.deathDay ?? s.day;
  const wealthInGbp = economy.convert(s.player.money, 'GBP', end);
  wealth.push(Number(economy.inflate(wealthInGbp, end, dayFromYmd(2023, 7, 1), 'UK').units) / 4800);
  if (showChronicle && i === 0) console.log(chronicleToText(buildChronicle(s)), '\n');
}

const ms = performance.now() - started;
ages.sort((a, b) => a - b);
const mean = ages.reduce((a, b) => a + b, 0) / ages.length;
const pct = (n: number) => `${((n / lives) * 100).toFixed(1)}%`;

console.log(`LIFESPAN observer — ${lives} lives, born ${from}–${to}, seed "${seed}"`);
console.log(`Cities:           ${[...cityCounts].map(([c, n]) => `${n} ${c}`).join(' / ')}`);
console.log(`Life-era coverage:${[...eraCoverage].map(([era, n]) => `${era} ${n}/${lives}`).join(' · ')}`);
console.log(`Speed:            ${(ms / lives).toFixed(1)} ms per life (${(ms / 1000).toFixed(1)} s total)`);
console.log(`Lifespan:         mean ${mean.toFixed(1)}, median ${ages[Math.floor(ages.length / 2)]}, min ${ages[0]}, max ${ages.at(-1)}`);
console.log(`Ever employed:    ${pct(employed)}   graduates: ${pct(graduates)}   ever married: ${pct(married)}`);
wealth.sort((a, b) => a - b);
const q = (f: number) => `£${Math.round(wealth[Math.floor(f * (wealth.length - 1))]!).toLocaleString('en-GB')}`;
console.log(`Net worth at death (2023 £): median ${q(0.5)}, 10th pct ${q(0.1)}, 90th pct ${q(0.9)}`);
console.log(`Karma events:     ${(karma / lives).toFixed(2)} per life   nemeses: ${(nemeses / lives).toFixed(2)} per life`);
console.log(`Legacy records:   ${(descendantRecords / lives).toFixed(2)} descendants per life   wills: ${pct(willsSigned)}`);
console.log(`Life events:      ${(lifeEventTotal / lives).toFixed(2)} per life, ${lifeEventIds.size} distinct across the run`);
console.log(`Property:         ${propertyOwners}/${lives} own property · ${propertiesOwned} houses in total`);
console.log(`Homes:            ${homes.owned} owned outright · ${homes.mortgaged} mortgaged at death · ${homes.renting} renting (${homes.tenanted} with a tenancy) · ${homes.repossessed} repossessions · ${homes.evicted} evictions · ${homes.moves} moves`);
console.log(`Depth:            paranoia ${(paranoiaSum / lives).toFixed(1)} at death · ${hostedParties} hosted parties · ${memoirs} memoirs · ${relocations} moves · youth tracks ${youthTracks.size}/4 · heir packets ${heirPackets}`);
console.log(`Upper-tier paths: ${PATHS.map((id) => `${id} ${pct(pathStats[id].joined)} (mean peak ${pathStats[id].joined ? (pathStats[id].peakSum / pathStats[id].joined).toFixed(1) : '–'}, top ${pathStats[id].top})`).join(' · ')}`);
console.log(`Path outcomes:    convicted ${pct(convicted)} · released from prison ${pct(imprisoned)} · scandals ${(scandals / lives).toFixed(2)}/life · deployed ${pct(deployed)} · wounded ${pct(wounded)} · burned ${burned} · divergence anchors ${(anchors / lives).toFixed(2)}/life`);
console.log(`Football:         ${footy.joined}/${lives} joined a club · ${(footy.apps / Math.max(1, footy.joined)).toFixed(0)} games each · trials ${(footy.trials / Math.max(1, footy.joined)).toFixed(1)} (missed ${footy.missed}) · non-league ${footy.nonLeague} · academy ${footy.academy} · pro ${footy.pro} · released ${footy.releases}`);
console.log(`School life:      ${pct(schooled)} have a school record · ${(qualifications / Math.max(1, schooled)).toFixed(2)} qualifications each · academy/varsity sport ${pct(sportsStars)} · expelled ${pct(expelled)} · firsts/summa ${pct(honoursFirst)}`);
console.log(`Pipeline jobs:    ${[...pipelineJobs].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${pct(n)}`).join(' · ') || 'none'}`);
console.log(`Crime depth:      crew ${pct(crewed)} · fronts ${pct(fronted)} · officials paid ${pct(bribed)} · informers ${pct(informers)} · ops ${[...opsDone].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => `${id} ${(n / lives).toFixed(2)}`).join(' ')}`);
console.log(`Fame depth:       lanes ${[...laneCounts].map(([id, n]) => `${id} ${pct(n)}`).join(' · ') || 'none'} · ${(fameWorks / lives).toFixed(2)} works (${(fameHits / lives).toFixed(2)} hits) · ${(fameAwards / lives).toFixed(2)} awards per life`);
console.log(`World state:      ${(counterfactuals / lives).toFixed(2)} counterfactual headlines · ${(reactiveEvents / lives).toFixed(2)} anchor-reactive events per life`);
console.log(`Observer personas:${observerBusinesses}/${lives} businesses · ${observerPublicListings}/${lives} public listings · ${observerPortfolios}/${lives} portfolios · ${observerCrimeFronts}/${lives} crime fronts · ${observerFameReleases}/${lives} Fame releases · ${observerCampaigns}/${lives} campaigns · ${observerPassedBills}/${lives} bills passed · ${observerJusticeCases}/${lives} justice cases · ${observerJobApplicants}/${lives} job applicants`);
console.log(`Power systems:    ${observerSyndicates}/${lives} syndicates · ${observerFraudSchemes}/${lives} partnered fraud schemes · ${observerDonorCampaigns}/${lives} donor-backed campaigns`);
console.log(`Sessions:         ${(pathSessions / lives).toFixed(2)} path sessions per life, auto-resolved (played shifts: ${shiftSessions})`);
console.log(`Missing text:     ${(missing / lives).toFixed(2)} unresolved placeholders per life${missing ? '  ← add the missing grammar rules / data paths' : ''}`);
console.log('Causes of death:');
for (const [cause, n] of [...causes].sort((a, b) => b[1] - a[1])) console.log(`  ${cause.padEnd(30)} ${pct(n)}`);
const unused = [...content.events.keys()].filter((id) => !eventCounts.has(id));
console.log(`Content coverage: ${content.events.size - unused.length}/${content.events.size} events fired at least once`);
console.log(`Intelligence home questions: ${eventCounts.get('intel_home_questions') ?? 0} cards`);
if (unused.length) console.log(`  never fired: ${unused.join(', ')}`);
// The era-closed cards are the ones most likely to be authored and never seen: report them as a group.
const eraClosed = [...content.events.values()].filter((e) => e.years && ((e.years.to ?? 9999) - (e.years.from ?? 0)) < 25);
const eraSilent = eraClosed.filter((e) => !eventCounts.has(e.id)).map((e) => e.id);
console.log(`Era-closed events: ${eraClosed.length - eraSilent.length}/${eraClosed.length} fired at least once${eraSilent.length ? ` · never: ${eraSilent.join(', ')}` : ''}`);
console.log(`Laws enacted:     ${lawsSeen.size} distinct · ${[...lawsSeen].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n}`).join(' · ') || 'none'}`);
console.log(`Offices held:     ${officesSeen.size} distinct · ${[...officesSeen].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n}`).join(' · ') || 'none'}`);
