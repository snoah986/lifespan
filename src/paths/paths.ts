/**
 * The upper-tier path systems: player actions, the monthly tick (heat, arrests, scandals, deployments, field work,
 * promotions), yearly call-ups, the choice cards they raise and the money they move.
 *
 * Every roll comes from the `events` stream (gameplay) except flavour picks (`text`). Hidden traits steer some rolls
 * but are never named in any card text (AGENTS.md invariant 6).
 */
import { capital, ruling, statuteOf } from '../systems/statutes';
import { canBeCalledUp } from '../systems/lawmaking';
import { womensCorps } from './serviceRules';
import { roomFor } from '../systems/week';
import { scheduleMissionStory } from '../systems/workStories';
import { dayFromIso, ymdFromDay, yearOfDay, yearsBetween, type Day } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { add, formatMoney, money, multiply, type Money } from '../engine/money';
import { addMoney, clamp, newId, playerAge, write, type Sim } from '../engine/sim';
import type { AttributeId } from '../engine/attributes';
import type { Card } from '../engine/state';
import { fileConviction, joinBlocker, joinPath, leavePath, nudge, setRank } from './effects';
import { breakAnchor as breakWorldAnchor } from '../engine/anchors';
import { anchorDomain, crackdownActive } from '../engine/worldView';
import { openCases, recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { addFine } from '../systems/fines';
import { crimeOnFile, facingCase, offenceName } from '../systems/youthJustice';
import { pathEducationBoost } from '../engine/pipelines';
import { fameDeepActions, payFameIncome, resolveFameChoice, scandalShield, tickFameDepth } from './fame';
import { launderingRate } from './crimeScale';
import { arrestCard, arrestShield, crimeDeepActions, informOn, releaseOnLicence, resolveArrest, resolveParole, resolveScoreCall, startPrison, tickCrimeDepth, tickPrison, trialCard, trialModifiers } from './crime';
import { CLEARANCE_LABELS, MAX_RANK, PATH_LABELS, rankTitle, type PathId, type PathState } from './types';
import { byCountry, byRegion, cityName, type Region } from '../world/countries';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { logVerdict, threadsOf, tie } from '../systems/echoes/thread';
import { crimeOfIncident, evidenceFromClues, evidenceStrength, fileIncident, incidentKindForCrime } from '../systems/investigation';
import { acquittalOdds, besideYou, canCharge, closeIncidents, confiscationShare, evidenceAgainst, hearingDay, lawfulSentence, noteQuestioned, triedAsYouth, youthCourt, youthDisposal } from '../systems/localJustice';
import { climbBlocker, firstJobHint, firstJobLabel, firstJobScene } from './street';
import { resolveStreetCard, streetLifeActions, tickStreetLife } from './streetLife';
import { resolvePostcodeFeudChoice, searchSeizedStreetPhone, tickPostcodeFeuds } from './postcodeFeuds';
import { activeSanctionsAt, militaryServiceRuleAt, spySettingsAt, warAnchorAt } from '../world/worldPacks';
import { streetInjuryStopsWork } from '../systems/injuries';
import type { SceneResult } from '../contracts/city';

/** One player-initiated action per path per month. */
export const ACTION_COOLDOWN_DAYS = 28;

export interface PathActionView {
  id: string;
  path: PathId;
  label: string;
  hint: string;
  available: boolean;
  /** Why it can't be taken right now (shown on the disabled button). */
  reason?: string;
  /** UI section, if the path groups its actions. */
  group?: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Small helpers

export const awe = (sim: Sim): Money => sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
export const cash = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day });
export const paths = (sim: Sim) => sim.state.player.paths;

const COLD_WAR_ENDS = dayFromIso('1991-12-26');

/** Where a dated assignment sends you: somewhere to be, not the title of the file. */
function missionPlace(countries: readonly string[], day: Day): string {
  const places: Record<string, string> = { DEU: day < dayFromIso('1990-10-03') ? 'East Berlin' : 'Hamburg', AUT: 'Vienna', IRN: 'Tehran', AFG: 'Kabul' };
  return places[countries[0] ?? ''] ?? 'a city you are not to name';
}

/** Field work is only available to serving intelligence staff; callers can show this reason directly. */
export function spyMissionAccess(sim: Sim): { allowed: boolean; reason?: string } {
  const service = paths(sim).intelligence;
  if (!service.active) return { allowed: false, reason: 'Only serving intelligence staff can take a mission briefing.' };
  if (service.busy === 'assignment') return { allowed: false, reason: 'Finish the current field assignment before taking another.' };
  return { allowed: true };
}

/** Express an amount in the player's own currency (it differs from the local one after emigrating). */
export function own(sim: Sim, m: Money): Money {
  const currency = sim.state.player.money.currency;
  return m.currency === currency ? m : sim.economy.convert(m, currency, sim.state.day);
}

/** Pay the player (or charge them, with a negative amount). */
export function pay(sim: Sim, m: Money): void {
  addMoney(sim, own(sim, m));
}

/** Each rung of a ladder is harder to climb than the last. */
const LADDER = [1, 0.65, 0.42, 0.26, 0.15, 0.1];

/** Standing earned by an action, scaled down the higher the player already stands. */
export function progress(path: PathState, amount: number): number {
  return Math.max(1, Math.round(amount * LADDER[path.rank]!));
}

export function addToStash(sim: Sim, c: PathState, m: Money): void {
  const amount = own(sim, m);
  c.stash = c.stash ? add(own(sim, c.stash), amount) : amount;
}

/** Average of attributes mapped to roughly −1…1 (10 is ordinary). Hidden traits may steer rolls, never text. */
export function skill(sim: Sim, ids: AttributeId[]): number {
  const a = sim.state.player.attributes;
  const mean = ids.reduce((sum, id) => sum + (a[id] ?? 10), 0) / ids.length;
  return clamp((mean - 10) / 10, -1, 1);
}

export function letter(sim: Sim, sender: string, subject: string, body: string): void {
  addCorrespondence(sim, { kind: correspondenceKind(sim, 'letter'), sender, subject, body });
}

function breakAnchor(sim: Sim, anchor: string, text: string): void {
  breakWorldAnchor(sim, anchor, `path_${anchorDomain(anchor)}`, text);
}

export function inPrison(sim: Sim): boolean {
  return paths(sim).crime.busy === 'prison';
}

/** In uniform or on the books of the service (replaces a civilian job). */
export function inService(sim: Sim): boolean {
  const p = paths(sim);
  return (p.military.active || p.intelligence.active) && !inPrison(sim);
}

/** Paths that keep the player from looking for ordinary work. */
export function pathOccupied(sim: Sim): boolean {
  return inPrison(sim) || inService(sim);
}

const MILITARY_PAY: Record<'enlisted' | 'officer', number[]> = {
  enlisted: [0.65, 0.75, 0.85, 1.0, 1.15, 1.35],
  officer: [0.95, 1.15, 1.4, 1.75, 2.15, 2.6],
};
const INTELLIGENCE_PAY = [0.95, 1.2, 1.5, 1.9, 2.5, 3.1];
const FAME_INCOME = [0, 0.04, 0.2, 0.7, 1.6, 3.2];

/** Weekly service pay while in uniform or in the service, if any. */
export function serviceWage(sim: Sim): Money | undefined {
  const p = paths(sim);
  if (inPrison(sim)) return undefined;
  if (p.military.active) return multiply(awe(sim), MILITARY_PAY[p.military.track ?? 'enlisted'][p.military.rank] ?? 1);
  if (p.intelligence.active) return multiply(awe(sim), INTELLIGENCE_PAY[p.intelligence.rank] ?? 1);
  return undefined;
}

/** Royalties, appearance fees and service pensions, paid on top of everything else. */
export function pathExtraIncome(sim: Sim): Money {
  const p = paths(sim);
  const base = awe(sim);
  let total = money(base.currency, 0n);
  if (inPrison(sim)) return total;
  const fame = p.fame;
  if (fame.active || fame.peakRank >= 1) {
    // Active careers earn on the current rank; old work keeps paying a little on the best rank reached.
    const factor = fame.active ? FAME_INCOME[fame.rank]! : FAME_INCOME[fame.peakRank]! * 0.15;
    if (factor > 0) total = add(total, multiply(base, factor));
  }
  const mil = p.military;
  if (mil.pensioned) total = add(total, multiply(base, mil.track === 'officer' ? 0.35 : 0.22));
  if (mil.disability) total = add(total, multiply(base, 0.18));
  if (p.intelligence.pensioned) total = add(total, multiply(base, 0.3));
  return total;
}

// ---------------------------------------------------------------------------------------------------------------------
// Military theatres (year ranges are deliberately coarse; the timeline content packs carry the sourced history)

type Theatre = { name: string; risk: 'war' | 'insurgency' | 'peace'; from: string; to: string };

const THEATRES: Record<Region, Theatre[]> = {
  uk: [
    { name: 'Korea', risk: 'war', from: '1950-08-01', to: '1953-07-27' },
    { name: 'Malaya', risk: 'insurgency', from: '1948-06-01', to: '1960-07-31' },
    { name: 'Kenya', risk: 'insurgency', from: '1952-10-01', to: '1956-12-31' },
    { name: 'Suez', risk: 'war', from: '1956-10-31', to: '1956-12-22' },
    { name: 'Cyprus', risk: 'insurgency', from: '1955-04-01', to: '1959-02-28' },
    { name: 'Aden', risk: 'insurgency', from: '1963-12-01', to: '1967-11-30' },
    { name: 'Northern Ireland', risk: 'insurgency', from: '1969-08-14', to: '1998-04-10' },
    { name: 'the Falklands', risk: 'war', from: '1982-04-02', to: '1982-06-14' },
    { name: 'the Gulf', risk: 'war', from: '1990-08-01', to: '1991-02-28' },
    { name: 'Bosnia', risk: 'insurgency', from: '1992-10-01', to: '1995-12-14' },
    { name: 'Afghanistan', risk: 'war', from: '2001-11-01', to: '2014-10-26' },
    { name: 'Iraq', risk: 'war', from: '2003-03-20', to: '2009-04-30' },
    { name: 'West Germany', risk: 'peace', from: '1945-05-08', to: '1990-10-02' },
    { name: 'Germany', risk: 'peace', from: '1990-10-03', to: '2019-12-31' },
    { name: 'Cyprus', risk: 'peace', from: '1960-01-01', to: '2100-01-01' },
    { name: 'Belize', risk: 'peace', from: '1981-09-21', to: '2011-12-31' },
    { name: 'Estonia', risk: 'peace', from: '2017-03-01', to: '2100-01-01' },
  ],
  us: [
    { name: 'Korea', risk: 'war', from: '1950-06-25', to: '1953-07-27' },
    { name: 'Vietnam', risk: 'war', from: '1965-03-08', to: '1973-03-29' },
    { name: 'Lebanon', risk: 'insurgency', from: '1982-08-25', to: '1984-02-26' },
    { name: 'the Gulf', risk: 'war', from: '1990-08-07', to: '1991-02-28' },
    { name: 'Somalia', risk: 'insurgency', from: '1992-12-09', to: '1994-03-25' },
    { name: 'Afghanistan', risk: 'war', from: '2001-10-07', to: '2021-08-30' },
    { name: 'Iraq', risk: 'war', from: '2003-03-20', to: '2011-12-18' },
    { name: 'West Germany', risk: 'peace', from: '1945-05-08', to: '1990-10-02' },
    { name: 'Germany', risk: 'peace', from: '1990-10-03', to: '2100-01-01' },
    { name: 'South Korea', risk: 'peace', from: '1953-07-28', to: '2100-01-01' },
    { name: 'Okinawa', risk: 'peace', from: '1945-09-02', to: '2100-01-01' },
    { name: 'the Balkans', risk: 'peace', from: '1995-12-20', to: '2004-12-02' },
  ],
  // Bundeswehr (founded 12 Nov 1955) foreign deployments, from de.wikipedia "Auslandseinsätze der Bundeswehr".
  // West Berliners were exempt from conscription until 1990; that rule lives in the draft, not here.
  de: [
    { name: 'West Germany', risk: 'peace', from: '1955-11-12', to: '1990-10-02' },
    { name: 'Germany', risk: 'peace', from: '1990-10-03', to: '2100-01-01' },
    { name: 'Somalia', risk: 'insurgency', from: '1993-03-01', to: '1994-03-31' },
    { name: 'Bosnia', risk: 'peace', from: '1995-12-01', to: '2004-12-02' },
    { name: 'Kosovo', risk: 'peace', from: '1999-06-01', to: '2100-01-01' },
    { name: 'Afghanistan', risk: 'war', from: '2002-01-01', to: '2014-12-31' },
    { name: 'Afghanistan', risk: 'insurgency', from: '2015-01-01', to: '2021-06-29' },
    { name: 'Mali', risk: 'insurgency', from: '2013-06-27', to: '2023-12-12' },
    { name: 'Lithuania', risk: 'peace', from: '2025-04-01', to: '2100-01-01' },
  ],
};

function theatresOn(sim: Sim): Theatre[] {
  const day = sim.state.day;
  return THEATRES[sim.state.region].filter((t) => dayFromIso(t.from) <= day && day <= dayFromIso(t.to));
}

function pickTheatre(sim: Sim): Theatre {
  // Women in the separate corps were not sent to the fighting.
  const corps = womensCorps(sim.state.player.sex, sim.state.region, paths(sim).military.branch ?? 'army', sim.state.day);
  const open = theatresOn(sim).filter((t) => !corps || t.risk === 'peace');
  if (open.length === 0) return { name: 'a garrison posting', risk: 'peace', from: '', to: '' };
  return sim.rng.events.weighted(open.map((t) => ({ item: t, weight: t.risk === 'war' ? 5 : t.risk === 'insurgency' ? 3 : 2 })));
}

export function atWar(sim: Sim): boolean {
  return theatresOn(sim).some((t) => t.risk === 'war');
}

/** Years of service at which a regular decides whether to sign on again. */
const ENGAGEMENT_POINTS = [6, 12, 22];

/** Clearance needed for each intelligence rank. */
const CLEARANCE_FOR_RANK = [0, 0, 1, 2, 2, 3];

// ---------------------------------------------------------------------------------------------------------------------
// Player actions

/** How a played (or auto-resolved) minigame session went, fed into a path action in place of pure dice. */
export interface PathPerformance {
  score: number;
  completed: boolean;
  played: boolean;
  masteryGain: number;
  incidents: string[];
}

/** A success roll; a played session moves the odds by how well it went. */
export function roll(sim: Sim, odds: number, perf?: PathPerformance): boolean {
  if (!perf) return sim.rng.events.chance(odds);
  const p = clamp(odds + (perf.score - 0.5) * 0.8 - (perf.completed ? 0 : 0.2), 0.03, 0.97);
  return sim.rng.events.chance(p);
}

/** Rewards scale with the quality of the work (1 when nothing was played). */
export const yieldOf = (perf?: PathPerformance): number => (perf ? 0.7 + perf.score * 0.6 : 1);

/** Clean work draws less attention; sloppy work draws more. */
export const heatOf = (heat: number, perf?: PathPerformance): number => Math.round(perf ? heat * (1.3 - perf.score * 0.6) : heat);

/** Police heat after a crime, after the policing and sentencing bills have had their say. */
export function crimeHeat(sim: Sim, heat: number, perf?: PathPerformance): number {
  const macro = sim.state.world?.economy?.heatBp ?? 0;
  return Math.round(heatOf(heat, perf) * (1 + ((sim.state.policyModifiers.policeHeatBp ?? 0) + macro) / 10_000));
}

export interface ActionDef {
  id: string;
  path: PathId;
  label: (sim: Sim) => string;
  hint: string | ((sim: Sim) => string);
  /** Listed at all? */
  show: (sim: Sim) => boolean;
  /** Why it's greyed out, beyond the shared checks. */
  blocker?: (sim: Sim) => string | undefined;
  run: (sim: Sim, perf?: PathPerformance) => Card[];
  /** UI section (e.g. "Jobs", "Crew and contacts", "Prison"). */
  group?: string;
  /** Doesn't use the path's one move a month (arranging things rather than doing them). */
  free?: boolean;
  /** Can be taken in prison (everything else is locked while inside). */
  inPrison?: boolean;
}

const active = (id: PathId) => (sim: Sim) => paths(sim)[id].active;
const notActive = (id: PathId) => (sim: Sim) => !paths(sim)[id].active;

export function card(sim: Sim, kind: string, title: string, body: string, opts: { significance?: number; interrupt?: Card['interrupt'] } = {}): Card {
  return systemCard(sim, kind, { title, body: write(sim, body), category: 'path', interrupt: opts.interrupt ?? 'none', significance: opts.significance ?? 3 });
}

const ACTIONS: ActionDef[] = [
  // ---- Crime ---------------------------------------------------------------------------------------------------------
  {
    id: 'crime_join',
    path: 'crime',
    label: firstJobLabel,
    hint: firstJobHint,
    show: notActive('crime'),
    blocker: (sim) => joinBlocker(sim, 'crime') ?? roomFor(sim, 'crime'),
    run: (sim, perf) => {
      const scene = firstJobScene(sim);
      joinPath(sim, 'crime');
      const c = paths(sim).crime;
      c.operations++;
      if (roll(sim, 0.72 + skill(sim, ['courage', 'coordination', 'assertiveness']) * 0.15 + pathEducationBoost(sim, 'crime').bonus, perf)) {
        const take = multiply(awe(sim), (sim.rng.events.int(30, 90) / 100) * yieldOf(perf));
        addToStash(sim, c, take);
        c.successes++;
        nudge(c, { standing: progress(c, 22), heat: crimeHeat(sim, 6, perf) });
        return [card(sim, 'path_crime', 'A small job', `${scene} It went where it was going, and ${cash(sim, take)} came back the other way, in notes that had been somewhere damp.`)];
      }
      c.setbacks++;
      nudge(c, { standing: 8, heat: crimeHeat(sim, 14, perf) });
      return [card(sim, 'path_crime', 'A small job, badly done', 'The parcel arrived. So, a few minutes later, did a {{uk:panda car|us:patrol car}}, slowing to look. Nothing came of it, except that someone now knows your face.')];
    },
  },
  {
    id: 'crime_job',
    path: 'crime',
    label: () => 'Take on a job',
    hint: 'A burglary, a lorry that falls off the back of something, a debt collected. Money into the stash, heat onto you.',
    show: active('crime'),
    run: (sim, perf) => {
      const c = paths(sim).crime;
      c.operations++;
      const odds = 0.7 + skill(sim, ['courage', 'coordination', 'analytical']) * 0.2 - c.heat / 300;
      if (roll(sim, odds, perf)) {
        const take = multiply(awe(sim), (sim.rng.events.int(50, 150) / 100) * (c.rank + 1) * yieldOf(perf));
        addToStash(sim, c, take);
        c.successes++;
        nudge(c, { standing: progress(c, sim.rng.events.int(12, 18)), heat: crimeHeat(sim, 9, perf) });
        return [card(sim, 'path_crime', 'A job', `It went the way these things are supposed to and rarely do. Your share is ${cash(sim, take)}, which is not yet money anyone can be seen spending.`)];
      }
      c.setbacks++;
      nudge(c, { standing: -5, heat: crimeHeat(sim, 18, perf) });
      return [card(sim, 'path_crime', 'A job gone wrong', 'An alarm nobody had mentioned, a dog nobody had mentioned, and a long walk home by the back roads with nothing to show for it but a description now pinned up in a station somewhere.')];
    },
  },
  {
    id: 'crime_operation',
    path: 'crime',
    label: (sim) => (byRegion(sim.state.region, { uk: 'Run an operation for the firm', us: 'Run an operation for the crew', de: 'Run an operation for the ring' })),
    hint: 'Planned, staffed, profitable — and the kind of thing detectives build careers on.',
    show: (sim) => paths(sim).crime.active && paths(sim).crime.rank >= 2,
    run: (sim, perf) => {
      const c = paths(sim).crime;
      c.operations++;
      const odds = 0.6 + skill(sim, ['analytical', 'assertiveness', 'networking', 'manipulation']) * 0.2 + c.rank * 0.03 - c.heat / 250;
      if (roll(sim, odds, perf)) {
        const take = multiply(awe(sim), sim.rng.events.int(3, 8) * c.rank * yieldOf(perf));
        addToStash(sim, c, take);
        c.successes++;
        nudge(c, { standing: progress(c, sim.rng.events.int(18, 26)), heat: crimeHeat(sim, 14, perf) });
        return [card(sim, 'path_crime', 'An operation', `Weeks of planning, one long night, and ${cash(sim, take)} to divide after everyone else has had theirs. People in your line of work are starting to say your name carefully.`, { significance: 4 })];
      }
      c.setbacks++;
      nudge(c, { standing: -8, heat: crimeHeat(sim, 25, perf) });
      return [card(sim, 'path_crime', 'An operation that fell apart', 'Someone talked, or someone was followed, or someone was simply unlucky. Two of the crew are helping police with their enquiries, and you are wondering how much help they intend to be.', { significance: 4 })];
    },
  },
  {
    id: 'crime_launder',
    path: 'crime',
    group: 'Heat and stash',
    label: () => 'Launder the stash',
    hint: 'Pass the cash through a front or a company that takes cash. Fronts clean more, and the rest waits.',
    show: (sim) => active('crime')(sim) && ((paths(sim).crime.fronts?.length ?? 0) > 0 || (paths(sim).crime.cleanBusinesses ?? 0) > 0),
    blocker: (sim) => {
      if ((paths(sim).crime.stash?.units ?? 0n) <= 0n) return 'Nothing in the stash.';
      return launderingRate(paths(sim).crime) > 0 ? undefined : 'No front or clean business to pass it through yet.';
    },
    run: (sim, perf) => {
      const s = sim.state;
      const c = paths(sim).crime;
      const stash = own(sim, c.stash!);
      const keep = clamp(launderingRate(c) + (perf ? (perf.score - 0.5) * 0.15 : 0), 0.08, 0.9);
      const clean = multiply(stash, keep);
      pay(sim, clean);
      c.stash = money(stash.currency, stash.units - clean.units);
      nudge(c, { heat: c.rank >= 3 ? 2 : 5 });
      const front = sim.rng.text.pick(['a launderette', 'a minicab office', 'a café that never seems to have customers', 'a scrap yard', 'a betting shop']);
      return [card(sim, 'path_crime', 'Clean money', `The stash goes through ${front} a little at a time and comes out the other side as ${cash(sim, clean)} of perfectly ordinary takings. The rest is the cost of doing business.`)];
    },
  },
  {
    id: 'crime_lie_low',
    path: 'crime',
    label: () => 'Lie low for a while',
    hint: 'Stay in, keep your head down, let the heat drain away. The trade does not wait for anyone.',
    show: active('crime'),
    blocker: (sim) => (paths(sim).crime.heat > 0 ? undefined : 'No heat to shake off.'),
    run: (sim, perf) => {
      const c = paths(sim).crime;
      nudge(c, { heat: -20, standing: -6 });
      return [card(sim, 'path_crime', 'Lying low', 'A month of early nights, telly and answering the door to nobody. The police find someone else to think about. So, unfortunately, do your associates.', { significance: 2 })];
    },
  },
  {
    id: 'crime_go_straight',
    path: 'crime',
    label: () => 'Go straight',
    hint: 'Walk away from the trade. The record stays; the heat fades slowly.',
    show: active('crime'),
    run: (sim, perf) => {
      const s = sim.state;
      const c = paths(sim).crime;
      const stash = own(sim, c.stash ?? money(s.player.money.currency, 0n));
      // Unlaundered cash gets spent slowly and carefully, and not all of it.
      if (stash.units > 0n) pay(sim, multiply(stash, 0.5));
      c.stash = money(stash.currency, 0n);
      leavePath(sim, 'crime');
      return [card(sim, 'path_crime', 'Going straight', 'You tell the people who need telling that you are out. Some of them believe it. The phone keeps ringing for a while, and then, one week, it stops.', { significance: 4 })];
    },
  },

  // ---- Fame ----------------------------------------------------------------------------------------------------------
  {
    id: 'fame_start',
    path: 'fame',
    label: (sim) => (paths(sim).fame.peakRank > 0 ? 'Try for the limelight again' : 'Chase a break'),
    hint: 'Open mics, auditions, unsolicited manuscripts. Put yourself in front of people.',
    show: (sim) => !paths(sim).fame.active && !paths(sim).fame.fallen,
    blocker: (sim) => joinBlocker(sim, 'fame') ?? roomFor(sim, 'fame'),
    run: (sim, perf) => {
      joinPath(sim, 'fame');
      const f = paths(sim).fame;
      f.operations++;
      nudge(f, { standing: 10 + Math.round(skill(sim, ['charisma', 'creativity']) * 8 + pathEducationBoost(sim, 'fame').bonus * 100) });
      return [card(sim, 'path_fame', 'Putting yourself forward', 'You sign up for {{an open-mic night|a talent contest|an audition in a draughty church hall|a reading above a pub}}. Nine people watch. One of them claps as if they mean it, and asks afterwards whether you have anything else.')];
    },
  },
  {
    id: 'fame_gig',
    path: 'fame',
    label: (sim) => (paths(sim).fame.rank >= 3 ? 'Release something new' : 'Play a gig or put something out'),
    hint: 'A show, a record, a column, a piece of work with your name on it. Builds momentum; draws some attention.',
    show: active('fame'),
    run: (sim, perf) => {
      const f = paths(sim).fame;
      f.operations++;
      // The bar rises with every rung: what impressed a pub does not impress a stadium.
      const odds = 0.55 + skill(sim, ['creativity', 'charisma', 'publicSpeaking', 'appearance']) * 0.25 + (f.reputation! - 50) / 400 - f.rank * 0.07;
      const fee = multiply(awe(sim), 0.3 * (f.rank + 1) * yieldOf(perf));
      pay(sim, fee);
      if (roll(sim, odds, perf)) {
        f.successes++;
        nudge(f, { standing: progress(f, sim.rng.events.int(12, 22)), heat: 2 + f.rank * 2 });
        return [card(sim, 'path_fame', 'Well received', `It lands. A good notice, a queue that goes round the corner, ${cash(sim, fee)} in fees and a sense — new, and slightly alarming — that people are starting to talk about you without being prompted.`)];
      }
      f.setbacks++;
      nudge(f, { standing: -3, heat: f.rank });
      sim.state.player.happiness = clamp(sim.state.player.happiness - 3, 0, 100);
      return [card(sim, 'path_fame', 'A quiet reception', `Polite applause, one lukewarm paragraph, ${cash(sim, fee)} after expenses. Not a disaster. Just the particular silence of something nobody minded and nobody will remember.`, { significance: 2 })];
    },
  },
  {
    id: 'fame_tour',
    path: 'fame',
    label: (sim) => (yearOfDay(sim.state.day) >= 1960 ? 'Go on tour' : 'Take the show on the road'),
    hint: 'Two months away: big money, big momentum, and the press following you from town to town.',
    show: (sim) => paths(sim).fame.active && paths(sim).fame.rank >= 2,
    run: (sim, perf) => {
      const s = sim.state;
      const f = paths(sim).fame;
      f.operations++;
      f.busy = 'tour';
      f.busyUntil = s.day + 60;
      const fee = multiply(awe(sim), sim.rng.events.int(2, 5) * f.rank * yieldOf(perf));
      pay(sim, fee);
      s.player.stress = clamp(s.player.stress + 10, 0, 100);
      nudge(f, { heat: heatOf(8, perf) });
      f.prepared = perf?.score;
      return [card(sim, 'path_fame', 'On the road', `Contracts signed, ${cash(sim, fee)} guaranteed, and a schedule that has you in a different town every night for two months. The hotel rooms will all look the same by the second week.`)];
    },
  },
  {
    id: 'fame_endorse',
    path: 'fame',
    label: () => 'Take an endorsement deal',
    hint: 'Lend your face to a product. Very good money. Not everyone will think better of you for it.',
    show: (sim) => paths(sim).fame.active && paths(sim).fame.rank >= 2,
    run: (sim, perf) => {
      const s = sim.state;
      const f = paths(sim).fame;
      // Once you are a national icon (a broken public_icon anchor), brands pay a premium for the face.
      const icon = s.brokenAnchors.includes(`public_icon_${s.country.toLowerCase()}`) ? 1.25 : 1;
      const fee = multiply(awe(sim), f.rank * f.rank * 1.5 * yieldOf(perf) * icon);
      pay(sim, fee);
      nudge(f, { reputation: -8, standing: 4 });
      const year = yearOfDay(s.day);
      const brand = sim.rng.text.pick(year < 1985 ? ['Brightway margarine', 'Halcyon cigarettes', 'Kestrel cola', 'Vantage motor oil'] : ['Kestrel cola', 'Lumen mobile phones', 'Northgate building society', 'Vantage cars']);
      return [card(sim, 'path_fame', 'An endorsement', `You smile at a camera and say something warm about ${brand}. They pay ${cash(sim, fee)} for it. A columnist writes that you used to stand for something.`)];
    },
  },
  {
    id: 'fame_cause',
    path: 'fame',
    label: () => 'Lend your name to a cause',
    hint: 'A benefit, a campaign, a hospital appeal. Repairs your reputation and cools the press.',
    show: (sim) => paths(sim).fame.active && paths(sim).fame.rank >= 1,
    run: (sim, perf) => {
      const f = paths(sim).fame;
      nudge(f, { reputation: 10, heat: -6, standing: 4 });
      const cause = sim.rng.text.pick(['a children’s hospital appeal', 'a famine relief concert', 'a campaign to save a local library', 'a hospice', 'a literacy charity']);
      return [card(sim, 'path_fame', 'A good cause', `You give an afternoon, a speech and your name to ${cause}. The photographs are generous. For once the papers have nothing unkind to say.`, { significance: 2 })];
    },
  },
  {
    id: 'fame_comeback',
    path: 'fame',
    label: () => 'Attempt a comeback',
    hint: 'The public loves a second act — sometimes. Charm and resilience help.',
    show: (sim) => paths(sim).fame.fallen === true,
    blocker: (sim) => (playerAge(sim) < 14 ? 'Too young.' : undefined),
    run: (sim, perf) => {
      const f = paths(sim).fame;
      if (!f.active) joinPath(sim, 'fame');
      f.operations++;
      const odds = 0.32 + skill(sim, ['charisma', 'resilience', 'creativity']) * 0.3;
      if (roll(sim, odds, perf)) {
        setRank(sim, 'fame', Math.min(f.peakRank, f.rank + 1));
        f.fallen = false;
        f.successes++;
        f.standing = 30;
        f.reputation = Math.max(f.reputation ?? 50, 58);
        nudge(f, { heat: 10 });
        return [card(sim, 'path_fame', 'The comeback', 'A new piece of work, a long frank interview, a performance that people who had written you off watch twice. The word used most is "redemption", which you find faintly embarrassing and very useful.', { significance: 4, interrupt: 'money' })];
      }
      f.setbacks++;
      nudge(f, { reputation: -4 });
      sim.state.player.happiness = clamp(sim.state.player.happiness - 5, 0, 100);
      return [card(sim, 'path_fame', 'Not yet', 'The return is announced, discussed and, in the end, ignored. The public has not finished being disappointed in you.', { significance: 3 })];
    },
  },
  {
    id: 'fame_quit',
    path: 'fame',
    label: () => 'Step out of the limelight',
    hint: 'Stop. Old work keeps paying a little; the press loses interest eventually.',
    show: active('fame'),
    run: (sim, perf) => {
      leavePath(sim, 'fame');
      return [card(sim, 'path_fame', 'Out of the limelight', 'You turn down the next thing, and the thing after that. Within a year the phone has stopped ringing, and you discover you can walk to the shops again.', { significance: 3 })];
    },
  },

  // ---- Military ------------------------------------------------------------------------------------------------------
  {
    id: 'military_enlist',
    path: 'military',
    label: (sim) => (byRegion(sim.state.region, { uk: 'Join up', us: 'Enlist', de: 'Sign up with the Bundeswehr' })),
    hint: 'Sign on in the ranks. Pay, board, discipline — and wherever they send you.',
    show: notActive('military'),
    blocker: (sim) => streetInjuryStopsWork(sim) ? 'A serious injury keeps you out of training and posting until you recover.' : joinBlocker(sim, 'military', 'enlisted') ?? roomFor(sim, 'military', { replaces: 'job' }),
    run: (sim) => enlist(sim, 'enlisted'),
  },
  {
    id: 'military_commission',
    path: 'military',
    label: () => 'Apply for a commission',
    hint: 'Officer training, then a platoon of your own. Wants qualifications and a clean record.',
    show: notActive('military'),
    blocker: (sim) => streetInjuryStopsWork(sim) ? 'A serious injury keeps you out of training and posting until you recover.' : joinBlocker(sim, 'military', 'officer') ?? roomFor(sim, 'military', { replaces: 'job' }),
    run: (sim, perf) => {
      const odds = 0.55 + skill(sim, ['intelligence', 'assertiveness', 'fitness', 'publicSpeaking']) * 0.3 + pathEducationBoost(sim, 'military').bonus;
      if (!roll(sim, odds, perf)) {
        paths(sim).military.setbacks++;
        return [card(sim, 'path_military', 'Not selected', `Three days of ${byRegion(sim.state.region, { uk: 'tests at the Regular Commissions Board', us: 'interviews and assessments', de: 'officer aptitude tests' })}, and a thin letter at the end of it. The board thanks you for your interest. The ranks, it notes, are always recruiting.`, { significance: 2 })];
      }
      return enlist(sim, 'officer');
    },
  },
  {
    id: 'military_deploy',
    path: 'military',
    label: () => 'Volunteer for an overseas posting',
    hint: 'Six months away. The fastest road to promotion, and in wartime the most dangerous.',
    show: active('military'),
    blocker: (sim) => streetInjuryStopsWork(sim) ? 'A serious injury keeps you out of training and posting until you recover.' : (paths(sim).military.busy === 'training' ? 'Finish basic training before taking a posting.' : undefined),
    run: (sim, perf) => [deploy(sim, 'volunteered for', perf)],
  },
  {
    id: 'military_course',
    path: 'military',
    label: () => 'Go on a course',
    hint: 'Signals, leadership, a weapons course. Steady progress towards promotion.',
    show: active('military'),
    blocker: (sim) => streetInjuryStopsWork(sim) ? 'A serious injury keeps you out of training and posting until you recover.' : (paths(sim).military.busy === 'training' ? 'Finish basic training before taking a course.' : undefined),
    run: (sim, perf) => {
      const m = paths(sim).military;
      const p = sim.state.player;
      nudge(m, { standing: Math.round(14 * yieldOf(perf)) });
      const attr = sim.rng.events.pick(['fitness', 'analytical', 'assertiveness'] as const);
      p.attributes[attr] = clamp(p.attributes[attr] + 1, 1, 20);
      const course = sim.rng.text.pick(['a signals course', 'a junior leadership course', 'a weapons instructor’s course', 'a driving and maintenance course', 'an advanced first-aid course']);
      return [card(sim, 'path_military', 'A course', `Six weeks on ${course}: early starts, a written test, and a report that uses the phrase "shows potential". It goes on your file, which is what matters.`, { significance: 2 })];
    },
  },
  {
    id: 'military_leave',
    path: 'military',
    label: () => 'Leave the service',
    hint: 'Hand in your kit. Twelve years or more earns a service pension.',
    show: active('military'),
    blocker: (sim) => paths(sim).military.busy === 'training' ? 'Finish training before leaving.' : paths(sim).military.conscript ? 'Conscripts serve their full term.' : undefined,
    run: (sim) => [dischargeMilitary(sim, 'leave')],
  },

  // ---- Intelligence --------------------------------------------------------------------------------------------------
  {
    id: 'intel_apply',
    path: 'intelligence',
    label: (sim) => (byRegion(sim.state.region, { uk: 'Apply to the Security Service', us: 'Apply to the Agency', de: 'Apply to the Verfassungsschutz' })),
    hint: 'A discreet application, a long silence, and some very searching questions about your friends.',
    show: (sim) => !paths(sim).intelligence.active,
    blocker: (sim) => {
      const i = paths(sim).intelligence;
      if (i.joinedDay === undefined && i.setbacks >= 2) return 'They have said no twice. They will not say it a third time; they will simply not reply.';
      return joinBlocker(sim, 'intelligence') ?? roomFor(sim, 'intelligence', { replaces: 'job' });
    },
    run: (sim, perf) => {
      const s = sim.state;
      const i = paths(sim).intelligence;
      const served = paths(sim).military.peakRank >= 2 ? 0.12 : 0;
      const odds = 0.32 + skill(sim, ['intelligence', 'analytical', 'languageAptitude', 'stressTolerance', 'trustworthiness']) * 0.3 + served + pathEducationBoost(sim, 'intelligence').bonus;
      if (!roll(sim, odds, perf)) {
        i.setbacks++;
        return [card(sim, 'path_intelligence', 'Thank you for your interest', 'Two interviews in an office with no name on the door, a man who asked about your uncle, and then a letter regretting that there is no suitable vacancy. There was never, you suspect, a vacancy at all.', { significance: 2 })];
      }
      joinPath(sim, 'intelligence');
      letter(sim, byRegion(s.region, { uk: 'Ministry of Defence (Civilian Personnel)', us: 'Department of State, Personnel', de: 'Federal Ministry of the Interior, Personnel' }), 'Offer of appointment', 'We are pleased to confirm your appointment to a post in the department. You will receive further instructions separately. Please do not discuss this letter.');
      return [card(sim, 'path_intelligence', 'An appointment', `You sign ${byRegion(s.region, { uk: 'the Official Secrets Act', us: 'a non-disclosure agreement the thickness of a phone directory', de: 'a secrecy undertaking and the forms for your security vetting' })} and are shown to a desk. Your family are told you have a job in ${byRegion(s.region, { uk: 'the civil service', us: 'government', de: 'the federal civil service' })}, which is true in the way that the best lies are.`, { significance: 4 })];
    },
  },
  {
    id: 'intel_vetting',
    path: 'intelligence',
    label: () => 'Put in for higher clearance',
    hint: 'A deeper vetting. Promotions above the first rungs need it. Anything in your past will be found.',
    show: (sim) => paths(sim).intelligence.active && (paths(sim).intelligence.clearance ?? 0) < 3,
    run: (sim, perf) => {
      const p = paths(sim);
      const i = p.intelligence;
      const odds = 0.55 + skill(sim, ['integrity', 'trustworthiness', 'emotionalStability']) * 0.25 - p.fame.heat / 200 - (p.crime.heat > 0 ? 0.2 : 0);
      if (roll(sim, odds, perf)) {
        i.clearance = Math.min(3, (i.clearance ?? 0) + 1);
        letter(sim, 'Personnel Security', 'Vetting outcome', `Your clearance has been reviewed and raised to ${CLEARANCE_LABELS[i.clearance]}. This letter should be kept securely.`);
        return [card(sim, 'path_intelligence', 'Cleared', `Months of interviews with people who knew you at school. At the end of it, a new pass and a new word on your file: ${CLEARANCE_LABELS[i.clearance]}.`, { significance: 2 })];
      }
      i.setbacks++;
      nudge(i, { heat: 5 });
      return [card(sim, 'path_intelligence', 'Vetting deferred', 'The vetting officer is polite, thorough and unconvinced. Your clearance stays where it is "for the time being", a phrase that in this building can last a decade.', { significance: 2 })];
    },
  },
  {
    id: 'intel_assignment',
    path: 'intelligence',
    label: () => 'Take a field assignment',
    hint: 'Three months under cover. Success builds a career; exposure ends one.',
    show: active('intelligence'),
    blocker: (sim) => spyMissionAccess(sim).reason,
    run: (sim, perf) => {
      const s = sim.state;
      const i = paths(sim).intelligence;
      const settings = spySettingsAt(sim.content.spySettings, s.country, yearOfDay(s.day)).filter((setting) => {
        // The world's own wars count, unless this life has prevented them.
        if (setting.trigger.warId && (s.warHistory?.anchors[setting.trigger.warId] === 'prevented' || !warAnchorAt(sim.content.warAnchors, setting.trigger.warId, s.country, yearOfDay(s.day)))) return false;
        if (setting.trigger.sanctionsId && !activeSanctionsAt(sim.content.sanctionsRegimes, yearOfDay(s.day)).some((regime) => regime.id === setting.trigger.sanctionsId)) return false;
        if (setting.trigger.tension === 'cold_war' && s.day >= COLD_WAR_ENDS) return false;
        return true;
      });
      // About half the work comes from the big events of the day; the rest is anywhere.
      const setting = settings.length && sim.rng.text.chance(0.5) ? sim.rng.text.pick(settings) : undefined;
      const method = setting?.lawful.method ?? 'Meet a vetted contact through an official channel and bring back what can be checked.';
      const missionId = newId(sim, 'mission_');
      (i.missionLog ??= []).push({ id: missionId, title: setting?.title ?? 'A field assignment', method, riskBp: setting?.lawful.risk, startedDay: s.day, result: 'open' });
      i.activeMissionId = missionId;
      i.operations++;
      i.busy = 'assignment';
      i.busyUntil = s.day + 91;
      nudge(i, { heat: heatOf(15, perf) });
      i.prepared = perf?.score;
      scheduleMissionStory(sim, 'intelligence', 91);
      const place = setting ? missionPlace(setting.countries, s.day) : sim.rng.text.pick(s.day < COLD_WAR_ENDS ? ['East Berlin', 'Vienna', 'Helsinki', 'Prague', 'a trade delegation in Moscow', 'a hotel in Beirut'] : ['Istanbul', 'Vienna', 'a conference in Geneva', 'Islamabad', 'a port city you are not to name', 'Kyiv']);
      i.theatre = place;
      return [card(sim, 'path_intelligence', 'An assignment', `${setting ? `The file is called “${setting.title}”. ` : ''}A new name, a cover job, a ticket to ${place}. The instructions fit on one card: “${method}” You will be gone about three months, and you are not to be noticed.`)];
    },
  },
  {
    id: 'intel_desk',
    path: 'intelligence',
    label: () => 'Ask for a desk posting',
    hint: 'Analysis back at headquarters. Exposure fades; promotion creeps.',
    show: active('intelligence'),
    blocker: (sim) => (paths(sim).intelligence.heat > 0 ? undefined : 'Nothing to let cool.'),
    run: (sim, perf) => {
      const i = paths(sim).intelligence;
      nudge(i, { heat: -20, standing: 5 });
      return [card(sim, 'path_intelligence', 'A desk posting', 'Three months of reading other people’s reports in a room without windows. Dull, safe and, in its way, the most important work the building does.', { significance: 2 })];
    },
  },
  {
    id: 'intel_resign',
    path: 'intelligence',
    label: () => 'Resign from the service',
    hint: 'Ten years or more earns a pension. The secrets stay with you either way.',
    show: active('intelligence'),
    run: (sim) => [leaveIntelligence(sim, 'resign')],
  },
];

/** Recruit training takes twelve weeks; officer school takes forty-four, from first parade to last. */
const BASIC_TRAINING_DAYS = 12 * 7;
const OFFICER_SCHOOL_DAYS = 44 * 7;

function enlist(sim: Sim, track: 'enlisted' | 'officer'): Card[] {
  const s = sim.state;
  joinPath(sim, 'military', track);
  const m = paths(sim).military;
  const title = rankTitle('military', m, s.region);
  const school = byRegion(s.region, { uk: m.branch === 'navy' ? 'Dartmouth' : m.branch === 'air_force' ? 'Cranwell' : 'Sandhurst', us: 'officer candidate school', de: m.branch === 'navy' ? 'the Naval School at Mürwik' : m.branch === 'air_force' ? 'the Air Force Officer School' : 'the Army Officer School' });
  m.busy = 'training';
  m.busyUntil = s.day + (track === 'officer' ? OFFICER_SCHOOL_DAYS : BASIC_TRAINING_DAYS);
  letter(sim, byRegion(s.region, { uk: m.branch === 'navy' ? 'Royal Navy Careers Office' : m.branch === 'air_force' ? 'RAF Careers Office' : 'Army Careers Office', us: 'Recruiting Station', de: yearOfDay(s.day) < 2013 ? 'Kreiswehrersatzamt' : 'Bundeswehr careers centre (Karrierecenter)' }), track === 'officer' ? 'Officer training' : 'Joining instructions', `Report for basic training on the date shown. ${track === 'officer' ? `On passing the course you will be commissioned as ${title}` : `You will join as ${title}`}. Bring this letter, and very little else.`);
  const body =
    track === 'officer'
      ? `You pass selection and go to ${school}: forty-four weeks of drill, map-reading and being shouted at in a better accent. If you pass, you will be ${title}.`
      : `A haircut, a uniform that fits nowhere, and twelve weeks learning the trade. The posting comes after basic training; for now, the kitbag is yours.`;
  return [card(sim, 'path_military', track === 'officer' ? 'Selected for a commission' : 'Basic training begins', body, { significance: 4 })];
}

function deploy(sim: Sim, how: string, perf?: PathPerformance): Card {
  const s = sim.state;
  const m = paths(sim).military;
  const t = pickTheatre(sim);
  m.operations++;
  m.deployments = (m.deployments ?? 0) + 1;
  m.busy = 'deployment';
  m.busyUntil = s.day + 182;
  m.heat = t.risk === 'war' ? 70 : t.risk === 'insurgency' ? 40 : 10;
  m.theatre = t.name;
  m.prepared = perf?.score;
  scheduleMissionStory(sim, 'military', 182);
  const tone =
    t.risk === 'war'
      ? 'There is a war on there. Nobody says so in the briefing, which is how you know.'
      : t.risk === 'insurgency'
        ? 'The briefing talks about patrols, checkpoints and not trusting parked cars.'
        : 'Mostly exercises, inspections and a great deal of waiting about.';
  return card(sim, 'path_military', `Posted to ${t.name}`, `You have ${how} six months in ${t.name}. ${tone}`, { significance: t.risk === 'peace' ? 2 : 4, interrupt: t.risk === 'war' ? 'danger' : 'none' });
}

function dischargeMilitary(sim: Sim, why: 'leave' | 'age' | 'medical' | 'conduct' | 'demob'): Card {
  const s = sim.state;
  const m = paths(sim).military;
  const years = m.joinedDay === undefined ? 0 : yearsBetween(m.joinedDay, s.day);
  const title = rankTitle('military', m, s.region);
  leavePath(sim, 'military');
  m.veteran = years >= 2 || why === 'medical' || (m.deployments ?? 0) > 0;
  if ((years >= 12 || why === 'age') && why !== 'conduct') m.pensioned = true;
  if (why === 'medical') m.disability = true;
  const pension = m.pensioned || m.disability;
  if (pension) letter(sim, byRegion(s.region, { uk: 'Service Personnel and Veterans Agency', us: 'Department of Veterans Affairs', de: 'Bundeswehr pensions office' }), 'Service pension', `Your ${m.disability ? 'disability ' : ''}pension has been awarded and will be paid with effect from your date of discharge.`);
  const bodies: Record<typeof why, string> = {
    leave: `After ${years} year${years === 1 ? '' : 's'} you hand in your kit as ${title}. Civilian life turns out to have no one telling you when to get up, which is harder than it sounds.`,
    age: `${years} years, and the service decides you have given it enough. You leave as ${title}, with a pension and a habit of polishing your shoes that will last the rest of your life.`,
    medical: `A medical board, a short interview and a signature. You are discharged as ${title}, unfit for further service. The pension is modest; the injury is not.`,
    conduct: `With a conviction on your record the service has no further use for you. You are discharged as ${title}, without ceremony and without a pension.`,
    demob: `Your service ends and you are demobbed as ${title}, with a cheap suit, a travel warrant and two years you will tell stories about for the next fifty.`,
  };
  return card(sim, 'path_military', 'Out of uniform', bodies[why] + (pension && why !== 'medical' && why !== 'age' ? ' Twelve years earns a service pension.' : ''), { significance: 4 });
}

function leaveIntelligence(sim: Sim, why: 'resign' | 'age' | 'burned' | 'convicted'): Card {
  const s = sim.state;
  const i = paths(sim).intelligence;
  const years = i.joinedDay === undefined ? 0 : yearsBetween(i.joinedDay, s.day);
  leavePath(sim, 'intelligence');
  if ((years >= 10 || why === 'age') && why !== 'burned' && why !== 'convicted') {
    i.pensioned = true;
    letter(sim, byRegion(s.region, { uk: 'Civil Service Pensions', us: 'Office of Personnel Management', de: 'Federal civil service pensions' }), 'Pension award', 'Your pension has been calculated on the basis of your service in the department. Details of that service are not repeated here.');
  }
  const bodies: Record<typeof why, string> = {
    resign: `You hand back a pass that never had your real job on it. ${years} year${years === 1 ? '' : 's'} of work nobody will ever thank you for, because nobody will ever know.`,
    age: 'A retirement lunch in a room with no windows, a carriage clock, and a speech in which almost everything is left out.',
    burned: 'Your cover is blown. There is a debrief, a very long one, and then a polite conversation about your future, which turns out to be somewhere else.',
    convicted: 'A conviction and a security clearance cannot share a desk. Your pass stops working on a Monday morning.',
  };
  return card(sim, 'path_intelligence', why === 'burned' ? 'Burned' : 'Leaving the service', bodies[why], { significance: why === 'burned' ? 5 : 4, interrupt: why === 'burned' ? 'danger' : 'none' });
}

/** Every path action with whether it can be taken now (and why not). Prison blocks everything. */
const ENTRY_ACTIONS = new Set(['crime_join', 'fame_start', 'military_enlist', 'military_commission', 'intel_apply']);

let ALL: ActionDef[] | undefined;
/** The original actions plus deep crime (crime.ts), built once on first use. */
function allActions(): ActionDef[] {
  return (ALL ??= [...ACTIONS, ...crimeDeepActions(), ...fameDeepActions(), ...streetLifeActions()]);
}

export function listPathActions(sim: Sim): PathActionView[] {
  const s = sim.state;
  const views: PathActionView[] = [];
  for (const a of allActions()) {
    if (!a.show(sim)) continue;
    const path = s.player.paths[a.path];
    let reason: string | undefined;
    if (s.ended) reason = 'This life is over.';
    else if (inPrison(sim) && !a.inPrison) reason = `In prison until ${yearOfDay(paths(sim).crime.busyUntil ?? s.day)}.`;
    else if (path.busy && path.active && !(a.inPrison && path.busy === 'prison')) reason = path.busy === 'training' && path.track === 'officer' ? 'At officer school until the course is done.' : BUSY_TEXT[path.busy];
    else if (!a.free && path.lastActionDay !== undefined && s.day - path.lastActionDay < ACTION_COOLDOWN_DAYS) reason = 'Already acted on this path this month.';
    else reason = a.blocker?.(sim);
    // Entry moves say what in the player's schooling helps (pipelines.ts).
    const helped = ENTRY_ACTIONS.has(a.id) ? pathEducationBoost(sim, a.path).reasons : [];
    const said = typeof a.hint === 'string' ? a.hint : a.hint(sim);
    const hint = helped.length ? `${said} In your favour: ${helped.join(', ')}.` : said;
    views.push({ id: a.id, path: a.path, label: a.label(sim), hint, available: reason === undefined, reason, ...(a.group ? { group: a.group } : {}) });
  }
  return views;
}

const BUSY_TEXT: Record<NonNullable<PathState['busy']>, string> = {
  prison: 'In prison.',
  deployment: 'Away on deployment.',
  assignment: 'Away on assignment.',
  tour: 'On tour.',
  training: 'In basic training until it is done.',
};

/** The path an action belongs to (undefined for an unknown id). */
export function actionPath(id: string): PathId | undefined {
  return allActions().find((a) => a.id === id)?.path;
}

/**
 * Practice and incidents from a session: mastery grows; a reported injury hurts; being spotted adds heat.
 * Incident ids come from minigame modules; the engine only reacts to a few broad words in them.
 */
function applyIncidents(sim: Sim, id: PathId, perf: PathPerformance): Card[] {
  const path = sim.state.player.paths[id];
  path.mastery = clamp((path.mastery ?? 0) + perf.masteryGain * (perf.played ? 1 : 0.5), 0, 20);
  const cards: Card[] = [];
  const p = sim.state.player;
  if (perf.incidents.some((x) => /injur|accident|hurt/.test(x))) {
    p.health = clamp(p.health - sim.rng.health.int(3, 10), 1, 100);
    cards.push(card(sim, 'path_incident', 'Hurt on the job', 'Something went wrong in the middle of it — a fall, a crush, a hand where it should not have been. You carry on, and feel it for weeks.', { significance: 2 }));
  }
  if (perf.incidents.some((x) => /spotted|alarm|caught|witness|exposed|exposure|breach|complaint/.test(x)) && id !== 'military') nudge(path, { heat: 8 });
  return cards;
}

/** Take a path action. Returns the cards it raised (empty if it isn't available). */
export function runPathAction(sim: Sim, id: string, perf?: PathPerformance): Card[] {
  const view = listPathActions(sim).find((v) => v.id === id);
  if (!view?.available) return [];
  const def = allActions().find((a) => a.id === id)!;
  const cards = def.run(sim, perf);
  const path = sim.state.player.paths[def.path];
  if (!def.free) path.lastActionDay = sim.state.day;
  if (perf) cards.push(...applyIncidents(sim, def.path, perf));
  const promotion = maybePromote(sim, def.path, true);
  return promotion ? [...cards, promotion] : cards;
}

// ---------------------------------------------------------------------------------------------------------------------
// Promotion

function maybePromote(sim: Sim, id: PathId, immediateOnly = false): Card | undefined {
  const s = sim.state;
  const path = s.player.paths[id];
  if (!path.active || path.rank >= MAX_RANK || path.standing < 100) return undefined;
  if (id === 'crime' && climbBlocker(sim, path.rank + 1)) return undefined;
  const board = id === 'military' || id === 'intelligence';
  if (board) {
    if (immediateOnly) return undefined; // promotion boards sit on their own schedule (the monthly tick)
    // Time in rank grows up the ladder, and fewer people are picked at each step.
    if (path.rankSince !== undefined && yearsBetween(path.rankSince, s.day) < 1.5 * (path.rank + 1)) return undefined;
    if (id === 'intelligence' && (path.clearance ?? 0) < CLEARANCE_FOR_RANK[path.rank + 1]!) return undefined;
    if (!sim.rng.events.chance(0.06 * (1 - path.rank * 0.15))) return undefined;
  }
  setRank(sim, id, path.rank + 1);
  path.standing = board ? 10 : 25;
  const title = rankTitle(id, path, s.region);
  s.player.happiness = clamp(s.player.happiness + 6, 0, 100);
  switch (id) {
    case 'crime':
      if (path.rank === MAX_RANK) breakAnchor(sim, `crime_syndicate_${s.city}`, `${cityName(s.city)} gains an underworld figure the history books did not have.`);
      return card(sim, 'path_promotion', title, path.rank === MAX_RANK ? 'Nobody holds a ceremony. People simply start asking your permission. The organisation is yours now, and so is every problem it has.' : `People who used to give you orders now ask your opinion. In the trade's quiet way, you have gone up: ${title.toLowerCase()}.`, { significance: path.rank >= 4 ? 5 : 3 });
    case 'fame':
      if (path.rank === MAX_RANK) breakAnchor(sim, `public_icon_${s.country.toLowerCase()}`, 'A name enters public life that the history books did not have.');
      if (path.rank === 2) letter(sim, 'Your agent', 'The phone has not stopped', 'Three offers this week, two of them serious. We should talk about what you want, because from now on people will be deciding it for you if you do not.');
      return card(sim, 'path_promotion', path.rank === 2 ? 'The breakthrough' : title, path.rank === 2 ? 'Something catches: a song on the radio, a role that gets noticed, a book that people press on their friends. Strangers start to recognise you on the {{uk:tube|us:subway}}.' : `The papers have a new word for you: ${title.toLowerCase()}. It changes how waiters look at you, and how your old friends do.`, { significance: path.rank >= 2 ? 5 : 3, interrupt: 'money' });
    case 'military':
      if (path.rank >= 4) breakAnchor(sim, `military_senior_command_${s.region}`, 'The armed forces gain a senior officer the history books did not have.');
      letter(sim, byRegion(s.region, { uk: 'Ministry of Defence', us: 'Department of the Army', de: 'Federal Ministry of Defence' }), 'Promotion', `You are promoted to the rank of ${title} with immediate effect.`);
      return card(sim, 'path_promotion', `Promoted: ${title}`, `A new stripe, or a new pip, and a new set of people whose mistakes are now your responsibility. You are ${title}.`, { significance: 3, interrupt: 'money' });
    case 'intelligence':
      if (path.rank === MAX_RANK) breakAnchor(sim, `intel_chief_${s.region}`, 'The intelligence service gains a chief the history books did not have.');
      letter(sim, 'Personnel', 'Regrading', 'You have been regraded with effect from the first of the month. Your new salary is shown overleaf.');
      return card(sim, 'path_promotion', 'Regraded', `A short meeting, a firm handshake, a bigger office with the same absence of windows. You are now ${title.toLowerCase()}, which is not a title you will ever be able to put on a CV.`, { significance: 3 });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Monthly tick

function monthlyPathsNow(sim: Sim): Card[] {
  const cards: Card[] = [];
  const push = (c: Card | undefined) => {
    if (c) cards.push(c);
  };
  push(tickStreetLife(sim));
  push(tickPostcodeFeuds(sim));
  if (inPrison(sim)) {
    push(tickCrime(sim));
    return cards;
  }
  push(tickCrime(sim));
  push(tickFame(sim));
  for (const c of tickMilitary(sim)) push(c);
  for (const c of tickIntelligence(sim)) push(c);
  for (const id of ['crime', 'fame', 'military', 'intelligence'] as const) push(maybePromote(sim, id));
  return cards;
}

/** Monthly path tick, resolved through the shared action flow (A-WS-01). Every tick leaves an ActionRecord. */
export function tickPaths(sim: Sim): Card[] {
  const resolution = resolveAction(sim, {
    system: 'life',
    kind: 'monthly_paths',
    actor: { type: 'system', name: 'monthly_tick' },
    origin: 'monthly_tick',
    stream: 'events',
  });
  const encoded = resolution.outcome?.data.cards;
  if (typeof encoded !== 'string') return [];
  return JSON.parse(encoded) as Card[];
}

registerActionHandler('life', 'monthly_paths', (sim) => {
  const cards = monthlyPathsNow(sim);
  return {
    ok: true,
    outcome: cards.length ? 'monthly_changes' : 'quiet',
    text: '',
    data: { cards: JSON.stringify(cards) },
    tags: ['monthly_tick'],
  };
});

function tickCrime(sim: Sim): Card | undefined {
  const s = sim.state;
  const c = paths(sim).crime;
  if (c.busy === 'prison') {
    if ((c.busyUntil ?? 0) > s.day) return tickPrison(sim);
    releaseOnLicence(sim, false);
    return card(sim, 'path_prison', 'Released on licence', 'The gate opens on a morning like any other. Your clothes are out of fashion and so, you suspect, are you. A monthly check-in and a ten o’clock curfew come with you.', { significance: 4, interrupt: 'danger' });
  }
  const licenceCard = tickLicence(sim);
  if (licenceCard) return licenceCard;
  // Whoever runs the country is not arrested in it. The files stay where they are, and so does the heat.
  const above = ruling(s);
  if (!above && hearingDay(sim)) return arrest(sim);
  if (c.heat <= 0 && !c.active) return undefined;
  // A crackdown in this city (a new underworld power: anchors.ts) keeps the police interested for longer.
  const cooling = (crackdownActive(s) ? 0.5 : 1) * (arrestShield(sim) < 1 ? 1.5 : 1);
  if (!above) nudge(c, { heat: (c.active ? -2 : -4) * cooling });
  // Arrest: the police catch up with recent work; old heat can still catch up after going straight.
  const pressure = c.heat / 100;
  const arrestChance = (c.active ? pressure * pressure * 0.3 : c.heat >= 30 ? pressure * pressure * 0.1 : 0) * arrestShield(sim);
  const upkeep = c.active ? tickCrimeDepth(sim) : undefined;
  if (upkeep) return upkeep;
  if (!above && arrestChance > 0 && sim.rng.events.chance(arrestChance)) return arrest(sim);
  if (drifted(sim, 'crime')) return undefined;
  if (c.active && c.rank >= 2) {
    // A cut from the organisation's regular business.
    addToStash(sim, c, multiply(awe(sim), 0.6 * c.rank));
    nudge(c, { heat: 1 });
  }
  return undefined;
}

/** Crime and fame need tending: two years without lifting a finger and the player quietly drifts out. */
function drifted(sim: Sim, id: 'crime' | 'fame'): boolean {
  const s = sim.state;
  const path = s.player.paths[id];
  const last = path.lastActionDay ?? path.joinedDay;
  if (!path.active || path.busy || last === undefined || s.day - last < 730) return false;
  leavePath(sim, id);
  const text =
    id === 'crime'
      ? 'Nobody rings with work any more. Without ever deciding to, you have drifted out of the trade.'
      : 'The bookings dry up, then the calls. Whatever public life you had has quietly moved on without you.';
  log(sim, { kind: 'system', title: id === 'crime' ? 'Out of the trade' : 'Out of the public eye', text, significance: 2 });
  return true;
}

export function arrest(sim: Sim): Card {
  const s = sim.state;
  const c = paths(sim).crime;
  // A search is its own saved action. Only a working phone with this person's group chat is checked, once per arrest.
  searchSeizedStreetPhone(sim, s.player.id, `street_phone_search_${s.day}_${(c.arrests ?? 0) + 1}`);
  const basis = evidenceAgainst(sim);
  c.arrests = (c.arrests ?? 0) + 1;
  s.player.stress = clamp(s.player.stress + (canCharge(basis) ? 15 : 5), 0, 100);
  if (!canCharge(basis)) {
    // Suspicion is not a case. They ask, you say nothing, and by breakfast you are on the pavement (localJustice.ts).
    nudge(c, { heat: -12 });
    noteQuestioned(sim);
    return card(sim, 'path_questioned', 'Helping with enquiries', 'Eleven hours in a room with a clock that has stopped. They know roughly what you do and can prove none of it, and both sides of the table are aware of that. You are let go before breakfast, without your shoelaces.', { significance: 2, interrupt: 'danger' });
  }
  // Some things reach the police without anybody having opened a case file. Open it now, so the charge has a name.
  let linkedCase = basis.item;
  const worst = [...basis.incidents].sort((a, b) => evidenceStrength(b) - evidenceStrength(a))[0];
  if (!linkedCase && worst) { linkedCase = recordCrimeCase(sim, { crimeType: crimeOfIncident(worst), perpetratorIds: [s.player.id], witnessIds: worst.witnessIds }); linkedCase.year = yearOfDay(worst.day); }
  if (linkedCase) setCaseStatus(sim, linkedCase.caseId, 'charged');
  const kind = incidentKindForCrime(linkedCase?.crimeType ?? '');
  const openIncident = basis.incidents.find((item) => !item.caseId && item.kind === kind) ?? basis.incidents.find((item) => !item.caseId);
  if (openIncident) openIncident.status = openIncident.status === 'investigating' ? 'investigating' : 'reported';
  else if (linkedCase && !basis.incidents.length) {
    fileIncident(
      sim,
      {
        kind,
        place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country },
        offenderIds: [s.player.id],
        witnessIds: linkedCase.witnessIds,
        evidence: evidenceFromClues(linkedCase.forensicClues, linkedCase.witnessIds),
        severity: linkedCase.crimeType === 'heist' || linkedCase.crimeType === 'armed_robbery' ? 4 : 3,
        summary: `An arrest for ${offenceName(sim)}: ${s.player.firstName} ${s.player.surname} was charged after an investigation.`,
        jurisdiction: 'police',
      },
      { actionId: 'arrest' },
    );
  }
  c.charge = Math.round(c.heat);
  c.defence = undefined;
  const offence = offenceName(sim);
  const youth = triedAsYouth(sim);
  const court = youth ? youthCourt(sim) : byRegion(s.region, { uk: "Magistrates' Court", us: 'Criminal Court of the City of New York', de: 'Amtsgericht Tiergarten' });
  const beside = besideYou(sim);
  letter(sim, byRegion(s.region, { uk: yearOfDay(s.day) < 1986 ? 'Metropolitan Police solicitors' : 'Crown Prosecution Service', us: 'Office of the District Attorney', de: 'Staatsanwaltschaft Berlin' }), 'Notice of charge', `You have been charged with ${offence} and will appear before the ${court}.${beside ? ` There will be ${beside} with you.` : ' You are entitled to legal representation.'}`);
  // Two steps (crime.ts): choose a lawyer, then how to plead.
  const charge = arrestCard(sim);
  const now = evidenceAgainst(sim);
  tie(sim, charge.title, threadsOf({ item: facingCase(sim), incidents: now.incidents }));
  return charge;
}

function tickFame(sim: Sim): Card | undefined {
  const s = sim.state;
  const f = paths(sim).fame;
  payFameIncome(sim);
  if (!f.active) return undefined;
  if (f.busy === 'tour') {
    if ((f.busyUntil ?? 0) > s.day) return undefined;
    f.busy = undefined;
    f.busyUntil = undefined;
    f.successes++;
    nudge(f, { standing: progress(f, sim.rng.events.int(30, 45) * yieldOf(f.prepared === undefined ? undefined : { score: f.prepared, completed: true, played: true, masteryGain: 0, incidents: [] })) });
    f.prepared = undefined;
    return card(sim, 'path_fame', 'Home from the road', 'Sixty nights, more towns than you can name, a voice like gravel and a following that will buy whatever comes next. You sleep for most of a week.', { significance: 3 });
  }
  nudge(f, { heat: -5 });
  if (f.lastActionDay !== undefined && s.day - f.lastActionDay > 365) nudge(f, { standing: -2 });
  if (drifted(sim, 'fame')) return undefined;
  if ((f.reputation ?? 50) < 15 && f.rank >= 1) {
    setRank(sim, 'fame', f.rank - 1);
    f.fallen = true;
    f.reputation = 25;
    f.standing = 0;
    s.player.happiness = clamp(s.player.happiness - 12, 0, 100);
    return card(sim, 'path_fame', 'Backlash', 'Bookings cancelled, a sponsor pulling out, a talk-show host making jokes at your expense. The public has decided it has had enough of you, and the public is not known for changing its mind quickly.', { significance: 4, interrupt: 'danger' });
  }
  const pressure = f.heat / 100;
  if (f.rank >= 1 && sim.rng.events.chance((pressure * pressure * 0.3 + f.rank * 0.004) * scandalShield(sim))) {
    f.scandals = (f.scandals ?? 0) + 1;
    const story = sim.rng.text.pick(['photographs from a party you were assured were private', 'an old friend selling a story about you to a Sunday paper', 'a remark taken out of context and then put into a much worse one', 'a former partner with a book deal', 'an unpaid tax bill someone has helpfully leaked']);
    return systemCard(sim, 'path_scandal', {
      title: 'Scandal',
      body: write(sim, `The papers have ${story}. Reporters are outside the house by breakfast.`),
      choices: [
        { id: 'apologise', label: 'Apologise publicly', hint: 'Swallow it. Cools the press, costs momentum.' },
        { id: 'ride', label: 'Say nothing and ride it out', hint: 'It might blow over. It might not.' },
        { id: 'sue', label: 'Sue', hint: 'Expensive. Win and you are vindicated; lose and it gets worse.' },
      ],
      category: 'path',
      interrupt: 'danger',
    });
  }
  return tickFameDepth(sim);
}

function tickMilitary(sim: Sim): Card[] {
  const s = sim.state;
  const m = paths(sim).military;
  if (!m.active) return [];
  const cards: Card[] = [];
  if (m.conscript && m.serviceUntil !== undefined && s.day >= m.serviceUntil && m.busy !== 'deployment') {
    return [
      systemCard(sim, 'path_service_end', {
        title: 'End of service',
        body: write(sim, 'Your term of service is up. A sergeant with a clipboard asks whether you are signing on as a regular or going home.'),
        choices: [
          { id: 'sign_on', label: 'Sign on as a regular', hint: 'Stay in, with a proper career and a pension at the end of it.' },
          { id: 'demob', label: 'Go home', hint: 'Back to civilian life.' },
        ],
        category: 'path',
        interrupt: 'money',
      }),
    ];
  }
  // A serious injury pauses training, active duty and routine advancement until the saved recovery window ends.
  if (streetInjuryStopsWork(sim)) return [];
  if (m.busy === 'training') {
    if ((m.busyUntil ?? 0) > s.day) return [];
    m.busy = undefined;
    m.busyUntil = undefined;
    m.rankSince = s.day;
    const title = rankTitle('military', m, s.region);
    return m.track === 'officer'
      ? [card(sim, 'path_military', 'Commissioned', `The course ends with a parade in uncomfortable shoes. You went in as somebody who followed instructions and come out as ${title}, giving them.`, { significance: 4 })]
      : [card(sim, 'path_military', 'First posting', `Basic training is over. Your first unit takes you as ${title}; the rest is learned one early morning at a time.`, { significance: 3 })];
  }
  if (m.busy === 'deployment') {
    const war = m.heat >= 60;
    const drilled = m.prepared === undefined ? 1 : 1.3 - m.prepared * 0.6;
    const risk = (m.heat / 100) * 0.012 * (1 - skill(sim, ['fitness', 'courage', 'coordination']) * 0.3) * drilled;
    if (sim.rng.events.chance(risk)) {
      m.injuries = (m.injuries ?? 0) + 1;
      const hurt = sim.rng.health.int(6, 28);
      const p = s.player;
      p.health = clamp(p.health - hurt, 1, 100);
      p.stress = clamp(p.stress + 15, 0, 100);
      if (hurt >= 20) {
        m.busy = undefined;
        m.busyUntil = undefined;
        cards.push(card(sim, 'path_military', 'Wounded', `It happens in a second you will replay for years: ${war ? 'a mortar round, a roadside bomb, a burst of fire from a treeline' : 'a vehicle rolling on a bad road'}. You wake up in a field hospital, then a ward in ${byRegion(s.region, { uk: 'Birmingham', us: 'Germany', de: 'the Bundeswehr central hospital in Koblenz' })}, then a long corridor of physiotherapy.`, { significance: 5, interrupt: 'danger' }));
        cards.push(dischargeMilitary(sim, 'medical'));
        return cards;
      }
      cards.push(card(sim, 'path_military', 'Injured', 'Shrapnel, a broken bone, a week on a cot staring at canvas. The medics patch you up and send you back out, which is either good news or not, depending how you look at it.', { significance: 4, interrupt: 'danger' }));
    }
    if ((m.busyUntil ?? 0) <= s.day) {
      m.busy = undefined;
      m.busyUntil = undefined;
      m.successes++;
      nudge(m, { standing: war ? 45 : 28 });
      m.heat = 0;
      const where = m.theatre ?? 'overseas';
      cards.push(card(sim, 'path_military', 'Home', `Back from ${where}. The tour goes on your record ${war ? 'with a campaign medal and a citation you will never show anyone' : 'as six months well done'}. The first night in your own bed you cannot sleep for the quiet.`, { significance: war ? 4 : 2 }));
    }
    return cards;
  }
  nudge(m, { standing: 1 });
  // In wartime units get sent whether or not anyone volunteered.
  if (atWar(sim) && sim.rng.events.chance(0.04)) cards.push(deploy(sim, 'been ordered to'));
  return cards;
}

function tickIntelligence(sim: Sim): Card[] {
  const s = sim.state;
  const p = paths(sim);
  const i = p.intelligence;
  if (!i.active) return [];
  if (p.fame.active && p.fame.rank >= 2) nudge(i, { heat: 3 });
  if (i.busy === 'assignment') {
    if ((i.busyUntil ?? 0) > s.day) return [];
    i.busy = undefined;
    i.busyUntil = undefined;
    const mission = i.missionLog?.find((entry) => entry.id === i.activeMissionId);
    const methodRisk = (mission?.riskBp ?? 0) / 10_000;
    const odds = 0.58 + skill(sim, ['intelligence', 'stressTolerance', 'languageAptitude', 'manipulation']) * 0.25 - i.heat / 200 - methodRisk * 0.12 + (i.prepared === undefined ? 0 : (i.prepared - 0.5) * 0.6);
    i.prepared = undefined;
    if (sim.rng.events.chance(odds)) {
      if (mission) { mission.result = 'success'; mission.completedDay = s.day; }
      i.activeMissionId = undefined;
      i.successes++;
      nudge(i, { standing: sim.rng.events.int(25, 40) });
      if (i.rank >= 3) breakAnchor(sim, `intel_operation_${yearOfDay(s.day)}`, `An operation in ${yearOfDay(s.day)} turns out differently from the one in the history books — in ways the papers will never report.`);
      return [card(sim, 'path_intelligence', 'Back from the field', 'The meeting happens; the material is good; nobody follows you to the airport. A report goes up the building with a codeword on it and, somewhere you will never be told about, a decision is made differently.', { significance: 3 })];
    }
    i.setbacks++;
    const exposed = i.heat >= 80 || sim.rng.events.chance(i.heat / 250 + methodRisk * 0.2);
    if (mission) { mission.result = exposed ? 'exposed' : 'failed'; mission.completedDay = s.day; }
    i.activeMissionId = undefined;
    nudge(i, { heat: 20 });
    if (exposed) {
      i.burned = true;
      return [leaveIntelligence(sim, 'burned')];
    }
    return [card(sim, 'path_intelligence', 'A difficult return', 'The contact does not come. A car sits outside your hotel for two nights. You come home with nothing and the uncomfortable feeling that someone now has a photograph of you.', { significance: 3 })];
  }
  nudge(i, { heat: -3, standing: 1 });
  return [];
}

// ---------------------------------------------------------------------------------------------------------------------
// Yearly: call-ups and leaving ages

export function yearlyPaths(sim: Sim): Card[] {
  const s = sim.state;
  const p = s.player;
  const age = playerAge(sim);
  const year = yearOfDay(s.day);
  const m = p.paths.military;
  const cards: Card[] = [];
  if (m.active && age >= 55) cards.push(dischargeMilitary(sim, 'age'));
  else if (m.active && !m.conscript && m.joinedDay !== undefined && m.busy !== 'deployment') {
    const point = ENGAGEMENT_POINTS[m.engagements ?? 0];
    const served = yearsBetween(m.joinedDay, s.day);
    if (point !== undefined && served >= point) {
      m.engagements = (m.engagements ?? 0) + 1;
      cards.push(
        systemCard(sim, 'path_reengage', {
          title: `${served} years in`,
          body: write(sim, `Your engagement is up for renewal. The form is one page long and asks a question that is a great deal longer: another term, or civilian life?${served >= 12 ? ' Twelve years has already earned you a service pension.' : ''}`),
          choices: [
            { id: 'stay', label: 'Sign on for another term', hint: 'Keep your rank and your prospects.' },
            { id: 'leave', label: 'Leave at the end of this engagement', hint: served >= 12 ? 'Out, with a pension.' : 'Out, and on your own.' },
          ],
          category: 'path',
          interrupt: 'money',
        }),
      );
    }
  }
  if (p.paths.intelligence.active && age >= 60) cards.push(leaveIntelligence(sim, 'age'));
  const lawCalls = canBeCalledUp(sim);
  if (lawCalls && !m.active && !inPrison(sim) && !p.flags.includes('called_up')) {
    p.flags.push('called_up');
    cards.push(
      systemCard(sim, 'path_call_up', {
        title: 'You are called up',
        body: `A brown envelope. The law calls up every young ${lawCalls === 'men' ? 'man' : 'person'} at eighteen, and today that is you. Eighteen months in uniform, starting soon.`,
        choices: [
          { id: 'report', label: 'Report for duty', hint: 'Eighteen months, then home, or stay on.' },
          { id: 'defer', label: 'Ask for a deferment', hint: 'Students are usually let off. Other people sometimes are.' },
        ],
        category: 'path',
        interrupt: 'danger',
      }),
    );
    return cards;
  }
  if (m.active || inPrison(sim) || p.sex !== 'male' || p.flags.includes('called_up') || statuteOf(s, 'service') !== 'as_is') return cards;
  const serviceRule = militaryServiceRuleAt(sim.content.militaryRanks, s.country, year);
  const callupAge = serviceRule !== undefined && age >= serviceRule.minAge && age <= (serviceRule.maxAge ?? serviceRule.minAge);
  const isUK = byCountry(s.country, { UK: true, US: false, DE: false });
  const isUS = byCountry(s.country, { UK: false, US: true, DE: false });
  const isDE = byCountry(s.country, { UK: false, US: false, DE: true });
  if (isUK && serviceRule?.kind === 'national_service' && age === 18) {
    p.flags.push('called_up');
    cards.push(
      systemCard(sim, 'path_call_up', {
        title: 'National Service',
        body: write(sim, `A brown envelope: you are required to register for National Service and present yourself for a medical. About ${serviceRule.months ?? 24} months in uniform, starting soon.`),
        choices: [
          { id: 'report', label: 'Report for duty', hint: 'Two years, then home — or stay on.' },
          { id: 'defer', label: 'Ask for a deferment', hint: 'Students and apprentices are sometimes let off. Sometimes.' },
        ],
        category: 'path',
        interrupt: 'danger',
      }),
    );
  }
  // The draft ran from 1948, but took far fewer men outside the Vietnam years. The last were inducted in 1972.
  if (isUS && serviceRule?.kind === 'draft' && callupAge && year <= 1972 && p.education.stage !== 'university' && sim.rng.events.chance(year >= 1965 ? 0.12 : 0.03)) {
    p.flags.push('called_up');
    cards.push(
      systemCard(sim, 'path_draft', {
        title: 'Induction notice',
        body: write(sim, `"Greetings." The letter from the Selective Service System orders you to report for induction into the armed forces. ${year >= 1965 ? 'Vietnam is on the news every night.' : 'The country is at peace, more or less, and wants you anyway.'}`),
        choices: [
          { id: 'report', label: 'Report for induction', hint: 'Two years in the Army, very probably including a tour.' },
          { id: 'object', label: 'Apply as a conscientious objector', hint: 'Alternative service if they believe you. Prison if they do not.' },
        ],
        category: 'path',
        interrupt: 'danger',
      }),
    );
  }
  // Germany: West Berlin lay outside the Federal Republic's military laws, so its young men were never called up until
  // reunification (3 Oct 1990; about 50,000 West Germans moved there to escape the draft). Afterwards Berliners were
  // called up like other Germans until call-ups were suspended on 1 July 2011. Many in a cohort never served — about a
  // quarter of men born in 1982 did military service — so the call-up chance is modelled. Objectors did civilian service
  // (Zivildienst) instead; the length of service in each year comes from the dated rules.
  if (isDE && serviceRule?.kind === 'conscription' && age === serviceRule.minAge && s.day >= dayFromIso('1990-10-03') && s.day < dayFromIso('2011-07-01') && sim.rng.events.chance(0.45)) {
    p.flags.push('called_up');
    cards.push(
      systemCard(sim, 'path_wehrdienst', {
        title: 'Call-up papers',
        body: write(sim, `A letter from the Kreiswehrersatzamt: after your medical you are fit for service, and called up to the Bundeswehr for ${serviceRule.months ?? 9} months. Until the Wall came down, nobody in West Berlin got this letter.`),
        choices: [
          { id: 'report', label: 'Report to the barracks', hint: 'Basic military service, then home.' },
          { id: 'refuse', label: 'Refuse to bear arms', hint: 'A written objection, then civilian service in a hospital or care home.' },
        ],
        category: 'path',
        interrupt: 'danger',
      }),
    );
  }
  return cards;
}

function conscript(sim: Sim, days?: number): string {
  const s = sim.state;
  const p = s.player;
  const rule = militaryServiceRuleAt(sim.content.militaryRanks, s.country, yearOfDay(s.day));
  const termDays = days ?? Math.round((rule?.months ?? 24) * 365.25 / 12);
  if (!joinPath(sim, 'military', 'enlisted')) {
    p.flags.push('unfit_for_service');
    return 'The medical officer listens to your chest, frowns, and stamps your papers: unfit for service. You go home with a strange mixture of relief and shame.';
  }
  const m = p.paths.military;
  m.conscript = true;
  m.serviceUntil = s.day + termDays;
  m.busy = 'training';
  m.busyUntil = s.day + BASIC_TRAINING_DAYS;
  letter(sim, byRegion(s.region, { uk: 'Ministry of Labour and National Service', us: 'Selective Service System', de: 'Kreiswehrersatzamt' }), 'Enlistment notice', 'You are to report to the training depot on the date shown, with this notice and a travel warrant.');
  return write(sim, `A haircut, a number, a kitbag. Basic training comes first; then about ${Math.round(termDays / 30)} months in uniform. Your time belongs to someone else.`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Choice cards

export function resolvePathChoice(sim: Sim, card: Card, choiceId: string, scene?: SceneResult): string {
  const postcode = resolvePostcodeFeudChoice(sim, card, choiceId);
  if (postcode !== undefined) return postcode;
  const street = resolveStreetCard(sim, card, choiceId, scene);
  if (street !== undefined) return street;
  switch (card.eventId) {
    case 'path_arrest': {
      const { crime } = sim.state.player.paths;
      if (!crime.active && crime.joinedDay === undefined && !facingCase(sim) && !crimeOnFile(sim)) {
        // A card from an older save with nothing behind it.
        crime.charge = undefined;
        return 'Somebody reads the file, and then reads it again. There is nothing in it. They drive you home, and nobody can tell your family what it was about.';
      }
      const text = resolveArrest(sim, choiceId);
      // Keep the arrest, trial and later vetting tied to one case file, even on older saves where the
      // original crime did not create one. A charge can exist without proof; a conviction cannot.
      let linked = openCases(sim).find((item) => item.perpetratorIds.includes(sim.state.player.id));
      if (!linked) {
        linked = recordCrimeCase(sim, { crimeType: offenceName(sim), perpetratorIds: [sim.state.player.id] });
        setCaseStatus(sim, linked.caseId, 'charged');
      }
      // The plea comes straight after (the arrest card is at the front of the queue).
      sim.state.queue.splice(1, 0, trialCard(sim));
      return text;
    }
    case 'path_trial':
      return resolveTrial(sim, choiceId);
    case 'path_parole':
      return resolveParole(sim, choiceId);
    case 'path_score_call':
      return resolveScoreCall(sim, choiceId);
    case 'path_awards':
    case 'path_paparazzi':
    case 'path_sponsor':
    case 'path_viral':
    case 'path_fame_career_offer':
    case 'path_book_draft':
    case 'path_book_revision':
    case 'path_book_submission':
    case 'path_acting_scene':
    case 'path_fame_main_career':
      return resolveFameChoice(sim, card.eventId, choiceId);
    case 'path_scandal':
      return resolveScandal(sim, choiceId);
    case 'path_call_up': {
      if (choiceId === 'defer' && (sim.state.player.education.stage === 'university' || sim.rng.events.chance(0.25))) {
        sim.state.player.flags.push('deferred_service');
        return 'The tribunal accepts that your studies are of national importance, or at least that you are of no great importance to the Army. Deferred.';
      }
      return (choiceId === 'defer' ? 'Deferment refused. ' : '') + conscript(sim, canBeCalledUp(sim) ? 548 : undefined);
    }
    case 'path_draft': {
      if (choiceId === 'report') return conscript(sim);
      const p = sim.state.player;
      if (sim.rng.events.chance(0.4 + skill(sim, ['publicSpeaking', 'empathy']) * 0.2)) {
        p.flags.push('conscientious_objector');
        return 'The board hears you out and, to your surprise, believes you. Two years of alternative service in a hospital laundry follow. Some people never speak to you again; others quietly shake your hand.';
      }
      const c = p.paths.crime;
      c.convictions = (c.convictions ?? 0) + 1;
      fileConviction(sim, 'refusing_induction');
      imprison(sim, sim.rng.events.int(12, 30));
      return 'The board does not believe you. A federal court convicts you of refusing induction. Prison, and a record that will follow you longer than the war does.';
    }
    case 'path_wehrdienst': {
      if (choiceId === 'report') {
        const rule = militaryServiceRuleAt(sim.content.militaryRanks, sim.state.country, yearOfDay(sim.state.day));
        return conscript(sim, Math.round((rule?.months ?? 9) * 365.25 / 12));
      }
      sim.state.player.flags.push('conscientious_objector', 'zivildienst');
      return 'You write down why you will not carry a weapon and post it to the Federal Office for Civilian Service. The answer is a placement: the best part of a year on a hospital ward, emptying bedpans and learning the names of the people who will not leave. It is not nothing.';
    }
    case 'path_reengage': {
      if (choiceId === 'stay') return 'You sign. Somewhere a clerk files the form, and the next few years are spoken for.';
      dischargeMilitary(sim, 'leave');
      return 'You serve out the engagement and go. On the last day you salute the gate guard out of habit, and he salutes back out of kindness.';
    }
    case 'path_service_end': {
      const m = sim.state.player.paths.military;
      if (choiceId === 'sign_on') {
        m.conscript = false;
        m.serviceUntil = undefined;
        return 'You sign on. The sergeant looks almost pleased. Your service is no longer something that happened to you; it is what you do.';
      }
      dischargeMilitary(sim, 'demob');
      return 'You hand in your kit and catch the train home with a cheap suit, a travel warrant and two years you will tell stories about for the rest of your life.';
    }
    default:
      return '';
  }
}

export function imprison(sim: Sim, months: number): void {
  const s = sim.state;
  const p = s.player;
  const c = p.paths.crime;
  c.busy = 'prison';
  c.busyUntil = s.day + Math.round(months * 30.4);
  startPrison(sim);
  p.job = undefined;
  p.happiness = clamp(p.happiness - 20, 0, 100);
  p.stress = clamp(p.stress + 15, 0, 100);
  if (p.paths.military.active) dischargeMilitary(sim, 'conduct');
  if (p.paths.intelligence.active) leaveIntelligence(sim, 'convicted');
  if (p.paths.fame.active) nudge(p.paths.fame, { reputation: -25, heat: 30 });
}

function tickLicence(sim: Sim): Card | undefined {
  const c = paths(sim).crime; const licence = c.licence;
  if (!licence) return undefined;
  if (licence.monthsRemaining <= 0) {
    c.licence = undefined;
    if (!sim.state.player.flags.includes('licence_completed')) sim.state.player.flags.push('licence_completed');
    letter(sim, byRegion(sim.state.region, { uk: 'Probation Service', us: 'Division of Parole', de: 'Bewährungshilfe (probation service)' }), 'Licence completed', 'Your supervision period is complete. Keep this notice with your release papers.');
    return card(sim, 'path_prison', 'Licence completed', 'The final appointment is shorter than the others. You leave with the conditions discharged and a copy of the record.', { significance: 3 });
  }
  const month = ymdFromDay(sim.state.day); const ordinal = month.year * 12 + month.month - 1;
  // Give the player the whole current month to report. At the next month boundary, evaluate the previous month's
  // missed appointment while leaving the current month's check-in available in the Custody/People action list.
  if (ordinal <= licence.lastCheckInMonth + 1) return undefined;
  const missed = sim.rng.events.chance(clamp(0.12 + c.heat / 600 + licence.violations * 0.04, 0.05, 0.5));
  licence.lastCheckInMonth = ordinal - 1;
  if (missed) {
    licence.monthsRemaining = Math.max(0, licence.monthsRemaining - 1);
    licence.violations++;
    nudge(c, { heat: 10 });
    log(sim, { kind: 'system', title: 'A missed supervision appointment', text: 'The probation office records that you did not report when expected.', significance: 3, eventId: 'licence_missed_checkin' });
    return card(sim, 'path_prison', 'A missed appointment', 'The supervising officer leaves a message. You have one chance to explain before the missed check-in becomes a breach of licence.', { significance: 3, interrupt: 'danger' });
  }
  licence.monthsRemaining = Math.max(0, licence.monthsRemaining - 1);
  if (licence.monthsRemaining === 0) {
    c.licence = undefined;
    if (!sim.state.player.flags.includes('licence_completed')) sim.state.player.flags.push('licence_completed');
    letter(sim, byRegion(sim.state.region, { uk: 'Probation Service', us: 'Division of Parole', de: 'Bewährungshilfe (probation service)' }), 'Licence completed', 'Your supervision period is complete. Keep this notice with your release papers.');
    return card(sim, 'path_prison', 'Licence completed', 'The final appointment is shorter than the others. You leave with the conditions discharged and a copy of the record.', { significance: 3 });
  }
  return undefined;
}

function resolveTrial(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const p = s.player;
  const c = p.paths.crime;
  const severity = c.charge ?? c.heat;
  c.charge = undefined;
  const mods = trialModifiers(sim);
  const basis = evidenceAgainst(sim);
  let months = (2 + severity / 6 + (c.convictions ?? 0) * 4 + c.rank * 2) * mods.sentence;
  let acquitted = false;
  let note = '';
  if (choiceId === 'deal') {
    const named = informOn(sim);
    months *= 0.4;
    nudge(c, { standing: -25, heat: -10 });
    if (!p.flags.includes('informer')) p.flags.push('informer');
    note = `You give them ${named}. The prosecution is suddenly in a forgiving mood. Word of these things gets around.`;
  } else if (choiceId === 'plead_guilty') {
    months *= 0.66;
    note = 'You plead guilty and the judge takes it into account, in the tone of someone doing you a favour.';
  } else if (choiceId === 'fight') {
    acquitted = sim.rng.events.chance(acquittalOdds(sim, basis, mods.acquittal, skill(sim, ['intelligence', 'assertiveness', 'publicSpeaking']) * 0.2));
    if (!acquitted) months *= 1.4;
    note = acquitted && !canCharge(basis) ? 'The charge has no evidence or witness behind it. The prosecutor looks at an empty folder, and the court dismisses the case.' : acquitted ? 'Your barrister takes the prosecution case apart one witness at a time. The jury is out for less than an hour.' : 'The jury is out for a day and a half. Not guilty would have been quicker.';
  } else {
    acquitted = !canCharge(basis) || sim.rng.events.chance(0.55 + skill(sim, ['manipulation', 'assertiveness']) * 0.15);
    nudge(c, { heat: 15, standing: 5 });
    if (!acquitted) months = months * 1.8 + 6;
    note = acquitted ? 'The key witness develops a sudden and total loss of memory. The case collapses.' : 'The witness talks — to the police, about you, and about the visit. The judge adds a sentence for interfering with the course of justice.';
  }
  return concludeTrial(sim, months, acquitted, note, undefined, choiceId !== 'plead_guilty' && choiceId !== 'deal');
}

/**
 * A trial played as a courtroom_trial session (engine/bridges.ts): the module's verdict and sentence multiplier
 * replace the plea roll. Same sentencing rules as the card: lawyer, record and rank still shape the base term.
 */
export function resolveTrialSession(sim: Sim, outcome: { verdict: 'acquitted' | 'convicted' | 'settled'; sentenceMultiplier: number }, evidenceAvailable = true, caseId?: string): string {
  const c = paths(sim).crime;
  const severity = c.charge ?? c.heat;
  c.charge = undefined;
  const mods = trialModifiers(sim);
  let months = (2 + severity / 6 + (c.convictions ?? 0) * 4 + c.rank * 2) * mods.sentence;
  // A jury cannot convict on an empty folder, however badly the player performed.
  const evidence = evidenceAvailable && canCharge(evidenceAgainst(sim));
  if (outcome.verdict === 'acquitted' || (outcome.verdict === 'convicted' && !evidence)) {
    const note = evidence
      ? 'You hold the room. The prosecution case comes apart one exhibit at a time, and the jury is out for less than an hour.'
      : 'The charge has no evidence or witness behind it. The judge throws the case out.';
    return concludeTrial(sim, months, true, note, caseId);
  }
  const mult = clamp(outcome.sentenceMultiplier, 0.25, 2.5);
  if (outcome.verdict === 'settled') {
    months *= 0.66 * Math.min(1, mult + 0.2);
    return concludeTrial(sim, months, false, 'Halfway through, counsel come back from the corridor with an offer. You take the plea, and the judge takes it into account.', caseId);
  }
  months *= Math.max(1, mult);
  return concludeTrial(sim, months, false, 'You do what you can from the dock. The jury is out for a day and a half, and comes back with the word you were dreading.', caseId, true);
}

function concludeTrial(sim: Sim, baseMonths: number, acquitted: boolean, baseNote: string, caseId?: string, fought = false): string {
  // Read before the verdict closes the file.
  const threads = threadsOf({ item: facingCase(sim, caseId), incidents: evidenceAgainst(sim).incidents });
  const offence = offenceName(sim, caseId);
  const text = passSentence(sim, baseMonths, acquitted, baseNote, caseId, fought);
  logVerdict(sim, { offence, guilty: !acquitted, text, threads });
  return text;
}

function passSentence(sim: Sim, baseMonths: number, acquitted: boolean, baseNote: string, caseId?: string, fought = false): string {
  const s = sim.state;
  const p = s.player;
  const c = p.paths.crime;
  const youth = triedAsYouth(sim);
  const offence = offenceName(sim, caseId);
  const basis = evidenceAgainst(sim);
  const law = lawfulSentence(sim, baseMonths, basis.item?.crimeType ?? '', youth);
  const months = law.months;
  const note = acquitted ? baseNote : [baseNote, ...law.notes].join(' ');
  // Fight a killing charge under the player's own death penalty and lose, and the next card is the last but one.
  const condemned = !acquitted && fought && !youth && capital(s, basis.item?.crimeType ?? '', playerAge(sim));
  if (condemned) (s.ruler ??= { since: s.day, nextDay: s.day, seen: {}, taken: 0 }).condemned = { day: s.day, offence };
  if (!acquitted && basis.item?.crimeType === 'knife_possession') (sim.state.streets!.knife ??= { carrying: false, convictions: [], victims: [] }).convictions.push(s.day);
  // The file they were tried on is the one that closes, not simply the oldest with their name on it.
  const linkedCase = facingCase(sim, caseId);
  if (acquitted) {
    closeIncidents(sim, basis, linkedCase);
    if (linkedCase) setCaseStatus(sim, linkedCase.caseId, 'acquitted');
    nudge(c, { heat: -10 });
    p.stress = clamp(p.stress - 10, 0, 100);
    return `${note} You walk out of court a free ${p.sex === 'female' ? 'woman' : 'man'}, with the distinct impression that the detectives will be back.`;
  }
  const convictedCase = linkedCase ? setCaseStatus(sim, linkedCase.caseId, 'convicted', { sentenceYears: Math.max(0, Math.ceil(months / 12)), recordIds: [`record_${linkedCase.caseId}`] }) : undefined;
  if (convictedCase) convictedCase.youth = youth;
  else c.convictions = (c.convictions ?? 0) + 1;
  closeIncidents(sim, basis, linkedCase);
  if (!p.flags.includes('criminal_record')) p.flags.push('criminal_record');
  const seized = c.stash && c.stash.units > 0n ? c.stash : undefined;
  c.stash = money(p.money.currency, 0n);
  c.heat = 15;
  const share = seized && !youth && p.money.units > 0n ? confiscationShare(sim) : 0;
  const alsoTaken = share > 0 ? multiply(p.money, share) : undefined;
  if (alsoTaken) pay(sim, multiply(alsoTaken, -1));
  const seizedText = seized ? ` The ${cash(sim, seized)} in the stash is confiscated.${alsoTaken ? ` So is ${cash(sim, alsoTaken)} you cannot explain.` : ''}` : '';
  if (youth) return concludeYouth(sim, months, note, seizedText, offence);
  if (months <= 4 && (c.convictions ?? 0) === 1) {
    const fine = multiply(awe(sim), 2);
    addFine(sim, fine, { reason: `${offence} — court fine`, days: 28 });
    letter(sim, byRegion(s.region, { uk: "Magistrates' Court", us: 'Criminal Court of the City of New York', de: 'Amtsgericht Tiergarten' }), 'Notice of sentence', `You were convicted of ${offence} and fined ${cash(sim, fine)}, with a suspended sentence. Payment is due within 28 days; if it is not paid, costs are added and the court is told.`);
    return `${note} A fine of ${cash(sim, fine)} is due within 28 days, with a suspended sentence: no cell, but a record.${seizedText}`;
  }
  const whole = Math.max(3, Math.round(months));
  imprison(sim, whole);
  nudge(c, { standing: 8 }); // inside, you meet people
  const term = whole >= 24 ? `${Math.round(whole / 12)} years` : `${whole} months`;
  letter(sim, byRegion(s.region, { uk: 'Crown Court', us: 'Supreme Court of the State of New York', de: 'Landgericht Berlin' }), 'Notice of sentence', `You were convicted and sentenced to ${term} imprisonment.`);
  return `${note} The sentence is ${term}.${seizedText} The door of the van closes with a sound you will hear in your sleep.`;
}

/** Youth court (A-PT-03): appropriate adult, youth disposal by seriousness, small fine for the lightest cases. */
function concludeYouth(sim: Sim, months: number, note: string, seizedText: string, offence: string): string {
  const court = youthCourt(sim);
  const disposal = youthDisposal(sim, months);
  const beside = besideYou(sim);
  const withYou = beside ? `, with ${beside} present` : '';
  const parentsPay = playerAge(sim) < 18 ? ' that your parents pay' : '';
  if (months <= 4) {
    const fine = multiply(awe(sim), 0.5);
    addFine(sim, fine, { reason: `${offence} — youth fine`, days: 28, youth: true });
    letter(sim, court, 'Notice of sentence', `Convicted of ${offence} in the ${court}${withYou}. Disposal: ${disposal}, with a fine of ${cash(sim, fine)}${parentsPay}.`);
    return `${note} In the ${court}${beside ? `, with ${beside} beside you` : ''}, the offence is ${offence}. The ${disposal}: a small fine of ${cash(sim, fine)}${parentsPay}, and no custody.${seizedText}`;
  }
  if (months <= 12) {
    letter(sim, court, 'Notice of sentence', `Convicted of ${offence} in the ${court}${withYou}. Disposal: ${disposal} for 6 months.`);
    return `${note} In the ${court}, the offence is ${offence}. The ${disposal}: supervision for 6 months, no custody.${seizedText}`;
  }
  // The grave cases go past the ordinary ceiling, as they do for children.
  const youthMonths = Math.min(months > 60 ? 60 : 24, Math.max(3, Math.round(months)));
  letter(sim, court, 'Notice of sentence', `Convicted of ${offence} in the ${court}${withYou}. Disposal: ${disposal}, ${youthMonths} months.`);
  imprison(sim, youthMonths);
  return `${note} In the ${court}, the offence is ${offence}. The ${disposal}: ${youthMonths} months in youth custody.${seizedText}`;
}

function resolveScandal(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const f = s.player.paths.fame;
  if (choiceId === 'apologise') {
    nudge(f, { reputation: 6, standing: -12, heat: -25 });
    return 'You read a statement on the doorstep, choosing every word. It is not quite enough for your critics and slightly too much for your friends, which is how you know you got it about right.';
  }
  if (choiceId === 'ride') {
    if (sim.rng.events.chance(0.5)) {
      nudge(f, { reputation: -6, heat: -15 });
      return 'You say nothing. After a fortnight a cabinet minister does something worse and the reporters drift away from your gate.';
    }
    nudge(f, { reputation: -20, heat: 15 });
    return 'Your silence is read as arrogance, then as guilt. Each day brings a new angle, a new "friend", a new photograph.';
  }
  const costs = multiply(awe(sim), 6 + f.rank * 2);
  pay(sim, multiply(costs, -1));
  if (sim.rng.events.chance(0.4 + (f.reputation! - 50) / 200)) {
    nudge(f, { reputation: 12, heat: -20 });
    return `You sue, and win. The paper prints a retraction on page fourteen. Your lawyers cost ${cash(sim, costs)}, which the damages almost cover.`;
  }
  nudge(f, { reputation: -15, heat: 20 });
  return `You sue, and lose, at a cost of ${cash(sim, costs)}. Every detail is now a matter of public record, read out in court by a barrister enjoying himself.`;
}

/** Days until a busy spell ends (for the UI). */
export function busyDaysLeft(path: PathState, today: Day): number {
  return path.busyUntil === undefined ? 0 : Math.max(0, path.busyUntil - today);
}

export { PATH_LABELS };
