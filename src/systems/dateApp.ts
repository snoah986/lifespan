/**
 * Meeting someone new: whatever the year offers (a column in the paper, a dating site, an app), one week at a time.
 *
 * - Adults only. The door opens at 18 and every profile is 18 or over; sixteen- and seventeen-year-olds have
 *   `teenLove.ts` instead, with people their own age they already know.
 * - A week brings a handful of profiles. A profile is only words until you match: nobody becomes a person in this life
 *   (an NPC, who then persists) until there is a match, so browsing does not fill the world with strangers.
 * - Reading the profile matters: what they write says which opening line and which sort of evening they would like.
 * - Some people are not what they say. That shows on the date, never on the screen beforehand.
 *
 * Pure: every roll uses the `npc` stream when a week's profiles are drawn, and `events` for how an evening goes.
 */
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { multiply, neg, type Money } from '../engine/money';
import { addMoney, ageOf, birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import type { Day } from '../engine/calendar';
import type { Npc, Person, SocialStatus } from '../engine/state';
import { byRegion, neighbourhoodsOf } from '../world/countries';
import { givenName, surname as randomSurname } from '../data/names';
import { inPrison } from '../paths/paths';
import { availableStatuses, partnerOf } from './dating';
import { weekView } from './week';

export const DATING_AGE = 18;

export type Seeking = 'women' | 'men' | 'everyone';
export type ServiceId = 'column' | 'word' | 'society' | 'site' | 'ember' | 'firstword' | 'latch' | 'velvet' | 'kindred';
export type DateTone = 'funny' | 'curious' | 'direct';
export type DatePlace = 'walk' | 'drink' | 'pictures' | 'gallery' | 'dinner';
/** What an evening turns up. Never sent to the screen before it happens. */
type Truth = 'as_described' | 'old_photos' | 'not_over_ex' | 'married' | 'after_money';

export interface DateProfile {
  id: string;
  firstName: string;
  surname: string;
  sex: Person['sex'];
  birthDay: Day;
  area: string;
  work: string;
  tone: DateTone;
  place: DatePlace;
  lines: [string, string];
  status: SocialStatus;
  /** Rolled when the profile was drawn, so the order you read them in changes nothing. */
  keen: boolean;
  truth: Truth;
}

export interface DateMatch {
  npcId: string;
  service: ServiceId;
  since: Day;
  lastDay: Day;
  tone: DateTone;
  place: DatePlace;
  lines: [string, string];
  truth: Truth;
  truthOut?: boolean;
  /** Said hello yet? */
  opened?: boolean;
  dates: number;
  goodDates: number;
  /** A request for money waiting for an answer. */
  asking?: boolean;
}

export interface DateAppState {
  service: ServiceId;
  seeking: Seeking;
  minAge: number;
  maxAge: number;
  joinedDay: Day;
  deck: DateProfile[];
  deckDay?: Day;
  matches: DateMatch[];
  lastDateDay?: Day;
}

export interface DatingService {
  id: ServiceId;
  name: string;
  kind: 'paper' | 'people' | 'app';
  /** Profiles a week. */
  deck: number;
  line: string;
}

const NEW_DECK_DAYS = 7;
const DATE_GAP_DAYS = 7;
const QUIET_AFTER_DAYS = 75;
const DATE_HOURS = 3;
export const GOOD_DATES_NEEDED = 3;
export const OFFICIAL_AT = 45;

// ---------------------------------------------------------------------------------------------------------------------
// What exists this year

/** The ways of meeting someone new that exist this year. All names are invented. */
export function datingServices(sim: Sim, seeking: Seeking = sim.state.dateApp?.seeking ?? defaultSeeking(sim)): DatingService[] {
  const year = yearOfDay(sim.state.day);
  const r = sim.state.region;
  const out: DatingService[] = [];
  if (year < 2010) {
    out.push({
      id: 'column', kind: 'paper', deck: 4,
      name: byRegion(r, { uk: 'Lonely Hearts', us: 'The Personals', de: 'Bekanntschaften' }),
      line: 'Small notices at the back of the paper. You write to a box number and wait for the post.',
    });
  }
  // Papers would not print a notice from a man looking for a man, or a woman for a woman, for most of this period.
  if (year < 1997 && seeking !== opposite(sim)) {
    out.push({ id: 'word', kind: 'people', deck: 2, name: 'Friends of friends', line: 'No notice, no names on paper. Somebody knows somebody, and is careful about it.' });
  }
  const upper = availableStatuses(sim).includes('wealthy');
  if (upper && year < 2016) out.push({ id: 'society', kind: 'people', deck: 2, name: 'Introductions', line: 'A hostess with a list. You are on it now, for the usual reasons.' });
  if (year >= 1997 && year < 2024) out.push({ id: 'site', kind: 'app', deck: 4, name: 'Two’s Company', line: 'A website with a long form. People here filled it in, which tells you something.' });
  if (year >= 2013) out.push({ id: 'ember', kind: 'app', deck: 7, name: 'Ember', line: 'Faces first. Plenty of people, not all of them looking for the same thing.' });
  if (year >= 2015) out.push({ id: 'firstword', kind: 'app', deck: 5, name: 'First Word', line: 'She writes first. If you are both women, whoever is braver does.' });
  if (year >= 2017) out.push({ id: 'latch', kind: 'app', deck: 4, name: 'Latch', line: 'Answers first, faces second. Fewer people, longer conversations.' });
  if (upper && year >= 2016) out.push({ id: 'velvet', kind: 'app', deck: 3, name: 'Velvet', line: 'By invitation. Everybody on it has been photographed at something.' });
  if (year >= 2038) out.push({ id: 'kindred', kind: 'app', deck: 2, name: 'Kindred', line: 'It has read everything you ever wrote and picked two people. It is rarely modest about it.' });
  return out;
}

function opposite(sim: Sim): Seeking {
  return sim.state.player.sex === 'female' ? 'men' : 'women';
}

export function defaultSeeking(sim: Sim): Seeking {
  return opposite(sim);
}

/** Why the door is shut (undefined = open). */
export function datingClosed(sim: Sim): string | undefined {
  if (playerAge(sim) < DATING_AGE) return `Adults only. It opens when you are ${DATING_AGE}.`;
  if (inPrison(sim)) return 'Not from a cell.';
  const partner = partnerOf(sim);
  if (partner) return partner.bond === 'spouse' ? `You are married to ${partner.firstName}. This stays shut.` : `You are with ${partner.firstName}. This stays shut.`;
  return undefined;
}

/** Whether the paper will print the notice you want. */
export function serviceBlocker(sim: Sim, id: ServiceId, seeking: Seeking): string | undefined {
  if (id === 'column' && yearOfDay(sim.state.day) < 1975 && seeking !== opposite(sim) && seeking !== 'everyone') return 'The paper will not print that notice. People find each other through friends instead.';
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Joining and settings

export function joinDating(sim: Sim, id: ServiceId): string {
  const shut = datingClosed(sim);
  if (shut) return shut;
  const seeking = sim.state.dateApp?.seeking ?? defaultSeeking(sim);
  const service = datingServices(sim, seeking).find((x) => x.id === id);
  if (!service) return 'That does not exist this year.';
  const blocked = serviceBlocker(sim, id, seeking);
  if (blocked) return blocked;
  const old = sim.state.dateApp;
  const age = playerAge(sim);
  sim.state.dateApp = {
    service: id,
    seeking,
    minAge: old?.minAge ?? Math.max(DATING_AGE, age - 5),
    maxAge: old?.maxAge ?? Math.max(age + 6, 24),
    joinedDay: sim.state.day,
    deck: [],
    matches: old?.matches ?? [],
    ...(old?.deckDay !== undefined ? { deckDay: old.deckDay } : {}),
    ...(old?.lastDateDay !== undefined ? { lastDateDay: old.lastDateDay } : {}),
  };
  if (old && old.service !== id) return `${service.name}. ${old.deckDay !== undefined && sim.state.day - old.deckDay < NEW_DECK_DAYS ? 'New people next week.' : 'Have a look at who is there.'}`;
  return `${service.name}. You write three lines about yourself and delete two.`;
}

export function setDatingChoices(sim: Sim, patch: Partial<Pick<DateAppState, 'seeking' | 'minAge' | 'maxAge'>>): void {
  const a = sim.state.dateApp;
  if (!a) return;
  if (patch.seeking && patch.seeking !== a.seeking) {
    a.seeking = patch.seeking;
    a.deck = [];
  }
  const lo = clamp(Math.round(patch.minAge ?? a.minAge) || DATING_AGE, DATING_AGE, 95);
  const hi = clamp(Math.round(patch.maxAge ?? a.maxAge) || DATING_AGE, DATING_AGE, 99);
  a.minAge = patch.minAge !== undefined ? lo : Math.min(lo, hi);
  a.maxAge = patch.maxAge !== undefined ? hi : Math.max(lo, hi);
  if (a.minAge > a.maxAge) {
    if (patch.minAge !== undefined) a.maxAge = a.minAge;
    else a.minAge = a.maxAge;
  }
  a.deck = a.deck.filter((p) => fits(sim, a, p));
}

function ageOn(birthDay: Day, day: Day): number {
  return ageOf({ birthDay } as Person, day);
}

function fits(sim: Sim, a: DateAppState, p: DateProfile): boolean {
  const age = ageOn(p.birthDay, sim.state.day);
  return age >= Math.max(DATING_AGE, a.minAge) && age <= a.maxAge;
}

// ---------------------------------------------------------------------------------------------------------------------
// Profiles

const TONE_LINES: Record<DateTone, readonly string[]> = {
  funny: [
    'Looking for someone who laughs at the wrong moment in the right company.',
    'My mother says I am a catch. My mother has a cataract.',
    'I tell one very good story and three that need work.',
    'References available from two exes and a former landlord.',
  ],
  curious: [
    'Tell me something you know far too much about.',
    'I ask a lot of questions. I do listen to the answers.',
    'Currently halfway through four books. Finish one with me.',
    'I would rather hear about your grandmother than your job.',
  ],
  direct: [
    'I would sooner meet than write. Life is short and so is my patience.',
    'I know what I want, and it is not three months of small talk.',
    'Say what you mean and turn up on time. The rest can be worked on.',
    'No games. I have a job, a kettle and a free Thursday.',
  ],
};

const PLACE_LINES: Record<DatePlace, readonly string[]> = {
  walk: ['Happiest outdoors, in weather other people complain about.', 'Sundays are for walking until the feet give in.'],
  drink: ['You will find me at the corner table with something cold.', 'A good bar, a bad jukebox, and nowhere to be.'],
  pictures: ['I will watch anything once, and the good ones five times.', 'Back row, no talking, long argument about it afterwards.'],
  gallery: ['Free museums are the best thing this city ever did.', 'I like quiet rooms with old things in them.'],
  dinner: ['I plan holidays around lunch.', 'I cook well, eat better and remember every meal.'],
};

const OLD_PAPER_TONE: Record<DateTone, string> = {
  funny: 'good sense of humour, needs to be',
  curious: 'reads, asks questions, answers letters',
  direct: 'plain-spoken, no time-wasters please',
};
const OLD_PAPER_PLACE: Record<DatePlace, string> = {
  walk: 'likes long walks',
  drink: 'likes a quiet drink',
  pictures: 'at the pictures most weeks',
  gallery: 'fond of museums',
  dinner: 'enjoys a good dinner',
};

const WORK: { from: number; to: number; jobs: readonly string[] }[] = [
  { from: 0, to: 1975, jobs: ['Typist', 'Bus conductor', 'Shop assistant', 'Nurse', 'Clerk', 'Dressmaker', 'Printer', 'Teacher', 'Postal worker', 'Telephonist'] },
  { from: 1975, to: 2000, jobs: ['Nurse', 'Teacher', 'Secretary', 'Electrician', 'Social worker', 'Record shop assistant', 'Bank clerk', 'Bus driver', 'Chef', 'Librarian'] },
  { from: 2000, to: 2035, jobs: ['Nurse', 'Teacher', 'Barista', 'Web developer', 'Electrician', 'Paramedic', 'Estate agent', 'Chef', 'Physiotherapist', 'Museum assistant', 'Courier', 'Accountant'] },
  { from: 2035, to: 9999, jobs: ['Nurse', 'Teacher', 'Heat-pump engineer', 'Care coordinator', 'Chef', 'Drone surveyor', 'Physiotherapist', 'Tram driver', 'Archivist', 'Electrician'] },
];
const STATUS_WORK: Partial<Record<SocialStatus, string>> = { wealthy: 'Family money', celebrity: 'In the public eye', royalty: 'Minor royalty' };

/** Why there is nobody new to see (undefined = you can look). */
export function deckBlocker(sim: Sim): string | undefined {
  const a = sim.state.dateApp;
  if (!a) return 'Pick a way to meet people first.';
  const shut = datingClosed(sim);
  if (shut) return shut;
  if (!datingServices(sim, a.seeking).some((x) => x.id === a.service)) return 'That one has closed down. Pick another.';
  const blocked = serviceBlocker(sim, a.service, a.seeking);
  if (blocked) return blocked;
  if (a.deckDay !== undefined && sim.state.day - a.deckDay < NEW_DECK_DAYS) return 'That is everybody this week. New people next week.';
  return undefined;
}

export function drawDeck(sim: Sim): string {
  const why = deckBlocker(sim);
  if (why) return why;
  const a = sim.state.dateApp!;
  const service = datingServices(sim, a.seeking).find((x) => x.id === a.service)!;
  a.deck = Array.from({ length: service.deck }, () => makeProfile(sim, a, service));
  a.deckDay = sim.state.day;
  return a.deck.length === 1 ? 'One person this week.' : `${a.deck.length} people this week.`;
}

function makeProfile(sim: Sim, a: DateAppState, service: DatingService): DateProfile {
  const s = sim.state;
  const rng = sim.rng.npc;
  const year = yearOfDay(s.day);
  const own = s.player.sex;
  const other = own === 'female' ? 'male' : 'female';
  const paperOnlyOpposite = service.id === 'column' && year < 1975;
  const sex: Person['sex'] =
    service.id === 'word' ? own
    : paperOnlyOpposite ? other
    : a.seeking === 'everyone' ? (rng.chance(0.5) ? 'female' : 'male')
    : a.seeking === 'women' ? 'female' : 'male';
  const birthDay = birthDayForAge(sim, rng, rng.int(Math.max(DATING_AGE, a.minAge), Math.max(DATING_AGE, a.maxAge)));
  const age = ageOn(birthDay, s.day);
  const surname = randomSurname(s.region, rng);
  const tone = rng.pick(['funny', 'curious', 'direct'] as const);
  const place = rng.pick(['walk', 'drink', 'pictures', 'gallery', 'dinner'] as const);
  const highStatus = service.id === 'society' || service.id === 'velvet';
  const high = availableStatuses(sim).filter((x) => x !== 'commoner' && x !== 'comfortable');
  const status: SocialStatus = highStatus && high.length ? rng.pick(high) : rng.chance(0.3) ? 'comfortable' : 'commoner';
  const hoods = neighbourhoodsOf(s.city, year);
  const area = rng.pick(status === 'commoner' ? hoods.working : status === 'comfortable' ? hoods.middle : hoods.upper);
  const gap = Math.abs(age - playerAge(sim));
  const thoughtful = service.id === 'latch' || service.id === 'kindred' || service.id === 'site';
  const keen = rng.chance(clamp(0.26 + s.player.attributes.charisma / 50 + (thoughtful ? 0.08 : 0) - gap * 0.015 - (highStatus ? 0.1 : 0), 0.08, 0.8));
  const roll = rng.next();
  const online = service.kind === 'app';
  const truth: Truth = roll < 0.1 ? 'old_photos' : roll < 0.22 ? 'not_over_ex' : roll < 0.28 ? 'married' : online && !highStatus && roll < 0.33 ? 'after_money' : 'as_described';
  const lines: [string, string] = service.kind === 'paper'
    ? [`${sex === 'female' ? 'Lady' : 'Gentleman'}, ${age}, ${area}. ${cap(OLD_PAPER_PLACE[place])}; ${OLD_PAPER_TONE[tone]}.`, `Box ${rng.int(101, 998)}.`]
    : [rng.pick(TONE_LINES[tone]), rng.pick(PLACE_LINES[place])];
  return {
    id: `d${(s.nextId++).toString(36)}`,
    firstName: givenName(s.region, sex, yearOfDay(birthDay), rng, surname),
    surname, sex, birthDay, area,
    work: STATUS_WORK[status] ?? rng.pick(WORK.find((w) => year >= w.from && year < w.to)!.jobs),
    tone, place, lines, status, keen, truth,
  };
}

const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);

/** Yes or no to one profile. A yes that is returned becomes a person in this life. */
export function answerProfile(sim: Sim, id: string, yes: boolean): { text: string; matched?: string } {
  const a = sim.state.dateApp;
  const p = a?.deck.find((x) => x.id === id);
  if (!a || !p) return { text: 'That profile is gone.' };
  const shut = datingClosed(sim);
  if (shut) return { text: shut };
  a.deck = a.deck.filter((x) => x.id !== id);
  if (!yes) return { text: `Not ${p.firstName}.` };
  const paper = a.service === 'column';
  if (!p.keen) return { text: paper ? `You write to ${p.firstName}’s box number. Nothing comes back.` : `You say yes to ${p.firstName}. Nothing comes back.` };
  const npc = createNpc(sim, sim.rng.npc, { sex: p.sex, birthDay: p.birthDay, surname: p.surname, context: 'romance', bond: 'acquaintance', relationship: 10, occupation: p.work.toLowerCase() });
  npc.firstName = p.firstName;
  npc.socialStatus = p.status;
  npc.wealthWeeks = { commoner: 1, comfortable: 6, wealthy: 25, celebrity: 70, royalty: 300 }[p.status];
  a.matches.push({ npcId: npc.id, service: a.service, since: sim.state.day, lastDay: sim.state.day, tone: p.tone, place: p.place, lines: p.lines, truth: p.truth, dates: 0, goodDates: 0 });
  return { text: paper ? `A letter comes back from ${p.firstName}, in blue ink, two pages.` : `${p.firstName} said yes too.`, matched: npc.id };
}

// ---------------------------------------------------------------------------------------------------------------------
// Talking and going out

export const OPENERS: Record<DateTone, { label: string; hint: string }> = {
  funny: { label: 'Make them laugh', hint: 'A joke, at your own expense.' },
  curious: { label: 'Ask about them', hint: 'A real question about something they wrote.' },
  direct: { label: 'Suggest meeting', hint: 'A place, a day, no fuss.' },
};

export const DATE_PLACES: Record<DatePlace, { label: string; weeks: number }> = {
  walk: { label: 'A long walk', weeks: 0 },
  gallery: { label: 'A museum', weeks: 0.02 },
  drink: { label: 'A couple of drinks', weeks: 0.06 },
  pictures: { label: 'The pictures', weeks: 0.08 },
  dinner: { label: 'A proper dinner', weeks: 0.2 },
};

export function matchesOf(sim: Sim): { match: DateMatch; npc: Npc }[] {
  return (sim.state.dateApp?.matches ?? [])
    .map((match) => ({ match, npc: sim.state.npcs[match.npcId]! }))
    .filter(({ npc }) => npc && npc.deathDay === undefined && npc.bond === 'acquaintance');
}

function find(sim: Sim, npcId: string): { match: DateMatch; npc: Npc } | undefined {
  return matchesOf(sim).find((x) => x.match.npcId === npcId);
}

function drop(sim: Sim, npcId: string): void {
  const a = sim.state.dateApp;
  if (!a) return;
  a.matches = a.matches.filter((m) => m.npcId !== npcId);
  const npc = sim.state.npcs[npcId];
  if (npc && npc.bond === 'acquaintance' && npc.tier === 'active') npc.tier = 'background';
}

export function sayHello(sim: Sim, npcId: string, tone: DateTone): string {
  const m = find(sim, npcId);
  if (!m) return 'That conversation is over.';
  if (m.match.opened) return 'You have already broken the ice.';
  m.match.opened = true;
  m.match.lastDay = sim.state.day;
  const right = tone === m.match.tone;
  m.npc.relationship = clamp(m.npc.relationship + (right ? 14 : 3), -100, 100);
  const n = m.npc.firstName;
  if (!right) return `${n} answers, politely, and a day later.`;
  return { funny: `${n} laughs, and sends a worse joke back.`, curious: `${n} writes four paragraphs. Nobody had asked before.`, direct: `“Thursday, then,” says ${n}. You have the feeling that was a test.` }[tone];
}

export function dateCost(sim: Sim, place: DatePlace): Money {
  const s = sim.state;
  const week = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
  return multiply(week, DATE_PLACES[place].weeks);
}

export function dateBlocker(sim: Sim, npcId: string, place?: DatePlace): string | undefined {
  const m = find(sim, npcId);
  if (!m) return 'That conversation is over.';
  const shut = datingClosed(sim);
  if (shut) return shut;
  if (!m.match.opened) return 'Say hello first.';
  if (m.match.asking) return `Answer ${m.npc.firstName}’s message first.`;
  const last = sim.state.dateApp!.lastDateDay;
  if (last !== undefined && sim.state.day - last < DATE_GAP_DAYS) return 'You have been out this week. Next week.';
  if (weekView(sim).free < DATE_HOURS) return `Your week is full. An evening out takes ${DATE_HOURS} free hours.`;
  if (place && sim.state.player.money.units < dateCost(sim, place).units) return 'You cannot pay for that this week.';
  return undefined;
}

export function goOnDate(sim: Sim, npcId: string, place: DatePlace): string {
  const why = dateBlocker(sim, npcId, place);
  if (why) return why;
  const s = sim.state;
  const { match, npc } = find(sim, npcId)!;
  const cost = dateCost(sim, place);
  if (cost.units > 0n) addMoney(sim, neg(cost));
  s.dateApp!.lastDateDay = s.day;
  match.lastDay = s.day;
  match.dates++;
  const n = npc.firstName;
  const rng = sim.rng.events;

  // What the profile left out.
  if (!match.truthOut && match.truth !== 'as_described' && (match.dates > 1 || rng.chance(0.55))) {
    match.truthOut = true;
    if (match.truth === 'married') {
      drop(sim, npcId);
      npc.relationship = clamp(npc.relationship - 30, -100, 100);
      s.player.stress = clamp(s.player.stress + 3, 0, 100);
      log(sim, { kind: 'system', title: 'A pale band on the finger', text: `${n} turned out to be married, and not very separated. You left before the bill.`, significance: 2, npcIds: [npc.id], eventId: 'dating_married' });
      return `There is a pale band where a ring usually sits. ${n} says it is complicated. You say it is not, and go home.`;
    }
    if (match.truth === 'after_money') {
      match.asking = true;
      return `${n} is charming for two hours. On the way home a message arrives: a stolen wallet, a sick aunt, could you lend ${askFor(sim).words}?`;
    }
    if (match.truth === 'old_photos') {
      npc.relationship = clamp(npc.relationship - 4, -100, 100);
      return `The photograph was taken about ten years ago. ${n} admits it before you have sat down, which nearly makes up for it.`;
    }
    npc.relationship = clamp(npc.relationship - 6, -100, 100);
    return `${n} mentions an ex. Then again. By nine o’clock you know the ex’s middle name and star sign.`;
  }

  const right = place === match.place;
  const odds = clamp(0.36 + s.player.attributes.charisma / 60 + npc.relationship / 250 + (right ? 0.18 : 0) - s.player.stress / 500, 0.1, 0.93);
  if (rng.chance(odds)) {
    match.goodDates++;
    npc.relationship = clamp(npc.relationship + (right ? 16 : 12), -100, 100);
    s.player.happiness = clamp(s.player.happiness + 3, 0, 100);
    if (match.goodDates === 1) log(sim, { kind: 'system', title: 'A good first date', text: `${DATE_PLACES[place].label} with ${n} ${npc.surname}. Neither of you looked at the time.`, significance: 2, npcIds: [npc.id], eventId: 'dating_date' });
    return {
      walk: `You walk until your shoes complain. ${n} knows the name of one tree and uses it a lot.`,
      gallery: `You stand in front of a painting for too long because neither of you wants to move first.`,
      drink: `Last orders comes as a surprise. ${n} misses a bus on purpose.`,
      pictures: `The film is poor. The argument about it lasts three stops past yours.`,
      dinner: `You share a pudding and both pretend not to want the last of it. ${n} wins.`,
    }[place];
  }
  npc.relationship = clamp(npc.relationship - 6, -100, 100);
  if (npc.relationship < 4) {
    drop(sim, npcId);
    return `${n} is polite, checks the time twice and says to take care. People say that when they mean goodbye.`;
  }
  return right ? `The right place on the wrong night. ${n} is tired and so are you.` : `${DATE_PLACES[place].label} was not really ${n}’s idea of an evening. It said so in the profile, more or less.`;
}

function askFor(sim: Sim): { cost: Money; words: string } {
  const s = sim.state;
  const week = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
  return { cost: multiply(week, 0.8), words: 'most of a week’s wages' };
}

/** Answer a request for money from someone you have barely met. */
export function answerRequest(sim: Sim, npcId: string, pay: boolean): string {
  const m = find(sim, npcId);
  if (!m?.match.asking) return 'There is nothing to answer.';
  const s = sim.state;
  const n = m.npc.firstName;
  if (pay) {
    const { cost } = askFor(sim);
    if (s.player.money.units < cost.units) return 'You do not have it to lend. That is the best thing about tonight.';
    addMoney(sim, neg(cost));
    s.player.stress = clamp(s.player.stress + 6, 0, 100);
    log(sim, { kind: 'system', title: 'Lent and lost', text: `${n} borrowed most of a week’s wages. The profile was gone by morning.`, significance: 2, npcIds: [m.npc.id], eventId: 'dating_scam' });
  }
  drop(sim, npcId);
  m.npc.relationship = -40;
  return pay ? 'It is gone in a minute, and so is the profile by morning. The aunt makes a full recovery.' : `You say no and report the profile. ${n} calls you cold, in a message sent to at least eleven people.`;
}

/** Why it is not a relationship yet (undefined = you can ask). */
export function officialBlocker(sim: Sim, npcId: string): string | undefined {
  const m = find(sim, npcId);
  if (!m) return 'That conversation is over.';
  const shut = datingClosed(sim);
  if (shut) return shut;
  const more = GOOD_DATES_NEEDED - m.match.goodDates;
  if (more > 0) return `${more === GOOD_DATES_NEEDED ? 'Go out a few times first' : more === 1 ? 'One more good evening first' : `${more} more good evenings first`}.`;
  if (m.npc.relationship < OFFICIAL_AT) return `${m.npc.firstName} is not sure yet. Give it another evening.`;
  return undefined;
}

/** Become a couple: the app closes and the other conversations end. */
export function makeOfficial(sim: Sim, npcId: string): string {
  const why = officialBlocker(sim, npcId);
  if (why) return why;
  const s = sim.state;
  const { npc } = find(sim, npcId)!;
  npc.bond = 'partner';
  npc.context = 'romance';
  npc.tier = 'active';
  for (const other of matchesOf(sim)) drop(sim, other.match.npcId);
  s.dateApp!.matches = [];
  s.dateApp!.deck = [];
  s.partner = { since: s.day, living: 'separate', finances: 'separate', prenup: false, strain: 0, sharedHomeWeeks: 0, incomeWeeks: 0 };
  s.player.happiness = clamp(s.player.happiness + 8, 0, 100);
  log(sim, { kind: 'milestone', title: `Together with ${npc.firstName}`, text: `You and ${npc.firstName} ${npc.surname} stopped seeing other people. Neither of you made a speech about it.`, significance: 4, npcIds: [npc.id], eventId: 'dating_official' });
  addCorrespondence(sim, { kind: correspondenceKind(sim), sender: `${npc.firstName} ${npc.surname}`, subject: 'About last night', body: 'I told my sister about you. She has questions. Bring biscuits.' });
  return `“I had already stopped looking,” says ${npc.firstName}.`;
}

export function endMatch(sim: Sim, npcId: string): string {
  const m = find(sim, npcId);
  if (!m) return 'That conversation is over.';
  drop(sim, npcId);
  return `You tell ${m.npc.firstName} it is not going to work. It is kinder than silence, and takes less time.`;
}

/** Conversations nobody feeds go quiet. Called monthly; rolls nothing. */
export function dateAppMonthly(sim: Sim): void {
  const a = sim.state.dateApp;
  if (!a) return;
  if (datingClosed(sim)) a.deck = [];
  const settled = partnerOf(sim) !== undefined;
  for (const m of [...a.matches]) {
    const npc = sim.state.npcs[m.npcId];
    if (!npc || npc.deathDay !== undefined || npc.bond !== 'acquaintance' || settled || sim.state.day - m.lastDay > QUIET_AFTER_DAYS) drop(sim, m.npcId);
  }
}
