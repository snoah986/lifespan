/**
 * What each social app is like: who may join and from what age, what it rewards, how its crowd behaves, and how its
 * verified badge works in a given year. Names and dates of the apps themselves are content (`platforms` packs); these
 * are the game rules around them. The badge eras follow the general pattern of the real industry (a badge you were
 * given, then a form you could fill in, then a subscription); the numbers are design values, not facts.
 *
 * Pure data and lookups.
 */
import { yearOfDay } from '../engine/calendar';
import type { Sim } from '../engine/sim';
import type { PlatformsPack } from '../contracts/fame';
import type { VerificationMode } from './fameTypes';

export type Platform = PlatformsPack['platforms'][number];
export const POST_TONES = ['humble', 'flex', 'cryptic', 'grateful'] as const;
export type PostTone = (typeof POST_TONES)[number];

export interface BadgeEra {
  from: number;
  mode: VerificationMode;
  /** National reach, followers and press stories in the last two years a reviewer wants to see. */
  national: number;
  followers: number;
  stories: number;
  weeks: [number, number];
}

export interface PlatformRules {
  /** One line: what it is and who is on it. */
  what: string;
  /** What its crowd is like. */
  crowd: string;
  minAge: number;
  /** Before this year only students could join. */
  studentsUntil?: number;
  /** How each tone lands here: 1 = fine. */
  tones: Record<PostTone, number>;
  /** 0–1: how readily strangers see you. */
  discovery: number;
  /** 0–1: how nasty the replies get. */
  bite: number;
  /** Posts a week before people start scrolling past. */
  rhythm: number;
  postAs: 'photo' | 'video' | 'text' | 'story';
  badges: BadgeEra[];
  /** Strangers' handles are built from these. */
  handles: readonly string[];
}

export const PLATFORM_RULES: Record<string, PlatformRules> = {
  message_board: {
    what: 'Text on a screen, one phone line at a time. Hobbyists, students and three people who argue about everything.',
    crowd: 'Knows its subject. Will correct your spelling.', minAge: 13,
    tones: { humble: 1.2, flex: 0.5, cryptic: 1, grateful: 0.9 }, discovery: 0.15, bite: 0.4, rhythm: 3, postAs: 'text', badges: [],
    handles: ['sysop_{n}', 'nightline{n}', 'modem_mike', 'the_archivist', 'user{n}', 'baud_company'],
  },
  my_corner: {
    what: 'Your own page, your own song playing whether people like it or not. Bands live here.',
    crowd: 'Young, loud, generous with glitter.', minAge: 14,
    tones: { humble: 0.9, flex: 1.1, cryptic: 1.3, grateful: 1 }, discovery: 0.4, bite: 0.3, rhythm: 2, postAs: 'photo', badges: [],
    handles: ['xx_static_xx', 'garageband{n}', 'nobodyslistening', 'mixtape_{n}', 'front_row_{n}'],
  },
  friend_circle: {
    what: 'Everyone you went to school with, and their holiday photographs.',
    crowd: 'People who know you, or know your aunt. Kind, nosy, long memories.', minAge: 13, studentsUntil: 2005,
    tones: { humble: 1.1, flex: 0.7, cryptic: 0.8, grateful: 1.4 }, discovery: 0.2, bite: 0.3, rhythm: 2, postAs: 'photo',
    badges: [{ from: 2013, mode: 'apply', national: 18, followers: 5_000, stories: 2, weeks: [2, 6] }, { from: 2023, mode: 'paid', national: 0, followers: 0, stories: 0, weeks: [1, 1] }],
    handles: ['Neighbourhood Watch', 'a friend of a friend', 'Old Classmates page', 'someone’s uncle', 'Lost Dogs & Found'],
  },
  viewtube: {
    what: 'Moving pictures of anything at all. Pays you once enough people watch.',
    crowd: 'Will watch ten minutes and tell you it should have been six.', minAge: 13,
    tones: { humble: 1.1, flex: 0.9, cryptic: 0.6, grateful: 1 }, discovery: 0.6, bite: 0.6, rhythm: 1, postAs: 'video',
    badges: [{ from: 2012, mode: 'apply', national: 0, followers: 100_000, stories: 0, weeks: [1, 4] }],
    handles: ['firstcomment{n}', 'watching_at_3am', 'skip_to_2_14', 'kettle_on', 'autoplay_{n}'],
  },
  chirper: {
    what: 'One sentence at a time, in front of everybody. Journalists, comedians and people who want a fight.',
    crowd: 'Fast, funny, unforgiving. Reads everything in the worst possible voice.', minAge: 13,
    tones: { humble: 0.8, flex: 0.7, cryptic: 1.3, grateful: 0.7 }, discovery: 0.55, bite: 0.9, rhythm: 5, postAs: 'text',
    badges: [{ from: 2009, mode: 'invitation', national: 25, followers: 0, stories: 3, weeks: [4, 12] }, { from: 2016, mode: 'apply', national: 15, followers: 2_000, stories: 2, weeks: [2, 8] }, { from: 2023, mode: 'paid', national: 0, followers: 0, stories: 0, weeks: [1, 1] }],
    handles: ['actually_{n}', 'ratio_clerk', 'bus_stop_wit', 'journo_off_duty', 'egg{n}', 'pedant_{n}'],
  },
  loop: {
    what: 'Square photographs of a better life. Shops, models, footballers, breakfasts.',
    crowd: 'Pleasant to your face. Notices your shoes.', minAge: 13,
    tones: { humble: 0.9, flex: 1.3, cryptic: 1, grateful: 1.1 }, discovery: 0.45, bite: 0.35, rhythm: 3, postAs: 'photo',
    badges: [{ from: 2014, mode: 'invitation', national: 25, followers: 0, stories: 3, weeks: [4, 12] }, { from: 2018, mode: 'apply', national: 15, followers: 10_000, stories: 2, weeks: [1, 5] }, { from: 2023, mode: 'paid', national: 0, followers: 0, stories: 0, weeks: [1, 1] }],
    handles: ['soft.focus{n}', 'whatshewore', 'brunch.report', 'sundaylight', 'filtered_{n}'],
  },
  blink: {
    what: 'Pictures that vanish after a look. Mostly people you actually know.',
    crowd: 'Your friends, at their least guarded.', minAge: 13,
    tones: { humble: 1, flex: 1, cryptic: 1.2, grateful: 0.8 }, discovery: 0.05, bite: 0.2, rhythm: 7, postAs: 'story', badges: [],
    handles: ['a friend', 'streak_{n}', 'group chat'],
  },
  ditto: {
    what: 'A machine that decides what a billion people see next. It may be you, once.',
    crowd: 'Very young, very quick, gone by Thursday.', minAge: 13,
    tones: { humble: 1, flex: 1, cryptic: 1.1, grateful: 0.8 }, discovery: 1, bite: 0.7, rhythm: 5, postAs: 'video',
    badges: [{ from: 2019, mode: 'invitation', national: 20, followers: 50_000, stories: 2, weeks: [3, 9] }, { from: 2022, mode: 'apply', national: 12, followers: 1_000, stories: 2, weeks: [1, 4] }],
    handles: ['duet.with.me', 'algorithmchild', 'pov_{n}', 'storytime_{n}', 'not.a.bot.{n}'],
  },
  commons: {
    what: 'A small, earnest place built by people who left somewhere else. No badge, no adverts, a lot of rules.',
    crowd: 'Polite. Explains things.', minAge: 18,
    tones: { humble: 1.3, flex: 0.4, cryptic: 0.9, grateful: 1.1 }, discovery: 0.2, bite: 0.25, rhythm: 4, postAs: 'text', badges: [],
    handles: ['slow_reader', 'mod_of_mods', 'birdsong_{n}', 'left_the_other_place'],
  },
  murmur: {
    what: 'Live voices, all day, sorted by mood. Nobody under thirty types any more.',
    crowd: 'Listens. Interrupts.', minAge: 16,
    tones: { humble: 1.2, flex: 0.8, cryptic: 1, grateful: 1.1 }, discovery: 0.6, bite: 0.5, rhythm: 4, postAs: 'video',
    badges: [{ from: 2034, mode: 'apply', national: 15, followers: 5_000, stories: 2, weeks: [1, 3] }],
    handles: ['open_mic_{n}', 'static.friend', 'room_{n}', 'still_listening'],
  },
};

const FALLBACK: PlatformRules = { ...PLATFORM_RULES.friend_circle!, badges: [], what: 'A place to post things.', crowd: 'Mixed.' };
export const rulesFor = (platformId: string): PlatformRules => PLATFORM_RULES[platformId] ?? FALLBACK;

export const allPlatforms = (sim: Pick<Sim, 'content'>): Platform[] => sim.content.platforms.flatMap((p) => p.platforms);
export const platformById = (sim: Pick<Sim, 'content'>, id: string): Platform | undefined => allPlatforms(sim).find((p) => p.id === id);
/** Apps people actually use this year in this country. */
export function platformsNow(sim: Pick<Sim, 'state' | 'content'>): Platform[] {
  const year = yearOfDay(sim.state.day);
  return allPlatforms(sim).filter((p) => p.launchYear <= year && (p.fadeYear === undefined || p.fadeYear > year) && p.countries.includes(sim.state.country));
}
export const hasFaded = (sim: Pick<Sim, 'state'>, p: Platform): boolean => p.fadeYear !== undefined && yearOfDay(sim.state.day) >= p.fadeYear;
/** 0–1: how much of the public is on it, from its first shaky year to its last. */
export function crowdSize(sim: Pick<Sim, 'state'>, p: Platform): number {
  const year = yearOfDay(sim.state.day);
  const grown = Math.min(1, 0.08 + (year - p.launchYear) / 9);
  const left = p.fadeYear === undefined ? 1 : Math.max(0, Math.min(1, (p.fadeYear - year) / 3));
  const scale = p.kind === 'forum' ? 0.004 : p.kind === 'messaging' ? 0.05 : p.id === 'commons' ? 0.05 : 1;
  return grown * left * scale;
}
export function badgeEra(sim: Pick<Sim, 'state'>, platformId: string): BadgeEra | undefined {
  const year = yearOfDay(sim.state.day);
  return [...rulesFor(platformId).badges].reverse().find((b) => b.from <= year);
}

export interface Trend { id: string; label: string; from: number; kind: 'good' | 'fun' | 'spiky' }
/** Things people join in with: kinds of craze, not real ones. */
export const TRENDS: readonly Trend[] = [
  { id: 'throwback', label: 'Old school photographs', from: 2004, kind: 'fun' },
  { id: 'kitchen', label: 'What I ate today', from: 2010, kind: 'fun' },
  { id: 'cold_bucket', label: 'A charity dare with cold water', from: 2012, kind: 'good' },
  { id: 'hot_take', label: 'Say the unpopular thing', from: 2008, kind: 'spiky' },
  { id: 'kitchen_dance', label: 'Dancing badly in a kitchen', from: 2016, kind: 'fun' },
  { id: 'quiet_street', label: 'Show us your street', from: 2006, kind: 'good' },
  { id: 'rank_them', label: 'Rank your home town', from: 2014, kind: 'spiky' },
];
