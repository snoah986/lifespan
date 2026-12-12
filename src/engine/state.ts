/**
 * The complete, serialisable state of one save. Everything the simulation knows lives here; the UI only reads it
 * (via view helpers) and calls Game methods. Money is bigint, so saves use the replacer/reviver below.
 */
import type { AttributeId } from './attributes';
import type { Day } from './calendar';
import type { InterruptCategory, MemoryDomain } from './eventTypes';
import type { Money } from './money';
import type { RngState, RngStreamName } from './rng';
import type { Intensity, MinigameResult } from '../minigames/types';
import type { SocialClass } from '../data/london';
import type { QualificationLevel } from '../data/careers';

export const SAVE_VERSION = 1;

export type Sex = 'female' | 'male';
export type Pronouns = 'he' | 'she' | 'they';

export interface Person {
  id: string;
  firstName: string;
  surname: string;
  sex: Sex;
  pronouns: Pronouns;
  birthDay: Day;
  deathDay?: Day;
  deathCause?: string;
  attributes: Record<AttributeId, number>;
  health: number; // 0–100
  happiness: number; // 0–100
  stress: number; // 0–100
}

export type Bond = 'family' | 'friend' | 'partner' | 'spouse' | 'ex_partner' | 'acquaintance';
export type FamilyRelation = 'mother' | 'father' | 'sibling' | 'child' | 'grandparent';
export type MetContext = 'family' | 'school' | 'work' | 'neighbourhood' | 'romance' | 'other';

export interface Npc extends Person {
  relation?: FamilyRelation;
  bond: Bond;
  context: MetContext;
  metDay: Day;
  /** Opinion of the player, −100…100. */
  relationship: number;
  /** They owe the player (0–20). */
  favour: number;
  /** They resent the player (0–20). */
  grudge: number;
  nemesis: boolean;
  occupation?: string;
  isBoss?: boolean;
  /** Day this NPC last came back through the reappearance engine. */
  lastReappeared?: Day;
  /** Simulation tier (AGENTS.md invariant 5). Dead NPCs are frozen, never deleted. */
  tier: 'active' | 'background' | 'frozen';
}

export interface MemoryEntry {
  id: string;
  npcId: string;
  day: Day;
  playerAge: number;
  interaction: string;
  domain: MemoryDomain;
  valence: number;
  severity: number;
  eventId?: string;
  /** Times this memory has already come back. */
  resurfaced: number;
}

export interface Job {
  careerId: string;
  level: 0 | 1 | 2;
  startDay: Day;
  levelSince: Day;
  /** Rolling performance 0–1. */
  performance: number;
  mastery: number;
  intensity: Intensity;
  monthsPoor: number;
  /** Who the player works for (letterheads). */
  employer?: string;
  /** A shift the player played themselves this month; the next monthly work session uses it instead of auto-resolve. */
  bankedShift?: MinigameResult;
}

export type SchoolType = 'primary' | 'grammar' | 'secondary_modern' | 'comprehensive' | 'private';

export interface Education {
  level: QualificationLevel;
  stage: 'none' | 'primary' | 'secondary' | 'sixth_form' | 'university' | 'finished';
  school?: SchoolType;
  elevenPlus?: 'passed' | 'failed';
  /** University offered (and, once stage is 'university', attended). */
  university?: string;
}

export type MailKind = 'official' | 'work' | 'personal' | 'card' | 'bank';

/** A letter or email on the Desk (DESIGN.md §7.3). */
export interface Mail {
  id: string;
  day: Day;
  medium: 'letter' | 'email';
  kind: MailKind;
  /** Sender as displayed ("Personnel Department, Dunmore & Pryce Ltd", "Winifred Green"). */
  from: string;
  /** Email address, for emails from people. */
  fromAddress?: string;
  fromNpcId?: string;
  subject: string;
  /** Paragraphs separated by a blank line. */
  body: string;
  signOff?: string;
  /** Machine tag so the engine knows what it has already sent (e.g. "overdraft", "birthday_30"). */
  tag?: string;
  read: boolean;
}

export interface MemoryCard {
  id: string;
  day: Day;
  age: number;
  title: string;
  text: string;
}

export interface Player extends Person {
  socialClass: SocialClass;
  neighbourhood: string;
  money: Money;
  education: Education;
  job?: Job;
  retired: boolean;
  flags: string[];
  memoryCards: MemoryCard[];
  /** Peak net worth (for the Chronicle). */
  peakMoney: Money;
}

export interface CardChoice {
  id: string;
  label: string;
  hint?: string;
}

export interface Card {
  id: string;
  day: Day;
  source: 'content' | 'system' | 'history' | 'karma';
  /** Content event id, or system card kind. */
  eventId: string;
  category: string;
  interrupt: InterruptCategory;
  title: string;
  body: string;
  choices: CardChoice[];
  /** roleId → npcId */
  roles: Record<string, string>;
  /** Set once a choice is made (or for info cards, never). */
  outcome?: { choiceId: string; text: string };
  /** Memory entries that caused this card (karma) — feeds the Chronicle causality web. */
  causes?: string[];
}

export interface LogEntry {
  day: Day;
  age: number;
  kind: 'event' | 'history' | 'karma' | 'system' | 'milestone';
  title: string;
  text: string;
  eventId?: string;
  /** 1 (minor) … 5 (life-defining). */
  significance: number;
  npcIds?: string[];
  causes?: string[];
}

export interface ScheduledEvent {
  eventId: string;
  day: Day;
  roles: Record<string, string>;
}

export interface InterruptSettings {
  danger: boolean;
  people: boolean;
  money: boolean;
  history: boolean;
}

export interface GameState {
  version: number;
  seed: string;
  mode: 'ironman' | 'free';
  city: 'london';
  country: 'UK';
  region: 'uk';
  day: Day;
  player: Player;
  npcs: Record<string, Npc>;
  memory: MemoryEntry[];
  /** eventId → days it fired. */
  eventHistory: Record<string, Day[]>;
  firedHistory: string[];
  brokenAnchors: string[];
  scheduled: ScheduledEvent[];
  queue: Card[];
  log: LogEntry[];
  /** Correspondence on the Desk, oldest first. */
  mail: Mail[];
  rng: Record<RngStreamName, RngState>;
  textMemory: Record<string, number[]>;
  nextId: number;
  settings: { interrupts: InterruptSettings };
  /** Set when the player has died. */
  ended: boolean;
  /** Counters for balancing (observer CLI). */
  stats: { karmaEvents: number; nemesesCreated: number; minigameSessions: number; playedSessions: number; missingText: number };
}

// ---------------------------------------------------------------------------------------------------------------------
// Serialisation (bigint-safe)

export function serialiseState(state: GameState): string {
  return JSON.stringify(state, (_k, v: unknown) => (typeof v === 'bigint' ? { $bigint: v.toString() } : v));
}

export function deserialiseState(json: string): GameState {
  const state = JSON.parse(json, (_k, v: unknown) =>
    v !== null && typeof v === 'object' && '$bigint' in v ? BigInt((v as { $bigint: string }).$bigint) : v,
  ) as GameState;
  if (state.version !== SAVE_VERSION) throw new Error(`unsupported save version ${state.version}`);
  // Fields added after the first Milestone 1 builds (additive, so no version bump).
  state.stats.playedSessions ??= 0;
  state.mail ??= [];
  return state;
}
