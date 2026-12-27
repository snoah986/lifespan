/**
 * Deep fame (DECISIONS.md #71): five lanes, each with its own clickable career moves. The work you release earns
 * royalties, and there are contracts, agents, sponsorships, PR, paparazzi, rivals and awards.
 *
 *  - Lanes: Music, Acting and film, Sport, Online creator (from 1995), Author and TV personality. Choosing one is a
 *    free decision once you are on the path. Sport wants a sporting record or real fitness.
 *  - Works (singles, albums, films, books, videos…) get a quality score from skill, the minigame session (if played)
 *    and luck. Hits (75+) move standing and reputation more. Royalties halve every two years.
 *  - Contracts (a TV series, a season, a presenting job, a sponsorship) pay weekly for a year.
 *  - An agent takes 15% of fees, contracts and royalties, but gets better fees (×1.3) and better sponsorship offers.
 *  - Press: a publicist (scandal risk halved), interviews, going private, a public feud with a rival (an NPC).
 *    Monthly paparazzi and sponsorship offers arrive as cards with choices.
 *  - Awards season once a year: a nomination for last year's best work, attend or not, win or lose.
 * Pure: no DOM or React. Rolls use the `events` stream, names the `text` stream, people the `npc` stream.
 */
import { athleteForm, nudgeAthlete } from '../systems/footballPay';
import { addYears, yearOfDay, yearsBetween } from '../engine/calendar';
import { log } from '../engine/events';
import { mediaDistributionAt } from '../world/historicalRuntime';
import { compare, multiply, type Money } from '../engine/money';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { birthDayForAge, clamp, createNpc, isAlive, newId, weeklyWage, write, type Sim } from '../engine/sim';
import { createRng } from '../engine/rng';
import { recordCrimeCase, openCases } from '../engine/justiceLedger';
import { pace, tooSoon } from '../engine/pace';
import type { AttributeId } from '../engine/attributes';
import type { Card } from '../engine/state';
import { nudge } from './effects';
import { ensureScale, factionsOf } from './crimeScale';
import { awe, card, cash, letter, paths, pay, progress, roll, skill, yieldOf, type ActionDef, type PathPerformance } from './paths';
import type { FameCareerDeal, FameCareerKind, FameCareerPlan, FameCareerProject, FameLane, PathState } from './types';
import { cityName } from '../world/countries';
import { closeEmployment } from '../systems/workLife';

const AGENT_CUT = 0.15;

const LANE_IN: Record<FameLane, string> = { music: 'in music', acting: 'on stage and screen', sports: 'in sport', creator: 'online', author: 'as a writer' };

export const LANES: Record<FameLane, { label: string; attrs: AttributeId[]; from?: number }> = {
  music: { label: 'Music', attrs: ['creativity', 'charisma', 'coordination'] },
  acting: { label: 'Acting and film', attrs: ['charisma', 'appearance', 'empathy'] },
  sports: { label: 'Sport', attrs: ['fitness', 'coordination', 'stamina'] },
  creator: { label: 'Online creator', attrs: ['creativity', 'charisma', 'humour'], from: 1995 },
  author: { label: 'Author and TV personality', attrs: ['languageAptitude', 'creativity', 'publicSpeaking'] },
};

const fame = (sim: Sim) => paths(sim).fame;

/** Old saves have one `lane`; new lives may pursue more than one and keep `lane` as their headline lane. */
export function fameLanes(path: PathState): FameLane[] {
  const lanes = path.lanes ?? (path.lane ? [path.lane] : []);
  return [...new Set(lanes)];
}

export function hasFameLane(path: PathState, lane: FameLane): boolean {
  return fameLanes(path).includes(lane);
}

export type CreativeDealId = 'independent' | 'local_label' | 'major_label';
export interface CreativeProjectInput {
  format: string;
  genre: string;
  collaboratorId?: string;
  rollout: 'underground' | 'mainstream' | 'beef' | 'message';
  deal: CreativeDealId;
  platform?: string;
  marketingWeeks: number;
  audience: string;
  pr: 'protect' | 'provocative';
}

const CREATIVE_DEALS: Record<CreativeDealId, { label: string; advanceWeeks: number; royaltyShareBp: number; mastersOwner: 'artist' | 'label'; months: number; plain: string }> = {
  independent: { label: 'Do it yourself', advanceWeeks: 0, royaltyShareBp: 10_000, mastersOwner: 'artist', months: 0, plain: 'No advance. You pay the costs, keep the recording, and keep the money it earns.' },
  local_label: { label: 'Take the local label deal', advanceWeeks: 4, royaltyShareBp: 7_000, mastersOwner: 'artist', months: 12, plain: 'Four weeks of pay now. You keep the recording and 70% of its earnings for one year.' },
  major_label: { label: 'Take the big label deal', advanceWeeks: 12, royaltyShareBp: 3_500, mastersOwner: 'label', months: 60, plain: 'Twelve weeks of pay now. The label owns the recording and you get 35% for five years.' },
};

export interface CreativeDealOffer {
  id: CreativeDealId;
  label: string;
  cashNow: Money;
  royaltyPercent: number;
  mastersOwner: 'You' | 'Label';
  months: number;
  plain: string;
}

/** Plain deal cards with the real advance, share, ownership and term for the current pay level. */
export function creativeDealOffers(sim: Sim): CreativeDealOffer[] {
  return (Object.keys(CREATIVE_DEALS) as CreativeDealId[]).map((id) => {
    const deal = CREATIVE_DEALS[id];
    return { id, label: deal.label, cashNow: multiply(awe(sim), deal.advanceWeeks), royaltyPercent: deal.royaltyShareBp / 100, mastersOwner: deal.mastersOwner === 'artist' ? 'You' : 'Label', months: deal.months, plain: deal.plain };
  });
}

export interface CreativeCollaborator {
  id: string;
  name: string;
  role: string;
  relationship: number;
}

/** Only people already known to the character can be named on a release. */
export function creativeCollaborators(sim: Sim): CreativeCollaborator[] {
  return Object.values(sim.state.npcs).filter((npc) => isAlive(npc) && npc.metDay <= sim.state.day && npc.relationship >= 0 && /music|rapper|singer|producer|director|actor|artist|engineer|writer|publisher|literary agent/i.test(npc.occupation ?? ''))
    .sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id))
    .slice(0, 12)
    .map((npc) => ({ id: npc.id, name: `${npc.firstName} ${npc.surname}`, role: npc.occupation ?? 'artist', relationship: npc.relationship }));
}

/** Era-specific release outlets. The content pack stops an old life from offering a modern platform. */
export function musicReleasePlatforms(sim: Sim): string[] {
  const yearNow = yearOfDay(sim.state.day);
  return sim.content.musicScenes.find((pack) => pack.city === sim.state.city)?.scenes.find((scene) => yearNow >= scene.from && yearNow <= (scene.to ?? 9999))?.platforms ?? (yearNow < 1950 ? ['local radio', 'record shops'] : ['local radio', 'record shops']);
}

const FORMAT_LANES: Record<FameLane, readonly string[]> = {
  music: ['single', 'mixtape', 'album', 'tour'],
  acting: ['film', 'TV series'],
  sports: ['documentary', 'highlight film'],
  creator: ['creator drop', 'video series'],
  author: ['book', 'TV series'],
};

/** What this kind of public life puts out. */
export const creativeFormats = (sim: Sim): readonly string[] => {
  const f = fame(sim);
  return f.active ? [...new Set(fameLanes(f).flatMap((lane) => FORMAT_LANES[lane]))] : [];
};

function applyCreativeProjectPlan(sim: Sim, input: CreativeProjectInput): { ok: boolean; text: string } {
  const f = fame(sim);
  if (!f.active || !fameLanes(f).length) return { ok: false, text: 'Choose a public career first.' };
  if (!creativeFormats(sim).includes(input.format)) return { ok: false, text: 'That project does not fit a career you have chosen.' };
  if (!['underground', 'mainstream', 'beef', 'message'].includes(input.rollout) || !['protect', 'provocative'].includes(input.pr)) return { ok: false, text: 'Choose a rollout and press plan from the list.' };
  if (sim.state.creativeProject) return { ok: false, text: 'Finish or clear the plan already on the desk first.' };
  const collaborator = input.collaboratorId ? sim.state.npcs[input.collaboratorId] : undefined;
  if (input.collaboratorId && (!collaborator || !isAlive(collaborator) || collaborator.relationship < 0 || !creativeCollaborators(sim).some((x) => x.id === collaborator.id))) return { ok: false, text: 'Choose somebody you know who is still willing to work with you.' };
  const platforms = musicReleasePlatforms(sim);
  if (f.lane === 'music' && input.platform && !platforms.includes(input.platform)) return { ok: false, text: 'That outlet is not around yet.' };
  const offer = CREATIVE_DEALS[input.deal];
  if (!offer) return { ok: false, text: 'That deal is not on the table.' };
  const marketingWeeks = Number.isFinite(input.marketingWeeks) ? Math.round(clamp(input.marketingWeeks, 0, 20)) : 0;
  const term = offer.months ? sim.state.day + offer.months * 30 : undefined;
  sim.state.creativeProject = {
    format: input.format,
    genre: input.genre.trim().slice(0, 40) || 'your own sound',
    collaborator: collaborator ? `${collaborator.firstName} ${collaborator.surname}` : '',
    ...(collaborator ? { collaboratorId: collaborator.id } : {}),
    rollout: input.rollout,
    deal: input.deal === 'independent' ? 'independent' : 'label',
    dealOffer: input.deal,
    rights: offer.mastersOwner === 'artist' ? 'retain' : 'cash',
    royaltyShareBp: offer.royaltyShareBp,
    mastersOwner: offer.mastersOwner,
    ...(term !== undefined ? { contractUntil: term } : {}),
    ...(input.platform ? { platform: input.platform } : {}),
    marketing: 0,
    marketingWeeks,
    audience: input.audience.trim().slice(0, 40) || 'people who might listen',
    pr: input.pr,
  };
  const advance = multiply(awe(sim), offer.advanceWeeks);
  if (advance.units > 0n) pay(sim, advance);
  const text = `${offer.label}. ${offer.plain}${collaborator ? ` ${collaborator.firstName} ${collaborator.surname} is on the project.` : ''}`;
  log(sim, { kind: 'milestone', title: 'Release plan agreed', text, significance: 2, eventId: 'creative_project_plan', ...(collaborator ? { npcIds: [collaborator.id] } : {}) });
  return { ok: true, text };
}

registerActionHandler('fame', 'plan_creative_project', (sim, request) => {
  const input = request.inputs as unknown as CreativeProjectInput;
  const result = applyCreativeProjectPlan(sim, input);
  return { ok: result.ok, outcome: result.ok ? 'project_planned' : 'project_blocked', text: result.text, inbox: { title: 'Release plan', text: result.text, tone: result.ok ? 'neutral' : 'warning', importance: 2 } };
});

/** UI-facing planner entry point; saves a durable plan through the shared action flow. */
export function resolveCreativeProjectPlan(sim: Sim, input: CreativeProjectInput): string {
  const inputs = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Record<string, string | number | boolean>;
  const result = resolveAction(sim, { system: 'fame', kind: 'plan_creative_project', actor: { type: 'player' }, origin: 'player_choice', inputs, stream: 'events' });
  return result.outcome?.text ?? '';
}

const CAREER_DEALS: Record<FameCareerDeal, { shareBp: number; owner: 'artist' | 'label'; months: number; advanceWeeks: number }> = {
  independent: { shareBp: 10_000, owner: 'artist', months: 0, advanceWeeks: 0 },
  small: { shareBp: 7_000, owner: 'artist', months: 12, advanceWeeks: 4 },
  major: { shareBp: 3_500, owner: 'label', months: 60, advanceWeeks: 12 },
};

export interface FameCareerPlanInput {
  lane: 'acting' | 'author';
  kind: FameCareerKind;
  subject: string;
  deal: FameCareerDeal;
  collaboratorId?: string;
}

export interface FameCareerDealOffer {
  id: FameCareerDeal;
  label: string;
  cashNow: Money;
  sharePercent: number;
  rights: 'You keep them' | 'Studio or publisher owns them';
  months: number;
  plain: string;
}

/** Plain terms for book and screen work. No advance is free money: it comes with a smaller share or lost rights. */
export function fameCareerDealOffers(sim: Sim, lane: 'acting' | 'author'): FameCareerDealOffer[] {
  const subject = lane === 'author' ? 'publisher' : 'studio';
  return (Object.keys(CAREER_DEALS) as FameCareerDeal[]).map((id) => {
    const deal = CAREER_DEALS[id];
    const label = id === 'independent' ? 'Do it yourself' : id === 'small' ? `Take a small ${subject} deal` : `Take the big ${subject} deal`;
    return {
      id,
      label,
      cashNow: multiply(awe(sim), deal.advanceWeeks),
      sharePercent: deal.shareBp / 100,
      rights: deal.owner === 'artist' ? 'You keep them' : 'Studio or publisher owns them',
      months: deal.months,
      plain: id === 'independent'
        ? 'No advance. You cover the costs and keep the rights and earnings.'
        : id === 'small'
          ? `Four weeks of pay now, your rights stay yours, and you keep 70% for one year.`
          : `Twelve weeks of pay now, but the ${subject} owns the rights for five years and you keep 35% of earnings.`,
    };
  });
}

function applyFameCareerPlan(sim: Sim, input: FameCareerPlanInput): { ok: boolean; text: string } {
  const f = fame(sim);
  if (!f.active || !hasFameLane(f, input.lane)) return { ok: false, text: `Choose ${input.lane === 'acting' ? 'acting' : 'writing'} first.` };
  if ((input.lane === 'author' && input.kind !== 'book') || (input.lane === 'acting' && input.kind === 'book')) return { ok: false, text: 'That project does not fit this career.' };
  if (!CAREER_DEALS[input.deal]) return { ok: false, text: 'Choose one of the listed deals.' };
  if ((f.careerProjects ?? []).some((project) => project.lane === input.lane) || f.careerPlan?.lane === input.lane) return { ok: false, text: 'There is already a plan or project in this lane.' };
  const collaborator = input.collaboratorId ? sim.state.npcs[input.collaboratorId] : undefined;
  if (input.collaboratorId && (!collaborator || !isAlive(collaborator) || collaborator.relationship < 0 || !creativeCollaborators(sim).some((person) => person.id === collaborator.id))) return { ok: false, text: 'Choose a living collaborator you know and trust.' };
  f.careerPlan = { lane: input.lane, kind: input.kind, subject: input.subject.trim().slice(0, 80) || (input.lane === 'author' ? 'a story from your life' : 'a screen role'), deal: input.deal, ...(collaborator ? { collaboratorId: collaborator.id } : {}), plannedDay: sim.state.day };
  const offer = fameCareerDealOffers(sim, input.lane).find((deal) => deal.id === input.deal)!;
  const text = `${offer.label}: ${offer.plain}${collaborator ? ` ${collaborator.firstName} ${collaborator.surname} is attached.` : ''}`;
  log(sim, { kind: 'milestone', title: 'Project plan saved', text, significance: 2, eventId: 'fame_career_plan', ...(collaborator ? { npcIds: [collaborator.id] } : {}) });
  return { ok: true, text };
}

registerActionHandler('fame', 'plan_career_project', (sim, request) => {
  const result = applyFameCareerPlan(sim, request.inputs as unknown as FameCareerPlanInput);
  return { ok: result.ok, outcome: result.ok ? 'career_plan_saved' : 'career_plan_blocked', text: result.text, inbox: { title: 'Career project plan', text: result.text, tone: result.ok ? 'neutral' : 'warning' } };
});

/** UI-facing planner entry point. Plans use the same action record and Inbox as other Fame choices. */
export function resolveFameCareerPlan(sim: Sim, input: FameCareerPlanInput): string {
  const inputs = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Record<string, string | number | boolean>;
  const result = resolveAction(sim, { system: 'fame', kind: 'plan_career_project', actor: { type: 'player' }, origin: 'player_choice', inputs, stream: 'events' });
  return result.outcome?.text ?? '';
}

export interface FameCareerProjectView {
  id: string;
  lane: 'acting' | 'author';
  kind: FameCareerKind;
  title: string;
  subject: string;
  stage: FameCareerProject['stage'];
  nextStepDay: number;
  deal: FameCareerDeal;
  royaltySharePercent: number;
  rights: 'You keep them' | 'Studio or publisher owns them';
  contractUntil?: number;
}

/** Safe page data; the internal project-quality value and hidden player traits never leave the engine. */
export function fameCareerProjects(sim: Sim): FameCareerProjectView[] {
  return (fame(sim).careerProjects ?? []).map(({ id, lane, kind, title, subject, stage, nextMilestoneDay, deal, royaltyShareBp, mastersOwner, contractUntil }) => ({
    id, lane, kind, title, subject, stage, nextStepDay: nextMilestoneDay, deal, royaltySharePercent: royaltyShareBp / 100,
    rights: mastersOwner === 'artist' ? 'You keep them' : 'Studio or publisher owns them',
    ...(contractUntil !== undefined ? { contractUntil } : {}),
  }));
}
const year = (sim: Sim) => yearOfDay(sim.state.day);

const TIERS = ['Unknown', 'Local name', 'Rising name', 'Household name', 'Star', 'Legend'] as const;
const TIER_PERKS: readonly string[][] = [
  ['Nobody knows your face yet.'],
  ['A free drink now and then.', 'People in your own postcode ask for a photograph.'],
  ['A table by the door.', 'Your calls get returned the same day.'],
  ['Brands pay for a photograph.', 'A driver who knows the back ways.', 'Interviewers stop mispronouncing your name.'],
  ['Your name sells the room.', 'Security at the door, and a gate at home.'],
  ['A street named after the noise you made.', 'Every decade has to explain you to the next one.'],
];

/** What the public thinks it knows you for. */
export interface FameProfile {
  tier: number;
  tierLabel: string;
  knownFor: string;
  love: number;
  loveWord: string;
  heatWord: string;
  perks: string[];
  pressure: string;
  credibility: number;
  brandImage: 'clean' | 'edgy' | 'outlaw';
}

/** The read a player gets in the Fame panel: tier, what they are known for, love vs heat, perks and pressure. */
export function fameProfile(sim: Sim): FameProfile {
  const f = fame(sim);
  const tier = Math.max(0, Math.min(TIERS.length - 1, Math.round(((f.rank ?? 0) * 1.6 + (f.fanbase ?? 0) / 25 + (f.clout ?? 0) / 40) / 1.6)));
  const love = Math.round(f.love ?? 50);
  const brandImage = f.brandImage ?? (f.villain ? 'outlaw' : love >= 65 && f.heat < 35 ? 'clean' : 'edgy');
  const knownFor = (f.scandals ?? 0) >= 3 && (f.reputation ?? 50) < 42
    ? 'Scandal and drama'
    : f.lane
      ? LANES[f.lane].label
      : (sim.state.business?.companies?.some((c) => c.playerManaged && c.status !== 'exited') ?? false)
        ? 'Business and hustle'
        : sim.state.player.office || sim.state.player.flags.includes('politician')
          ? 'Public life'
          : 'Nothing yet';
  return {
    tier,
    tierLabel: TIERS[tier]!,
    knownFor,
    love,
    loveWord: love >= 70 ? 'Adored' : love >= 50 ? 'Liked' : love >= 30 ? 'Divisive' : 'Loathed',
    heatWord: f.heat >= 70 ? 'Wall-to-wall press' : f.heat >= 40 ? 'Regular attention' : f.heat >= 15 ? 'Occasional photographers' : 'Quiet',
    perks: [...TIER_PERKS[tier]!],
    pressure: f.heat >= 70 ? 'No privacy at all. Every mistake is a headline.' : f.heat >= 40 ? 'The press know where you drink.' : f.heat >= 15 ? 'A photographer outside, now and then.' : 'You can still walk to the shop unnoticed.',
    credibility: Math.round(f.credibility ?? 55),
    brandImage,
  };
}

function platform(sim: Sim): string {
  const y = year(sim);
  return y >= 2012 ? 'social feeds' : y >= 2005 ? 'video channel' : 'website';
}

/** Put someone on the fame path in a lane (school scouting, a straight-to-music choice): rank 0, a small start. */
export function joinFameLane(sim: Sim, lane: FameLane, reason?: string): void {
  const f = fame(sim);
  if (!f.active) {
    f.active = true;
    f.joinedDay = sim.state.day;
    f.rankSince = sim.state.day;
  }
  f.lane = lane;
  f.lanes = fameLanes(f).includes(lane) ? fameLanes(f) : [...fameLanes(f), lane];
  f.standing = Math.max(f.standing, 12);
  f.fanbase = Math.max(f.fanbase ?? 0, 4);
  f.love ??= 50;
  f.credibility ??= 55;
  log(sim, { kind: 'milestone', title: LANES[lane].label, text: reason ?? `Set out to make a name ${LANE_IN[lane]}.`, significance: 3, eventId: 'fame_lane' });
}

/** After the agent's cut (if any). */
function net(f: PathState, m: Money): Money {
  return f.agent ? multiply(m, 1 - f.agent.cut) : m;
}

// ---------------------------------------------------------------------------------------------------------------------
// Works and contracts

interface MoveDef {
  id: string;
  lane: FameLane;
  rank: number;
  label: (sim: Sim) => string;
  hint: string;
  /** What gets made, if anything (a work earns royalties). */
  work?: { kind: string; royaltyWeeks: number };
  /** A fixed-term contract instead (weekly fee for a year). */
  contract?: { kind: string; weekly: number };
  /** One-off fee in weeks of average earnings (× rank + 1). */
  fee: number;
  standing: number;
  heat: number;
  /** Chance of injury (sport). */
  danger?: number;
}

const TITLES: Record<string, readonly string[]> = {
  single: ['Paper Moon', 'Last Bus Home', 'Northern Line', 'Coat of Many Weathers', 'Saturday Girl', 'Borrowed Light', 'Concrete Summer', 'Slow Burn'],
  album: ['Late Trains', 'The Long Room', 'Hinterland', 'Small Hours', 'Half Term', 'Signal Box', 'Weathervane'],
  film: ['The Quiet Quarter', 'A Room on Fournier Street', 'Low Tide', 'The Clerk', 'Night Ferry', 'Dead Reckoning'],
  book: ['The Allotment', 'What the Lodger Saw', 'Second Post', 'A Short History of Rain', 'The Understudy', 'Margin of Error'],
  video: ['A Week in My Life', 'Trying Every Bus Route', 'Reading Your Letters', 'The Kitchen Experiment', 'Answering the Hard Questions'],
};

const FOOTBALL_OWNS = new Set(['fame_big_match', 'fame_season', 'fame_transfer']);

const MOVES: readonly MoveDef[] = [
  // Music
  { id: 'fame_single', lane: 'music', rank: 0, label: () => 'Record and release a single', hint: 'Three minutes, one shot at the radio.', work: { kind: 'single', royaltyWeeks: 0.3 }, fee: 0.4, standing: 14, heat: 3 },
  { id: 'fame_album', lane: 'music', rank: 1, label: () => 'Make an album', hint: 'Months in a studio. A record that lasts, or one that doesn’t.', work: { kind: 'album', royaltyWeeks: 0.8 }, fee: 1.2, standing: 22, heat: 5 },
  { id: 'fame_domestic_tour', lane: 'music', rank: 1, label: () => 'Book a domestic tour', hint: 'A run of halls and clubs. Build an audience town by town.', fee: 3.5, standing: 20, heat: 6 },
  { id: 'fame_world_tour', lane: 'music', rank: 3, label: () => 'Play a world tour', hint: 'Arenas, airports, hotel ceilings. Huge money and huge momentum.', fee: 8, standing: 30, heat: 12 },
  // Acting
  { id: 'fame_audition', lane: 'acting', rank: 0, label: () => 'Go to auditions', hint: 'Read for parts. Most say no; one yes changes everything.', fee: 0.2, standing: 12, heat: 2 },
  { id: 'fame_film', lane: 'acting', rank: 2, label: () => 'Take a film role', hint: 'A real part in a real picture. Royalties if it lasts.', work: { kind: 'film', royaltyWeeks: 0.6 }, fee: 3, standing: 24, heat: 8 },
  { id: 'fame_series', lane: 'acting', rank: 1, label: () => 'Sign for a TV series', hint: 'A year of steady weekly money and your face in every living room.', contract: { kind: 'series', weekly: 0.8 }, fee: 0, standing: 16, heat: 6 },
  // Sport
  { id: 'fame_big_match', lane: 'sports', rank: 0, label: () => 'Play the big match', hint: 'The fixture everyone watches. Make the highlights, or the injury list.', fee: 0.5, standing: 18, heat: 4, danger: 0.08 },
  { id: 'fame_season', lane: 'sports', rank: 1, label: () => 'Sign a season contract', hint: 'A year’s wages for a year’s football, or cricket, or whatever you are good at.', contract: { kind: 'season', weekly: 1.2 }, fee: 0, standing: 14, heat: 4 },
  { id: 'fame_transfer', lane: 'sports', rank: 2, label: () => 'Negotiate a transfer', hint: 'A bigger club, a signing fee, and a fan base that has not decided about you yet.', fee: 6, standing: 20, heat: 10 },
  // Creator
  { id: 'fame_upload', lane: 'creator', rank: 0, label: (sim) => `Post to your ${platform(sim)}`, hint: 'Something new for the people who follow you. Algorithms are fickle.', work: { kind: 'video', royaltyWeeks: 0.15 }, fee: 0.1, standing: 12, heat: 3 },
  { id: 'fame_livestream', lane: 'creator', rank: 1, label: () => 'Go live', hint: 'Hours of unedited you. Loyal followers love it; one slip is forever.', fee: 0.6, standing: 16, heat: 7 },
  { id: 'fame_collab', lane: 'creator', rank: 2, label: () => 'Do a brand collaboration', hint: 'A paid partnership: good money, a few followers lost.', fee: 4, standing: 10, heat: 4 },
  // Author / TV
  { id: 'fame_book', lane: 'author', rank: 0, label: () => 'Write a book', hint: 'Months alone with a manuscript. Books outlast their authors.', work: { kind: 'book', royaltyWeeks: 0.5 }, fee: 0.6, standing: 16, heat: 2 },
  { id: 'fame_tv_appearance', lane: 'author', rank: 1, label: () => 'Appear on a talk show', hint: 'Seven minutes on a sofa, an anecdote polished to a shine.', fee: 0.5, standing: 14, heat: 6 },
  { id: 'fame_present', lane: 'author', rank: 2, label: () => 'Present a TV series', hint: 'A year in front of the camera on someone else’s format.', contract: { kind: 'presenting', weekly: 1 }, fee: 0, standing: 16, heat: 6 },
];

function quality(sim: Sim, lane: FameLane, perf?: PathPerformance): number {
  const schooling = sim.state.player.schooling;
  // Relevant study gives trained creators a modest edge; formal education should help media work
  // without overwhelming skill, performance, or the random quality roll.
  const educationBonus = lane === 'author' && schooling?.major === 'media' ? 6
    : lane === 'acting' && schooling?.clubs?.drama !== undefined ? 3
      : lane === 'music' && schooling?.clubs?.music !== undefined ? 3
        : 0;
  const base = 40 + skill(sim, LANES[lane].attrs) * 30 + educationBonus + (perf ? (perf.score - 0.5) * 40 : 0) + (sim.rng.events.next() - 0.5) * 30;
  return Math.round(clamp(base + (fame(sim).mastery ?? 0), 0, 100));
}

function planFor(sim: Sim, lane: 'acting' | 'author', kind: FameCareerKind, source: FameCareerProject['source']): FameCareerPlan {
  const f = fame(sim);
  if (f.careerPlan?.lane === lane && f.careerPlan.kind === kind) return f.careerPlan;
  const old = sim.state.creativeProject;
  if (old && old.format.toLowerCase().includes(kind)) {
    const deal: FameCareerDeal = old.dealOffer === 'major_label' ? 'major' : old.dealOffer === 'local_label' ? 'small' : 'independent';
    return { lane, kind, subject: old.genre, deal, ...(old.collaboratorId ? { collaboratorId: old.collaboratorId } : {}), plannedDay: sim.state.day };
  }
  return { lane, kind, subject: lane === 'author' ? 'a story from your life' : 'a screen role', deal: source === 'audition' ? 'small' : 'independent', plannedDay: sim.state.day };
}

function createCareerProject(sim: Sim, lane: 'acting' | 'author', kind: FameCareerKind, stage: FameCareerProject['stage'], source: FameCareerProject['source'], perf?: PathPerformance): FameCareerProject {
  const plan = planFor(sim, lane, kind, source);
  const deal = CAREER_DEALS[plan.deal];
  const titles = TITLES[kind] ?? TITLES.book!;
  const collaborator = plan.collaboratorId ? sim.state.npcs[plan.collaboratorId] : undefined;
  const project: FameCareerProject = {
    id: newId(sim, `fame-${kind}`), lane, kind, stage,
    title: sim.rng.text.pick(titles), subject: plan.subject,
    source, deal: plan.deal, startedDay: sim.state.day,
    nextMilestoneDay: sim.state.day + (kind === 'book' ? 30 : stage === 'offer' ? 0 : 60),
    quality: quality(sim, lane, perf), royaltyShareBp: deal.shareBp, mastersOwner: deal.owner,
    ...(deal.months > 0 ? { contractUntil: sim.state.day + deal.months * 30 } : {}),
    ...(collaborator && isAlive(collaborator) ? { collaboratorId: collaborator.id } : {}),
  };
  return project;
}

function projectOfferCard(sim: Sim, project: FameCareerProject): Card {
  const agent = fame(sim).agent;
  if (project.lane === 'author') {
    return {
      ...card(sim, 'path_fame_career_offer', 'A publisher is interested', `A publisher has read the early pages of “${project.title}”. They offer a modest advance and 70% of earnings for one year; you keep the rights. You can take it, ask for the full share without an advance, or pass.`, { significance: 3, interrupt: 'money' }),
      choices: [
        { id: 'accept', label: 'Take the offer', hint: 'Four weeks of pay now, 70% of earnings, rights stay yours.' },
        { id: 'negotiate', label: 'Ask for the full share', hint: 'No advance, but you keep all the earnings.' },
        { id: 'pass', label: 'Pass', hint: 'Keep writing and try another route.' },
      ],
    };
  }
  const who = project.source === 'audition' ? 'The casting team offers you a speaking part.' : project.source === 'agent_offer' ? 'Your agent has found a role and brought the terms.' : 'A small production wants to hear your answer.';
  const other = project.kind === 'series' ? 'It runs for a year, with regular pay and a face on screens every week.' : 'The shoot will take a few months; the role may travel further than the fee.';
  return {
    ...card(sim, 'path_fame_career_offer', 'A part is on the table', `${who} ${other} “${project.title}” is a working title. The deal is ${project.deal === 'major' ? 'large but gives away more rights' : project.deal === 'small' ? 'modest and keeps some rights with you' : 'independent, with no advance and costs on you'}.`, { significance: 3, interrupt: 'money' }),
    choices: [
      { id: 'accept', label: 'Take the part', hint: 'Start production on the terms shown.' },
      ...(agent ? [{ id: 'negotiate', label: 'Ask your agent to improve it', hint: 'Could bring a better share. The offer may disappear.' }] : []),
      { id: 'pass', label: 'Pass for now', hint: 'Keep your time for something else.' },
    ],
  };
}

function startBookProject(sim: Sim, perf?: PathPerformance): Card[] {
  const f = fame(sim);
  if (f.careerProjects?.some((item) => item.lane === 'author')) return [card(sim, 'path_fame', 'A manuscript is already underway', 'Finish the pages on the desk before starting another book.', { significance: 1 })];
  const project = createCareerProject(sim, 'author', 'book', 'draft', 'own_pitch', perf);
  const acting = f.careerProjects?.find((item) => item.lane === 'acting' && item.stage === 'production');
  if (acting) project.nextMilestoneDay += 30;
  (f.careerProjects ??= []).push(project);
  f.careerPlan = undefined;
  if (sim.state.creativeProject?.format.toLowerCase().includes('book')) sim.state.creativeProject = undefined;
  f.operations++;
  f.lastActionDay = sim.state.day;
  log(sim, { kind: 'milestone', title: 'Started writing', text: `A draft of “${project.title}” begins: ${project.subject}. First review is due in about a month.`, significance: 2, eventId: 'fame_book_started' });
  return [card(sim, 'path_fame', 'The first pages', `You start “${project.title}”, about ${project.subject}. It will take a few months, and the next decision comes after the first draft.`, { significance: 2 })];
}

function actingAudition(sim: Sim, perf?: PathPerformance): Card[] {
  const f = fame(sim);
  const kind: 'film' | 'series' = f.careerPlan?.lane === 'acting' && f.careerPlan.kind !== 'book' ? f.careerPlan.kind : 'film';
  const plan = planFor(sim, 'acting', kind, 'audition');
  const hasPlan = f.careerPlan?.lane === 'acting' || Boolean(sim.state.creativeProject?.format.toLowerCase().includes(kind));
  const chance = clamp(0.3 + skill(sim, LANES.acting.attrs) * 0.34 + (f.agent ? 0.08 : 0) + (hasPlan ? 0.04 : 0), 0.25, 0.78);
  f.operations++;
  f.lastActionDay = sim.state.day;
  if (!roll(sim, chance, perf)) {
    f.setbacks++;
    nudge(f, { standing: 1 });
    return [card(sim, 'path_fame', 'Not this part', 'The room is polite. You leave with a note to keep building your reel, try a smaller production, or ask a contact to put your name forward.', { significance: 2 })];
  }
  const project = createCareerProject(sim, 'acting', kind, 'offer', 'audition', perf);
  project.subject = plan.subject;
  (f.careerProjects ??= []).push(project);
  return [projectOfferCard(sim, project)];
}

function pitchActingProject(sim: Sim, kind: 'film' | 'series', perf?: PathPerformance): Card[] {
  const f = fame(sim);
  const hasPlan = f.careerPlan?.lane === 'acting' || Boolean(sim.state.creativeProject?.format.toLowerCase().includes(kind));
  const chance = clamp(0.28 + skill(sim, LANES.acting.attrs) * 0.3 + (f.rank * 0.025) + (f.agent ? 0.08 : 0) + (hasPlan ? 0.05 : 0), 0.22, 0.75);
  f.operations++;
  f.lastActionDay = sim.state.day;
  if (!roll(sim, chance, perf)) {
    f.setbacks++;
    nudge(f, { standing: 2, reputation: -1 });
    return [card(sim, 'path_fame', 'Not this time', 'The pitch gets read and passed on. A smaller role, another audition or a stronger contact can still open the door.', { significance: 2 })];
  }
  const project = createCareerProject(sim, 'acting', kind, 'offer', hasPlan ? 'own_pitch' : f.agent ? 'agent_offer' : 'contact', perf);
  (f.careerProjects ??= []).push(project);
  return [projectOfferCard(sim, project)];
}

function bookStageCard(sim: Sim, project: FameCareerProject): Card | undefined {
  if (project.stage === 'draft') return {
    ...card(sim, 'path_book_draft', 'The first draft is done', `“${project.title}” is on the table. You can send it out now, or spend another month making it better.`, { significance: 2, interrupt: 'people' }),
    choices: [
      { id: 'polish', label: 'Give it another month', hint: 'More time and a little more cost; a stronger manuscript.' },
      { id: 'submit', label: 'Send it out', hint: 'Get a publisher’s answer and see the terms.' },
      { id: 'shelve', label: 'Put it away', hint: 'Stop the project and lose the time already spent.' },
    ],
  };
  if (project.stage === 'revision') return {
    ...card(sim, 'path_book_revision', 'One more pass', `The pages are cleaner now. “${project.title}” can go out, or you can take one more month over it.`, { significance: 2, interrupt: 'people' }),
    choices: [
      { id: 'submit', label: 'Send it out', hint: 'A publisher or readers can finally judge it.' },
      { id: 'polish', label: 'Take one more month', hint: 'Improve the work, but keep paying the cost.' },
      { id: 'shelve', label: 'Put it away', hint: 'Stop the project.' },
    ],
  };
  if (project.stage === 'submission') return {
    ...card(sim, 'path_book_submission', 'A reply from the publisher', `Someone has read “${project.title}”. The offer brings reach and some money now, but takes a share. You can also publish it yourself.`, { significance: 3, interrupt: 'money' }),
    choices: [
      { id: 'publisher', label: 'Take the publisher deal', hint: 'An advance now, a smaller share later.' },
      { id: 'self_publish', label: 'Publish it yourself', hint: 'Pay the costs; keep the rights and earnings.' },
      { id: 'revise', label: 'Rewrite and try again', hint: 'Another month, with no guarantee they change their mind.' },
    ],
  };
  return undefined;
}

function projectMilestone(sim: Sim): Card | undefined {
  const f = fame(sim);
  const due = (f.careerProjects ?? []).filter((project) => project.nextMilestoneDay <= sim.state.day && project.stage !== 'offer')
    .sort((a, b) => a.nextMilestoneDay - b.nextMilestoneDay || (a.lane === 'acting' ? -1 : 1))[0];
  if (!due) return undefined;
  if (due.stage === 'release') return publishCareerProject(sim, due);
  if (due.lane === 'author') return bookStageCard(sim, due);
  if (due.stage === 'production') return {
    ...card(sim, 'path_acting_scene', 'A difficult scene', `The director wants a different take on “${due.title}”. You can stay close to the page, make it your own, or take a quiet minute and reset.`, { significance: 3, interrupt: 'people' }),
    choices: [
      { id: 'director', label: 'Follow the director', hint: 'Steady work. They trust you with the next scene.' },
      { id: 'improvise', label: 'Try your own version', hint: 'Could lift the scene; could cost you the room.' },
      { id: 'reset', label: 'Take a moment and reset', hint: 'Protect your head and keep the day moving.' },
    ],
  };
  if (due.stage === 'premiere') {
    due.stage = 'release';
    return publishCareerProject(sim, due);
  }
  return undefined;
}

/** A rare monthly call from a casting contact or publisher; keyed separately so opening Fame never shifts other rolls. */
function careerMarketOffer(sim: Sim): Card | undefined {
  const f = fame(sim);
  const month = Math.floor(sim.state.day / 30);
  if (f.careerOfferCheckedMonth === month || f.rank < 1) return undefined;
  f.careerOfferCheckedMonth = month;
  if ((f.careerProjects ?? []).some((project) => project.stage === 'offer')) return undefined;
  const lanes = fameLanes(f).filter((lane): lane is 'acting' | 'author' => lane === 'acting' || lane === 'author');
  if (!lanes.length) return undefined;
  const lane = [...lanes].sort((a, b) => (a === f.lane ? -1 : b === f.lane ? 1 : a.localeCompare(b)))[0]!;
  if ((f.careerProjects ?? []).some((project) => project.lane === lane)) return undefined;
  const rng = createRng(`${sim.state.seed}:fame-market:${month}:${lane}`, 'events');
  const chance = lane === 'author' ? (f.agent ? 0.035 : 0.02) : (f.agent ? 0.05 : 0.025);
  if (!rng.chance(chance)) return undefined;
  const kind: FameCareerKind = lane === 'author' ? 'book' : rng.chance(0.45) ? 'series' : 'film';
  const source: FameCareerProject['source'] = lane === 'author' ? 'publisher_offer' : f.agent ? 'agent_offer' : 'contact';
  const project = createCareerProject(sim, lane, kind, 'offer', source);
  if (lane === 'author') {
    project.deal = 'small';
    project.royaltyShareBp = CAREER_DEALS.small.shareBp;
    project.mastersOwner = CAREER_DEALS.small.owner;
    project.contractUntil = sim.state.day + CAREER_DEALS.small.months * 30;
  }
  (f.careerProjects ??= []).push(project);
  return projectOfferCard(sim, project);
}

function publishCareerProject(sim: Sim, project: FameCareerProject): Card {
  const f = fame(sim);
  const q = Math.round(clamp(project.quality, 0, 100));
  const hit = q >= 75;
  const flop = q < 35;
  const workKind = project.kind === 'series' ? 'TV series' : project.kind;
  const royalty = multiply(awe(sim), (project.kind === 'book' ? 0.5 : 0.6) * (q / 60) * (project.royaltyShareBp / 10_000));
  (f.works ??= []).push({ kind: workKind, title: project.title, day: sim.state.day, quality: q, royalty, ...(project.collaboratorId ? { collaboratorId: project.collaboratorId } : {}), mastersOwner: project.mastersOwner, ...(project.contractUntil ? { contractUntil: project.contractUntil } : {}) });
  if (f.works.length > 60) f.works.splice(0, f.works.length - 60);
  f.operations++;
  if (hit) f.successes++; else if (flop) f.setbacks++;
  if (hit) f.milestones = (f.milestones ?? 0) + 1;
  nudge(f, { standing: progress(f, hit ? 28 : flop ? 5 : 16), reputation: hit ? 5 : flop ? -4 : 1, heat: hit ? 5 : 1 });
  f.fanbase = clamp((f.fanbase ?? 0) + (hit ? 8 : flop ? -3 : 2), 0, 100);
  f.clout = clamp((f.clout ?? 0) + (hit ? 5 : 1), 0, 100);
  f.love = clamp((f.love ?? 50) + (hit ? 4 : flop ? -2 : 1), 0, 100);
  if (project.kind === 'series') {
    const weekly = net(f, multiply(awe(sim), 0.8 * (f.rank + 1) * (f.agent ? 1.3 : 1)));
    (f.contracts ??= []).push({ kind: 'series', label: project.title, weekly, until: addYears(sim.state.day, 1) });
  }
  const collaborator = project.collaboratorId ? sim.state.npcs[project.collaboratorId] : undefined;
  if (collaborator && isAlive(collaborator)) {
    collaborator.relationship = clamp(collaborator.relationship + (hit ? 8 : flop ? -6 : 2), -100, 100);
    if (flop) collaborator.grudge = clamp(collaborator.grudge + 1, 0, 100);
  }
  f.careerProjects = (f.careerProjects ?? []).filter((item) => item.id !== project.id);
  f.careerPlan = undefined;
  log(sim, { kind: 'milestone', title: hit ? 'A career hit' : flop ? 'A rough opening' : 'Work released', text: `${workKind} “${project.title}” reached an audience.`, significance: hit ? 4 : 2, eventId: `fame_${project.kind}_released`, ...(project.collaboratorId ? { npcIds: [project.collaboratorId] } : {}) });
  if (hit) letter(sim, project.lane === 'author' ? 'Your publisher' : 'Your production office', 'A larger audience', `“${project.title}” has found an audience. The next statement should reflect it.`);
  const result = hit ? 'Reviews are strong and new people ask for your next project.' : flop ? 'It gets a rough response. Money and standing take a hit, but the next audition or manuscript is still open.' : 'It does respectably. It does not change everything, but people remember the work.';
  return card(sim, 'path_fame', `${workKind}: “${project.title}”`, result, { significance: hit ? 4 : flop ? 3 : 2, interrupt: hit ? 'money' : 'none' });
}

function runMove(sim: Sim, m: MoveDef, perf?: PathPerformance): Card[] {
  if (m.id === 'fame_audition') return actingAudition(sim, perf);
  if (m.id === 'fame_film') return pitchActingProject(sim, 'film', perf);
  if (m.id === 'fame_series') return pitchActingProject(sim, 'series', perf);
  if (m.id === 'fame_book') return startBookProject(sim, perf);
  const s = sim.state;
  const f = fame(sim);
  f.operations++;
  const project = m.work ? s.creativeProject : undefined;
  const rolloutBoost = project?.rollout === 'mainstream' ? 8 : project?.rollout === 'underground' ? 5 : project?.rollout === 'beef' ? 10 : project?.rollout === 'message' ? 3 : 0;
  const promoBoost = project?.marketingWeeks !== undefined ? Math.min(5, project.marketingWeeks / 4) : Math.min(5, (project?.marketing ?? 0) / 20);
  const q = Math.round(clamp(quality(sim, m.lane, perf) + rolloutBoost + promoBoost, 0, 100));
  const hit = q >= 75;
  const flop = q < 35;
  const boost = f.agent ? 1.3 : 1;
  if (m.danger && sim.rng.events.chance(m.danger * (perf ? 1.3 - perf.score * 0.6 : 1))) {
    s.player.health = clamp(s.player.health - 15, 0, 100);
    log(sim, { kind: 'system', title: 'Injured', text: 'Carried off in the second half.', significance: 3, eventId: 'fame_injury' });
  }
  // Auditions are mostly rejection: the one that works lands a part.
  if (m.id === 'fame_audition' && !roll(sim, 0.35 + skill(sim, LANES.acting.attrs) * 0.3, perf)) {
    f.setbacks++;
    nudge(f, { standing: 3 });
    return [card(sim, 'path_fame', 'Thank you, we’ll be in touch', 'You read for the part twice, once the way they asked and once the way you think it should be done. They will not be in touch.', { significance: 1 })];
  }
  const rightsCut = project?.royaltyShareBp !== undefined ? project.royaltyShareBp / 10_000 : project?.deal === 'label' || project?.deal === 'studio' || project?.deal === 'agency' ? 0.65 : 1;
  const fee = net(f, multiply(awe(sim), m.fee * (f.rank + 1) * boost * (hit ? 1.5 : flop ? 0.5 : 1) * yieldOf(perf) * (project?.deal === 'independent' ? 0.8 : 1) * (project?.rights === 'cash' ? 1.2 : 1)));
  if (fee.units > 0n) pay(sim, fee);
  if (hit) f.successes++;
  else if (flop) f.setbacks++;
  if (hit) f.milestones = (f.milestones ?? 0) + 1;
  nudge(f, { standing: progress(f, hit ? m.standing * 1.5 : flop ? m.standing * 0.3 : m.standing), heat: m.heat + (hit ? 4 : 0), reputation: hit ? 4 : flop ? -3 : 1 });
  f.fanbase = clamp((f.fanbase ?? 0) + (hit ? 8 : flop ? -4 : 2), 0, 100);
  f.clout = clamp((f.clout ?? 0) + (hit ? 5 : flop ? 1 : 2) + (m.heat > 8 ? 2 : 0), 0, 100);
  f.love = clamp((f.love ?? 50) + (hit ? 4 : flop ? -3 : 1), 0, 100);
  f.credibility = clamp((f.credibility ?? 55) + (m.work ? 1 : 0), 0, 100);
  let sportsFallout = '';
  if (m.lane === 'sports' && athleteForm(s) !== undefined) {
    if (hit) nudgeAthlete(s, 0.04);
    else if (f.heat >= 50 || f.brandImage === 'outlaw') {
      nudgeAthlete(s, -0.06);
      pay(sim, multiply(awe(sim), -0.5));
      sportsFallout = ' The club fines you and leaves you on the bench next match.';
    }
  }
  // A moment that travels further than the work itself. Rare, and worth more than the fee.
  if (hit && (f.clout ?? 0) >= 35 && sim.rng.events.chance(0.18)) {
    f.viral = (f.viral ?? 0) + 1;
    nudge(f, { standing: progress(f, 8), heat: 6 });
    f.fanbase = clamp((f.fanbase ?? 0) + 5, 0, 100);
    log(sim, { kind: 'milestone', title: 'It goes viral', text: `${m.label(sim)} escapes the usual audience.`, significance: 4, eventId: 'fame_viral' });
  }
  let made = '';
  if (m.work) {
    const title = sim.rng.text.pick(TITLES[m.work.kind] ?? TITLES.single!);
    const royalty = multiply(awe(sim), m.work.royaltyWeeks * (f.rank + 1) * (q / 60) * rightsCut);
    (f.works ??= []).push({ kind: project?.format ?? m.work.kind, title, day: s.day, quality: q, royalty,
      ...(project?.platform ? { platform: project.platform } : {}), ...(project?.collaboratorId ? { collaboratorId: project.collaboratorId } : {}),
      ...(project?.mastersOwner ? { mastersOwner: project.mastersOwner } : {}), ...(project?.contractUntil ? { contractUntil: project.contractUntil } : {}) });
    if (f.works.length > 60) f.works.splice(0, f.works.length - 60);
    made = ` “${title}”`;
    if (hit) {
      log(sim, { kind: 'milestone', title: `A hit: ${title}`, text: `${m.work.kind[0]!.toUpperCase()}${m.work.kind.slice(1)}, “${title}”, is a hit.`, significance: 4, eventId: 'fame_hit' });
      letter(sim, 'Your distributor', 'A new audience', `“${title}” has found listeners. Your fanbase is now ${f.fanbase}/100, and the next royalty statement should reflect the larger audience.`);
    }
  }
  if (m.contract) {
    const weekly = net(f, multiply(awe(sim), m.contract.weekly * (f.rank + 1) * boost));
    (f.contracts ??= []).push({ kind: m.contract.kind, label: m.label(sim).replace(/^Sign (for )?|^Present /, ''), weekly, until: addYears(s.day, 1) });
  }
  if (m.id === 'fame_world_tour' || m.id === 'fame_domestic_tour') {
    f.busy = 'tour';
    f.busyUntil = s.day + 120;
    f.prepared = perf?.score ?? 0.5;
  }
  if (project) {
    const spend = multiply(awe(sim), project.marketingWeeks ?? (project.marketing ?? 0) / 100);
    if (spend.units > 0n && s.player.money.units >= spend.units) pay(sim, multiply(spend, -1));
    nudge(f, { reputation: project.pr === 'protect' ? 4 : project.rollout === 'beef' ? -5 : 0, heat: project.rollout === 'beef' ? 10 : project.pr === 'protect' ? -3 : 0 });
    if (project.collaborator) made += ` with ${project.collaborator}`;
    const collaborator = project.collaboratorId ? s.npcs[project.collaboratorId] : undefined;
    if (collaborator && isAlive(collaborator)) {
      collaborator.relationship = clamp(collaborator.relationship + (hit ? 8 : flop ? -7 : 2), -100, 100);
      if (flop) collaborator.grudge = clamp(collaborator.grudge + 1, 0, 100);
    }
    s.creativeProject = undefined;
  }
  if (m.id === 'fame_collab') nudge(f, { reputation: -5 });
  const verdict = hit ? 'It is a hit: the reviews glow, the numbers climb, and strangers start using your first name.' : flop ? 'It sinks. A few kind words, mostly from people who know you.' : 'It does respectably: not a sensation, but it keeps your name in circulation.';
  return [card(sim, 'path_fame', `${m.label(sim)}${made}`, `${verdict}${sportsFallout}${fee.units > 0n ? ` ${cash(sim, fee)} after everyone’s cut.` : ''}`, { significance: hit ? 4 : 2 })];
}

// ---------------------------------------------------------------------------------------------------------------------
// Actions

export function fameDeepActions(): ActionDef[] {
  const active = (sim: Sim) => fame(sim).active;
  const lanes: ActionDef[] = (Object.keys(LANES) as FameLane[]).map((lane) => ({
    id: `fame_lane_${lane}`,
    path: 'fame',
    group: 'Choose a lane',
    free: true,
    label: () => LANES[lane].label,
    hint: lane === 'sports' ? 'Sport: needs a sporting record from school or real fitness.' : { music: 'Make your name in music.', acting: 'Make your name on stage and on screen.', creator: 'Make your name online, a video at a time.', author: 'Make your name with books, and on television talking about them.' }[lane],
    show: (sim) => active(sim) && !hasFameLane(fame(sim), lane) && (LANES[lane].from === undefined || year(sim) >= LANES[lane].from!),
    blocker: (sim) => {
      if (lane !== 'sports') return undefined;
      const sc = sim.state.player.schooling;
      const sporty = Object.values(sc?.sports ?? {}).some((r) => r.level >= 3) || sim.state.player.attributes.fitness >= 14 || athleteForm(sim.state) !== undefined;
      return sporty ? undefined : 'Needs a sporting record or real fitness.';
    },
    run: (sim) => {
      const f = fame(sim);
      f.lanes = [...fameLanes(f), lane];
      f.lane ??= lane;
      log(sim, { kind: 'milestone', title: LANES[lane].label, text: `Set out to make a name ${LANE_IN[lane]}.`, significance: 2, eventId: 'fame_lane' });
      return [card(sim, 'path_fame', LANES[lane].label, `You add ${LANE_IN[lane]} to the work you are building.`, { significance: 2 })];
    },
  }));
  const moves: ActionDef[] = MOVES.map((m) => ({
    id: m.id,
    path: 'fame',
    group: 'Work',
    label: m.label,
    hint: m.hint,
    // A footballer's matches, contract and transfers are the Football page's business.
    show: (sim: Sim) => active(sim) && !(FOOTBALL_OWNS.has(m.id) && sim.state.player.football?.me) && hasFameLane(fame(sim), m.lane) && fame(sim).rank >= Math.max(0, m.rank - 1),
    blocker: (sim: Sim) => {
      if (fame(sim).rank < m.rank) return 'Needs a bigger name first.';
      if ((m.lane === 'acting' || m.lane === 'author') && (fame(sim).careerProjects ?? []).some((project) => project.lane === m.lane)) return 'Finish the project already in motion first.';
      if (m.contract && (fame(sim).contracts ?? []).some((c) => c.kind === m.contract!.kind && c.until > sim.state.day)) return 'Already under contract.';
      const promoWeeks = m.work ? sim.state.creativeProject?.marketingWeeks ?? 0 : 0;
      if (promoWeeks > 0 && sim.state.player.money.units < multiply(awe(sim), promoWeeks).units) return 'There is not enough for the promotion plan.';
      return undefined;
    },
    run: (sim: Sim, perf?: PathPerformance) => runMove(sim, m, perf),
  }));
  const business: ActionDef[] = [
    {
      id: 'fame_change_lane',
      path: 'fame',
      group: 'Deals',
      label: () => 'Change your main lane',
      hint: 'Put another side of your work in the spotlight. Your other work carries on.',
      show: (sim) => active(sim) && fameLanes(fame(sim)).length > 1,
      run: (sim) => {
        const f = fame(sim);
        const activeLanes = fameLanes(f);
        const current = activeLanes.indexOf(f.lane ?? activeLanes[0]!);
        const nextLane = activeLanes[(current + 1) % activeLanes.length]!;
        f.lane = nextLane;
        nudge(f, { standing: -3 });
        return [card(sim, 'path_fame', 'A different side of the work', `${LANES[nextLane].label} takes the lead in interviews. Your other projects still have their own audiences.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_hire_agent',
      path: 'fame',
      group: 'Deals',
      free: true,
      label: () => 'Sign with an agent',
      hint: `Better fees and offers (×1.3), for ${Math.round(AGENT_CUT * 100)}% of everything.`,
      show: (sim) => active(sim) && !fame(sim).agent && fame(sim).rank >= 1,
      run: (sim) => {
        const rng = sim.rng.npc;
        const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(30, 60)), context: 'work', occupation: 'agent', relationship: 30 });
        fame(sim).agent = { npcId: npc.id, cut: AGENT_CUT };
        return [card(sim, 'path_fame', 'Representation', `${npc.firstName} ${npc.surname} takes you on: a lunch, a contract, a promise to make you a great deal of money, most of which they intend to keep.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_fire_agent',
      path: 'fame',
      group: 'Deals',
      free: true,
      label: () => 'Part company with your agent',
      hint: 'Keep every penny; lose the deals.',
      show: (sim) => active(sim) && !!fame(sim).agent,
      run: (sim) => {
        const f = fame(sim);
        const npc = sim.state.npcs[f.agent!.npcId];
        if (npc) npc.grudge = clamp((npc.grudge ?? 0) + 3, 0, 10);
        f.agent = undefined;
        return [card(sim, 'path_fame', 'Parting company', 'A short letter, a shorter phone call. Your former agent takes it with a smile that you will think about at three in the morning.', { significance: 2 })];
      },
    },
    {
      id: 'fame_publicist',
      path: 'fame',
      group: 'Press and PR',
      free: true,
      label: () => 'Hire a publicist',
      hint: 'A year of someone managing the papers: scandals half as likely. Costs four weeks’ earnings.',
      show: (sim) => active(sim) && fame(sim).rank >= 1 && (fame(sim).publicistUntil ?? 0) <= sim.state.day,
      blocker: (sim) => (sim.state.player.money.units >= multiply(awe(sim), 4).units ? undefined : 'You cannot afford one.'),
      run: (sim) => {
        pay(sim, multiply(awe(sim), -4));
        fame(sim).publicistUntil = addYears(sim.state.day, 1);
        return [card(sim, 'path_fame', 'A publicist', 'Someone else now answers the phone when the papers call, and says “no comment” beautifully.', { significance: 2 })];
      },
    },
    {
      id: 'fame_interview',
      path: 'fame',
      group: 'Press and PR',
      label: () => 'Give a big interview',
      hint: 'Your side of the story, in your words. Reputation up; attention up.',
      show: (sim) => active(sim) && fame(sim).rank >= 1,
      run: (sim, perf) => {
        const f = fame(sim);
        if (roll(sim, 0.6 + skill(sim, ['charisma', 'publicSpeaking', 'humour']) * 0.3, perf)) {
          nudge(f, { reputation: 8, heat: 6, standing: progress(f, 8) });
          return [card(sim, 'path_fame', 'The interview', 'Warm, funny, a little more honest than intended. The headline is kind.', { significance: 2 })];
        }
        nudge(f, { reputation: -6, heat: 12 });
        return [card(sim, 'path_fame', 'The interview', 'One answer, slightly misjudged, becomes the only answer anyone quotes.', { significance: 2 })];
      },
    },
    {
      id: 'fame_go_private',
      path: 'fame',
      group: 'Press and PR',
      label: () => 'Go private for a while',
      hint: 'No interviews, no parties, no photographs. The press cools; so does the momentum.',
      show: (sim) => active(sim) && fame(sim).heat > 10,
      run: (sim) => {
        nudge(fame(sim), { heat: -18, standing: -5 });
        return [card(sim, 'path_fame', 'Out of sight', 'A month in the country with the curtains drawn. The photographers find other people to follow.', { significance: 1 })];
      },
    },
    {
      id: 'fame_feud',
      path: 'fame',
      group: 'Beefs and scandals',
      label: () => 'Call out a rival',
      hint: 'Pick a public fight with a rival. The papers love it; so, for a while, does the public.',
      show: (sim) => active(sim) && fame(sim).rank >= 2,
      run: (sim, perf) => {
        const f = fame(sim);
        let rival = f.rivalId ? sim.state.npcs[f.rivalId] : undefined;
        if (!rival) {
          const rng = sim.rng.npc;
          rival = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(20, 50)), context: 'work', occupation: LANES[f.lane ?? 'music'].label.toLowerCase(), relationship: -20 });
          f.rivalId = rival.id;
        }
        rival.grudge = clamp((rival.grudge ?? 0) + 2, 0, 10);
        if (roll(sim, 0.5 + skill(sim, ['humour', 'assertiveness']) * 0.3, perf)) {
          nudge(f, { standing: progress(f, 18), heat: 12, reputation: -2 });
          f.clout = clamp((f.clout ?? 0) + 12, 0, 100);
          f.fanbase = clamp((f.fanbase ?? 0) + 3, 0, 100);
          return [card(sim, 'path_fame', 'The feud', `You say something memorable about ${rival.firstName} ${rival.surname}. It is printed everywhere. They will not forget it.`, { significance: 3 })];
        }
        nudge(f, { heat: 15, reputation: -8 });
        f.clout = clamp((f.clout ?? 0) + 8, 0, 100);
        f.fanbase = clamp((f.fanbase ?? 0) - 2, 0, 100);
        return [card(sim, 'path_fame', 'The feud', `${rival.firstName} ${rival.surname} has the better line, and the last word.`, { significance: 3 })];
      },
    },
    {
      id: 'fame_charity', path: 'fame', group: 'Public life', free: true,
      label: () => 'Back a local cause', hint: 'Give time and money to a city cause. Reputation rises, and the press may take an interest.',
      show: (sim) => active(sim) && fame(sim).rank >= 1,
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 2).units ? tooSoon(sim, 'fame_charity') : 'You cannot afford the donation and event costs.',
      run: (sim) => { const f = fame(sim); pace(sim, 'fame_charity'); pay(sim, multiply(awe(sim), -2)); nudge(f, { reputation: 8, standing: 4, heat: 2 }); f.fanbase = clamp((f.fanbase ?? 0) + 2, 0, 100); log(sim, { kind: 'milestone', title: 'A local cause', text: 'A neighbourhood fundraiser raises money and puts your name beside a cause people care about.', significance: 2, eventId: 'fame_charity' }); letter(sim, 'Community organiser', 'Thank you for showing up', 'The local group thanks you for the donation and the afternoon you gave them.'); return [card(sim, 'path_fame', 'A local cause', 'The hall is full, the raffle tickets sell, and people see a different side of you.', { significance: 2 })]; },
    },
    {
      id: 'fame_comeback', path: 'fame', group: 'Public life',
      label: () => 'Plan a comeback', hint: 'Take responsibility, make something worth hearing, and try to be known for it.',
      show: (sim) => active(sim) && (fame(sim).fallen || (fame(sim).reputation ?? 50) < 30),
      run: (sim, perf) => { const f = fame(sim); const recovery = perf ? perf.score >= 0.55 : sim.rng.events.chance(0.55); if (recovery) { f.fallen = false; nudge(f, { reputation: 15, standing: 10, heat: -12 }); f.fanbase = clamp((f.fanbase ?? 0) + 6, 0, 100); } else nudge(f, { reputation: -2, heat: 5 }); return [card(sim, 'path_fame', recovery ? 'A way back' : 'Not yet', recovery ? 'The work speaks for itself, at least to some of the people who still want to listen.' : 'The apology and the first new work land badly. Time is the only useful thing now.', { significance: 3 })]; },
    },
    {
      id: 'fame_daily_grind',
      path: 'fame',
      group: 'Work',
      label: () => 'Put the hours in',
      hint: 'Practice, writing, training, the unglamorous middle of a career. Small, steady gains; almost no attention.',
      show: (sim) => active(sim) && !!fame(sim).lane,
      run: (sim, perf) => {
        const f = fame(sim);
        nudge(f, { standing: progress(f, 6), heat: 1 });
        f.fanbase = clamp((f.fanbase ?? 0) + 1, 0, 100);
        f.credibility = clamp((f.credibility ?? 55) + 2, 0, 100);
        if (perf && perf.score >= 0.7) nudge(f, { standing: progress(f, 4) });
        return [card(sim, 'path_fame', 'The daily grind', 'An unremarkable month of work that nobody sees, which is how the good ones are made.', { significance: 1 })];
      },
    },
    {
      id: 'fame_show',
      path: 'fame',
      group: 'Shows and merch',
      label: () => 'Play a live show',
      hint: 'A room full of people who paid to see you. Real money, real warmth, and the work gets sharper.',
      show: (sim) => active(sim) && !!fame(sim).lane && fame(sim).rank >= 1,
      run: (sim, perf) => {
        const f = fame(sim);
        const fee = net(f, multiply(awe(sim), (0.8 + f.rank * 0.6) * yieldOf(perf)));
        pay(sim, fee);
        if (roll(sim, 0.55 + skill(sim, LANES[f.lane!].attrs) * 0.3, perf)) {
          nudge(f, { standing: progress(f, 14), heat: 5, reputation: 3 });
          f.love = clamp((f.love ?? 50) + 4, 0, 100);
          f.credibility = clamp((f.credibility ?? 55) + 4, 0, 100);
          f.fanbase = clamp((f.fanbase ?? 0) + 3, 0, 100);
          return [card(sim, 'path_fame', 'A good night', `The room sings the chorus back at you. ${cash(sim, fee)} after the venue and everyone else has taken their share.`, { significance: 3 })];
        }
        nudge(f, { standing: progress(f, 4), heat: 4 });
        return [card(sim, 'path_fame', 'A thin night', `Half-full, a monitor that cuts out, and ${cash(sim, fee)} at the end of it.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_merch',
      path: 'fame',
      group: 'Shows and merch',
      label: () => 'Launch a merch line',
      hint: 'T-shirts, posters, a scented candle. Steady money; some people will say it is a bit much.',
      show: (sim) => active(sim) && !!fame(sim).lane && fame(sim).rank >= 1 && (fame(sim).merchUntil ?? 0) <= sim.state.day,
      blocker: (sim) => (fame(sim).rank >= 1 ? undefined : 'Needs a name worth printing.'),
      run: (sim, perf) => {
        const f = fame(sim);
        const weekly = net(f, multiply(awe(sim), (0.12 + (f.fanbase ?? 0) / 120) * Math.max(1, f.rank) * yieldOf(perf)));
        (f.contracts ??= []).push({ kind: 'merch', label: 'Merch line', weekly, until: addYears(sim.state.day, 1) });
        f.merchUntil = addYears(sim.state.day, 1);
        f.credibility = clamp((f.credibility ?? 55) - 8, 0, 100);
        f.love = clamp((f.love ?? 50) + 2, 0, 100);
        nudge(f, { reputation: -1, heat: 2 });
        return [card(sim, 'path_fame', 'The merch drop', `${cash(sim, weekly)} a week for a year, and a warehouse full of boxes with your face on them.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_apology',
      path: 'fame',
      group: 'Press and PR',
      label: () => 'Drop an apology',
      hint: 'Say sorry properly on camera. Heat falls, some people believe you, and the story loses a day.',
      show: (sim) => active(sim) && ((fame(sim).heat ?? 0) >= 25 || (fame(sim).reputation ?? 50) < 45),
      run: (sim) => {
        const f = fame(sim);
        nudge(f, { reputation: 6, heat: -12, standing: -3 });
        f.love = clamp((f.love ?? 50) + 4, 0, 100);
        return [card(sim, 'path_fame', 'The apology', 'You do not blame anyone, you do not explain the context, and you do not smile at the end. It is, everyone agrees, a start.', { significance: 2 })];
      },
    },
    {
      id: 'fame_pr_stunt',
      path: 'fame',
      group: 'Press and PR',
      label: () => 'Stage a PR stunt',
      hint: 'A stunt gets the cameras pointed the right way. Costs three weeks’ earnings; can go badly wrong.',
      show: (sim) => active(sim) && fame(sim).rank >= 1,
      blocker: (sim) => (sim.state.player.money.units >= multiply(awe(sim), 3).units ? undefined : 'You cannot afford the production.'),
      run: (sim, perf) => {
        const f = fame(sim);
        pay(sim, multiply(awe(sim), -3));
        if (roll(sim, 0.55 + skill(sim, ['charisma', 'humour', 'publicSpeaking']) * 0.3, perf)) {
          nudge(f, { standing: progress(f, 10), heat: 8, reputation: 2 });
          f.clout = clamp((f.clout ?? 0) + 8, 0, 100);
          f.love = clamp((f.love ?? 50) + 2, 0, 100);
          return [card(sim, 'path_fame', 'The stunt lands', 'A piano on a rooftop, a choir in a car park, a photograph that runs everywhere. Nobody asks what it was for.', { significance: 2 })];
        }
        nudge(f, { heat: 12, reputation: -5, standing: -2 });
        f.credibility = clamp((f.credibility ?? 55) - 5, 0, 100);
        return [card(sim, 'path_fame', 'The stunt does not land', 'It reads as desperate, then as a joke about being desperate, then as nothing at all. The invoice remains.', { significance: 2 })];
      },
    },
    {
      id: 'fame_villain',
      path: 'fame',
      group: 'Redemption',
      free: true,
      label: () => 'Go for the villain era',
      hint: 'Stop apologising and lean into it. Attention up, affection down, and the press cannot look away.',
      show: (sim) => active(sim) && !fame(sim).villain && (fame(sim).fallen || (fame(sim).scandals ?? 0) >= 2 || (fame(sim).reputation ?? 50) < 35),
      run: (sim) => {
        const f = fame(sim);
        f.villain = true;
        f.clout = clamp((f.clout ?? 0) + 14, 0, 100);
        nudge(f, { heat: 16, reputation: -12, standing: progress(f, 8) });
        f.love = clamp((f.love ?? 50) - 16, 0, 100);
        f.fanbase = clamp((f.fanbase ?? 0) + 4, 0, 100);
        log(sim, { kind: 'milestone', title: 'The villain era', text: 'Stopped explaining, started enjoying it.', significance: 4, eventId: 'fame_villain' });
        return [card(sim, 'path_fame', 'The villain era', 'No more apologies. The interviews get sharper, the audience gets louder, and the people who loved you first start to leave.', { significance: 4 })];
      },
    },
    ...(['clean', 'edgy', 'outlaw'] as const).map((image) => ({
      id: `fame_image_${image}`, path: 'fame' as const, group: 'Brand image', free: true,
      label: () => image === 'clean' ? 'Keep it family-friendly' : image === 'edgy' ? 'Keep an edge' : 'Lean into the outlaw image',
      hint: image === 'clean' ? 'Mainstream sponsors feel safer; one scandal can cost more.' : image === 'edgy' ? 'A bit of risk and a bit of reach. Neither side fully trusts you.' : 'Street fans may show up; big brands and police pay closer attention.',
      show: (sim: Sim) => active(sim) && fame(sim).brandImage !== image,
      run: (sim: Sim) => {
        const f = fame(sim); f.brandImage = image;
        if (image === 'outlaw') { f.clout = clamp((f.clout ?? 0) + 4, 0, 100); f.doubleLifeExposure = clamp((f.doubleLifeExposure ?? 0) + (paths(sim).crime.active ? 8 : 0), 0, 100); }
        if (image === 'clean') { f.love = clamp((f.love ?? 50) + 3, 0, 100); f.heat = clamp(f.heat - 3, 0, 100); }
        return [card(sim, 'path_fame', 'A new public image', image === 'clean' ? 'The ads get brighter and the language gets careful. The sponsors relax.' : image === 'edgy' ? 'You stop sanding the rough edges off. Some people like you more; others make a note.' : 'You make the danger part of the story. The right crowd leans in; the police do too.', { significance: 2 })];
      },
    })),
    {
      id: 'fame_endorse_candidate', path: 'fame', group: 'Politics and causes',
      label: () => 'Back a candidate in public', hint: 'Your face brings people to the rally. The wrong side can cost fans and deals.',
      show: (sim) => active(sim) && !!sim.state.politics?.campaign && fame(sim).rank >= 1,
      run: (sim) => {
        const f = fame(sim); const campaign = sim.state.politics!.campaign!;
        const pull = clamp(4 + (f.clout ?? 0) / 10 + ((f.reputation ?? 50) - 50) / 20 - f.heat / 25, -8, 14);
        campaign.support = clamp(campaign.support + pull, 0, 100);
        campaign.media = clamp(campaign.media + 8, 0, 100);
        if ((f.heat > 55 || f.brandImage === 'outlaw') && campaign.planks.some((p) => p === 'crime' || p === 'policing')) {
          campaign.support = clamp(campaign.support - 5, 0, 100); f.love = clamp((f.love ?? 50) - 4, 0, 100);
          return [card(sim, 'path_fame', 'The endorsement backfires', 'The crowd came. So did the questions about your friends and your past. The candidate keeps smiling; the sponsors do not.', { significance: 3 })];
        }
        f.love = clamp((f.love ?? 50) + 2, 0, 100);
        return [card(sim, 'path_fame', 'A bigger megaphone', `Your public backing moves campaign support by ${Math.round(pull)} points. A few people will remember which side you chose.`, { significance: 3 })];
      },
    },
    {
      id: 'fame_business_teamup', path: 'fame', group: 'Deals and empire',
      label: () => 'Team up with a business', hint: 'Put your name on a product or place. A good fit lifts sales; a bad one sticks to you.',
      show: (sim) => active(sim) && fame(sim).rank >= 1 && (sim.state.business?.companies ?? []).some((c) => c.playerManaged && c.status === 'operating'),
      run: (sim) => {
        const f = fame(sim); const company = [...(sim.state.business?.companies ?? [])].filter((c) => c.playerManaged && c.status === 'operating').sort((a, b) => b.reputation - a.reputation)[0];
        if (!company) return [card(sim, 'path_fame', 'No deal to make', 'There is no active company to put your name beside.')];
        const fit = f.brandImage === 'clean' ? 1 : f.brandImage === 'outlaw' ? -1 : 0;
        company.clout = clamp(company.clout + 8 + (f.clout ?? 0) / 12, 0, 100);
        company.reputation = clamp(company.reputation + fit * 4 + ((f.reputation ?? 50) - 50) / 15, 0, 100);
        company.marketingBp = clamp(company.marketingBp + 150, 0, 5000);
        return [card(sim, 'path_fame', `${company.name} gets a bigger crowd`, `Your name goes on the campaign. The business gets a lift in attention${fit < 0 ? ', and a few customers are uneasy about the outlaw image' : ''}.`, { significance: 3 })];
      },
    },
    {
      id: 'fame_pundit', path: 'fame', group: 'Deals and empire',
      label: () => 'Take a pundit job', hint: 'A season in the studio: steady pay, a bigger audience, and every opinion can become a clip.',
      show: (sim) => active(sim) && fame(sim).lane === 'sports' && fame(sim).rank >= 1 && !(fame(sim).contracts ?? []).some((c) => c.kind === 'pundit' && c.until > sim.state.day),
      run: (sim) => {
        const f = fame(sim); const weekly = net(f, multiply(awe(sim), 0.7 + f.rank * 0.15));
        (f.contracts ??= []).push({ kind: 'pundit', label: 'Sports pundit', weekly, until: addYears(sim.state.day, 1) });
        f.love = clamp((f.love ?? 50) + 2, 0, 100); f.clout = clamp((f.clout ?? 0) + 4, 0, 100);
        return [card(sim, 'path_fame', 'From the pitch to the panel', `You are on the match show every week for a year. It pays ${cash(sim, weekly)} a week; the hot takes get replayed all week.`, { significance: 3 })];
      },
    },
    {
      id: 'fame_own_club', path: 'fame', group: 'Deals and empire',
      label: () => 'Buy a stake in a local club', hint: 'A costly seat at the table. Fame brings fans; bills and bad seasons still arrive.',
      show: (sim) => active(sim) && fame(sim).lane === 'sports' && fame(sim).rank >= 3 && !fame(sim).sportsClub,
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 40).units ? undefined : 'Save up about 40 weeks of average pay first.',
      run: (sim) => {
        const f = fame(sim); const investment = multiply(awe(sim), 40); pay(sim, multiply(investment, -1));
        f.sportsClub = { name: `${cityName(sim.state.city)} Athletic`, stakePct: 15, investment };
        f.clout = clamp((f.clout ?? 0) + 6, 0, 100);
        return [card(sim, 'path_fame', 'A seat at the club', `You own 15% of ${f.sportsClub.name}. The supporters know your name; so does the accounts department.`, { significance: 4 })];
      },
    },
    {
      id: 'fame_power_couple', path: 'fame', group: 'Inner circle',
      label: () => 'Go public as a power couple', hint: 'Joint attention opens deals. A breakup or scandal now hits both of you.',
      show: (sim) => active(sim) && !fame(sim).powerCoupleId && Object.values(sim.state.npcs).some((n) => ['partner', 'spouse'].includes(n.bond) && n.deathDay === undefined),
      run: (sim) => {
        const f = fame(sim); const partner = Object.values(sim.state.npcs).filter((n) => ['partner', 'spouse'].includes(n.bond) && n.deathDay === undefined).sort((a, b) => b.relationship - a.relationship)[0];
        if (!partner) return [card(sim, 'path_fame', 'No partner to announce', 'There is nobody beside you for the cameras today.')];
        f.powerCoupleId = partner.id; f.love = clamp((f.love ?? 50) + 8, 0, 100); f.clout = clamp((f.clout ?? 0) + 8, 0, 100);
        (f.contracts ??= []).push({ kind: 'couple_deal', label: 'Joint public deal', weekly: net(f, multiply(awe(sim), 0.35 + f.rank * 0.1)), until: addYears(sim.state.day, 1) });
        return [card(sim, 'path_fame', 'Two names, one headline', `${partner.firstName} is beside you at every event. A joint deal pays; private arguments are now public stories.`, { significance: 3 })];
      },
    },
    {
      id: 'fame_support_partner', path: 'fame', group: 'Inner circle',
      label: () => 'Put the phones away and talk', hint: 'Show up for your partner away from cameras. It costs time and a little money, but helps the bond.',
      show: (sim) => active(sim) && !!fame(sim).powerCoupleId && (sim.state.npcs[fame(sim).powerCoupleId!]?.relationship ?? 100) < 85,
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 2).units ? undefined : 'You need about two weeks of pay to clear the time and travel.',
      run: (sim) => {
        const f = fame(sim); const partner = f.powerCoupleId ? sim.state.npcs[f.powerCoupleId] : undefined;
        if (!partner) return [card(sim, 'path_fame', 'A quiet conversation', 'The person you wanted to reach is no longer there.')];
        pay(sim, multiply(awe(sim), -2)); partner.relationship = clamp(partner.relationship + 16, -100, 100); partner.grudge = Math.max(0, partner.grudge - 1);
        f.heat = clamp(f.heat - 4, 0, 100); f.love = clamp((f.love ?? 50) + 2, 0, 100);
        return [card(sim, 'path_fame', 'A night without cameras', `You and ${partner.firstName} talk until the room is empty. The relationship has a little more room to breathe.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_turn_away_chaser', path: 'fame', group: 'Inner circle',
      label: () => 'Turn away a clout-chaser', hint: 'A new face wants access, not friendship. Say no before they learn too much.',
      show: (sim) => active(sim) && (fame(sim).clout ?? 0) >= 35 && !(sim.state.player.flags ?? []).includes('fame_chaser_warned'),
      free: true,
      run: (sim) => {
        const f = fame(sim); const rng = sim.rng.npc;
        const person = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(18, 40)), bond: 'acquaintance', context: 'work', occupation: 'new follower', relationship: -10 });
        person.grudge = 2; (sim.state.player.flags ??= []).push('fame_chaser_warned');
        f.credibility = clamp((f.credibility ?? 55) + 2, 0, 100);
        return [card(sim, 'path_fame', 'Access denied', `${person.firstName} ${person.surname} is turned away from the inner room. They have a story about being snubbed; they do not have your private messages.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_hire_friend', path: 'fame', group: 'Inner circle',
      label: () => 'Put a day-one friend on payroll', hint: 'Give a loyal friend a paid role. Trust rises; mixing friendship and work can still go wrong.',
      show: (sim) => active(sim) && !(fame(sim).fameCircle ?? []).some((x) => x.role === 'day_one') && Object.values(sim.state.npcs).some((n) => n.bond === 'friend' && n.deathDay === undefined),
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 2).units ? undefined : 'You need about two weeks of pay for the first month.',
      run: (sim) => {
        const f = fame(sim); const friend = Object.values(sim.state.npcs).filter((n) => n.bond === 'friend' && n.deathDay === undefined).sort((a, b) => b.relationship - a.relationship)[0];
        if (!friend) return [card(sim, 'path_fame', 'No trusted friend', 'The inner circle is empty for now.')];
        pay(sim, multiply(awe(sim), -2)); (f.fameCircle ??= []).push({ npcId: friend.id, role: 'day_one', loyalty: clamp(friend.relationship, 0, 100) });
        return [card(sim, 'path_fame', 'A familiar face on the team', `${friend.firstName} joins the team. They know you before the cameras, which can be a strength or a risk.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_ex_leak', path: 'fame', group: 'Inner circle',
      label: () => 'Pay to settle an ex’s story', hint: 'Make peace before a private story hits the papers. Paying does not erase the memory.',
      show: (sim) => active(sim) && Object.values(sim.state.npcs).some((n) => n.bond === 'ex_partner' && n.grudge > 0 && n.deathDay === undefined),
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 4).units ? undefined : 'You need about four weeks of pay to make the offer.',
      run: (sim) => {
        const ex = Object.values(sim.state.npcs).filter((n) => n.bond === 'ex_partner' && n.grudge > 0 && n.deathDay === undefined).sort((a, b) => b.grudge - a.grudge)[0];
        if (!ex) return [card(sim, 'path_fame', 'No story to settle', 'Nobody has an old score to sell today.')];
        pay(sim, multiply(awe(sim), -4)); ex.grudge = Math.max(0, ex.grudge - 3); ex.relationship = clamp(ex.relationship + 12, -100, 100); fame(sim).heat = clamp(fame(sim).heat - 5, 0, 100);
        return [card(sim, 'path_fame', 'A story stays private', `${ex.firstName} agrees not to sell the messages. You have bought time, not trust.`, { significance: 2 })];
      },
    },
    {
      id: 'fame_diss_track', path: 'fame', group: 'Beefs and scandals',
      label: () => 'Drop a diss track about the street', hint: 'Clout can jump. If you name real people, lyrics and messages can become evidence.',
      show: (sim) => active(sim) && fame(sim).lane === 'music' && sim.state.player.paths.crime.active,
      run: (sim) => {
        const f = fame(sim); const c = sim.state.player.paths.crime; const crew = c.crew ?? [];
        f.clout = clamp((f.clout ?? 0) + 12, 0, 100); f.fanbase = clamp((f.fanbase ?? 0) + 4, 0, 100); f.love = clamp((f.love ?? 50) - 3, 0, 100); f.heat = clamp(f.heat + 8, 0, 100);
        c.heat = clamp(c.heat + 12, 0, 100); f.doubleLifeExposure = clamp((f.doubleLifeExposure ?? 0) + 28, 0, 100);
        const rival = factionsOf(c, sim.state.day).filter((faction) => faction.diplomacy !== 'allied' && faction.diplomacy !== 'truce').sort((a, b) => a.relation - b.relation)[0];
        if (rival) {
          const scale = ensureScale(c);
          scale.factions[rival.id] = clamp((scale.factions[rival.id] ?? 0) - 28, -100, 100);
          delete scale.factionPacts?.[rival.id];
        }
        const crewCase = crew.length >= 2 && (f.doubleLifeExposure ?? 0) >= 40 && !openCases(sim).some((caseFile) => caseFile.perpetratorIds.includes(sim.state.player.id) && caseFile.crimeType === 'organised_criminal_enterprise');
        if (crewCase) {
          const snitch = [...crew].sort((a, b) => a.loyalty - b.loyalty)[0];
          const perpetratorIds = [sim.state.player.id, ...crew.map((member) => member.npcId)];
          recordCrimeCase(sim, { crimeType: 'organised_criminal_enterprise', perpetratorIds, forensicClues: ['Lyrics name a real meeting place', 'Leaked messages link the artist to the crew', 'Money from performances does not match declared income'], witnessIds: snitch && snitch.loyalty < 45 ? [snitch.npcId] : [] });
          c.heat = clamp(c.heat + 18, 0, 100);
          return [card(sim, 'path_fame', 'The lyrics become evidence', `A rival sends a clip to investigators. ${rival?.name ?? 'The street'} answer the diss, and messages and money point to the crew as well as the song. An enterprise case opens.`, { significance: 5, interrupt: 'danger' })];
        }
        return [card(sim, 'path_fame', 'The track travels', `The lines are repeated all weekend. ${rival ? `${rival.name} take it as a public challenge. ` : ''}The police save a copy, and someone in the crew asks what else you put in the verse.`, { significance: 4 })];
      },
    },
    {
      id: 'fame_hide_paper_trail', path: 'fame', group: 'Beefs and scandals',
      label: () => 'Clean up the double life', hint: 'Pay an accountant and a lawyer to separate public income from street money. Open cases stay open.',
      show: (sim) => active(sim) && sim.state.player.paths.crime.active && (fame(sim).doubleLifeExposure ?? 0) > 0,
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 5).units ? undefined : 'You need about five weeks of pay.',
      run: (sim) => {
        const f = fame(sim); pay(sim, multiply(awe(sim), -5)); f.doubleLifeExposure = clamp((f.doubleLifeExposure ?? 0) - 25, 0, 100); f.heat = clamp(f.heat - 4, 0, 100); sim.state.player.paths.crime.heat = clamp(sim.state.player.paths.crime.heat - 4, 0, 100);
        return [card(sim, 'path_fame', 'A cleaner paper trail', 'The money is harder to follow now. It is not gone from the books, and investigators already holding a case will keep looking.', { significance: 3 })];
      },
    },
  ];
  return [...lanes, ...moves, ...business];
}

// ---------------------------------------------------------------------------------------------------------------------
// Monthly: income, paparazzi, sponsorship offers, awards

/** Royalties (halving every two years) and contracts, paid monthly. */
export function fameIncome(sim: Sim): Money | undefined {
  const s = sim.state;
  const f = fame(sim);
  let weekly: Money | undefined;
  const addW = (m: Money) => {
    weekly = weekly ? { currency: weekly.currency, units: weekly.units + sim.economy.convert(m, weekly.currency, s.day).units } : m;
  };
  for (const w of f.works ?? []) {
    if (w.mastersOwner === 'label' && w.contractUntil !== undefined && s.day >= w.contractUntil) continue;
    const decay = Math.pow(0.5, yearsBetween(w.day, s.day) / 2);
    const medium = /film|tv|series|actor/i.test(w.kind) ? 'television' : /video|creator/i.test(w.kind) ? 'internet' : /book/i.test(w.kind) ? 'press' : 'music';
    const distribution = mediaDistributionAt(sim.content.mediaRules, s.country, medium, `${yearOfDay(s.day)}-01-01`);
    const marketReach = distribution ? distribution.audienceReachBp / 10_000 * distribution.royaltyOpportunityBp / 10_000 : 1;
    if (decay > 0.02 && marketReach > 0) addW(net(f, multiply(w.royalty, decay * (0.75 + (f.fanbase ?? 0) / 100) * marketReach)));
  }
  if (f.contracts?.length) {
    f.contracts = f.contracts.filter((c) => c.until > s.day);
    for (const c of f.contracts) addW(c.weekly);
  }
  return weekly;
}

/** Monthly royalties and contract money (paid even after leaving the path: old records keep selling). */
export function payFameIncome(sim: Sim): void {
  const income = fameIncome(sim);
  if (income && income.units > 0n) pay(sim, multiply(income, 4.3));
  settleFameCareerIncome(sim, income);
}

function recentCreativeLane(f: PathState): 'acting' | 'author' | undefined {
  const latest = [...(f.works ?? [])].reverse().find((work) => /book/i.test(work.kind) || /film|tv|series|actor/i.test(work.kind));
  if (latest) return /book/i.test(latest.kind) ? 'author' : 'acting';
  if (f.careerProjects?.length) return f.careerProjects[f.careerProjects.length - 1]!.lane;
  return f.lane === 'acting' || f.lane === 'author' ? f.lane : undefined;
}

function settleFameCareerIncome(sim: Sim, income: Money | undefined): void {
  const f = fame(sim);
  const lane = recentCreativeLane(f);
  if (!lane) return;
  const floor = weeklyWage(sim);
  const living = awe(sim);
  const threshold = floor.units > living.units ? floor : living;
  const reliable = Boolean(income && income.units > 0n && compare(income, threshold) >= 0);
  if (f.mainCareer) {
    f.careerIncomeLeadMonths = reliable ? 3 : Math.max(-3, (f.careerIncomeLeadMonths ?? 3) - 1);
    if ((f.careerIncomeLeadMonths ?? 0) <= -3) {
      const old = f.mainCareer;
      f.mainCareer = undefined;
      f.careerIncomeLeadMonths = 0;
      log(sim, { kind: 'milestone', title: 'The work slows down', text: `The money from ${LANES[old].label.toLowerCase()} no longer covers the ordinary bills on its own. The job market is open again.`, significance: 3, eventId: 'fame_main_career_slowdown' });
    }
    return;
  }
  f.careerIncomeLeadMonths = reliable ? Math.min(3, (f.careerIncomeLeadMonths ?? 0) + 1) : 0;
  if ((f.careerIncomeLeadMonths ?? 0) >= 3 && (!f.careerMainOfferDay || f.careerMainOfferDay <= sim.state.day)) f.careerOfferLane = lane;
}

function fameMainCareerCard(sim: Sim): Card | undefined {
  const f = fame(sim);
  const lane = f.careerOfferLane;
  if (!lane || (f.careerIncomeLeadMonths ?? 0) < 3 || (f.careerMainOfferDay ?? 0) > sim.state.day) return undefined;
  f.careerMainOfferDay = sim.state.day;
  return {
    ...card(sim, 'path_fame_main_career', 'This could be the day job', `Money from ${LANES[lane].label.toLowerCase()} has covered a normal job for three months. You can hand in your notice, keep both going for now, or wait for a safer moment.`, { significance: 3, interrupt: 'money' }),
    choices: [
      { id: 'focus', label: 'Make it the main job', hint: 'Leave your ordinary job and make room for the work.' },
      { id: 'keep_both', label: 'Keep the day job too', hint: 'More security, less time for projects.' },
      { id: 'wait', label: 'Wait another year', hint: 'Keep your current setup for now.' },
    ],
  };
}

/** Monthly fame events: awards season, paparazzi, sponsorship offers. */
export function tickFameDepth(sim: Sim): Card | undefined {
  const f = fame(sim);
  if (!f.active || f.busy) return undefined;
  const projectCard = projectMilestone(sim);
  if (projectCard) return projectCard;
  const mainCareer = fameMainCareerCard(sim);
  if (mainCareer) return mainCareer;
  const marketOffer = careerMarketOffer(sim);
  if (marketOffer) return marketOffer;
  const y = year(sim);
  // Awards season: once a year, for last year's best work.
  if (f.lastAwardsYear !== y && f.works?.length) {
    f.lastAwardsYear = y;
    const best = f.works.filter((w) => yearOfDay(w.day) === y - 1).sort((a, b) => b.quality - a.quality)[0];
    if (best && best.quality >= 70) {
      f.nominations = (f.nominations ?? 0) + 1;
      return {
        ...card(sim, 'path_awards', 'Nominated', write(sim, `“${best.title}” is nominated. There is a ceremony, a seating plan and a speech you are told not to prepare.`), { significance: 4, interrupt: 'people' }),
        choices: [
          { id: 'attend', label: 'Go to the ceremony', hint: 'Win on the night and it is front-page news. Lose and you smile for the cameras anyway.' },
          { id: 'skip', label: 'Stay at home', hint: 'If you win, someone else reads your words.' },
        ],
      };
    }
  }
  if (f.rank >= 1 && f.heat >= 40 && sim.rng.events.chance(0.12)) {
    return {
      ...card(sim, 'path_paparazzi', 'Photographers', write(sim, 'They are waiting outside the restaurant: a dozen lenses and somebody shouting your first name as if you were old friends.'), { significance: 2, interrupt: 'people' }),
      choices: [
        { id: 'smile', label: 'Smile and walk on', hint: 'Give them the picture. It is over sooner.' },
        { id: 'confront', label: 'Tell them what you think', hint: 'Satisfying. Also tomorrow’s front page.' },
        { id: 'back_door', label: 'Leave through the kitchens', hint: 'They will be at the front door next time, and the back door too.' },
      ],
    };
  }
  if (((f.reputation ?? 50) < 25 || (f.brandImage === 'clean' && f.heat >= 70)) && (f.contracts ?? []).some((c) => c.kind === 'sponsor' && c.until > sim.state.day) && sim.rng.events.chance(0.12)) {
    return {
      ...card(sim, 'path_sponsor_drop', 'The sponsor is reconsidering', write(sim, 'The brand is worried about the photographs and the headlines. Their contract is under review.'), { significance: 3, interrupt: 'money' }),
      choices: [
        { id: 'apologise', label: 'Make a public apology', hint: 'Protect the deal at the cost of admitting fault.' },
        { id: 'stand_firm', label: 'Stand by what you said', hint: 'The contract may go; your supporters may stay.' },
      ],
    };
  }
  if (f.rank >= 1 && (f.clout ?? 0) >= 45 && sim.rng.events.chance(0.05)) {
    f.viral = (f.viral ?? 0) + 1;
    return {
      ...card(sim, 'path_viral', 'It takes off', write(sim, 'Somebody films you doing nothing in particular, and by the evening the clip is everywhere.'), { significance: 3, interrupt: 'people' }),
      choices: [
        { id: 'ride', label: 'Ride it', hint: 'Post more tonight. Give the audience exactly what it came for.' },
        { id: 'ignore', label: 'Say nothing', hint: 'Let it burn out by Friday. The work is the point.' },
      ],
    };
  }
  const sponsorImageBoost = f.brandImage === 'clean' ? 0.025 : f.brandImage === 'outlaw' ? -0.015 : 0;
  const sportsBoost = f.lane === 'sports' && ((f.contracts ?? []).some((c) => c.kind === 'season') || f.sportsClub) ? 0.025 : 0;
  if (f.rank >= 1 && !(f.contracts ?? []).some((c) => c.kind === 'sponsor') && sim.rng.events.chance((f.agent ? 0.07 : 0.035) + (f.fanbase ?? 0) / 500 + (f.reputation ?? 50) / 1000 + sponsorImageBoost + sportsBoost)) {
    const brand = sim.rng.text.pick(y < 1985 ? ['Brightway margarine', 'Halcyon cigarettes', 'Kestrel cola', 'Vantage motor oil'] : ['Kestrel cola', 'Lumen phones', 'Northgate building society', 'Vantage cars', 'Stride trainers']);
    const tier = (f.reputation ?? 50) < 25 ? 0.6 : (f.reputation ?? 50) >= 75 ? 1.2 : 1;
    const imageTier = f.brandImage === 'clean' ? 1.15 : f.brandImage === 'outlaw' ? 0.7 : 1;
    const sportsTier = f.lane === 'sports' && f.sportsClub ? 1.1 : 1;
    const weekly = multiply(awe(sim), (0.25 + (f.fanbase ?? 0) / 80) * f.rank * tier * imageTier * sportsTier * (f.agent ? 1.3 : 1));
    return {
      ...card(sim, 'path_sponsor', 'An offer', write(sim, `${brand} would like you to be the face of their next campaign: ${cash(sim, weekly)} a week for a year.`), { significance: 2, interrupt: 'money' }),
      choices: [
        { id: 'sign', label: 'Sign', hint: 'Money for nothing much. Some people will think less of you.' },
        { id: 'reject', label: 'Turn it down', hint: 'Your integrity, intact and unpaid.' },
        ...(f.agent ? [{ id: 'haggle', label: 'Have your agent hold out for more', hint: 'More money, or no deal at all.' }] : []),
      ],
    };
  }
  return undefined;
}

export function resolveFameChoice(sim: Sim, kind: string, choiceId: string): string {
  const s = sim.state;
  const f = fame(sim);
  switch (kind) {
    case 'path_fame_career_offer': {
      const project = (f.careerProjects ?? []).find((item) => item.stage === 'offer');
      if (!project) return 'The offer has gone. There is another audition or pitch to try.';
      if (choiceId === 'pass') {
        f.careerProjects = f.careerProjects?.filter((item) => item.id !== project.id);
        return project.lane === 'author' ? 'You pass on the publisher. Keep writing, or send the next book somewhere else.' : 'You pass on the part. The project plan stays available for another pitch.';
      }
      if (project.lane === 'author') {
        if (choiceId === 'negotiate') {
          project.deal = 'independent';
          project.royaltyShareBp = 10_000;
          project.mastersOwner = 'artist';
          project.contractUntil = undefined;
        } else {
          const advance = multiply(awe(sim), CAREER_DEALS[project.deal].advanceWeeks);
          if (advance.units > 0n) pay(sim, net(f, advance));
        }
        project.stage = 'draft';
        project.startedDay = s.day;
        project.nextMilestoneDay = s.day + 30;
        f.careerPlan = undefined;
        return choiceId === 'negotiate'
          ? 'The publisher agrees to the full share, but there is no advance. The draft is due in about a month.'
          : 'You take the publisher’s offer. The advance lands, your rights stay yours, and the draft is due in about a month.';
      }
      if (choiceId === 'negotiate') {
        if (!f.agent) return 'There is no agent to negotiate it.';
        if (!sim.rng.events.chance(0.55)) {
          f.careerProjects = f.careerProjects?.filter((item) => item.id !== project.id);
          f.setbacks++;
          return 'The studio will not move on the terms and gives the part to somebody else. Another role can still come.';
        }
        project.royaltyShareBp = Math.min(9_000, project.royaltyShareBp + 800);
        f.agent && (f.agent.cut = Math.min(0.2, f.agent.cut + 0.01));
      }
      const deal = CAREER_DEALS[project.deal];
      const advance = multiply(awe(sim), deal.advanceWeeks);
      if (advance.units > 0n) pay(sim, net(f, advance));
      project.contractUntil = deal.months > 0 ? s.day + deal.months * 30 : undefined;
      project.stage = 'production';
      project.nextMilestoneDay = s.day + (project.kind === 'series' ? 45 : 60);
      const book = f.careerProjects?.find((item) => item.lane === 'author');
      if (book) book.nextMilestoneDay += 30;
      f.careerPlan = undefined;
      return `${project.kind === 'series' ? 'The series' : 'The film'} starts in rehearsals. The next scene decision comes after the first block of shooting.`;
    }
    case 'path_book_draft':
    case 'path_book_revision': {
      const project = (f.careerProjects ?? []).find((item) => item.lane === 'author' && (item.stage === 'draft' || item.stage === 'revision'));
      if (!project) return 'There is no draft waiting on the desk.';
      if (choiceId === 'shelve') {
        f.careerProjects = f.careerProjects?.filter((item) => item.id !== project.id);
        f.careerPlan = undefined;
        f.setbacks++;
        nudge(f, { reputation: -1 });
        return `You put “${project.title}” away. The time and the pages are still part of the story, but there is no release yet.`;
      }
      if (choiceId === 'polish') {
        project.quality = clamp(project.quality + (project.stage === 'revision' ? 5 : 8), 0, 100);
        project.stage = 'revision';
        project.nextMilestoneDay = s.day + 30;
        s.player.stress = clamp(s.player.stress + 2, 0, 100);
        return `You stay with “${project.title}” for another month. The pages improve; so does the pile of tea cups.`;
      }
      project.stage = 'submission';
      project.nextMilestoneDay = s.day + 30;
      return `You send “${project.title}” out. A reply should come in about a month.`;
    }
    case 'path_book_submission': {
      const project = (f.careerProjects ?? []).find((item) => item.lane === 'author' && item.stage === 'submission');
      if (!project) return 'There is no manuscript waiting for an answer.';
      if (choiceId === 'revise') {
        project.quality = clamp(project.quality + 7, 0, 100);
        project.stage = 'revision';
        project.nextMilestoneDay = s.day + 30;
        return 'You take the notes seriously and rewrite it. The publisher can have another look next month.';
      }
      if (choiceId === 'self_publish') {
        const cost = multiply(awe(sim), 2);
        if (s.player.money.units < cost.units) {
          project.nextMilestoneDay = s.day + 30;
          return `You need about ${cash(sim, cost)} for editing, printing and getting the book in front of people. The manuscript stays ready for now.`;
        }
        pay(sim, multiply(cost, -1));
        project.deal = 'independent';
        project.royaltyShareBp = 10_000;
        project.mastersOwner = 'artist';
        project.contractUntil = undefined;
      } else {
        if (project.deal === 'independent') project.deal = 'small';
        const deal = CAREER_DEALS[project.deal];
        const advance = multiply(awe(sim), deal.advanceWeeks);
        if (advance.units > 0n) pay(sim, net(f, advance));
        project.royaltyShareBp = deal.shareBp;
        project.mastersOwner = deal.owner;
        project.contractUntil = deal.months > 0 ? s.day + deal.months * 30 : undefined;
      }
      project.stage = 'release';
      project.nextMilestoneDay = s.day + 30;
      return choiceId === 'self_publish' ? 'You pay for the first run and keep the rights. The book is due out next month.' : 'You sign the publisher’s terms. The advance lands now; the book is due out next month.';
    }
    case 'path_acting_scene': {
      const project = (f.careerProjects ?? []).find((item) => item.lane === 'acting' && item.stage === 'production');
      if (!project) return 'The shoot has wrapped.';
      if (choiceId === 'director') project.quality = clamp(project.quality + 6, 0, 100);
      else if (choiceId === 'improvise') {
        if (sim.rng.events.chance(0.55)) project.quality = clamp(project.quality + 12, 0, 100);
        else { project.quality = clamp(project.quality - 8, 0, 100); nudge(f, { heat: 4, reputation: -1 }); }
      } else {
        project.quality = clamp(project.quality + 2, 0, 100);
        s.player.stress = clamp(s.player.stress - 4, 0, 100);
      }
      project.stage = 'premiere';
      project.nextMilestoneDay = s.day + 30;
      return 'The shoot wraps. There is a month of editing, then the first reviews and audience numbers arrive.';
    }
    case 'path_fame_main_career': {
      const lane = f.careerOfferLane ?? f.mainCareer ?? (f.lane === 'acting' || f.lane === 'author' ? f.lane : undefined);
      if (choiceId === 'wait') { f.careerMainOfferDay = s.day + 365; return 'You keep both doors open for another year.'; }
      if (lane !== 'acting' && lane !== 'author') return 'The offer has gone.';
      f.mainCareer = lane;
      f.careerIncomeLeadMonths = 3;
      f.careerMainOfferDay = undefined;
      f.careerOfferLane = undefined;
      if (choiceId === 'focus' && s.player.job) {
        closeEmployment(sim, 'resigned');
        const job = s.player.job;
        s.player.job = undefined;
        log(sim, { kind: 'milestone', title: 'A new main career', text: `You leave ${job.careerId.replaceAll('_', ' ')} to work in ${LANES[lane].label.toLowerCase()}.`, significance: 3, eventId: 'fame_main_career' });
        return `You hand in your notice. ${LANES[lane].label} is the main work now.`;
      }
      return `You keep the day job for security, but ${LANES[lane].label.toLowerCase()} is now the main career.`;
    }
    case 'path_awards': {
      const best = (f.works ?? []).filter((w) => yearOfDay(w.day) === year(sim) - 1).sort((a, b) => b.quality - a.quality)[0];
      const won = sim.rng.events.chance(clamp(((best?.quality ?? 70) - 60) / 60, 0.1, 0.6));
      if (!won) {
        if (choiceId === 'attend') nudge(f, { heat: 4 });
        return choiceId === 'attend' ? 'The envelope opens on someone else’s name. You applaud with the face you practised.' : 'You watch it on television. Somebody else wins. You go to bed early.';
      }
      f.awards = (f.awards ?? 0) + 1;
      f.milestones = (f.milestones ?? 0) + 1;
      f.love = clamp((f.love ?? 50) + 6, 0, 100);
      nudge(f, { standing: progress(f, choiceId === 'attend' ? 30 : 18), reputation: 8, heat: choiceId === 'attend' ? 10 : 4 });
      log(sim, { kind: 'milestone', title: 'An award', text: `Won for “${best?.title ?? 'the work'}”.`, significance: 5, eventId: 'fame_award' });
      letter(sim, 'The Academy', 'Congratulations', `Congratulations on your award for “${best?.title ?? 'your work'}”.`);
      return choiceId === 'attend' ? 'They read your name. You do not remember walking to the stage, or anything you said there, only the noise.' : 'You win. Someone reads out a message you scribbled on the back of an envelope. It gets a laugh.';
    }
    case 'path_paparazzi':
      if (choiceId === 'smile') {
        nudge(f, { heat: -3, reputation: 1 });
        f.clout = clamp((f.clout ?? 0) + 2, 0, 100);
        return 'You smile, you wave, you get in the car. A picture of you looking reasonable appears on page seven.';
      }
      if (choiceId === 'confront') {
        nudge(f, { heat: 12, reputation: -6, standing: progress(f, 4) });
        f.clout = clamp((f.clout ?? 0) + 8, 0, 100);
        s.player.stress = clamp(s.player.stress - 4, 0, 100);
        return 'You say it. They print it. It is the most-read thing you have done all year.';
      }
      nudge(f, { heat: -6 });
      return 'Through the kitchens, past a startled pastry chef, into a taxi. For tonight, you got away.';
    case 'path_sponsor': {
      const tier = (f.reputation ?? 50) < 25 ? 0.6 : (f.reputation ?? 50) >= 75 ? 1.2 : 1;
      const imageTier = f.brandImage === 'clean' ? 1.15 : f.brandImage === 'outlaw' ? 0.7 : 1;
      const sportsTier = f.lane === 'sports' && f.sportsClub ? 1.1 : 1;
      const weekly = multiply(awe(sim), (0.25 + (f.fanbase ?? 0) / 80) * Math.max(1, f.rank) * tier * imageTier * sportsTier * (f.agent ? 1.3 : 1));
      if (choiceId === 'reject') {
        nudge(f, { reputation: 4 });
        f.clout = clamp((f.clout ?? 0) - 1, 0, 100);
        return 'You say no. Your agent, if you have one, says nothing for a long time.';
      }
      if (choiceId === 'haggle' && !sim.rng.events.chance(0.6)) return 'Your agent holds out. The brand walks away. Somewhere, someone else is smiling about margarine.';
      const amount = choiceId === 'haggle' ? multiply(weekly, 1.5) : weekly;
      (f.contracts ??= []).push({ kind: 'sponsor', label: 'Sponsorship', weekly: net(f, amount), until: addYears(s.day, 1) });
      nudge(f, { reputation: -4 });
      f.clout = clamp((f.clout ?? 0) + 2, 0, 100);
      return `Signed: ${cash(sim, net(f, amount))} a week for a year, for being photographed holding something.`;
    }
    case 'path_viral': {
      if (choiceId === 'ride') {
        f.clout = clamp((f.clout ?? 0) + 12, 0, 100);
        f.fanbase = clamp((f.fanbase ?? 0) + 6, 0, 100);
        f.credibility = clamp((f.credibility ?? 55) - 4, 0, 100);
        nudge(f, { heat: 10, standing: progress(f, 8) });
        return 'You give them more of the same before midnight. The numbers go up, and a few people who liked the old thing quietly leave.';
      }
      f.credibility = clamp((f.credibility ?? 55) + 4, 0, 100);
      f.love = clamp((f.love ?? 50) + 3, 0, 100);
      nudge(f, { heat: 4, reputation: 2 });
      return 'You post nothing at all. By Friday the clip has been replaced by a dog on a skateboard, which is, on balance, a relief.';
    }
    case 'path_sponsor_drop': {
      f.contracts = (f.contracts ?? []).filter((c) => c.kind !== 'sponsor');
      if (choiceId === 'apologise') { nudge(f, { reputation: 8, heat: -5 }); return 'The brand keeps its distance in public and the contract ends quietly. You salvage a little respect.'; }
      nudge(f, { reputation: -3, heat: 8 }); f.clout = clamp((f.clout ?? 0) + 7, 0, 100); return 'The brand walks away. The row travels farther than the product ever did.';
    }
    default:
      return '';
  }
}

/** Scandal pressure is halved with a publicist on retainer (paths.ts tickFame). */
export function scandalShield(sim: Sim): number {
  return (fame(sim).publicistUntil ?? 0) > sim.state.day ? 0.5 : 1;
}
