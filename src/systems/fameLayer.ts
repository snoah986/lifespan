/**
 * The fame layer (contracts/fame.ts, docs/FAME_REDESIGN.md §1 and §5): one place that knows who has heard of the player.
 *
 * Any system feeds it with one call:
 *
 *     feedFame(sim, { tag: 'sport_transfer', title: 'Transfer: Halden Town', slots: { club: 'Halden Town' } })
 *
 * The tag picks a rule from the `fame_rules` content pack; the layer moves reach, opinion, love and heat, writes down
 * the story, and — if it is news somewhere the player is known — gives it to papers, stations or sites that exist that
 * year. Systems that do not call it still count: once a month the layer reads the life's own log and the records of
 * works, football, courts and office, and feeds what the public could have seen. No event, no headline.
 *
 * Pure. All rolls come from streams derived from the seed, so fame can never shift a gameplay roll.
 */
import { offenceWords } from './youthJustice';
import { byRegion } from '../world/countries';
import { currentOffice } from '../paths/politics';
import { createRng, type RandomStream } from '../engine/rng';
import { yearOfDay, type Day } from '../engine/calendar';
import { clamp, playerAge, textContext, type Sim } from '../engine/sim';
import { render } from '../writing/render';
import { FAME_AREAS, FAME_AUDIENCES, type FameArea, type FameDelta, type FameLayerState, type PressOutletsPack } from '../contracts/fame';
import type { LogEntry } from '../engine/state';
import type { PublicLifeState, PublicStory } from './fameTypes';

export type PressOutlet = PressOutletsPack['outlets'][number];

/** Every tag the shipped rules know. Other systems may use any of these. */
export const FAME_TAGS = [
  'local_talent', 'sport_scouted', 'sport_signed', 'sport_transfer', 'sport_goals', 'sport_season', 'sport_big_game', 'sport_bad_day', 'sport_trophy',
  'work_out', 'work_hit', 'work_flop', 'tour', 'award', 'breakthrough',
  'viral_post', 'online_following', 'online_row', 'deleted_post',
  'candidate', 'elected', 'lost_office', 'statecraft', 'royal_event',
  'charged', 'convicted', 'cleared', 'notorious', 'scandal', 'resurfaced', 'beef',
  'business_news', 'business_big', 'service_honour', 'lottery_win', 'good_cause', 'interview_good', 'interview_bad', 'apology', 'caught_lying', 'private_life', 'selling_out',
] as const;
export type FameTag = (typeof FAME_TAGS)[number];

export interface FameFeed {
  tag: FameTag;
  /** The plain fact, as you would write it in the log: "Transfer: Halden Town". */
  title: string;
  detail?: string;
  /** Multiplies the rule (0.25 = a small version of it, 2 = a very big one). Default 1. */
  scale?: number;
  /** The most this can ever make you known in an area: a pub singer does not become a household name by singing more. */
  caps?: Partial<Record<FameArea, number>>;
  /** Words the headline may use: club, work, office, business, amount… */
  slots?: Record<string, string>;
  npcIds?: string[];
  /** A stable key for the source; the same key is only ever news once. */
  about?: string;
  /** false = moves fame quietly, no headline. */
  news?: boolean;
  scandalId?: string;
}

const STORY_CAP = 80;
const zeroAreas = (): Record<FameArea, number> => ({ street: 0, city: 0, national: 0, international: 0 });

/** A stream of its own for anything fame rolls. */
export const sideRng = (sim: Pick<Sim, 'state'>, key: string): RandomStream => createRng(`${sim.state.seed}:public:${key}`, 'events');

/** Write text from the grammar packs without touching the save's text stream. */
export function sideWrite(sim: Sim, template: string, key: string, slots: Record<string, string> = {}): string {
  for (let i = 0; i < 8; i++) {
    const ctx = { ...textContext(sim), rng: createRng(`${sim.state.seed}:words:${key}:${i}`, 'text'), memory: undefined };
    const text = render(template, ctx).replace(/\{([a-z]+)\}/g, (m, id: string) => slots[id] ?? m);
    if (!/\{[a-z]+\}/.test(text)) return text;
  }
  return '';
}

export function fameLayer(sim: Sim): FameLayerState {
  return (sim.state.fameLayer ??= {
    reach: zeroAreas(),
    opinion: Object.fromEntries(FAME_AUDIENCES.map((a) => [a, 0])) as FameLayerState['opinion'],
    love: 0,
    heat: 0,
    lastFedDay: sim.state.player.birthDay,
    overlayOn: true,
  });
}

export function publicLife(sim: Sim): PublicLifeState {
  const s = sim.state;
  if (!s.publicLife) {
    const f = s.player.paths.fame;
    s.publicLife = {
      peak: zeroAreas(),
      stories: [],
      // An older save: the last two years are recent enough to have been in the papers; anything earlier is not news.
      logSeen: Math.max(0, s.log.findIndex((e) => e.day >= s.day - 730)),
      seen: {
        fameRank: f.rank, successes: f.successes, workDay: s.day - 730, scandals: f.scandals ?? 0,
        goals: s.player.football?.goals ?? 0, apps: s.player.football?.apps ?? 0,
        cases: Object.fromEntries((s.justiceLedger ?? []).map((c) => [c.caseId, c.status])),
        ...(s.politics?.office ? { office: s.politics.office.officeId } : {}),
      },
      applications: [],
      deals: [],
      dms: {},
      answers: {},
      last: {},
    };
  }
  return s.publicLife;
}

/** Known beyond the neighbourhood: this is when the papers start keeping a file. */
export function isKnown(sim: Pick<Sim, 'state'>): boolean {
  const r = sim.state.fameLayer?.reach;
  return Boolean(r && (r.city >= 15 || r.national >= 10));
}

export function ruleFor(sim: Pick<Sim, 'content'>, tag: string): FameDelta | undefined {
  for (const pack of sim.content.fameRules) {
    const rule = pack.rules.find((r) => r.tag === tag);
    if (rule) return rule.delta;
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Outlets

/** Outlets that exist today where the player lives. */
export function outletsNow(sim: Pick<Sim, 'state' | 'content'>): PressOutlet[] {
  const s = sim.state;
  const year = yearOfDay(s.day);
  return sim.content.pressOutlets.flatMap((p) => p.outlets).filter((o) => o.country === s.country && o.from <= year && (o.to ?? 9999) >= year && (o.cities.length === 0 || o.cities.includes(s.city)));
}

export const outletById = (sim: Pick<Sim, 'content'>, id: string): PressOutlet | undefined => sim.content.pressOutlets.flatMap((p) => p.outlets).find((o) => o.id === id);

const BAD = new Set<string>(['charged', 'convicted', 'notorious', 'scandal', 'resurfaced', 'online_row', 'deleted_post', 'caught_lying', 'interview_bad', 'sport_bad_day', 'lost_office', 'work_flop', 'beef']);
const GOOD = new Set<string>(['local_talent', 'sport_scouted', 'sport_signed', 'sport_goals', 'sport_big_game', 'sport_trophy', 'work_hit', 'award', 'breakthrough', 'elected', 'cleared', 'service_honour', 'good_cause', 'interview_good', 'business_big']);
/** News even about somebody nobody has heard of. */
const ALWAYS_NEWS = new Set<string>(['sport_transfer', 'award', 'elected', 'royal_event', 'convicted', 'notorious', 'business_big', 'lottery_win', 'sport_trophy', 'statecraft']);
/** Only news because it is you. */
const ONLY_IF_KNOWN = new Set<string>(['private_life', 'online_row', 'deleted_post', 'scandal', 'resurfaced', 'selling_out', 'work_flop', 'apology', 'beef', 'sport_goals', 'good_cause']);
/** A youth court case is not reported by name, and nobody under 16 is a scandal. */
const NOT_ABOUT_CHILDREN = new Set<string>(['charged', 'convicted', 'cleared', 'notorious', 'scandal', 'resurfaced', 'private_life', 'online_row', 'deleted_post', 'beef']);

function pickOutlets(sim: Sim, area: FameArea, tag: string, rng: RandomStream): PressOutlet[] {
  const all = outletsNow(sim);
  const local = all.filter((o) => o.kind === 'local_paper');
  if (area === 'street' || area === 'city') return local.slice(0, 1);
  const wide = all.filter((o) => o.kind !== 'local_paper');
  const weight = (o: PressOutlet) => {
    let w = o.reachBp;
    if (BAD.has(tag)) w *= o.stance < 0 ? 2 : 0.7;
    if ((tag === 'elected' || tag === 'statecraft' || tag === 'business_big') && (o.kind === 'broadsheet' || o.kind === 'tv')) w *= 2;
    if (o.kind === 'gossip_site' && !BAD.has(tag) && tag !== 'private_life') w *= 0.3;
    return w;
  };
  const out: PressOutlet[] = [];
  const pool = [...wide];
  const want = area === 'international' ? 3 : 2;
  while (out.length < want && pool.length) {
    let at = rng.next() * pool.reduce((n, o) => n + weight(o), 0);
    let i = 0;
    while (i < pool.length - 1 && (at -= weight(pool[i]!)) > 0) i++;
    const [o] = pool.splice(i, 1);
    if (!out.some((x) => x.kind === o!.kind)) out.push(o!);
  }
  return out;
}

function headlineFor(sim: Sim, feed: FameFeed, key: string): string {
  const p = sim.state.player;
  const slots = {
    name: `${p.firstName} ${p.surname}`, surname: p.surname, first: p.firstName, district: p.neighbourhood, age: String(playerAge(sim)), what: feed.title, ...feed.slots,
  };
  const rule = `headline_${feed.tag}`;
  const text = sim.content.grammarRules.has(rule) ? sideWrite(sim, `{{@${rule}}}`, key, slots) : '';
  const line = text || `${slots.name}: ${feed.title}`;
  return line[0]!.toUpperCase() + line.slice(1);
}

// ---------------------------------------------------------------------------------------------------------------------
// Feeding

/**
 * Tell the public something happened. Returns the story it became, or undefined when there is none (an unknown tag, a
 * source already used, or `news: false`). Safe to call from any system at any time.
 */
export function feedFame(sim: Sim, feed: FameFeed): PublicStory | undefined {
  const delta = ruleFor(sim, feed.tag);
  if (!delta) return undefined;
  const s = sim.state;
  const layer = fameLayer(sim);
  const life = publicLife(sim);
  const about = feed.about ?? `${s.day}:${feed.title}`;
  if (life.stories.some((x) => x.about === about && x.tag === feed.tag)) return undefined;
  const scale = feed.scale ?? 1;
  const child = playerAge(sim) < 18 && NOT_ABOUT_CHILDREN.has(feed.tag);
  for (const area of FAME_AREAS) {
    const d = (delta.reach[area] ?? 0) * scale;
    if (!d || (child && area !== 'street')) continue;
    const now = layer.reach[area];
    const cap = feed.caps?.[area] ?? 100;
    // The better known you are, the less each new thing adds.
    const next = d > 0 ? Math.max(now, Math.min(cap, now + (d * (100 - now)) / 100)) : now + d;
    layer.reach[area] = clamp(next, 0, 100);
    life.peak[area] = Math.max(life.peak[area], layer.reach[area]);
  }
  // Opinion only forms where people have heard of you.
  const heard = Math.min(1, 0.25 + Math.max(layer.reach.street / 200, layer.reach.city / 60, layer.reach.national / 30));
  for (const a of FAME_AUDIENCES) {
    const d = (delta.opinion[a] ?? 0) * scale * heard;
    if (!d) continue;
    // Harder to move someone further the way they already lean.
    const room = layer.opinion[a] * d > 0 ? (100 - Math.abs(layer.opinion[a])) / 100 : 1;
    layer.opinion[a] = clamp(layer.opinion[a] + d * room, -100, 100);
  }
  layer.love = clamp(layer.love + delta.love * scale * heard, -100, 100);
  layer.heat = clamp(layer.heat + delta.heat * scale * (delta.heat > 0 ? heard : 1), 0, 100);
  layer.lastFedDay = s.day;
  if (isKnown(sim)) life.knownDay ??= s.day;

  // Quiet feeds move the needle and leave no story behind.
  if (feed.news === false) return undefined;

  const r = layer.reach;
  const cap = (a: FameArea) => (feed.caps?.[a] ?? 100) > 0 && (delta.reach[a] ?? (r[a] >= 25 ? 1 : 0)) > 0;
  const area: FameArea = r.international >= 25 && cap('international') ? 'international' : r.national >= 12 && cap('national') ? 'national' : r.city >= 6 && cap('city') ? 'city' : 'street';
  const news = !child
    && (ALWAYS_NEWS.has(feed.tag) || (isKnown(sim) ? true : !ONLY_IF_KNOWN.has(feed.tag) && area !== 'street' && delta.reach.city !== undefined));
  const id = `story_${life.stories.length ? Number(life.stories.at(-1)!.id.slice(6)) + 1 : 1}`;
  const rng = sideRng(sim, `press:${about}`);
  const coverage = news ? pickOutlets(sim, area, feed.tag, rng).map((o, i) => ({ outletId: o.id, headline: headlineFor(sim, feed, `${about}:${feed.tag}:${i}`) })) : [];
  // Two outlets that wrote the same line ran one line.
  const lines = coverage.filter((c, i) => coverage.findIndex((x) => x.headline === c.headline) === i);
  const story: PublicStory = {
    id, day: s.day, tag: feed.tag, what: feed.title, detail: feed.detail ?? '', about, tone: BAD.has(feed.tag) ? 'bad' : GOOD.has(feed.tag) ? 'good' : 'neutral', area, coverage: lines,
    ...(feed.npcIds?.length ? { npcIds: feed.npcIds } : {}),
    ...(feed.scandalId ? { scandalId: feed.scandalId } : {}),
  };
  life.stories.push(story);
  if (life.stories.length > STORY_CAP) {
    const quiet = life.stories.findIndex((x) => x.coverage.length === 0);
    life.stories.splice(quiet >= 0 ? quiet : 0, 1);
  }
  return story;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading the life: the public part of the log and the records

type LogRule = (e: LogEntry, sim: Sim) => FameFeed | undefined;
const after = (title: string) => title.slice(title.indexOf(':') + 1).trim();
const LOCAL = { city: 12, national: 0, international: 0 };

const OFFICE_CAPS = {
  local: { street: 80, city: 45, national: 4, international: 0 },
  national: { city: 60, national: 35, international: 5 },
  cabinet: { national: 75, international: 35 },
  executive: { national: 100, international: 90 },
} as const;
const OFFICE_SCALE = { local: 1, national: 2, cabinet: 4, executive: 7 } as const;
const officeTier = (sim: Sim): keyof typeof OFFICE_CAPS => currentOffice(sim.state)?.tier ?? 'national';

/** Log entries the public can see, by event id. Secret things (stashes, spying, a job that came off) are not here. */
const LOG_RULES: Record<string, LogRule> = {
  school_scouted: (e) => ({ tag: 'sport_scouted', title: e.title, caps: LOCAL }),
  school_sport: (e) => ({ tag: 'local_talent', title: e.title, caps: LOCAL, slots: { skill: e.title.split(':')[0]!.toLowerCase() } }),
  school_music: (e) => ({ tag: 'local_talent', title: e.title, caps: LOCAL, slots: { skill: 'music' } }),
  football_signed: (e, sim) => {
    const f = sim.state.player.football;
    const pro = f?.tier === 4;
    return { tag: 'sport_signed', title: e.title, scale: pro ? 1 : 0.35, caps: pro ? { city: 60, national: 45 } : { street: 45, city: 12, national: 0 }, slots: { club: f?.club ?? 'the club' } };
  },
  football_transfer: (e, sim) => ({ tag: 'sport_transfer', title: e.title, caps: sim.state.player.football?.tier === 4 ? { city: 70, national: 60, international: 20 } : LOCAL, slots: { club: after(e.title) } }),
  football_season: (e, sim) => {
    const f = sim.state.player.football;
    const boss = Boolean(f?.stopped);
    const tag = e.title.startsWith('Champions') ? 'sport_trophy' : e.title.startsWith('Relegated') && boss ? 'sport_bad_day' : undefined;
    return tag ? { tag, title: e.title, scale: boss || f?.tier === 4 ? 1 : 0.4, caps: boss ? { city: 60, national: 45, international: 5 } : TIER_CAPS[f?.tier ?? 0], slots: { club: e.title.startsWith('Champions') ? after(e.title) : f?.club ?? 'the club' } } : undefined;
  },
  football_transfer_request: (e, sim) => ({ tag: 'sport_bad_day', title: e.title, slots: { club: sim.state.player.football?.club ?? 'the club' } }),
  fame_viral: (e) => ({ tag: 'viral_post', title: e.title }),
  fame_award: (e) => ({ tag: 'award', title: e.title }),
  fame_villain: (e) => ({ tag: 'beef', title: e.title }),
  fame_charity: (e) => ({ tag: 'good_cause', title: e.title }),
  politics_campaign: (e) => ({ tag: 'candidate', title: e.title, caps: OFFICE_CAPS.local }),
  politics_election: (e, sim) => {
    const office = after(e.title);
    if (/^(Elected|Re-elected)/.test(e.title)) return { tag: 'elected', title: e.title, scale: OFFICE_SCALE[officeTier(sim)], caps: OFFICE_CAPS[officeTier(sim)], slots: { office } };
    return /^Voted out/.test(e.title) ? { tag: 'lost_office', title: e.title, slots: { office } } : { tag: 'candidate', title: e.title, caps: OFFICE_CAPS.local, slots: { office } };
  },
  politics_appointment: (e, sim) => ({ tag: 'elected', title: e.title, scale: OFFICE_SCALE[officeTier(sim)], caps: OFFICE_CAPS[officeTier(sim)], slots: { office: after(e.title) } }),
  politics_deselected: (e) => ({ tag: 'lost_office', title: e.title, slots: { office: after(e.title) } }),
  politics_resign: (e) => ({ tag: 'lost_office', title: e.title, slots: { office: after(e.title) } }),
  politics_war: (e) => ({ tag: 'statecraft', title: e.title }),
  politics_coup: (e) => ({ tag: 'statecraft', title: e.title, scale: 2 }),
  politics_martial: (e) => ({ tag: 'statecraft', title: e.title }),
  politics_overthrown: (e) => ({ tag: 'lost_office', title: e.title, scale: 2, slots: { office: 'office' } }),
  politics_bribe_exposed: (e) => ({ tag: 'scandal', title: e.title }),
  politics_party_founded: (e) => ({ tag: 'statecraft', title: e.title, scale: 0.4, caps: { national: 20, international: 0 } }),
  case_charged: (e) => ({ tag: 'charged', title: e.title }),
  crime_appeal: (e) => ({ tag: 'cleared', title: e.title }),
  prison_escape: (e) => ({ tag: 'notorious', title: e.title, caps: { national: 45, international: 5 } }),
  crime_evidence: (e) => ({ tag: 'notorious', title: e.title, scale: 0.6, caps: { national: 35, international: 0 } }),
  syndicate_seized: (e) => ({ tag: 'notorious', title: e.title, caps: { national: 50 } }),
  fraud_settled: (e) => ({ tag: 'scandal', title: e.title, scale: 0.7 }),
  party_leak_denied: (e) => ({ tag: 'caught_lying', title: e.title }),
  paranoia_spill: (e) => (/interview/i.test(e.title) ? { tag: 'interview_bad', title: e.title } : undefined),
  party_attend: (e) => (/photograph/i.test(e.title) ? { tag: 'scandal', title: e.title, scale: 0.6 } : undefined),
  business_ipo: (e) => ({ tag: 'business_big', title: e.title, caps: { national: 35, international: 10 }, slots: { business: e.title.split(' lists as ')[0]! } }),
  business_founded: (e) => ({ tag: 'business_news', title: e.title, caps: LOCAL, slots: { business: e.title.replace(/ opens$/, '') } }),
  venture_exit: (e) => ({ tag: 'business_big', title: e.title, scale: 0.7, caps: { national: 25, international: 5 }, slots: { business: 'the company' } }),
  studio_release: (e) => ({ tag: e.significance >= 5 ? 'work_hit' : 'work_out', title: e.title, scale: 0.6, slots: { work: e.title.replace(/ releases$/, '') } }),
  royal_birth: (e) => ({ tag: 'royal_event', title: e.title, scale: 2 }),
  royal_marriage: (e) => ({ tag: 'royal_event', title: e.title, scale: 2 }),
  royal_coronation: (e) => ({ tag: 'royal_event', title: e.title, scale: 3 }),
  royal_claim: (e) => ({ tag: 'royal_event', title: e.title }),
  royal_abdicate: (e) => ({ tag: 'royal_event', title: e.title, scale: 2 }),
  royal_deposed: (e) => ({ tag: 'royal_event', title: e.title, scale: 2 }),
  military_promotion: (e) => (e.significance >= 5 ? { tag: 'service_honour', title: e.title, caps: { city: 25, national: 10 } } : undefined),
  married: (e) => ({ tag: 'private_life', title: e.title, npcIds: e.npcIds }),
  divorced: (e) => ({ tag: 'private_life', title: e.title, npcIds: e.npcIds }),
  partner_divorce: (e) => ({ tag: 'private_life', title: e.title, npcIds: e.npcIds }),
};

function readLog(sim: Sim, life: PublicLifeState): void {
  const { log } = sim.state;
  if (life.logSeen > log.length) life.logSeen = log.length;
  for (; life.logSeen < log.length; life.logSeen++) {
    const e = log[life.logSeen]!;
    const feed = !e.eventId ? undefined
      : e.eventId.startsWith('memoir_') && / released$/.test(e.title) ? { tag: 'work_out' as const, title: e.title, scale: 2, slots: { work: e.title.replace(/ released$/, '') } }
        : LOG_RULES[e.eventId]?.(e, sim);
    if (feed) feedFame(sim, { detail: e.text, about: `log:${e.day}:${e.eventId}:${e.title}`, ...feed });
  }
}

const RANK_CAPS: Partial<Record<FameArea, number>>[] = [
  { city: 8, national: 0, international: 0 },
  { street: 60, city: 28, national: 4, international: 0 },
  { city: 60, national: 24, international: 4 },
  { city: 85, national: 55, international: 16 },
  { national: 80, international: 45 },
  {},
];

function readFamePath(sim: Sim, life: PublicLifeState): void {
  const f = sim.state.player.paths.fame;
  const seen = life.seen;
  const caps = RANK_CAPS[Math.max(0, Math.min(5, f.rank))]!;
  for (const w of f.works ?? []) {
    if (w.day <= seen.workDay) continue;
    const tag = w.quality >= 75 ? 'work_hit' : w.quality < 35 ? 'work_flop' : 'work_out';
    feedFame(sim, { tag, title: `“${w.title}” (${w.kind})`, about: `work:${w.day}:${w.title}`, caps, slots: { work: w.title, kind: w.kind } });
  }
  seen.workDay = Math.max(seen.workDay, ...(f.works ?? []).map((w) => w.day));
  if (f.successes > seen.successes) feedFame(sim, { tag: 'work_out', title: 'A show that went well', about: `shows:${f.successes}`, scale: 0.8, caps, news: false });
  if (f.rank > seen.fameRank && f.active) {
    feedFame(sim, { tag: 'breakthrough', title: ['', 'A local name', 'On the rise', 'A star', 'A household name', 'An icon'][f.rank] ?? 'A step up', about: `rank:${f.rank}:${sim.state.day}`, scale: 0.6 + f.rank * 0.5, caps });
  }
  if ((f.scandals ?? 0) > seen.scandals) feedFame(sim, { tag: 'scandal', title: 'A story in the papers about you', about: `pathscandal:${f.scandals}:${sim.state.day}`, caps });
  // Older hooks (football among them) move the path's reputation and heat directly: the public notices those too.
  const layer = fameLayer(sim);
  const rep = f.reputation ?? 50;
  if (f.active && seen.reputation !== undefined) layer.opinion.general = clamp(layer.opinion.general + (rep - seen.reputation) * 0.5, -100, 100);
  if (f.active && seen.pathHeat !== undefined && f.heat > seen.pathHeat) layer.heat = clamp(layer.heat + (f.heat - seen.pathHeat) * 0.4, 0, 100);
  Object.assign(seen, { fameRank: f.rank, successes: f.successes, scandals: f.scandals ?? 0, reputation: rep, pathHeat: f.heat });
}

/** How far a footballer's name carries, by the level of the club. */
const TIER_CAPS: Partial<Record<FameArea, number>>[] = [
  { street: 22, city: 0, national: 0, international: 0 },
  { street: 30, city: 3, national: 0, international: 0 },
  { street: 45, city: 14, national: 2, international: 0 },
  { street: 45, city: 12, national: 4, international: 0 },
  { city: 80, national: 62, international: 22 },
];

function readFootball(sim: Sim, life: PublicLifeState): void {
  const f = sim.state.player.football;
  if (!f) return;
  const goals = f.goals - life.seen.goals;
  const apps = f.apps - life.seen.apps;
  const due = sim.state.day - (life.last.football ?? 0) >= 90;
  if (!due || apps <= 0) return;
  life.last.football = sim.state.day;
  const caps = TIER_CAPS[f.tier];
  const news = f.tier === 4 && goals >= 4;
  if (goals > 0) feedFame(sim, { tag: 'sport_goals', title: `${goals} goal${goals === 1 ? '' : 's'} in ${apps} game${apps === 1 ? '' : 's'} for ${f.club}`, about: `goals:${f.goals}`, scale: Math.min(2, 0.4 + goals * 0.2) * (f.tier === 4 ? 1 : 0.5), caps, news, slots: { club: f.club, goals: String(goals) } });
  else feedFame(sim, { tag: 'sport_season', title: `${apps} games for ${f.club}`, about: `apps:${f.apps}`, caps, news: false, slots: { club: f.club } });
  life.seen.goals = f.goals;
  life.seen.apps = f.apps;
}

function readCourts(sim: Sim, life: PublicLifeState): void {
  const s = sim.state;
  for (const c of s.justiceLedger ?? []) {
    const before = life.seen.cases[c.caseId];
    if (before === c.status || !c.perpetratorIds.includes(s.player.id)) continue;
    life.seen.cases[c.caseId] = c.status;
    if (c.youth) continue;
    const crime = offenceWords(c.crimeType);
    // How heavy it was decides how far it travels.
    const weight = Math.min(2.2, 0.6 + (c.sentenceYears ?? 0) / 6);
    const caps = { city: Math.min(70, 10 + (c.sentenceYears ?? 0) * 4), national: Math.min(55, (c.sentenceYears ?? 0) * 3), international: 5 };
    const known = isKnown(sim);
    const base = { about: `case:${c.caseId}:${c.status}`, slots: { crime }, ...(known ? {} : { caps }) };
    if (c.status === 'charged') feedFame(sim, { tag: 'charged', title: `Charged: ${crime}`, scale: 0.7, ...base });
    if (c.status === 'convicted') feedFame(sim, { tag: 'convicted', title: `Convicted: ${crime}`, scale: weight, ...base });
    if (c.status === 'acquitted') feedFame(sim, { tag: 'cleared', title: `Cleared: ${crime}`, ...base });
  }
}

/** What an office or a standing career keeps in front of people without a single new event. */
function standingFloor(sim: Sim): Partial<Record<FameArea, number>> {
  const s = sim.state;
  const out: Partial<Record<FameArea, number>> = {};
  const raise = (more: Partial<Record<FameArea, number>>) => { for (const a of FAME_AREAS) out[a] = Math.max(out[a] ?? 0, more[a] ?? 0); };
  if (s.politics?.office) raise({ local: { street: 45, city: 12 }, national: { street: 40, city: 25, national: 14 }, cabinet: { street: 60, city: 50, national: 48, international: 12 }, executive: { street: 95, city: 95, national: 92, international: 60 } }[officeTier(sim)]);
  if (s.royalty?.active) raise({ street: 90, city: 90, national: 85, international: 45 });
  const f = s.player.paths.fame;
  if (f.active) raise([{}, { street: 25, city: 8 }, { street: 40, city: 22, national: 8 }, { street: 60, city: 45, national: 26, international: 6 }, { street: 75, city: 65, national: 48, international: 20 }, { street: 90, city: 80, national: 70, international: 45 }][f.rank] ?? {});
  if (s.player.football?.tier === 4 && !s.player.football.stopped) raise({ street: 40, city: 18, national: 9 });
  return out;
}

/** Read what happened since last month and feed it. */
export function readLife(sim: Sim): void {
  const life = publicLife(sim);
  fameLayer(sim);
  readLog(sim, life);
  readFamePath(sim, life);
  readFootball(sim, life);
  readCourts(sim, life);
}

/** Months since the last thing worth telling anyone. */
export const quietMonths = (sim: Sim): number => Math.max(0, Math.floor((sim.state.day - fameLayer(sim).lastFedDay) / 30));

/** Monthly: read the life, then let everyone forget a little. */
export function fameLayerMonthly(sim: Sim): void {
  readLife(sim);
  const layer = fameLayer(sim);
  const life = publicLife(sim);
  const decay = (sim.content.fameRules[0]?.decayBpPerMonth ?? 300) / 10_000;
  const floor = standingFloor(sim);
  const quiet = quietMonths(sim) >= 3;
  for (const a of FAME_AREAS) {
    // A name once known everywhere never quite goes: "didn't you use to be…"
    const residue = life.peak[a] >= 50 ? life.peak[a] * 0.12 : 0;
    const keep = Math.max(residue, floor[a] ?? 0);
    const now = layer.reach[a];
    const speed = decay * (quiet ? 1.6 : 1) * (a === 'international' ? 1.3 : a === 'street' ? 0.7 : 1);
    layer.reach[a] = now > keep ? Math.max(keep, now * (1 - speed)) : now + (keep - now) * 0.15;
    if (layer.reach[a] < 0.05) layer.reach[a] = 0;
    life.peak[a] = Math.max(life.peak[a], layer.reach[a]);
  }
  for (const a of FAME_AUDIENCES) layer.opinion[a] = Math.abs(layer.opinion[a]) < 0.2 ? 0 : layer.opinion[a] * 0.985;
  layer.love *= 0.985;
  layer.heat *= 0.86;
  if (isKnown(sim)) life.knownDay ??= sim.state.day;
}

// ---------------------------------------------------------------------------------------------------------------------
// Plain words for the pages

export const areaName = (sim: Pick<Sim, 'state'>, area: FameArea): string =>
  area === 'street' ? sim.state.player.neighbourhood
    : area === 'city' ? byRegion(sim.state.region, { uk: 'London', us: 'New York', de: 'Berlin' })
      : area === 'national' ? byRegion(sim.state.region, { uk: 'the country', us: 'the country', de: 'Germany' })
        : 'the rest of the world';

export function reachWord(value: number): string {
  if (value < 4) return 'nobody has heard of you';
  if (value < 15) return 'a few people know the name';
  if (value < 35) return 'people half-recognise you';
  if (value < 60) return 'most people have heard of you';
  if (value < 85) return 'nearly everyone knows you';
  return 'everyone knows you';
}

export function opinionWord(value: number): string {
  if (value <= -45) return 'can’t stand you';
  if (value <= -15) return 'have gone off you';
  if (value < 15) return 'haven’t made up their minds';
  if (value < 45) return 'like you';
  return 'adore you';
}

/** The headlines about this life, newest first. */
export function myHeadlines(sim: Pick<Sim, 'state'>, limit = 12): PublicStory[] {
  return (sim.state.publicLife?.stories ?? []).filter((x) => x.coverage.length > 0).slice(-limit).reverse();
}

/** How many stories ran in the last `days`: what a platform or a brand looks at. */
export const pressCount = (sim: Pick<Sim, 'state'>, days: Day): number =>
  (sim.state.publicLife?.stories ?? []).filter((x) => x.coverage.length > 0 && x.day > sim.state.day - days).length;
