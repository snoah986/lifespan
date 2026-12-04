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
import { addYears, yearOfDay, yearsBetween } from '../engine/calendar';
import { log } from '../engine/events';
import { mediaDistributionAt } from '../world/historicalRuntime';
import { multiply, type Money } from '../engine/money';
import { birthDayForAge, clamp, createNpc, write, type Sim } from '../engine/sim';
import type { AttributeId } from '../engine/attributes';
import type { Card } from '../engine/state';
import { nudge } from './effects';
import { awe, card, cash, letter, paths, pay, progress, roll, skill, yieldOf, type ActionDef, type PathPerformance } from './paths';
import type { FameLane, PathState } from './types';

const AGENT_CUT = 0.15;

export const LANES: Record<FameLane, { label: string; attrs: AttributeId[]; from?: number }> = {
  music: { label: 'Music', attrs: ['creativity', 'charisma', 'coordination'] },
  acting: { label: 'Acting and film', attrs: ['charisma', 'appearance', 'empathy'] },
  sports: { label: 'Sport', attrs: ['fitness', 'coordination', 'stamina'] },
  creator: { label: 'Online creator', attrs: ['creativity', 'charisma', 'humour'], from: 1995 },
  author: { label: 'Author and TV personality', attrs: ['languageAptitude', 'creativity', 'publicSpeaking'] },
};

const fame = (sim: Sim) => paths(sim).fame;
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
}

/** The read a player gets in the Fame panel: tier, what they are known for, love vs heat, perks and pressure. */
export function fameProfile(sim: Sim): FameProfile {
  const f = fame(sim);
  const tier = Math.max(0, Math.min(TIERS.length - 1, Math.round(((f.rank ?? 0) * 1.6 + (f.fanbase ?? 0) / 25 + (f.clout ?? 0) / 40) / 1.6)));
  const love = Math.round(f.love ?? 50);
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
  f.standing = Math.max(f.standing, 12);
  f.fanbase = Math.max(f.fanbase ?? 0, 4);
  f.love ??= 50;
  f.credibility ??= 55;
  log(sim, { kind: 'milestone', title: LANES[lane].label, text: reason ?? `Set out to make a name in ${LANES[lane].label.toLowerCase()}.`, significance: 3, eventId: 'fame_lane' });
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

function runMove(sim: Sim, m: MoveDef, perf?: PathPerformance): Card[] {
  const s = sim.state;
  const f = fame(sim);
  f.operations++;
  const project = m.work ? s.creativeProject : undefined;
  const rolloutBoost = project?.rollout === 'mainstream' ? 8 : project?.rollout === 'underground' ? 5 : project?.rollout === 'beef' ? 10 : project?.rollout === 'message' ? 3 : 0;
  const q = Math.round(clamp(quality(sim, m.lane, perf) + rolloutBoost + Math.min(5, (project?.marketing ?? 0) / 20), 0, 100));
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
  const rightsCut = project?.deal === 'label' || project?.deal === 'studio' || project?.deal === 'agency' ? 0.65 : 1;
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
    (f.works ??= []).push({ kind: project?.format ?? m.work.kind, title, day: s.day, quality: q, royalty });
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
    const spend = multiply(awe(sim), (project.marketing ?? 0) / 100);
    if (spend.units > 0n && s.player.money.units >= spend.units) pay(sim, spend);
    nudge(f, { reputation: project.pr === 'protect' ? 4 : project.rollout === 'beef' ? -5 : 0, heat: project.rollout === 'beef' ? 10 : project.pr === 'protect' ? -3 : 0 });
    if (project.collaborator) made += ` with ${project.collaborator}`;
    s.creativeProject = undefined;
  }
  if (m.id === 'fame_collab') nudge(f, { reputation: -5 });
  const verdict = hit ? 'It is a hit: the reviews glow, the numbers climb, and strangers start using your first name.' : flop ? 'It sinks. A few kind words, mostly from people who know you.' : 'It does respectably: not a sensation, but it keeps your name in circulation.';
  return [card(sim, 'path_fame', `${m.label(sim)}${made}`, `${verdict}${fee.units > 0n ? ` ${cash(sim, fee)} after everyone’s cut.` : ''}`, { significance: hit ? 4 : 2 })];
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
    hint: lane === 'sports' ? 'Sport: needs a sporting record from school or real fitness.' : `Make your name in ${LANES[lane].label.toLowerCase()}.`,
    show: (sim) => active(sim) && !fame(sim).lane && (LANES[lane].from === undefined || year(sim) >= LANES[lane].from!),
    blocker: (sim) => {
      if (lane !== 'sports') return undefined;
      const sc = sim.state.player.schooling;
      const sporty = Object.values(sc?.sports ?? {}).some((r) => r.level >= 3) || sim.state.player.attributes.fitness >= 14 || sim.state.player.job?.careerId === 'athlete';
      return sporty ? undefined : 'Needs a sporting record or real fitness.';
    },
    run: (sim) => {
      fame(sim).lane = lane;
      log(sim, { kind: 'milestone', title: LANES[lane].label, text: `Set out to make a name in ${LANES[lane].label.toLowerCase()}.`, significance: 2, eventId: 'fame_lane' });
      return [card(sim, 'path_fame', LANES[lane].label, `From now on, this is what you are known for, or trying to be.`, { significance: 2 })];
    },
  }));
  const moves: ActionDef[] = MOVES.map((m) => ({
    id: m.id,
    path: 'fame',
    group: 'Work',
    label: m.label,
    hint: m.hint,
    show: (sim: Sim) => active(sim) && fame(sim).lane === m.lane && fame(sim).rank >= Math.max(0, m.rank - 1),
    blocker: (sim: Sim) => (fame(sim).rank < m.rank ? 'Needs a bigger name first.' : m.contract && (fame(sim).contracts ?? []).some((c) => c.kind === m.contract!.kind && c.until > sim.state.day) ? 'Already under contract.' : undefined),
    run: (sim: Sim, perf?: PathPerformance) => runMove(sim, m, perf),
  }));
  const business: ActionDef[] = [
    {
      id: 'fame_change_lane',
      path: 'fame',
      group: 'Deals',
      label: () => 'Change direction',
      hint: 'Start again in another lane. You keep your name, not your momentum.',
      show: (sim) => active(sim) && fame(sim).lane !== undefined,
      run: (sim) => {
        const f = fame(sim);
        f.lane = undefined;
        nudge(f, { standing: -20 });
        return [card(sim, 'path_fame', 'A new direction', 'You announce a change of direction. Interviewers ask about it for years.', { significance: 2 })];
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
      group: 'Press and PR',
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
      blocker: (sim) => sim.state.player.money.units >= multiply(awe(sim), 2).units ? undefined : 'You cannot afford the donation and event costs.',
      run: (sim) => { const f = fame(sim); pay(sim, multiply(awe(sim), -2)); nudge(f, { reputation: 8, standing: 4, heat: 2 }); f.fanbase = clamp((f.fanbase ?? 0) + 2, 0, 100); log(sim, { kind: 'milestone', title: 'A local cause', text: 'A neighbourhood fundraiser raises money and puts your name beside a cause people care about.', significance: 2, eventId: 'fame_charity' }); letter(sim, 'Community organiser', 'Thank you for showing up', 'The local group thanks you for the donation and the afternoon you gave them.'); return [card(sim, 'path_fame', 'A local cause', 'The hall is full, the raffle tickets sell, and people see a different side of you.', { significance: 2 })]; },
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
}

/** Monthly fame events: awards season, paparazzi, sponsorship offers. */
export function tickFameDepth(sim: Sim): Card | undefined {
  const f = fame(sim);
  if (!f.active || f.busy) return undefined;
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
  if ((f.reputation ?? 50) < 25 && (f.contracts ?? []).some((c) => c.kind === 'sponsor' && c.until > sim.state.day) && sim.rng.events.chance(0.12)) {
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
  if (f.rank >= 1 && !(f.contracts ?? []).some((c) => c.kind === 'sponsor') && sim.rng.events.chance((f.agent ? 0.07 : 0.035) + (f.fanbase ?? 0) / 500 + (f.reputation ?? 50) / 1000)) {
    const brand = sim.rng.text.pick(y < 1985 ? ['Brightway margarine', 'Halcyon cigarettes', 'Kestrel cola', 'Vantage motor oil'] : ['Kestrel cola', 'Lumen phones', 'Northgate building society', 'Vantage cars', 'Stride trainers']);
    const tier = (f.reputation ?? 50) < 25 ? 0.6 : (f.reputation ?? 50) >= 75 ? 1.2 : 1;
    const weekly = multiply(awe(sim), (0.25 + (f.fanbase ?? 0) / 80) * f.rank * tier * (f.agent ? 1.3 : 1));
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
      const weekly = multiply(awe(sim), (0.25 + (f.fanbase ?? 0) / 80) * Math.max(1, f.rank) * tier * (f.agent ? 1.3 : 1));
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
