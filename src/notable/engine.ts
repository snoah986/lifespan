/**
 * Notable-careers engine: stat-linked entry, inbound outreach, load-managed training, tactical edges, board moves and
 * board-triggered scenarios.
 *
 * Every random draw here comes from the isolated `notable` stream, so scouting, injury rolls and scenario outcomes can
 * never shift event selection, NPC lives or any other simulation stream. The module is pure state-in/state-out apart
 * from the `Sim` it is handed; the UI only calls through `Game`.
 */
import { log } from '../engine/events';
import { money, neg, type Money } from '../engine/money';
import { minimumAge } from '../engine/ageRules';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import type { AttributeId } from '../engine/attributes';
import type { Day } from '../engine/calendar';
import { NOTABLE_CAREERS, STARTING_METRICS, notableCareer } from './careers';
import { joinFootball } from '../systems/football';
import {
  NOTABLE_CAREER_IDS,
  type EdgeDef,
  type NotableActionResult,
  type NotableCareerDef,
  type NotableCareerId,
  type NotableEffect,
  type NotableEntryResult,
  type NotableOutreach,
  type NotableScenarioRun,
  type NotableState,
  type NotableTrack,
  type ScenarioChoiceDef,
  type ScenarioDef,
  type TrainingModule,
} from './types';
import { byRegion } from '../world/countries';

export const LOAD_RED = 75;
export const LOAD_MAX = 100;
const TRAIN_GAP_DAYS = 5;
const REST_GAP_DAYS = 5;
const EDGE_DAYS = 21;

function newTrack(id: NotableCareerId, day: Day): NotableTrack {
  return {
    career: id,
    active: true,
    tier: 0,
    standing: 42,
    load: 0,
    coach: 0,
    entryDay: day,
    attempts: 1,
    training: {},
    cooldowns: {},
    wins: 0,
    losses: 0,
    setbacks: 0,
    metrics: { ...(STARTING_METRICS[id] ?? {}) },
  };
}

export function notableState(sim: Sim): NotableState {
  const state = sim.state;
  state.notable ??= { tracks: {}, scenarios: {} };
  state.notable.tracks ??= {};
  state.notable.scenarios ??= {};
  return state.notable;
}

export function trackOf(sim: Sim, id: NotableCareerId): NotableTrack | undefined {
  return sim.state.notable?.tracks?.[id];
}

export function activeTracks(sim: Sim): NotableTrack[] {
  return NOTABLE_CAREER_IDS.map((id) => trackOf(sim, id)).filter((t): t is NotableTrack => Boolean(t?.active));
}

export function careerDefinition(id: NotableCareerId): NotableCareerDef {
  return NOTABLE_CAREERS[id];
}

export function notableIdForTab(tab: string): NotableCareerId | undefined {
  switch (tab) {
    case 'football': return 'footballer';
    case 'service': return 'service';
    case 'politics': return 'politician';
    case 'law': return 'lawyer';
    case 'founder': return 'founder';
    case 'fame': return 'studio';
    case 'crown': return 'royalty';
    case 'crime': return 'syndicate';
    case 'finance': return 'finance';
    default: return undefined;
  }
}

export function activeCareerForTab(sim: Sim, tab: string): NotableCareerId | undefined {
  const id = notableIdForTab(tab);
  // A football scout entry now starts the real football system. Keep its notable track as the entry record,
  // but never send the player into the old parallel pitch workspace after the real club career exists.
  if (id === 'footballer' && sim.state.player.football) return undefined;
  return id && trackOf(sim, id)?.active ? id : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Entry

/** Why an entry scene cannot open now (undefined = it can). */
export function entryBlocked(sim: Sim, id: NotableCareerId): string | undefined {
  const def = NOTABLE_CAREERS[id];
  const state = sim.state;
  const track = trackOf(sim, id);
  if (track?.active) return 'You are already on this track.';
  const minAge = id === 'syndicate' ? minimumAge(sim, 'crimeOrganised') : def.minAge;
  if (playerAge(sim) < minAge) return `Opens at ${minAge}.`;
  if (id === 'footballer' && !state.player.football && playerAge(sim) > 25) return 'The playing window has closed. You can still build a life around sport in another role.';
  if (id === 'royalty' && !state.royalty?.active) return 'This track belongs to a royal birth or marriage.';
  if (track?.cooldownUntil && state.day < track.cooldownUntil) return `They will see you again from ${track.cooldownUntil - state.day} days.`;
  if (state.law?.disbarred && id === 'lawyer') return 'A disbarred lawyer does not practise again.';
  return undefined;
}

function attributeScore(sim: Sim, skills: AttributeId[] | undefined): number {
  if (!skills?.length) return 0;
  const total = skills.reduce((sum, id) => sum + (sim.state.player.attributes as Record<string, number>)[id]!, 0);
  return (total / skills.length) * 1.9;
}

function backgroundBonus(sim: Sim): number {
  const p = sim.state.player;
  let bonus = 0;
  if (p.socialClass === 'upper') bonus += 6;
  else if (p.socialClass === 'middle') bonus += 2;
  if (p.education.level >= 2) bonus += 5;
  else if (p.education.level === 1) bonus += 2;
  bonus += Math.min(6, (p.reputationTags?.length ?? 0) * 2);
  return bonus;
}

/** The stat-only projection shown beside each entry choice. Pure: it never draws from the RNG. */
export function entryProjection(sim: Sim, id: NotableCareerId, choiceId: string): number {
  const def = NOTABLE_CAREERS[id];
  const choice = def.entry.choices.find((c) => c.id === choiceId);
  if (!choice) return 0;
  return Math.round(42 + (choice.bonus ?? 0) + attributeScore(sim, choice.skills) + backgroundBonus(sim));
}

/** The score a single entry choice would produce. Deterministic apart from one isolated ±5 draw. */
export function entryScore(sim: Sim, id: NotableCareerId, choiceId: string): number {
  const def = NOTABLE_CAREERS[id];
  if (!def.entry.choices.some((c) => c.id === choiceId)) return 0;
  return entryProjection(sim, id, choiceId) + sim.rng.notable.int(-5, 5);
}

export function entryTier(def: NotableCareerDef, score: number): number {
  if (score >= def.entry.tier3) return 3;
  if (score >= def.entry.tier2) return 2;
  return 1;
}

/** Run an entry scene choice. A rejection sets a cooldown instead of starting the track. */
export function completeEntry(sim: Sim, id: NotableCareerId, choiceId: string): NotableEntryResult {
  const blocked = entryBlocked(sim, id);
  if (blocked) return { ok: false, accepted: false, tier: 0, score: 0, text: blocked };
  const def = NOTABLE_CAREERS[id];
  const state = notableState(sim);
  const score = entryScore(sim, id, choiceId);
  const attempts = (state.tracks[id]?.attempts ?? 0) + 1;
  if (score < def.entry.pass) {
    const cooldownUntil = sim.state.day + 60 + sim.rng.notable.int(0, 30);
    state.tracks[id] = {
      ...(state.tracks[id] ?? newTrack(id, sim.state.day)),
      active: false,
      attempts,
      cooldownUntil,
      lastResult: { day: sim.state.day, text: `${def.entry.kicker}: rejected.`, tone: 'bad' },
    };
    log(sim, {
      kind: 'milestone',
      title: `${def.label}: not this time`,
      text: `${def.entry.kicker} ends without an offer. The door reopens in about two months.`,
      significance: 2,
      eventId: `notable_reject_${id}`,
    });
    return {
      ok: true,
      accepted: false,
      tier: 0,
      score,
      text: rejectText(id, score),
      cooldownUntil,
    };
  }
  const tier = entryTier(def, score) - 1;
  state.tracks[id] = {
    ...(state.tracks[id] ?? newTrack(id, sim.state.day)),
    active: true,
    tier,
    attempts,
    cooldownUntil: undefined,
    standing: clamp(42 + tier * 8 + Math.round((score - 60) / 4), 20, 95),
    metrics: { ...(STARTING_METRICS[id] ?? {}) },
    lastResult: { day: sim.state.day, text: `${def.entry.kicker}: accepted.`, tone: 'good' },
  };
  activateExistingSystem(sim, id, tier);
  log(sim, {
    kind: 'milestone',
    title: `Into the ${def.label} track`,
    text: acceptText(id, tier, score),
    significance: 4,
    eventId: `notable_entry_${id}`,
  });
  return { ok: true, accepted: true, tier, score, text: acceptText(id, tier, score) };
}

/** Wire the meta-track into the system that already owns the deeper mechanics. */
function activateExistingSystem(sim: Sim, id: NotableCareerId, tier: number): void {
  const s = sim.state;
  // The notable football audition is the front door, not a second football career.
  // Once the scout says yes, continue in the same club/fixture engine used by school and matchday.
  if (id === 'footballer' && !s.player.football) {
    joinFootball(sim);
  }
  if (id === 'lawyer' && !s.law?.active) {
    s.law = { active: true, rank: Math.min(2, tier), firm: byRegion(s.region, { uk: 'Fountain Court Chambers', us: 'Hudson & Mercer LLP', de: 'Kanzlei Brandt & Kessler' }), reputation: 45 + tier * 6, ethics: 80, wins: 0, losses: 0, retainerWeeks: 0.6, disbarred: false, bribeExposure: 0 };
    s.player.flags.push('lawyer');
  }
  if (id === 'studio' && !s.player.paths.fame.active) {
    s.player.paths.fame.active = true;
    s.player.paths.fame.lane = 'music';
    s.player.paths.fame.joinedDay = s.day;
    s.player.paths.fame.fanbase = 5 + tier * 3;
    s.player.paths.fame.clout = 8 + tier * 4;
  }
  if (id === 'syndicate' && !s.player.paths.crime.active) {
    s.player.paths.crime.active = true;
    s.player.paths.crime.joinedDay = s.day;
    s.player.paths.crime.rank = tier;
  }
  if (id === 'service' && !s.service?.active && !s.player.paths.military.active) {
    s.player.paths.military.active = true;
    s.player.paths.military.joinedDay = s.day;
    s.player.paths.military.rank = tier;
    s.player.paths.military.track = 'officer';
  }
  if (id === 'politician' && !s.player.paths.fame.active) {
    s.player.paths.fame.active = true;
    s.player.paths.fame.joinedDay = s.day;
    s.player.paths.fame.clout = 5 + tier * 4;
  }
}

function rejectText(id: NotableCareerId, score: number): string {
  const lines: Record<NotableCareerId, string> = {
    footballer: 'The scout closes his notebook before the final whistle. “Not yet,” he says, which is kinder than the report.',
    service: 'The board thanks you for your time. The letter that follows is shorter than the interview.',
    politician: 'The shortlist is announced without your name. The chair wishes you luck with a smile that does not reach the eyes.',
    lawyer: 'The panel asks one more question, then another, and the pupillage goes to someone whose uncle knows the clerk.',
    founder: 'The partner closes the deck. “Too early for us.” The associate is already looking at the next calendar slot.',
    studio: 'The A&R nods along, then says the words every unsigned artist knows: “We’ll be in touch.”',
    royalty: 'The court is not impressed. The lesson is delivered by a private secretary with a folder.',
    syndicate: 'The table does not offer you the chair. One of the men writes down your face.',
    finance: 'The superday ends with a handshake and a rejection email timed for 6am.',
  };
  return `${lines[id]} (Score ${score}.)`;
}

function acceptText(id: NotableCareerId, tier: number, score: number): string {
  const rank = ['the ground floor', 'a fast start', 'a senior start'][tier] ?? 'a start';
  const lines: Record<NotableCareerId, string> = {
    footballer: `The scout wants you back for pre-season. You start at ${rank}.`,
    service: `The board passes you. You start at ${rank}, with a file and a training programme.`,
    politician: `The party approves you. You start at ${rank} with a seat at the next selection meeting.`,
    lawyer: `Chambers offers you a pupillage. You start at ${rank}.`,
    founder: `The round is yours. You start at ${rank} with money in the bank and a board to answer to.`,
    studio: `The label offers a development deal. You start at ${rank}.`,
    royalty: `The household formalises your role. You start at ${rank}.`,
    syndicate: `The table gives you the chair. You start at ${rank}.`,
    finance: `The desk offers you the job. You start at ${rank}.`,
  };
  return `${lines[id]} (Score ${score}.)`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Inbound outreach

function readiness(sim: Sim, id: NotableCareerId): number {
  const p = sim.state.player;
  const a = p.attributes as Record<string, number>;
  const avg = (ids: AttributeId[]) => ids.reduce((sum, key) => sum + a[key]!, 0) / ids.length;
  switch (id) {
    case 'footballer':
      return clamp(avg(['fitness', 'coordination', 'stamina']) * 4 + (p.football ? 10 + p.football.apps * 2 : 0), 0, 100);
    case 'service':
      return clamp(avg(['fitness', 'resilience', 'assertiveness']) * 4 + (p.paths.military.active ? 15 : 0), 0, 100);
    case 'politician': {
      const standing = sim.state.politics?.standing;
      return clamp(avg(['charisma', 'publicSpeaking', 'networking']) * 3 + (standing?.approval ?? 0) * 0.4 + (sim.state.politics?.office ? 15 : 0), 0, 100);
    }
    case 'lawyer':
      return clamp(avg(['intelligence', 'analytical', 'memory']) * 4 + (sim.state.law?.active ? 15 : 0), 0, 100);
    case 'founder':
      return clamp(avg(['creativity', 'analytical', 'mathAptitude']) * 4 + (sim.state.venture?.active ? 15 : 0), 0, 100);
    case 'studio':
      return clamp(avg(['charisma', 'creativity', 'appearance']) * 4 + (p.paths.fame.active ? 15 : 0), 0, 100);
    case 'royalty':
      return sim.state.royalty?.active ? 100 : 0;
    case 'syndicate': {
      const crime = p.paths.crime;
      return clamp(avg(['manipulation', 'courage', 'socialAwareness']) * 3 + crime.heat * 0.4 + (crime.active ? 10 : 0), 0, 100);
    }
    case 'finance':
      return clamp(avg(['mathAptitude', 'analytical', 'networking']) * 4 + (p.job?.careerId === 'analyst' ? 10 : 0), 0, 100);
  }
}

export function outreachReadiness(sim: Sim, id: NotableCareerId): number {
  return Math.round(readiness(sim, id));
}

const OUTREACH_SOURCES: Record<NotableCareerId, string> = {
  footballer: 'Chief scout, Premier League academy',
  service: 'Officer selection board',
  politician: 'Party whips’ office',
  lawyer: 'Head of chambers',
  founder: 'Partner, early-stage fund',
  studio: 'A&R, major label',
  royalty: 'Private secretary to the household',
  syndicate: 'The table',
  finance: 'Managing director, investment bank',
};

const OUTREACH_BODY: Record<NotableCareerId, string> = {
  footballer: 'A scout has been watching your last few games. There is a trial slot and a coach who wants to see you in person.',
  service: 'Your file has reached a selection board. They would like to talk about a commission — and the kind of work that does not appear on a CV.',
  politician: 'The whips have noticed your numbers in the constituency. There is a seat coming up and a conversation to be had first.',
  lawyer: 'A head of chambers has read about one of your cases. They are looking for someone junior with a future, and they are prepared to move quickly.',
  founder: 'An early-stage fund has seen your prototype. They want a meeting before the next partner meeting, not after it.',
  studio: 'An A&R scout has heard your demo through a friend of a friend. There is a studio slot on Thursday and a contract on the table.',
  royalty: 'The household would like a word about your public role. The diary is already being rearranged.',
  syndicate: 'The table has heard how you handled yourself. There is a chair, a test and a conversation about loyalty.',
  finance: 'A managing director has been given your name. The superday is next week and the desk has a seat to fill.',
};

function outreachTier(sim: Sim, id: NotableCareerId): number {
  const score = readiness(sim, id);
  return score >= 88 ? 2 : score >= 70 ? 1 : 0;
}

/** Weekly check: a scout, whip, VC or handler reaches out once the life crosses a realistic threshold. */
export function checkOutreach(sim: Sim): NotableOutreach | undefined {
  const state = notableState(sim);
  if (state.outreach) return state.outreach;
  if (state.lastCheck !== undefined && sim.state.day - state.lastCheck < 7) return undefined;
  state.lastCheck = sim.state.day;
  if (playerAge(sim) < 14) return undefined;
  const candidates: { item: NotableCareerId; weight: number }[] = [];
  for (const id of NOTABLE_CAREER_IDS) {
    const def = NOTABLE_CAREERS[id];
    if (trackOf(sim, id)?.active) continue;
    if (playerAge(sim) < def.minAge) continue;
    if (id === 'royalty' && !sim.state.royalty?.active) continue;
    const score = readiness(sim, id);
    if (score < 58) continue;
    candidates.push({ item: id, weight: score - 50 });
  }
  if (candidates.length === 0) return undefined;
  const pick = sim.rng.notable.weighted(candidates);
  const chance = clamp((readiness(sim, pick) - 40) / 120, 0.08, 0.65);
  if (!sim.rng.notable.chance(chance)) return undefined;
  const tier = outreachTier(sim, pick);
  const offer: NotableOutreach = {
    career: pick,
    day: sim.state.day,
    title: `${OUTREACH_SOURCES[pick]} is calling`,
    body: OUTREACH_BODY[pick],
    source: OUTREACH_SOURCES[pick],
    tier,
  };
  state.outreach = offer;
  return offer;
}

export function answerOutreach(sim: Sim, accept: boolean): NotableActionResult {
  const state = notableState(sim);
  const offer = state.outreach;
  if (!offer) return { ok: false, text: 'There is no offer waiting.' };
  state.outreach = undefined;
  if (!accept) {
    state.lastCheck = sim.state.day + 14;
    return { ok: true, text: 'You thank them for the call and leave the door where it was.', tone: 'neutral' };
  }
  const def = NOTABLE_CAREERS[offer.career];
  const existing = trackOf(sim, offer.career);
  const tier = clamp(offer.tier, 0, 2);
  state.tracks[offer.career] = {
    ...(existing ?? newTrack(offer.career, sim.state.day)),
    active: true,
    tier,
    attempts: (existing?.attempts ?? 0) + 1,
    cooldownUntil: undefined,
    standing: clamp(48 + tier * 8, 0, 100),
    metrics: { ...(STARTING_METRICS[offer.career] ?? {}) },
    lastResult: { day: sim.state.day, text: `${def.label}: recruited.`, tone: 'good' },
  };
  activateExistingSystem(sim, offer.career, tier);
  log(sim, {
    kind: 'milestone',
    title: `Recruited: ${def.label}`,
    text: `${OUTREACH_SOURCES[offer.career]} brings you in at a ${tier === 2 ? 'senior' : tier === 1 ? 'strong' : 'junior'} starting rung.`,
    significance: 4,
    eventId: `notable_outreach_${offer.career}`,
  });
  return { ok: true, text: `You accept. The ${def.title} board is now open.`, tone: 'good' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Load-managed training

export interface TrainingView {
  module: TrainingModule;
  uses: number;
  gain: number;
  locked?: string;
}

function weeksMoney(sim: Sim, weeks: number): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spendWeeks(sim: Sim, weeks: number): boolean {
  const cost = weeksMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, neg(cost));
  return true;
}

export function trainingViews(sim: Sim, id: NotableCareerId): TrainingView[] {
  const def = NOTABLE_CAREERS[id];
  const track = trackOf(sim, id);
  const state = sim.state;
  return def.training.map((module) => {
    const uses = track?.training[module.id] ?? 0;
    const gain = Math.max(1, Math.round(module.gain * Math.max(0.25, 1 - uses * 0.12) * (1 - (track?.standing ?? 0) / 160)));
    let locked: string | undefined;
    if (!track?.active) locked = 'Start this career first.';
    else if (playerAge(sim) < def.fullAge) locked = `The full training programme opens at ${def.fullAge}.`;
    else if (track.setbackUntil && state.day < track.setbackUntil) locked = `On the sidelines until ${track.setbackUntil - state.day} days from now.`;
    else if (track.coach < module.coach) locked = `Needs coach level ${module.coach}.`;
    else if ((track.cooldowns[`train:${module.id}`] ?? -Infinity) > state.day) locked = 'You have already run this session this week.';
    else if (track.load >= LOAD_MAX) locked = 'You are fully loaded. Rest first.';
    return { module, uses, gain, locked };
  });
}

/** Run one training module. Diminishing returns, a hard coach gate and a real red-zone injury/burnout roll. */
export function train(sim: Sim, id: NotableCareerId, moduleId: string): NotableActionResult {
  const def = NOTABLE_CAREERS[id];
  const module = def.training.find((m) => m.id === moduleId);
  const track = trackOf(sim, id);
  const state = sim.state;
  if (!module || !track?.active) return { ok: false, text: 'That session is not available.' };
  if (playerAge(sim) < def.fullAge) return { ok: false, text: `The full programme opens at ${def.fullAge}.` };
  if (track.setbackUntil && state.day < track.setbackUntil) return { ok: false, text: 'You are still recovering.' };
  if (track.coach < module.coach) return { ok: false, text: `You need coach level ${module.coach}.` };
  if ((track.cooldowns[`train:${moduleId}`] ?? -Infinity) > state.day) return { ok: false, text: 'You have already run this session this week.' };
  if (track.load >= LOAD_MAX) return { ok: false, text: 'You are fully loaded. Rest first.' };
  const uses = track.training[moduleId] ?? 0;
  const gain = Math.max(1, Math.round(module.gain * Math.max(0.25, 1 - uses * 0.12) * (1 - track.standing / 160)));
  track.training[moduleId] = uses + 1;
  track.cooldowns[`train:${moduleId}`] = state.day + TRAIN_GAP_DAYS;
  track.load = clamp(track.load + module.load, 0, LOAD_MAX);
  track.standing = clamp(track.standing + gain, 0, 100);
  track.lastResult = { day: state.day, text: `${module.label}: +${gain} standing, +${module.load} load.`, tone: 'good' };
  // Red zone: the more loaded you are, the more likely the body or the head says no.
  if (track.load >= LOAD_RED) {
    const risk = 0.12 + (track.load - LOAD_RED) / 110;
    if (sim.rng.notable.chance(risk)) {
      applySetback(sim, id, track);
      return { ok: true, text: setbackText(id, track), tone: 'bad' };
    }
  }
  return { ok: true, text: `${module.label} done. ${module.hint}`, tone: 'good' };
}

function applySetback(sim: Sim, id: NotableCareerId, track: NotableTrack): void {
  const days = 10 + sim.rng.notable.int(0, 10);
  track.setbacks += 1;
  track.load = LOAD_MAX;
  track.setbackUntil = sim.state.day + days;
  track.standing = clamp(track.standing - 4, 0, 100);
  const metrics: Record<string, number> = {
    footballer: { form: -12, club: -4 },
    service: { readiness: -12 },
    politician: { approval: -4 },
    lawyer: { fatigue: 15, winRate: -4 },
    founder: { product: -8, burn: 2 },
    studio: { clout: -5 },
    royalty: { favor: -4 },
    syndicate: { heat: 5 },
    finance: { stress: 12, pnl: -4 },
  }[id] ?? {};
  addMetrics(track, metrics);
  track.lastResult = { day: sim.state.day, text: setbackText(id, track), tone: 'bad' };
  log(sim, {
    kind: 'milestone',
    title: `Setback: ${NOTABLE_CAREERS[id].label}`,
    text: setbackText(id, track),
    significance: 3,
    eventId: `notable_setback_${id}`,
  });
}

function setbackText(id: NotableCareerId, track: NotableTrack): string {
  const lines: Record<NotableCareerId, string> = {
    footballer: 'A hamstring goes in the last drill. The physio’s face says three weeks before you ask.',
    service: 'The course breaks you down on the final tab. You are on light duties and the board has been told.',
    politician: 'You burn out on the third deferred division and the office starts cancelling meetings.',
    lawyer: 'The fatigue catches up in the middle of a bundle. The clerk sends you home.',
    founder: 'You ship a broken build while exhausted. The outage and the apology cost more than the feature.',
    studio: 'Your voice goes in the middle of a session. The release slips and the label notices.',
    royalty: 'The schedule catches up with you in public. The palace calls it exhaustion; the papers do not.',
    syndicate: 'A routine move goes wrong because you were tired. The heat rises and the table asks questions.',
    finance: 'The stress shows on the desk. Compliance signs you off for two weeks.',
  };
  void track;
  return lines[id];
}

export function youthPrep(sim: Sim, id: NotableCareerId): NotableActionResult {
  const def = NOTABLE_CAREERS[id];
  const track = trackOf(sim, id);
  if (!track?.active) return { ok: false, text: 'Start this career first.' };
  if (playerAge(sim) >= def.fullAge) return { ok: false, text: 'The full board is open now.' };
  if ((track.cooldowns['youth'] ?? -Infinity) > sim.state.day) return { ok: false, text: 'You have already done this week’s session.' };
  track.cooldowns.youth = sim.state.day + 7;
  track.standing = clamp(track.standing + 2, 0, 100);
  track.load = clamp(track.load + 4, 0, LOAD_MAX);
  track.lastResult = { day: sim.state.day, text: `${def.youth.title}: +2 standing. ${def.youth.hint}`, tone: 'good' };
  return { ok: true, text: track.lastResult.text, tone: 'good' };
}

export function rest(sim: Sim, id: NotableCareerId): NotableActionResult {
  const track = trackOf(sim, id);
  if (!track?.active) return { ok: false, text: 'Start this career first.' };
  if ((track.cooldowns.rest ?? -Infinity) > sim.state.day) return { ok: false, text: 'You have already taken your rest days this week.' };
  track.cooldowns.rest = sim.state.day + REST_GAP_DAYS;
  track.load = clamp(track.load - 28, 0, LOAD_MAX);
  const recovery = track.setbackUntil && sim.state.day >= track.setbackUntil ? (track.setbackUntil = undefined, true) : false;
  track.lastResult = { day: sim.state.day, text: recovery ? 'You are back to full training.' : `Rest days: load down to ${Math.round(track.load)}.`, tone: 'good' };
  return { ok: true, text: track.lastResult.text, tone: 'good' };
}

export function coachCost(sim: Sim, id: NotableCareerId): Money {
  const track = trackOf(sim, id);
  return weeksMoney(sim, 5 * ((track?.coach ?? 0) + 1));
}

export function hireCoach(sim: Sim, id: NotableCareerId): NotableActionResult {
  const track = trackOf(sim, id);
  if (!track?.active) return { ok: false, text: 'Start this career first.' };
  if (track.coach >= 3) return { ok: false, text: 'You already have the best people around you.' };
  if (!spendWeeks(sim, 5 * (track.coach + 1))) return { ok: false, text: 'You cannot cover the fee.' };
  track.coach += 1;
  track.standing = clamp(track.standing + 2, 0, 100);
  track.lastResult = { day: sim.state.day, text: `Coach level ${track.coach} unlocked. The ceiling rises.`, tone: 'good' };
  return { ok: true, text: track.lastResult.text, tone: 'good' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Tactical edges

export function edgeViews(sim: Sim, id: NotableCareerId) {
  const def = NOTABLE_CAREERS[id];
  const track = trackOf(sim, id);
  return def.edges.map((edge) => {
    const locked = !track?.active
      ? 'Start this career first.'
      : playerAge(sim) < def.fullAge
        ? `The full board opens at ${def.fullAge}.`
        : track.edge && (track.edgeUntil ?? 0) > sim.state.day
          ? 'An edge is already locked in.'
          : sim.state.player.money.units < weeksMoney(sim, edge.costWeeks).units
            ? 'You cannot cover the preparation cost.'
            : undefined;
    return { edge, locked };
  });
}

export function lockEdge(sim: Sim, id: NotableCareerId, edgeId: string): NotableActionResult {
  const def = NOTABLE_CAREERS[id];
  const edge = def.edges.find((e) => e.id === edgeId);
  const track = trackOf(sim, id);
  if (!edge || !track?.active) return { ok: false, text: 'That preparation is not available.' };
  if (playerAge(sim) < def.fullAge) return { ok: false, text: `The full board opens at ${def.fullAge}.` };
  if (track.edge && (track.edgeUntil ?? 0) > sim.state.day) return { ok: false, text: 'You already have one edge locked in.' };
  if (!spendWeeks(sim, edge.costWeeks)) return { ok: false, text: 'You cannot cover the preparation cost.' };
  track.edge = edge.id;
  track.edgeUntil = sim.state.day + EDGE_DAYS;
  track.lastResult = { day: sim.state.day, text: `${edge.label} locked in for the next milestone.`, tone: 'good' };
  return { ok: true, text: `Edge locked: ${edge.label}. It applies to your next scenario.`, tone: 'good' };
}

export function currentEdge(sim: Sim, id: NotableCareerId): EdgeDef | undefined {
  const track = trackOf(sim, id);
  if (!track?.edge) return undefined;
  if ((track.edgeUntil ?? 0) < sim.state.day) return undefined;
  return NOTABLE_CAREERS[id].edges.find((e) => e.id === track.edge);
}

// ---------------------------------------------------------------------------------------------------------------------
// Board moves

export function boardState(sim: Sim, id: NotableCareerId) {
  const def = NOTABLE_CAREERS[id];
  const track = trackOf(sim, id);
  return def.boards.map((action) => {
    let locked: string | undefined;
    if (!track?.active) locked = 'Start this career first.';
    else if (playerAge(sim) < def.fullAge) locked = `${def.youth.title} only until ${def.fullAge}.`;
    else if (track.setbackUntil && sim.state.day < track.setbackUntil) locked = 'You are recovering.';
    else if (action.minTier !== undefined && track.tier < action.minTier) locked = `Needs rung ${action.minTier + 1}.`;
    else if ((track.cooldowns[action.id] ?? -Infinity) > sim.state.day) locked = `Ready in ${track.cooldowns[action.id]! - sim.state.day} days.`;
    else if (action.costWeeks && sim.state.player.money.units < weeksMoney(sim, action.costWeeks).units) locked = 'You cannot cover the cost.';
    return { action, locked };
  });
}

export function boardAction(sim: Sim, id: NotableCareerId, actionId: string): NotableActionResult {
  const def = NOTABLE_CAREERS[id];
  const action = def.boards.find((a) => a.id === actionId);
  const track = trackOf(sim, id);
  if (!action || !track?.active) return { ok: false, text: 'That move is not available.' };
  if (playerAge(sim) < def.fullAge) return { ok: false, text: `${def.youth.title} only until ${def.fullAge}.` };
  if (track.setbackUntil && sim.state.day < track.setbackUntil) return { ok: false, text: 'You are recovering.' };
  if (action.minTier !== undefined && track.tier < action.minTier) return { ok: false, text: `That move needs rung ${action.minTier + 1}.` };
  if ((track.cooldowns[action.id] ?? -Infinity) > sim.state.day) return { ok: false, text: `That move is on cooldown for ${track.cooldowns[action.id]! - sim.state.day} more days.` };
  if (action.costWeeks && !spendWeeks(sim, action.costWeeks)) return { ok: false, text: 'You cannot cover the cost.' };
  track.cooldowns[action.id] = sim.state.day + action.cooldownDays;
  const failed = action.risk !== undefined && action.fail && sim.rng.notable.chance(action.risk);
  const outcome = failed ? action.fail! : action.success;
  applyEffect(sim, track, outcome.effect);
  track.lastResult = { day: sim.state.day, text: outcome.text, tone: failed ? 'bad' : 'good' };
  if (failed) track.losses += 1;
  else track.wins += 1;
  log(sim, {
    kind: 'milestone',
    title: `${def.label}: ${action.label}`,
    text: outcome.text,
    significance: failed ? 3 : 2,
    eventId: `notable_board_${id}_${action.id}`,
  });
  return { ok: true, text: outcome.text, tone: failed ? 'bad' : 'good' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Board-triggered scenarios

export function scenarioBlocked(sim: Sim, id: NotableCareerId, scenarioId: string): string | undefined {
  const def = NOTABLE_CAREERS[id];
  const scenario = def.scenarios.find((s) => s.id === scenarioId);
  const track = trackOf(sim, id);
  if (!scenario) return 'That scenario does not exist.';
  if (!track?.active) return 'Start this career first.';
  if (playerAge(sim) < def.fullAge) return `${def.youth.title} only until ${def.fullAge}.`;
  if (sim.state.notable?.scenarios[id]) return 'Finish the scenario already open.';
  if ((track.cooldowns[`scenario:${scenarioId}`] ?? -Infinity) > sim.state.day) return `Next window in ${track.cooldowns[`scenario:${scenarioId}`]! - sim.state.day} days.`;
  return undefined;
}

export function startScenario(sim: Sim, id: NotableCareerId, scenarioId: string): NotableActionResult {
  const blocked = scenarioBlocked(sim, id, scenarioId);
  if (blocked) return { ok: false, text: blocked };
  const scenario = NOTABLE_CAREERS[id].scenarios.find((s) => s.id === scenarioId)!;
  const state = notableState(sim);
  state.scenarios[id] = { career: id, scenario: scenario.id, day: sim.state.day, step: 0, edge: currentEdge(sim, id)?.id, choices: [] };
  return { ok: true, text: scenario.title, tone: 'neutral' };
}

export function scenarioRun(sim: Sim, id: NotableCareerId): { run: NotableScenarioRun; scenario: ScenarioDef; def: NotableCareerDef } | undefined {
  const run = sim.state.notable?.scenarios?.[id];
  if (!run || run.step !== 0) return undefined;
  const def = NOTABLE_CAREERS[id];
  const scenario = def.scenarios.find((s) => s.id === run.scenario);
  return scenario ? { run, scenario, def } : undefined;
}

function scenarioChoiceScore(sim: Sim, choice: ScenarioChoiceDef, run: NotableScenarioRun, track: NotableTrack): number {
  const edge = run.edge ? NOTABLE_CAREERS[track.career].edges.find((e) => e.id === run.edge) : undefined;
  const edgeBonus = edge?.bonus ?? 0;
  return Math.round(42 + attributeScore(sim, choice.skills) + edgeBonus + track.standing * 0.12 + sim.rng.notable.int(-7, 7));
}

export function resolveScenario(sim: Sim, id: NotableCareerId, choiceId: string): NotableActionResult {
  const open = scenarioRun(sim, id);
  const track = trackOf(sim, id);
  if (!open || !track) return { ok: false, text: 'No scenario is waiting.' };
  const choice = open.scenario.choices.find((c) => c.id === choiceId);
  if (!choice) return { ok: false, text: 'That choice is not on the board.' };
  if (choice.edgeOnly && open.run.edge !== choice.edgeOnly) return { ok: false, text: 'You did not prepare that option.' };
  const score = scenarioChoiceScore(sim, choice, open.run, track);
  const success = score >= 58;
  const outcome = success ? choice.success : choice.failure;
  applyEffect(sim, track, outcome.effect);
  if (success) track.wins += 1;
  else track.losses += 1;
  track.cooldowns[`scenario:${open.scenario.id}`] = sim.state.day + open.scenario.cooldownDays;
  track.edge = undefined;
  track.edgeUntil = undefined;
  const state = notableState(sim);
  delete state.scenarios[id];
  track.lastResult = { day: sim.state.day, text: outcome.text, tone: success ? 'good' : 'bad' };
  log(sim, {
    kind: 'milestone',
    title: `${open.scenario.label}: ${choice.label}`,
    text: outcome.text,
    significance: 4,
    eventId: `notable_scenario_${id}_${open.scenario.id}`,
  });
  return { ok: true, text: `${outcome.text} (${score})`, tone: success ? 'good' : 'bad' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Effects

function addMetrics(track: NotableTrack, delta: Record<string, number> | undefined): void {
  if (!delta) return;
  for (const [key, value] of Object.entries(delta)) {
    track.metrics[key] = clamp(track.metrics[key] ?? 0, -1_000_000, 1_000_000) + value;
  }
}

export function applyEffect(sim: Sim, track: NotableTrack, effect: NotableEffect): void {
  if (effect.standing) track.standing = clamp(track.standing + effect.standing, 0, 100);
  if (effect.load) track.load = clamp(track.load + effect.load, 0, LOAD_MAX);
  if (effect.moneyWeeks) addMoney(sim, weeksMoney(sim, effect.moneyWeeks));
  if (effect.tier) track.tier = clamp(track.tier + effect.tier, 0, 4);
  addMetrics(track, effect.metric);
  if (effect.heat) {
    track.metrics.heat = clamp((track.metrics.heat ?? 0) + effect.heat, 0, 100);
    const crime = sim.state.player.paths.crime;
    crime.heat = clamp(crime.heat + effect.heat, 0, 100);
  }
  if (effect.path) {
    const path = sim.state.player.paths[effect.path.id];
    if (effect.path.standing) path.standing = clamp(path.standing + effect.path.standing, 0, 100);
    if (effect.path.heat) path.heat = clamp(path.heat + effect.path.heat, 0, 100);
    if (effect.path.rank) path.rank = clamp(path.rank + effect.path.rank, 0, 20);
    if (effect.path.operations) path.operations += effect.path.operations;
  }
  if (effect.flag && !sim.state.player.flags.includes(effect.flag)) sim.state.player.flags.push(effect.flag);
}

// ---------------------------------------------------------------------------------------------------------------------
// Read helpers for the UI

export function notableSummary(sim: Sim, id: NotableCareerId) {
  const def = NOTABLE_CAREERS[id];
  const track = trackOf(sim, id);
  return {
    def,
    track,
    active: Boolean(track?.active),
    youth: playerAge(sim) < def.fullAge,
    edge: currentEdge(sim, id),
    telemetry: track ? def.telemetry(track, sim.state) : [],
  };
}

export function notableAgeBlock(sim: Sim, id: NotableCareerId): string | undefined {
  const def = NOTABLE_CAREERS[id];
  const minAge = id === 'syndicate' ? minimumAge(sim, 'crimeOrganised') : def.minAge;
  if (playerAge(sim) < minAge) return `Opens at ${minAge}.`;
  if (id === 'royalty' && !sim.state.royalty?.active) return 'Royal only.';
  return undefined;
}

export function allNotableIds(): readonly NotableCareerId[] {
  return NOTABLE_CAREER_IDS;
}

export { notableCareer, NOTABLE_CAREERS, NOTABLE_CAREER_IDS };
