/**
 * The complete, serialisable state of one save. Everything the simulation knows lives here; the UI only reads it
 * (via view helpers) and calls Game methods. Money is bigint, so saves use the replacer/reviver below.
 */
import type { RealmState } from '../systems/realmTypes';
import type { TradeState } from '../world/trade/types';
import type { UniverseState } from '../world/record';
import type { StatuteId } from '../systems/statutes';
import type { EchoesState } from '../systems/echoes/coldCases';
import type { CityLife } from '../systems/city/state';
import type { OrdinaryState } from '../systems/ordinary/types';
import type { KinState } from '../npc/heredity';
import type { SportMarket } from '../systems/sportMoves';
import type { FootballAfter, FootballCareer, FootballMoments, FootballWorld, Season } from '../systems/footballTypes';
import type { DateAppState } from '../systems/dateApp';
import type { BridgeSpec } from './bridges';
import type { AttributeId } from './attributes';
import type { Day } from './calendar';
import type { Effect, InterruptCategory, MemoryDomain } from './eventTypes';
import type { Money } from './money';
import type { RngState, RngStreamName } from './rng';
import type { Intensity } from '../minigames/types';
import type { SocialClass } from '../data/london';
import type { QualificationLevel } from '../data/careers';
import type { City, Country } from '../world/historyTypes';
import type { HomeState } from '../systems/homeTypes';
import { currencyOfCountry, neighbourhoodsOf, type Region } from '../world/countries';
import { yearOfDay } from './calendar';
import { migratePaths, type PathsState } from '../paths/types';

import type { AnnalSnapshot } from './annals';
import type { ActionFlowState } from '../contracts/actions';
import type { CourtCase, Incident } from '../contracts/incidents';
import type { WorldEconomyState } from '../contracts/economy';
import type { SportCareerState } from '../contracts/sport';
import type { CrimeWorldState } from '../contracts/crime';
import type { StreetState } from '../world/streetState';
import type { PublicLifeState } from '../systems/fameTypes';
import type { FameLayerState, InventoryItem, PressState, SocialState } from '../contracts/fame';
import type { ChapterRecord, DoorRecord } from '../contracts/lifePages';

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
  /** The people they were born to, where the game made them so. Older saves have none, and npc/heredity.ts works it out. */
  parentIds?: string[];
}

export type Bond = 'family' | 'friend' | 'partner' | 'spouse' | 'ex_partner' | 'acquaintance';
export type FamilyRelation = 'mother' | 'father' | 'sibling' | 'child' | 'grandchild' | 'great_grandchild' | 'descendant' | 'grandparent';
export type MetContext = 'family' | 'school' | 'work' | 'neighbourhood' | 'romance' | 'other';
/** Public standing used by the dating filters and the match pool. */
export type SocialStatus = 'commoner' | 'comfortable' | 'wealthy' | 'celebrity' | 'royalty';

/** Vices, addiction, paranoia and injuries (systems/vices.ts). */
export type ViceId = 'party' | 'drink' | 'gamble' | 'peds' | 'pills';

export interface Injury {
  id: string;
  label: string;
  untilDay: Day;
  severity: 1 | 2 | 3;
}

/** A habit that has taken hold, and what is being done about it (systems/vices.ts). */
export type HabitId = 'drink' | 'gamble' | 'pills';
export interface Habit {
  /** 0–100, never shown: the page says it in words. */
  level: number;
  since: Day;
  effort?: 'cut' | 'stop';
  /** Goes to a group on a weekday evening. */
  group?: boolean;
}

/** The doctor, what they found, and someone to talk to (systems/doctor.ts). */
export interface CareState {
  doctorId?: string;
  city?: City;
  appointment?: Day;
  found?: { id: string; day: Day; /** Booked for this day. */ booked?: Day; private?: boolean };
  /** Finished or left alone: ailment id → day. */
  past: Record<string, Day>;
  talk?: { npcId: string; topic: TalkTopic; months: number; paid: boolean };
  /** The doctor put your name down for someone to talk to: no charge. */
  referred?: boolean;
  /** Off sick or away being treated until this day. */
  awayUntil?: Day;
}

/** Saved episodes from the broad health-condition pack; optional for older lives. */
export interface HealthEpisode {
  id: string;
  conditionId: string;
  startedDay: Day;
  /** Absent for a long-term condition. */
  recoveryDay?: Day;
  workUntilDay: Day;
  sportUntilDay: Day;
  treatment?: 'rest' | 'clinic' | 'hospital';
  managed: boolean;
  lastingEffect: 'none' | 'pain' | 'mobility' | 'breathing' | 'energy' | 'vision' | 'hearing' | 'sensation' | 'mood';
  resolvedDay?: Day;
}

export interface HealthModelState {
  episodes: HealthEpisode[];
  /** The last 28-day health check. */
  lastCheckDay?: Day;
  nextId: number;
}
export type TalkTopic = 'work' | 'loss' | 'habit' | 'home' | 'self';

export interface ViceState {
  /** 0–100: the worst habit's hold. */
  addiction: number;
  habits?: Partial<Record<HabitId, Habit>>;
  /** 0–100: double lives, heat, court cases and overwork. */
  paranoia: number;
  lastUse?: Partial<Record<ViceId, Day>>;
  injuries: Injury[];
  failedTests: number;
  rehabLeaks: number;
  lastTickDay?: Day;
}

/** Hidden cash and the paper trail (systems/lifestyle.ts). */
export type StashMethod = 'buried' | 'crypto' | 'offshore';

export interface PartyRecord {
  day: Day;
  kind: 'attended' | 'hosted';
  headline: string;
  guests: number;
  wildness: number;
  outcome: 'clean' | 'leak' | 'raid' | 'arrest' | 'lawsuit' | 'rico';
}

export interface LifestyleState {
  items: string[];
  stash: Record<StashMethod, Money>;
  /** Kompromat and favours owed: spend it to make problems disappear (systems/lifestyle.ts). */
  blackmail: number;
  clout: number;
  parties: PartyRecord[];
  lastPartyDay?: Day;
  lastAuditDay?: Day;
  /** 0–100: how closely the tax office and the banks are looking at money you washed (lifestyle.ts). */
  scrutiny?: number;
}

/** Owned phone and social account state. Optional so existing saves migrate on first use. */
export interface PhoneState {
  deviceId: string;
  boughtDay: Day;
  condition: number;
  notifications: string[];
  /** The plain phone every adult has by now, paid for out of ordinary living costs and quietly replaced. */
  everyday?: true;
  /** A screen lock makes a lost handset harder to read. Missing on older saves means no lock was set. */
  passcodeProtected?: boolean;
}
/** A saved record of a real phone risk or search. Optional so older lives load unchanged. */
export interface PhoneCaseRecord {
  id: string;
  kind: 'hack_attempt' | 'stolen_phone' | 'police_search';
  day: Day;
  deviceId: string;
  status: 'open' | 'contained' | 'leaked' | 'closed';
  /** True only when a real message/chat was present on the device when it went missing. */
  dataAtRisk: boolean;
  passcodeProtected?: boolean;
  /** Existing police search or incident record. A search never proves guilt by itself. */
  sourceId?: string;
  searchResult?: 'not_read' | 'read_no_relevant_chat' | 'messages_read';
  nextReviewDay?: Day;
}
export interface ShopState { owned: string[]; }

/** A big-money position (systems/wealth.ts): a venture, a fund, a club stake, a leveraged buyout. */
export interface WealthPosition {
  id: string;
  kind: 'venture' | 'property_fund' | 'club_stake' | 'lbo' | 'sovereign' | 'media';
  label: string;
  /** What it is worth today, and what went in (the player's own money). */
  value: Money;
  stake: Money;
  /** Borrowed against it (leveraged buyouts). */
  debt?: Money;
  openedDay: Day;
  /** Selling before this day takes a haircut (venture money is locked). */
  lockedUntil?: Day;
  /** The operator's grip: low numbers mean boardroom trouble. 0–100. */
  operator: number;
}

/** Monthly beats, their cool-downs and anything they leave pending. */
export interface DepthState {
  /** Beat key → last day it fired. */
  last: Record<string, Day>;
  positions: WealthPosition[];
  /** A party guest waiting on a follow-up card. */
  pendingGuest?: { npcId: string; kind: 'attended' | 'hosted'; tier: 'mixed' | 'power' | 'underworld' };
  /** A recording made at a party that may surface. */
  pendingLeak?: Day;
  /** Signed with a prenuptial agreement (divorce takes less). */
  prenup?: boolean;
  /** Milestone reviews taken (age → choice id) for the Chronicle. */
  reviews?: Record<number, string>;
  /** Next position id. */
  seq: number;
}

/** Where the player is based; offshore hubs are bolt-holes rather than simulated cities (systems/travel.ts). */
export type HubId = 'london' | 'new_york' | 'berlin' | 'dubai' | 'marbella' | 'safe_haven';

export interface TravelState {
  hub: HubId;
  since: Day;
  moves: number;
  exile: boolean;
  denied?: string;
}

/** One row per generation handover: what passed beyond the cash and property (systems/family.ts, A-M2-04). */
export interface FamilyHandover {
  day: Day;
  from: string;
  to: string;
  generation: number;
  /** Cash the heir starts with after kept assets and inherited debts. */
  wealth: Money;
  /** House, savings, car, pension and property kept in the family. */
  keptAssets: Money;
  /** Unpaid debt passed on after any cash was applied to it. */
  debts: Money;
  /** Living people who resent the family name at the handover. */
  grudges: { id: string; name: string; grudge: number }[];
  /** Living people who owe the family a favour at the handover. */
  favours: { id: string; name: string; favour: number }[];
  /** Standing of the family name after this life, 0–100. */
  reputation: number;
  /** Family tags and scandals carried by the name across generations. */
  tags: string[];
  neighbourhood: string;
  socialClass: SocialClass;
}

/** The family name across generations: standing, inherited tags, unpaid debt and the handover rows. */
export interface FamilyState {
  /** Standing of the family name, 0–100. 50 is unknown; high is respected, low is notorious. */
  reputation: number;
  /** Reputation tag ids plus family flags (`family_criminal_record`, `family_scandal`, `family_office`, …). */
  tags: string[];
  /** Unpaid debt the heir carries; cash inheritance pays it down first. */
  debt: Money;
  /** Handover rows, oldest first (newest kept). */
  handovers: FamilyHandover[];
}

/** A named object with a provenance record (DESIGN.md §10.3, A-M2-05). */
export type HeirloomKind = 'ring' | 'watch' | 'jewellery' | 'medal' | 'book' | 'tool' | 'furniture' | 'tape' | 'badge' | 'vehicle' | 'weapon' | 'other';
export interface HeirloomEvent {
  day: Day;
  /** How it came to this owner or what happened to it. */
  kind: 'made' | 'bought' | 'gifted' | 'inherited' | 'bequeathed' | 'pawned' | 'sold' | 'lost' | 'stolen' | 'recovered' | 'event';
  /** Owner after the event. */
  ownerId: string;
  ownerName: string;
  /** Giver or previous owner, for gifted / inherited / bequeathed. */
  fromId?: string;
  fromName?: string;
  /** Short note or content id for what happened (e.g. 'wedding', 'promotion', 'will', 'estate', 'no_heir'). */
  note?: string;
}
export interface Heirloom {
  id: string;
  name: string;
  kind: HeirloomKind;
  /** Cash value if sold or pawned today. */
  value: Money;
  ownerId: string;
  ownerName: string;
  /** Day it entered the family. */
  since: Day;
  /** Every owner and what happened, oldest first. */
  provenance: HeirloomEvent[];
  /** Who the current owner wants it to go to in the will (specific bequest). */
  bequestTo?: string;
  /** It proves something about a real incident (systems/echoes/keepsakes.ts). */
  proof?: { incidentId: string; note: string; hidden?: boolean; /** The present owner has looked at it properly. */ seen?: string };
}

/** Contacts & Leverage book (systems/contacts.ts, A-M2-06). Hidden traits are never stored here. */
export type LeverageKind = 'favour' | 'grudge' | 'secret' | 'blackmail' | 'bribe' | 'shared_history';
export interface LeverageEntry {
  id: string;
  kind: LeverageKind;
  /** 1–5: how strong the hold is. */
  weight: number;
  /** Plain words for what is held; never a hidden trait. */
  label: string;
  day: Day;
  /** Where it came from: action kind, event id or `ledger`. */
  source: string;
  /** Day it was spent; unspent while absent. */
  usedDay?: Day;
}
export interface ContactRecord {
  npcId: string;
  name: string;
  /** Public role or relation in plain words (occupation, bond, relation), never a hidden trait. */
  knownFor?: string;
  relation: string;
  /** Mirrors `Npc.favour`: what they owe the player, 0–20. */
  favour: number;
  /** Mirrors `Npc.grudge`: what they hold against the player, 0–20. */
  grudge: number;
  alive: boolean;
  metDay?: Day;
  lastTouchedDay?: Day;
  leverage: LeverageEntry[];
}
export interface ContactsBookState {
  contacts: Record<string, ContactRecord>;
  seq: number;
  /** Last day a favour was called in from each contact. */
  lastCalledDay?: Record<string, Day>;
  /** Last day dirt was dug on each contact. */
  lastDugDay?: Record<string, Day>;
  calledIn: number;
  dirtFound: number;
}

/** Memoirs, docuseries and the heir hand-off (systems/memoir.ts). */
export interface MemoirState {
  works: { kind: 'memoir' | 'docuseries'; title: string; day: Day; earned: Money }[];
  legacyTitle?: string;
  heirId?: string;
  groomed?: boolean;
}

export interface Npc extends Person {
  inheritance?: Money;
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
  /** Dating pool metadata (systems/dateApp.ts). */
  socialStatus?: SocialStatus;
  wealthWeeks?: number;
  /** A child's path the player has been coaching (systems/parenting.ts). */
  lifePath?: 'academic' | 'football' | 'mma' | 'music';
  /** Months spent on each thing with the player, and whether a teenager has told them what is wrong. */
  sessions?: Partial<Record<'academic' | 'football' | 'mma' | 'music', number>>;
  confided?: boolean;
  /** A grown child's own address. */
  livesIn?: string;
  /** Persistent loyalty and snitch pressure across decades (systems/npcMemory.ts). */
  loyalty?: number;
  snitchRisk?: number;
  arc?: 'ally' | 'lieutenant' | 'informant' | 'rival';
  lastMemoryDay?: Day;
}

export type CorrespondenceKind = 'letter' | 'bill' | 'job_notice' | 'email';

export interface Correspondence {
  id: string;
  day: Day;
  kind: CorrespondenceKind;
  sender: string;
  subject: string;
  body: string;
  read: boolean;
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

export type SeatId = 'football' | 'sport' | 'spy' | 'performer' | 'crime' | 'royal' | 'business';
export interface SeatState {
  /** What would come out if somebody looked. 0–100. */
  dirt: number;
  matter?: { id: string; npcId: string; day: Day };
  seen: Record<string, Day>;
}
export interface CallingState {
  careerId: string;
  /** 0–6, always inside the grade in `player.job.level`. */
  rung: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  since: Day;
  /** What the trade thinks of you, and what would come out if somebody looked. 0–100. */
  name: number;
  dirt: number;
  /** Things settled on this rung. */
  settled: number;
  matter?: { id: string; npcId: string; day: Day };
  /** When each kind of matter last came up. */
  seen: Record<string, Day>;
  rivalId?: string;
  pupilId?: string;
}

export interface Job {
  careerId: string;
  level: 0 | 1 | 2;
  /** Saved work address. Optional for old saves; a town name means local work in a commuter town. */
  workplace?: string;
  startDay: Day;
  levelSince: Day;
  /** Rolling performance 0–1. */
  performance: number;
  mastery: number;
  intensity: Intensity;
  monthsPoor: number;
  reviews?: number;
  /** Session id handed to the UI for a shift the player is playing right now. */
  openSession?: string;
  /** Shifts the player actually played since the last monthly tick (used instead of auto-resolve). */
  /** When a story shift was last taken (systems/workStories.ts). */
  lastStoryDay?: Day;
  playedShifts?: { score: number; masteryGain: number; completed: boolean }[];
  /** Standing pay rise won at the job (0.08 = 8% above the grade's rate). */
  raise?: number;
}

/** Work history and notice arrangements. Optional so pre-work-life saves load unchanged. */
export interface EmploymentRecord {
  careerId: string;
  startedDay: Day;
  endedDay?: Day;
  bossId?: string;
  exitReason?: 'resigned' | 'laid_off' | 'dismissed' | 'retired';
  lastPerformance?: number;
  reference?: { day: Day; grade: 'strong' | 'plain' | 'poor'; text: string };
}
export interface WorkLifeState {
  jobs: EmploymentRecord[];
  notice?: { jobStartedDay: Day; givenDay: Day; lastDay: Day };
}

export type SchoolType = 'primary' | 'grammar' | 'secondary_modern' | 'comprehensive' | 'private';

export type FixtureStakes = 'league' | 'cup' | 'derby' | 'big_stage';

/** Grassroots → school football → scout trials (src/systems/football.ts). Absent until the player joins a club. */
export interface FootballLife {
  /** 0 grassroots · 1 top grassroots · 2 non-league · 3 academy · 4 professional. */
  tier: 0 | 1 | 2 | 3 | 4;
  club: string;
  joinedDay: Day;
  /** Weekly training focus (one tap; it stays set). */
  focus: 'finishing' | 'passing' | 'pace' | 'composure' | 'engine' | 'rest';
  /** Also playing school and cup fixtures. */
  doubleUp: boolean;
  /** 0–100. */
  form: number;
  /** 0–100. */
  fatigue: number;
  /** Days still out with a knock or injury. */
  outDays: number;
  /** 0–100: how much the scouts have heard. */
  buzz: number;
  apps: number;
  goals: number;
  standouts: number;
  trials: number;
  trialsMissed: number;
  releases: number;
  /** Fractional attribute progress from training, banked until it reaches a whole point. */
  progress: Partial<Record<'coordination' | 'fitness' | 'stressTolerance' | 'stamina', number>>;
  /** The featured fixture waiting on its matchday card. */
  matchday?: { opponent: string; comp: 'league' | 'school' | 'cup'; knock: boolean; stakes?: FixtureStakes; scenario?: 'level' | 'leading' | 'chasing'; score?: [number, number]; key?: string; moments?: FootballMoments };
  /** 0–100: how much the manager trusts you (decides the role). Absent in older saves (50). */
  trust?: number;
  /** 0–100: dressing-room mood around you. Absent in older saves (60). */
  mood?: number;
  /** The contract you are on (non-league and up). */
  contract?: { until: Day; wageMult: number; minutes: boolean };
  /** A teammate after your shirt. */
  rival?: { name: string; since: Day };
  /** Consecutive low-form checks. */
  slump?: number;
  /** Last career beat (contract talks, a bid, a slump, a rival, being dropped). */
  lastBeatDay?: Day;
  /** A trial offer waiting on its card. */
  offer?: { tier: 1 | 2 | 3 | 4; club: string; clubId?: string };
  /** No new trial before this day (scouts wait a season after a trial). */
  nextTrialDay?: Day;
  /** Out of the game (quit, released and stopped, or retired). */
  stopped?: { day: Day; reason: string };
  /** Last few results, newest last, for the panel. */
  recent: string[];
  /** The named club (footballWorld), the season being played, the career around it and what came after. */
  clubId?: string;
  season?: Season;
  me?: FootballCareer;
  after?: FootballAfter;
}

/** Interactive school life (schooling.ts, DECISIONS.md #68). Absent in older saves until first used. */
export interface SchoolLife {
  /** 0–100: how the teachers would grade you right now (50 = middling). */
  grades: number;
  /** 0–100: behaviour record (70 = unremarkable). */
  conduct: number;
  /** 0–100: how well-liked you are at school. */
  social: number;
  /** Secondary subject focus. */
  focus?: string;
  /** College / sixth-form track. */
  track?: string;
  /** University major, and when it was chosen. */
  major?: string;
  majorDay?: Day;
  /** Final-year project, 0–100. */
  dissertation: number;
  internships: number;
  /** Sport → level 0–5 (kickabout … scouted) and seasons played. */
  sports: Record<string, { level: number; seasons: number }>;
  /** Music progression for scouting: level 0–5 (bedroom demos … scouted). */
  music?: { level: number; terms: number };
  /** Clubs and societies → day joined. */
  clubs: Record<string, Day>;
  /** Clubs (and 'band') the player has stopped going to → day left. The record above keeps that they were ever a member. */
  clubsLeft?: Record<string, Day>;
  /** Study effort for the term: affects grades, stress and rest. */
  effort?: 'coasting' | 'steady' | 'cramming';
  /** Coursework banked, 0–100. Exam results read it as well as grades. */
  coursework?: number;
  /** Times caught bending the rules academically. */
  cheated?: number;
  /** Dominant school clique, carried into adulthood. */
  clique?: 'popular' | 'brainy' | 'troublemakers' | 'sporty';
  /** A named rival from school (NPC id). */
  rivalId?: string;
  /** The teacher at this stage of school (systems/schoolLife.ts). */
  teacher?: { id: string; stage: string };
  /** Named classmates (NPC ids), the old crew that lasts. */
  classmateIds?: string[];
  /** The route chosen at 16/18. */
  nextStep?: 'university' | 'trade' | 'gap_year' | 'work' | 'sports' | 'music';
  /** Snappy youth track (systems/youth.ts): one pick and two defining moments. */
  youthTrack?: 'academics' | 'academy' | 'street' | 'trades';
  youthTrackDay?: Day;
  youthMoments?: string[];
  youthDone?: boolean;
  /** Where you lived while studying. */
  living?: 'family' | 'flatshare' | 'own_place';
  /** A scooter or car bought in your teens: the upkeep is charged weekly. */
  vehicle?: 'scooter' | 'car';
  /** The story of your school years, written at the end (Living Legacy). */
  legacy?: string[];
  record: { detentions: number; suspensions: number; truancies: number; expulsions: number };
  /** Street record from risky hustles (earlyLife.ts): police cautions, the latest one, and risky jobs done. */
  cautions?: number;
  lastCautionDay?: Day;
  streetHustles?: number;
  /** Truancies on the register at the last birthday (an academy reads the year's tally). */
  truanciesAtBirthday?: number;
  qualifications: { id: string; label: string; day: Day; grade?: string }[];
  honours?: string;
  droppedOut?: boolean;
  hustleEarned?: Money;
  /** Per-term action budget: term index → action ids taken. */
  term: { index: number; taken: string[] };
  /** Adult learning can be resumed between work and family commitments. */
  adultCourse?: { id: string; label: string; progress: number; required: number };
  adultCredentials?: { id: string; label: string; day: Day }[];
}

export interface Education {
  level: QualificationLevel;
  stage: 'none' | 'primary' | 'secondary' | 'sixth_form' | 'university' | 'finished';
  school?: SchoolType;
  elevenPlus?: 'passed' | 'failed';
  /** University / college applications after A-levels or senior year (src/engine/university.ts). */
  applications?: UniversityApplications;
}

export interface UniversityApplication {
  courseId: string;
  day: Day;
  /** Day the decision arrives. */
  decisionDay: Day;
  /** Chance of an offer when the application went in (shown to the player). */
  odds: number;
  outcome?: 'offer' | 'rejected';
  /** Funding attached to an offer: era fees and grants, or a scholarship. */
  funding?: { kind: 'grant' | 'loan' | 'family' | 'scholarship' | 'sports_scholarship' | 'need_grant'; label: string };
}

export interface UniversityApplications {
  opened: Day;
  /** Last day to send applications; offers are answered after it. */
  deadline: Day;
  entries: UniversityApplication[];
  /** The course accepted, or 'declined'. */
  accepted?: string;
  /** Set once the offers card has been sent, so it is sent once. */
  offersSent?: boolean;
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
  /** Where they were born, and where their parents’ home still is. Missing in older saves. */
  birthplace?: { city: City; area: string };
  neighbourhood: string;
  money: Money;
  education: Education;
  /** Interactive school life (schooling.ts). */
  schooling?: SchoolLife;
  /** Youth and amateur football (football.ts). */
  football?: FootballLife;
  job?: Job;
  /** Months worked in each career (by career id): the experience vacancies and promotions ask for. */
  experience?: Record<string, number>;
  retired: boolean;
  flags: string[];
  /** Short reputation ids earned from life-event choices; the UI renders their labels. */
  reputationTags?: string[];
  memoryCards: MemoryCard[];
  /** Peak net worth (for the Chronicle). */
  peakMoney: Money;
  office?: PlayerOffice;
  /** Upper-tier paths: crime, fame, military service, intelligence (src/paths/). */
  paths: PathsState;
  will?: { beneficiaries: string[]; signedDay: Day; shares?: Record<string, number> };
  /** Household balance sheet; absent only in saves created before the finance update. */
  assets?: HouseholdAssets;
}

/** A mortgage as the lender keeps it: rate, full term and how much of it has been paid. */
export interface HomeLoan {
  rateBp: number;
  termMonths: number;
  monthsPaid: number;
  /** Whole months behind on the payment; three of them and the lender moves. */
  arrearsMonths: number;
  arrearsOwed: Money;
  startedDay: Day;
  /** A fix runs out on this day and the rate reverts to the variable rate. */
  fixedUntilDay?: Day;
}

/** A tenancy: what the rent is, what the landlord holds, and how far behind the household is. */
export interface Tenancy {
  kind: 'private' | 'council';
  rentWeekly: Money;
  depositHeld: Money;
  arrearsWeeks: number;
  arrearsOwed: Money;
  startedDay: Day;
  neighbourhood: string;
}

/** What the housing market has done to this household, kept for the Chronicle and the street. */
export interface HousingHistory {
  repossessions: number;
  evictions: number;
  moves: number;
}

export interface HouseholdAssets {
  housing: {
    tenure: 'renting' | 'mortgaged' | 'owned';
    homeValue: Money;
    mortgageBalance: Money;
    rateType: 'fixed' | 'variable';
    fixedRateBp?: number;
    yearsLeft: number;
    /** Absent while the home is owned outright or rented. */
    loan?: HomeLoan;
    /** The tenancy, when renting; absent for owners and in older saves. */
    tenancy?: Tenancy;
    history?: HousingHistory;
    /** Last month the rent or mortgage was checked, so a long step settles every month it covers. */
    lastMonth?: number;
  };
  savings: Money;
  indexFund: Money;
  pensionPot: Money;
  lastValuationDay: Day;
  /** One car in the garage; absent in older saves and until the player buys one. */
  vehicle?: OwnedVehicle;
}

export interface OwnedVehicle {
  id: string;
  /** A model in src/data/cars.ts. */
  kind: string;
  /** Its colour, by name (cars.ts). */
  paint?: string;
  label: string;
  value: Money;
  loanBalance: Money;
  weeklyPayment: Money;
  weeklyUpkeep: Money;
  bought: Day;
  /** Dents nobody has had out (systems/city/journey.ts). */
  marks?: number;
  /** Fuel left, 0–1000. Missing on old saves means the tank starts full. */
  fuelPermille?: number;
}

export interface PlayerOffice {
  /** The anchor offices events grant, or the top of the political ladder; any office id is allowed. */
  office: string;
  party: string;
  from: Day;
}

export interface ImmigrationStatus {
  routeId: string;
  visaRoute: 'student' | 'work' | 'family' | 'exceptional_ability';
  destination: Country;
  enteredDay: Day;
  status: 'temporary' | 'permanent' | 'citizen';
  permanentResidentDay?: Day;
  citizenshipDay?: Day;
  dualCitizenship: boolean;
  homeCountry: Country;
}

export interface LegacyRecord {
  id: string;
  name: string;
  relation: 'founder' | 'ancestor' | 'child' | 'grandchild' | 'great_grandchild' | 'descendant' | 'sibling' | 'spouse';
  generation: number;
  birthDay: Day;
  parentId?: string;
  deathDay?: Day;
  inherited?: Money;
  /** Carried over from hands-on parenting at the time the player died. */
  attributes?: Partial<Record<AttributeId, number>>;
  lifePath?: string;
  /** The final epitaph (systems/memoir.ts). */
  title?: string;
  /** What the groomed heir actually took on: the will split, hidden cash, property and living enemies. */
  willSplit?: Money;
  stash?: Money;
  properties?: { kind: string; value: Money }[];
  rivals?: { id: string; name: string; grudge: number }[];
  inheritedTitle?: string;
  /** Family name standing when this person became the player (A-M2-04). */
  familyStanding?: number;
  /** Family tags and scandals this person inherited (A-M2-04). */
  familyTags?: string[];
  /** Unpaid debt this person carried at the handover (A-M2-04). */
  familyDebt?: Money;
  /** Named heirlooms this person received or held (A-M2-05). */
  heirloomIds?: string[];
}

/** One cause from an ancestor's life, kept for the cross-generation Chronicle (engine/ancestry.ts, A-M2-07). */
export interface AncestorMemoryCause {
  interaction: string;
  day: Day;
  age: number;
  npc: string;
}
/** One key event from an ancestor's life: public log data and its own causes, never hidden traits. */
export interface AncestorEvent {
  /** Stable cause id for cross-generation links (`anc_<ancestorId>_<index>`). */
  id: string;
  day: Day;
  age: number;
  kind: LogEntry['kind'];
  title: string;
  text: string;
  significance: number;
  eventId?: string;
  npcIds?: string[];
  causes?: AncestorMemoryCause[];
  threads?: string[];
}
/** A dead ancestor's record, carried into the next generation's save. */
export interface AncestorRecord {
  id: string;
  name: string;
  relation: string;
  /** Generation in the dynasty (0 = founder). */
  generation: number;
  diedDay?: Day;
  age?: number;
  events: AncestorEvent[];
}

/** A read-only snapshot of a dead ancestor's Chronicle, kept in the save (systems/ancestorFolder.ts, A-M2-08). */
export interface SealedAncestorFolder {
  /** The ancestor's player id. */
  id: string;
  name: string;
  relation: string;
  generation: number;
  /** Day the life ended and the folder was sealed. */
  sealedDay: Day;
  lifespan: string;
  obituary: string;
  infobox: { label: string; value: string }[];
  sections: { heading: string; paragraphs: string[] }[];
  timeline: { year: number; age: number; kind: LogEntry['kind']; title: string; text: string }[];
  causality: { title: string; day: number; causes: { interaction: string; day: number; age: number; npc: string; ancestor?: string; generation?: number }[] }[];
  /** Hidden traits are printed here because the ancestor is dead (Chronicle rule). */
  hiddenTraits: { id: string; label: string; value: number }[];
  score: { total: number; breakdown: { label: string; points: number }[] };
  /** Always true: the folder is a snapshot; openSealedFolder returns a copy. */
  readOnly: true;
}

/** One property in the player's portfolio (src/world/property.ts). */
export interface OwnedProperty {
  id: string;
  kind: 'flat' | 'house' | 'hmo' | 'commercial';
  value: Money;
  mortgage: Money;
  rateType: 'fixed' | 'variable';
  fixedRateBp?: number;
  rentWeekly: Money;
  costsWeekly: Money;
  bought: Day;
}

/** One minigame session (played or auto-resolved), for the Career view and the Chronicle. */
export interface AnchorRecord {
  anchor: string;
  day: Day;
  domain: 'politics' | 'crime' | 'fame' | 'military' | 'intelligence' | 'history';
  /** What broke it: an event id, "office", or "path_<path>". */
  source: string;
  city: City;
  note?: string;
}

export interface Headline {
  day: Day;
  kind: 'divergence' | 'counterfactual';
  title: string;
  text: string;
  anchor?: string;
  historyId?: string;
}

/** One cross-system consequence, for the stage ticker and the Chronicle (engine/ripples.ts). */
export interface RippleNote {
  day: Day;
  from: 'justice' | 'business' | 'fame' | 'politics' | 'money' | 'career' | 'crime';
  to: RippleNote['from'][];
  title: string;
  text: string;
}

export interface SessionRecord {
  day: Day;
  kind: 'shift' | 'path';
  /** Job career id, or path action id. */
  ref: string;
  path?: 'crime' | 'fame' | 'military' | 'intelligence';
  label: string;
  archetype: string;
  score: number;
  grade: 'fail' | 'poor' | 'fair' | 'good' | 'excellent';
  played: boolean;
  completed: boolean;
}

export interface CardChoice {
  id: string;
  label: string;
  hint?: string;
  /** Locked by a cash/fame/partner/prison requirement; the hint says which. */
  disabled?: boolean;
  /** Short outcome tags tied to real mechanics ("+Scout buzz", "+Knock risk"). */
  tags?: string[];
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
  /** A once-in-a-life shock, called out on the card. */
  wildcard?: boolean;
  /** Seconds to answer in. The screen counts, can slow or stop, and answers `late` when they run out. */
  clock?: { seconds: number; late: string; step: number; of: number };
  /** Definition id for a life-event card (its eventId stays the generic `life_event`). */
  lifeEventId?: string;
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
  /** Incidents and case files this belongs to (systems/echoes/thread.ts). */
  threads?: string[];
  /** The choice taken, when the entry records a decision (older saves lack it; `text` always carries the whole). */
  choice?: string;
  /** What came of the choice, on its own. */
  outcome?: string;
  /** What the choice changed, for the feed: the player's vitals, cash and how each person involved now feels. */
  shift?: LogShift;
}

export interface LogShift {
  health?: number;
  happiness?: number;
  stress?: number;
  cash?: Money;
  bonds?: { npcId: string; delta: number }[];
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
  city: City;
  country: Country;
  region: Region;
  day: Day;
  player: Player;
  /** Named football clubs and their divisions, once football has mattered (systems/footballClubs.ts). */
  footballWorld?: FootballWorld;
  npcs: Record<string, Npc>;
  memory: MemoryEntry[];
  /** eventId → days it fired. */
  eventHistory: Record<string, Day[]>;
  firedHistory: string[];
  brokenAnchors: string[];
  /** When and how each anchor broke (anchors.ts); absent in older saves. */
  anchorLog?: AnchorRecord[];
  /** Newspaper headlines about the world: divergences and the history that did not happen. */
  headlines?: Headline[];
  /** What the world remembers from every life lived in it, and the future being worked out (world/record.ts, world/future.ts). */
  universe?: UniverseState;
  /** Money borrowed from people you know (systems/interact). */
  debtsOwed?: { npcId: string; units: string; currency: Money['currency']; due: Day; settled?: boolean }[];
  /** Set once the snitch-risk save migration has run (older saves lack it). */
  snitchRiskMigrated?: boolean;
  /** Downstream world reactions to broken anchors, and the war room (worldView.ts reads them). */
  world?: {
    crackdownCity?: City;
    crackdownUntil?: Day;
    appliedRipples?: string[];
    /** International temperature, 0–100: rises with strikes and wars. */
    tension?: number;
    /** Wars started from the Politics tab. */
    wars?: WarRecord[];
    /** Powers currently allied with the player's country. */
    alliances?: string[];
    /** Sanctions in force against the player's country. */
    sanctions?: { by: string; since: Day }[];
    /** The living macro cycle (world/cycles.ts). */
    economy?: MacroState;
  };
  /** Player-owned enterprise and portfolio ledger (optional in legacy saves). */
  business?: BusinessLedger;
  phone?: PhoneState;
  /** Phone theft, attempted access and police searches; absent in legacy saves. */
  phoneCases?: PhoneCaseRecord[];
  shop?: ShopState;
  /** Shortages, gluts and crazes (systems/market.ts). */
  market?: import('../systems/market').MarketState;
  /** Campaigns and bill drafts. */
  politics?: PoliticsState;
  /** Bankroll-backed organised crime (optional in legacy saves). */
  syndicate?: SyndicateState;
  /** White-collar schemes, running and finished (optional in legacy saves). */
  schemes?: FraudScheme[];
  /** Bribes, cooldowns and ids shared by syndicates, schemes and power cards. */
  ventures?: VenturesState;
  /** Shared cases involving the player, crew, and named NPCs. */
  justiceLedger?: JusticeCase[];
  /** Court fines waiting to be paid or missed (systems/fines.ts). */
  fines?: FineRecord[];
  /** The crown: birth, marriage, coronation and the autocratic path (systems/royalty.ts). */
  royalty?: RoyaltyState;
  /** Legal career and the case on the desk (systems/law.ts). */
  law?: LawState;
  /** The rung held in a big job (data/bigJobs, systems/bigJobs.ts). */
  calling?: CallingState;
  /** The desk of a life with its own page: sport, spying, performing, crime, the crown, a company (systems/seats.ts). */
  seats?: Partial<Record<SeatId, SeatState>>;
  /** The shared action flow: queued actions, recent history and the Inbox (engine/actions.ts). */
  actions?: ActionFlowState;
  /** Unlawful things that happened in the world, with evidence; Law turns them into cases (contracts/incidents.ts). */
  incidents?: Incident[];
  /** Cases before the courts, from incidents (contracts/incidents.ts). */
  courtCases?: CourtCase[];
  /** City × sector economy and the shocks moving it (contracts/economy.ts). */
  worldEconomy?: WorldEconomyState;
  /** One Sport engine for every sport (contracts/sport.ts). */
  sport?: SportCareerState;
  /** Offers, moves and the agent for sports other than football (systems/sportMoves.ts). */
  sportMarket?: SportMarket;
  /** Areas, turf cells and crews (contracts/crime.ts). */
  /** Claims, jury service, side jobs, debts, family trouble and the rest of an ordinary life (systems/ordinary). */
  ordinary?: OrdinaryState;
  /** Places this life goes, causes, lateness, and doors that have shut for good (systems/city). */
  citylife?: CityLife;
  /** Employment notice and references, absent in older lives. */
  workLife?: WorkLifeState;
  /** Old cases that came back (systems/echoes/coldCases.ts). */
  echoes?: EchoesState;
  /** What the family hands down, who has had it, and what this life knows of it (npc/heredity.ts). */
  kin?: KinState;
  crimeWorld?: CrimeWorldState;
  /** The street layer's own records: crew people, places lived, ties and aftermath (world/streetState.ts). */
  streets?: StreetState;
  /** Fame as a layer on everything (contracts/fame.ts). */
  fameLayer?: FameLayerState;
  /** Headlines, deals and applications around the fame layer (systems/fameTypes.ts). */
  publicLife?: PublicLifeState;
  social?: SocialState;
  inventory?: InventoryItem[];
  press?: PressState;
  /** When something that takes time was last done (engine/pace.ts). */
  paced?: Record<string, Day>;
  /** Career doors and life-story chapters (contracts/lifePages.ts). */
  doors?: DoorRecord[];
  chapters?: ChapterRecord[];
  /** Last calendar month the business system applied economy shocks; absent in older saves. */
  worldEconomyTickMonth?: number;
  /** Cumulative month progress for each saved economy shock. */
  worldEconomyShockProgress?: Record<string, number>;
  /** Tech founder company (systems/venture.ts). */
  venture?: VentureState;
  /** Label or film studio (systems/studio.ts). */
  studio?: StudioState;
  /** Where you serve and with whom (systems/uniform.ts). */
  uniform?: UniformState;
  /** Old saves only: the second forces career, turned into the real one on load (systems/uniform.ts). */
  service?: ServiceState;
  /** Old saves only: dropped on load. */
  spy?: SpyState;
  /** Historical war anchors and changed-timeline wars (systems/warHistory.ts). */
  warHistory?: WarHistoryState;
  /** Living arrangements, money and marriage management (systems/partner.ts). */
  partner?: PartnerState;
  /** Meeting someone new, by whatever the year offers (systems/dateApp.ts). */
  dateApp?: DateAppState;
  /** Going out at sixteen and seventeen (systems/teenLove.ts). */
  teenLove?: { outings: Record<string, number>; lastAsk?: Day; lastOuting?: Day };
  /** Property portfolio and whether a manager runs it (world/property.ts). */
  property?: { owned: OwnedProperty[]; manager: boolean; lastMonth?: number; lastPurchaseMonth?: number };
  /** The home itself: rooms, furniture, lets and listings (systems/homeTypes.ts). */
  home?: HomeState;
  /** Context-filtered life events (engine/lifeEvents.ts). */
  lifeEvents?: { fired: Record<string, Day>; recent: string[] };
  /** Recent event ids carried to the next generation to keep family stories varied. */
  recentLifeEventIds?: string[];
  /** Vices, addiction, paranoia and injuries. */
  vice?: ViceState;
  /** Doctor, treatment and talking to someone. */
  care?: CareState;
  /** Broad conditions and recovery, absent in saves made before the health pack. */
  healthModel?: HealthModelState;
  /** Status purchases, hidden cash and private parties. */
  lifestyle?: LifestyleState;
  /** Late-game stakes, monthly beats and their cool-downs (engine/depth.ts and the systems it calls). */
  depth?: DepthState;
  /** Current base and relocation history. */
  travel?: TravelState;
  /** Memoirs, docuseries and the groomed heir. */
  memoir?: MemoirState;
  /** The family name across generations: standing, tags, inherited debt and handover rows (A-M2-04). */
  family?: FamilyState;
  /** Named objects with a provenance record, passed through wills (systems/heirlooms.ts, A-M2-05). */
  heirlooms?: Heirloom[];
  /** Contacts & Leverage book, built on the favour/grudge ledger (A-M2-06). */
  contacts?: ContactsBookState;
  /** Consequences waiting for their day (engine/lifeEvents.ts). */
  delayedCallbacks?: {
    id: string;
    eventId: string;
    callbackId: string;
    dueDay: Day;
    title: string;
    body: string;
    effects: Effect[];
    sourceTitle?: string;
    sourceDay?: Day;
    choiceLabel?: string;
    currency?: Money['currency'];
    deltas?: { cashDelta?: number; fameDelta?: number; heatDelta?: number; stressDelta?: number; healthDelta?: number };
  }[];
  creativeProject?: { format: string; genre: string; collaborator: string; collaboratorId?: string; rollout: string; deal: string; dealOffer?: string; rights: string; royaltyShareBp?: number; mastersOwner?: 'artist' | 'label'; contractUntil?: Day; platform?: string; marketing: number; marketingWeeks?: number; audience: string; pr: string };
  immigration?: ImmigrationStatus;
  activeLaws: string[];
  policyModifiers: {
    housingCostBp: number;
    incomeTaxBp: number;
    wageBp: number;
    employmentAccessBp: number;
    housingAccessBp: number;
    unrestBp: number;
    /** Crime heat gain, from policing bills and Home Office policy. */
    policeHeatBp: number;
    /** Sentence length, from sentencing bills. */
    sentencingBp: number;
    /** Business operating costs, from tax and regulation bills. */
    businessCostBp: number;
    /** Market and investment conditions. */
    marketBp: number;
    /** Weekly health recovery from health and welfare bills. */
    healthBp: number;
    /** Stress relief from welfare policy. */
    welfareBp: number;
  };
  lawOverrides: Record<string, 'on' | 'off'>;
  /** Laws the player has made, by the country that has them (systems/statutes.ts, systems/lawmaking.ts). */
  statutes?: Partial<Record<Country, Partial<Record<StatuteId, StatuteEntry>>>>;
  /** Children sent into uniform by one of those laws. */
  calledUp?: Record<string, { from: Day; until: Day }>;
  /** The people and unfinished business around somebody who rules without a ballot (systems/rulerEvents.ts). */
  ruler?: RulerState;
  /** The country you are running, while you run it (systems/realm.ts). */
  realm?: RealmState;
  /** Minigame sessions (sessions.ts); absent in older saves. */
  sessions?: SessionRecord[];
  /** A path action being played right now (cleared on load: a session never survives a reload). */
  openPathSession?: { actionId: string; sessionId: string; archetype: string };
  /** A world-bridge minigame session in progress (engine/bridges.ts). Cleared on load. */
  openBridgeSession?: { spec: BridgeSpec; sessionId: string; archetype: string };
  legacy: LegacyRecord[];
  /** Dead ancestors' key events for cross-generation causality (A-M2-07). */
  ancestors?: AncestorRecord[];
  /** Dead ancestors' sealed Chronicle snapshots (A-M2-08). */
  sealedAncestors?: SealedAncestorFolder[];
  /** One snapshot per birthday for the analytics views (engine/annals.ts); absent in older saves. */
  annals?: AnnalSnapshot[];
  /** Recent cross-system ripples (engine/ripples.ts), newest last. */
  ripples?: RippleNote[];
  /** Bookkeeping for one-off ripples and counters already seen. */
  crossLinks?: { applied: string[]; seen: Record<string, number> };
  scheduled: ScheduledEvent[];
  queue: Card[];
  log: LogEntry[];
  inbox: Correspondence[];
  /** Moments kept by the player from the feed, by feed id (ui/frame/feedModel.ts), in the order they were kept. */
  kept?: string[];
  /** Weekly costs (money units) when the household account last wrote. */
  billTold?: string;
  rng: Record<RngStreamName, RngState>;
  textMemory: Record<string, number[]>;
  nextId: number;
  settings: { interrupts: InterruptSettings };
  /** Set when the player has died. */
  ended: boolean;
  /** Counters for balancing (observer CLI). */
  stats: { karmaEvents: number; nemesesCreated: number; minigameSessions: number; missingText: number };
}

export type BusinessType = 'local' | 'franchise' | 'startup' | 'property' | 'large_company';

export interface BusinessCompany {
  id: string; name: string; sector: 'hospitality' | 'retail' | 'franchise' | 'media' | 'tech' | 'logistics' | 'finance' | 'property';
  businessType: BusinessType; city: City; neighbourhood: string; founded: Day; treasury: Money; debt: Money; units: number; staff: number; weeklyWage: Money;
  valuation: Money; public: boolean; equityPct: number; auditHeat: number; clout: number;
  marginBp: number; marketingBp: number; staffMorale: number; reputation: number; status: 'operating' | 'distressed' | 'exited';
  /** Months in a row owing more than the firm is worth; the bank closes it after six. */
  monthsUnder?: number;
  /** When each quarterly decision was last taken; one of each a quarter. */
  decided?: Partial<Record<'research' | 'marketing' | 'cost_cuts' | 'layoffs', Day>>;
  /** Went under. */
  folded?: boolean;
  playerManaged: boolean; executives: BusinessExecutive[];
  supplierStrategy: 'local' | 'resilient' | 'discount'; staffAgreement: 'standard' | 'union' | 'lean';
  quarterlyRevenue: Money; quarterlyCosts: Money; quarterToDateRevenue: Money; quarterToDateCosts: Money; operatingMonths: number;
  sharePrice: Money; dividendYield: number; ticker?: string; publicFloatPct: number;
  /** Custody contingency. If the founder is jailed, an assigned manager or remote oversight prevents severe neglect. */
  custodyOversight?: 'unmanaged' | 'remote' | 'manager';
  custodyManagerId?: string;
  /** Named NPC who runs day-to-day operations while the player keeps their stake. */
  managementNpcId?: string;
  /** Named NPC who owns a transferred company; absent means the player still owns it. */
  ownerNpcId?: string;
  outsideOwners?: { npcId: string; equityPct: number }[];
  crimeFront?: boolean;
  /** Franchise cut taken from gross operating revenue, in basis points. */
  royaltyBp?: number;
  scaleTier?: 'neighbourhood' | 'city' | 'national' | 'global';
  /** One you run yourself (world/trade): what it sells, who works it and who it is up against. Older firms have none. */
  trade?: TradeState;
}
export interface BusinessExecutive { npcId: string; title: string; competence: number; loyalty: number; scandalRisk: number; }
export interface PortfolioPosition { id: string; companyId: string; kind: 'public_stock' | 'private_equity' | 'memecoin' | 'index_fund' | 'sector_stock'; equityPct: number; invested: Money; shares: number; currentValue: Money; assetId?: string; }
export interface MarketAsset { id: string; ticker: string; name: string; sector: BusinessCompany['sector'] | 'index' | 'memecoin'; city: City; currency: Money['currency']; price: Money; volatility: number; priceHistory?: { day: Day; price: Money }[]; }
export interface OptionContract { id: string; assetId: string; side: 'call' | 'put'; strike: Money; premiumPaid: Money; currentValue: Money; contracts: number; openedDay: Day; expiryDay: Day; status: 'open' | 'closed' | 'expired'; closedPayout?: Money; }
export interface BusinessDeal {
  id: string; companyId: string; notableNpcId: string; product: string;
  durationMonths: number; terms: 'cash' | 'balanced' | 'reach'; cashCost: Money; reach: number; risk: number;
  signedDay: Day; endsDay: Day; status: 'active' | 'completed' | 'dropped'; outcome?: string;
}
export interface BusinessOwnershipRecord { id: string; companyId: string; npcId: string; equityPct: number; price: Money; day: Day; reason: 'sale' | 'inheritance' | 'divorce'; }
export interface BusinessLedger { companies: BusinessCompany[]; positions: PortfolioPosition[]; marketAssets?: MarketAsset[]; optionContracts?: OptionContract[]; deals?: BusinessDeal[]; ownershipTransfers?: BusinessOwnershipRecord[]; }
export type WarPlan = 'attack' | 'hold' | 'supply' | 'air' | 'sea' | 'target_civilians' | 'mistreat_prisoners' | 'banned_weapons';
export type WarPhase = 'opening' | 'stalemate' | 'advance' | 'retreat' | 'peace_talks' | 'ended';
export type WarGoal = 'take_region' | 'hold_regions' | 'force_terms' | 'defend_ally';
export type WarCampaignOutcome = 'victory' | 'defeat' | 'peace' | 'ceasefire';
export type FrontOrder = 'attack' | 'hold' | 'back';
export interface WarRegionState {
  id: string; name: string; control: 'contested' | 'taken' | 'lost';
  /** Where the line is, from −100 (all theirs) to 100 (all yours). Absent until somebody gives this front an order. */
  line?: number;
  order?: FrontOrder;
  /** Most of the army is here. */
  main?: boolean;
  /** A region of your own country (systems/realm.ts), once they have landed. */
  home?: string;
}
export interface WarCampaign {
  theatre: string;
  goal: WarGoal;
  phase: WarPhase;
  plan?: WarPlan;
  supply: number;
  morale: number;
  enemyStrength: number;
  playerStrength: number;
  regions: WarRegionState[];
  turn: number;
  /** Budget in weeks set by Politics (defence orders / budget). */
  budgetWeeks: number;
  peaceOffered?: boolean;
  /** When the talks opened. */
  talksSince?: Day;
  peaceTerms?: string;
  outcome?: WarCampaignOutcome;
}
export interface WarRecord { id: string; targetId: string; startedDay: Day; weariness: number; casualties: number; endedDay?: Day; campaign?: WarCampaign; }
export interface WarHistoryState {
  /** Anchor id → fired (happened), prevented or changed by the player. */
  anchors: Record<string, 'fired' | 'prevented' | 'changed'>;
  changedTimeline: boolean;
  /** War ids started from tension in the changed timeline. */
  newWars: string[];
  lastTensionWarYear?: number;
}

export type BillArea = 'housing' | 'policing' | 'economy' | 'health';
export type BillDirection = 'tenants' | 'landlords' | 'tough' | 'reform' | 'redistribute' | 'growth' | 'invest' | 'austerity';
export type Portfolio = 'defence' | 'home' | 'treasury' | 'foreign';

export interface CampaignState {
  /** Display title, kept where older code and the bridges read `campaign.office`. */
  office: string;
  officeId?: string;
  district: string;
  planks: string[];
  funding: string;
  groundGame: number;
  media: number;
  support: number;
  party?: string;
  startedDay?: Day;
  /** Day of the last played/auto-resolved debate (engine/bridges.ts). */
  debated?: Day;
}

export interface PoliticalTerm { officeId: string; party: string; from: Day; to?: Day; }
export interface HeldOffice { officeId: string; party: string; from: Day; portfolio?: Portfolio; /** When an elected seat is next fought (paths/politics.ts). */ nextVote?: Day; }
export interface PoliticsStanding { credibility: number; approval: number; party: number; scandal: number; rivals: number; }
export interface PoliticsForces { troops: number; readiness: number; morale: number; /** How much the officer corps would follow an unlawful order. */ loyalty: number; /** Defence budget in weeks of average earnings. */ budgetWeeks: number; /** The day each kind of order was last given. */ ordered?: Partial<Record<string, Day>>; }
export interface RegimeState { kind: 'dictatorship'; since: Day; martialLaw: boolean; purges: number; }
/** A law in force that the player made. */
export interface StatuteEntry {
  to: string;
  since: Day;
  by: 'vote' | 'decree';
  /** What was on the books before a decree wrote over it; it comes back when the ruler goes. */
  was?: string;
  /** Exactly what it moved, so taking it off the books puts everything back. */
  applied: Partial<GameState['policyModifiers']>;
}
export interface RulerState {
  since: Day;
  /** The person who commands the army, and the one who runs the office. */
  generalId?: string;
  deputyId?: string;
  /** The child who takes over if you die in the chair. */
  heirId?: string;
  nextDay: Day;
  /** The last day each event came up. */
  seen: Record<string, Day>;
  /** Weeks of average pay taken out of the treasury. */
  taken: number;
  double?: boolean;
  statue?: boolean;
  /** How it ended, until the player has answered for it. */
  fallen?: { day: Day; treason: boolean; purges: number };
  /** Sentenced to death, with one letter left to write. */
  condemned?: { day: Day; offence: string };
}
export interface BillRecord {
  id: string;
  title: string;
  area: BillArea;
  direction: BillDirection;
  /** Kept for the bridge context: [area, direction]. */
  clauses: string[];
  lobby: string[];
  discipline: number;
  approval: number;
  status: 'draft' | 'passed' | 'failed';
  day: Day;
  /** A law from the statute book (systems/statutes.ts): what passes is this setting, not a nudge. */
  law?: { id: StatuteId; to: string };
  /** The one on your own side who is not sure about it, until somebody talks to them. */
  doubterId?: string;
  /** How the vote was carried (paths/politics.ts whipBill). */
  whip?: 'whip' | 'deal' | 'free';
}

export interface RoyaltyState {
  active: boolean;
  /** Crowns are a British institution; the American and (post-1918) German thrones are self-made. */
  country: Country;
  house: string;
  rank: 'royal' | 'heir' | 'monarch' | 'consort' | 'claimant';
  title: string;
  /** Where the player stands in the line, 1 being next. */
  successionRank?: number;
  /** The visible line of succession, rivals included (a copy of what the court works out). */
  line?: { name: string; relation: string; rank: number; id?: string }[];
  legitimacy: number;
  publicApproval: number;
  powers: 'ceremonial' | 'ruling';
  regency?: { untilDay: Day; regent: string };
  autocracy?: { sinceDay: Day; parliamentSuspended: boolean };
  coronationDay?: Day;
  scandals: number;
  republicanPressure: number;
  loyalistPressure: number;
  marriedIn: boolean;
  disinherited: boolean;
  abdicatedDay?: Day;
  treasuryWeeks: number;
  /** The family itself: who reigns, who follows, and what is in the diary (systems/court.ts). */
  court?: CourtState;
}

/** One member of the house by blood. Kept after death, because their children still have a place in the line. */
export interface RoyalKin { id: string; parentId?: string; birthDay: Day; sex: Sex; name: string }

export interface RoyalEngagement { id: string; title: string; place: string; child: boolean; done?: string }

export interface CourtState {
  kin: RoyalKin[];
  monarchId?: string;
  /** Everyone who has reigned, for titles. */
  reigned: string[];
  /** Struck out, abdicated or renounced: no place in the line (their children keep theirs). */
  out: string[];
  /** The throne was taken, not inherited: there is no older house behind it. */
  selfMade?: boolean;
  coronationDue?: Day;
  diary?: RoyalEngagement;
  papers: { day: Day; text: string }[];
  consent?: { npcId: string; given: boolean };
  steppedBack?: Day;
  nannyId?: string;
}

export type LegalCaseKind = 'criminal' | 'civil' | 'corporate' | 'political' | 'cartel';
/** One paper in a lawyer's file. What it is worth stays unread until the papers have been (systems/law.ts). */
export interface LegalEvidence { id: string; label: string; strength: number; }
/** The work a lawyer can put into a case before the hearing. */
export type LegalPrep = 'papers' | 'client' | 'witness' | 'expert' | 'lean' | 'bribe';
export interface LegalCase {
  id: string;
  title: string;
  client: string;
  clientNpcId?: string;
  /** The lawyer on the other side. */
  opponentId?: string;
  kind: LegalCaseKind;
  charge: string;
  stake: 'small' | 'major' | 'high';
  evidence: LegalEvidence[];
  /** 0-100: how the case stands for your side before anybody works on it. Shown in words, once the papers are read. */
  merit: number;
  prep: LegalPrep[];
  /** The search for another witness found nobody. */
  noWitness?: boolean;
  /** What the preparation turned up, in the order it was done. */
  notes: string[];
  fee: Money;
  stage: 'review' | 'closed';
  result?: 'won' | 'lost' | 'settled';
  outcome?: string;
  openedDay: Day;
  hearingDay: Day;
  /** Which side of the case the player is on. */
  side: 'prosecution' | 'defence';
  /** The CourtCase and Incident the brief came from. */
  courtCaseId: string;
  incidentId: string;
}
/** Two branches in Britain; one way in elsewhere. */
export type LawRoute = 'solicitor' | 'barrister' | 'attorney' | 'rechtsanwalt';
export interface LawState {
  active: boolean;
  /** 0 in training, 1 qualified, 2 silk or partner, 3 the bench. */
  rank: number;
  firm: string;
  route?: LawRoute;
  /** On a firm's wage through the ordinary lawyer's job: the job pays and promotes, the desk is this one. */
  employed?: boolean;
  /** Until you qualify. `lectures` ends the unpaid part: a conversion year or law school. */
  training?: { from: Day; until: Day; lectures?: Day; study: number; fails: number };
  qualifiedDay?: Day;
  reputation: number;
  ethics: number;
  wins: number;
  losses: number;
  disbarred: boolean;
  cases?: LegalCase[];
  /** Lawyers met across the court more than once. */
  opponents?: string[];
  /** Preparation done this month, and which month. */
  prep?: { month: number; done: number };
  /** Something was done that should not have been; the higher, the likelier somebody complains. */
  bribeExposure: number;
  complaint?: { byId: string; about: string; day: Day; hearingDay: Day };
  suspendedUntil?: Day;
  /** What the month was, when no case was in it. */
  note?: string;
  /** How far up the ten steps (systems/lawLadder.ts). Absent in older lives, which are placed by rank. */
  step?: number;
  /** Your own firm, and what last month left. */
  own?: { since: Day; last?: Money };
  /** The young lawyer you are bringing on. */
  pupilId?: string;
  /** Paid every month by people who do not say what they do. */
  retained?: Day;
  /** You struck down a law the government liked. */
  crossed?: Day;
}

export interface VentureState {
  active: boolean;
  name: string;
  product: string;
  stage: 'idea' | 'mvp' | 'launched' | 'growth' | 'scale';
  users: number;
  /** Weekly revenue in weeks of average earnings. */
  mrrWeeks: number;
  equityPct: number;
  valuationWeeks: number;
  boardControl: number;
  regulatoryHeat: number;
  outages: number;
  raisedWeeks: number;
  status: 'operating' | 'exited';
  lastLaunchDay?: Day;
  /** The company it became when it listed; the start-up record is closed from then on. */
  businessCompanyId?: string;
}

export interface StudioTalent { id: string; name: string; genre: string; fame: number; costWeeks: number; signedDay: Day; /** The person behind the name; absent in older saves. */ npcId?: string; }
export interface StudioProject {
  id: string;
  title: string;
  kind: 'album' | 'film' | 'tour';
  lead: string;
  budgetWeeks: number;
  marketing: number;
  status: 'greenlit' | 'released';
  readyDay: Day;
  result?: { score: number; revenueWeeks: number; note: string; /** Highest place it reached, if it charted at all. */ chart?: number };
  /** What it still earns each month, in weeks of average pay; fades. */
  tail?: number;
}
export interface StudioState {
  active: boolean;
  kind: 'label' | 'studio';
  name: string;
  roster: StudioTalent[];
  projects: StudioProject[];
  reputation: number;
  scandal: number;
  royaltiesWeeks: number;
  /** What the story in the papers is about, while there is one. */
  trouble?: { talentId: string; day: Day; text: string };
}

export type SpyMissionSource = 'war' | 'history' | 'tension';
export interface SpyAsset {
  id: string;
  npcId: string;
  role: string;
  loyalty: number;
  exposure: number;
  active: boolean;
  recruitedDay: Day;
}
export interface SpyMission {
  id: string;
  title: string;
  brief: string;
  source: SpyMissionSource;
  target: string;
  warId?: string;
  difficulty: number;
  rewardIntel: number;
  status: 'open' | 'done' | 'blown';
}
export interface SpyState {
  missions: SpyMission[];
  assets: SpyAsset[];
  intel: number;
  generatedDay?: Day;
}

export type ServiceBranch = 'army' | 'navy' | 'air_force' | 'intel';
export interface UniformState {
  as: 'military' | 'intelligence';
  branch: ServiceBranch;
  unit: string;
  base: string;
  /** Close enough to live at home. */
  near: boolean;
  since: Day;
  commanderId: string;
  mateIds: string[];
  /** Intelligence: people met in the field who still write. */
  contactIds: string[];
  lostIds: string[];
  tours: { place: string; from: Day; to?: Day; war?: boolean }[];
  /** Successes already counted when a field assignment ends. */
  wins?: number;
  /** Set when the career ends. */
  left?: Day;
  /** Optional unit ledger for the command-board layer; absent in old service saves. */
  unitState?: {
    readiness: number;
    morale: number;
    supplies: number;
    discipline: number;
    lastTickMonth?: number;
    lastDecisionDay?: Day;
    decisions: { day: Day; id: string; title: string; note: string }[];
  };
}

export interface ServiceState {
  active: boolean;
  branch: ServiceBranch;
  rank: number;
  loyalty: number;
  morale: number;
  intel: number;
  cover: number;
  ops: number;
  deployments: number;
  station: string;
  lastOpDay?: Day;
  /** Military game state (systems/military.ts): posting, evaluations, command and board date. */
  postingId?: string;
  posting?: string;
  evaluations?: number;
  command?: boolean;
  startDay?: Day;
  lastBoardDay?: Day;
}

export type PartnerWorkStatus = 'full' | 'part' | 'home' | 'retired';

export interface PartnerWish {
  kind: 'child' | 'near_family' | 'work' | 'marry' | 'time' | 'away';
  asked: Day;
  by: Day;
  /** near_family: where their people live. */
  area?: string;
}

export interface PartnerState {
  /** The day you became a couple; absent for couples made by a life event (their first meeting is used). */
  since?: Day;
  living: 'separate' | 'together';
  finances: 'separate' | 'joint';
  prenup: boolean;
  strain: number;
  lastTripDay?: Day;
  lastCounselDay?: Day;
  /** Who this record is about, so a new partner never inherits the last one's strain. */
  npcId?: string;
  /** Their own work. `pay` is in weeks of average earnings. */
  work?: { title: string; pay: number; status: PartnerWorkStatus };
  /** What they have asked for, and by when. */
  wishes?: PartnerWish[];
  /** Days you did something together, newest last. */
  evenings?: Day[];
  /** The last time you let one of their wishes go by. */
  brokenDay?: Day;
  plan?: 'trying' | 'wait' | 'done';
  expecting?: { due: Day; otherId: string };
  /** Stable name ideas and the choice made while a baby is expected; optional for saves made before family planning. */
  babyNaming?: { options: string[]; partnerSuggestion: string; partnerSuggestions?: string[]; selected?: string; due: Day };
  /** Next occasional update while both partners are trying, rather than a monthly interruption. */
  nextTryNoticeDay?: Day;
  affair?: { npcId: string; since: Day };
}

export type MacroCycle = 'boom' | 'inflation' | 'recession' | 'crash' | 'wartime' | 'recovery';
export interface MacroState {
  cycle: MacroCycle;
  sinceDay: Day;
  confidence: number;
  rateBp: number;
  wageBp: number;
  propertyBp: number;
  /** Where this world's booms and crashes have left house prices, against what earnings alone would make them. */
  homeBp?: number;
  marketBp: number;
  businessBp: number;
  heatBp: number;
}

export type PartyIdeology =
  | 'social_democratic'
  | 'liberal'
  | 'conservative'
  | 'nationalist'
  | 'far_right'
  | 'fascist'
  | 'socialist'
  | 'green'
  | 'regionalist';
export interface PartyAxes {
  /** −2 (state-led) … 2 (market-led). */
  economy: number;
  /** −2 (liberty) … 2 (state control). */
  state: number;
  /** −2 (internationalist) … 2 (nation-first). */
  nation: number;
  /** −2 (order-first) … 2 (civil liberties). */
  liberty: number;
}
export interface OwnPartyState {
  id: string;
  name: string;
  ideology: PartyIdeology;
  label: string;
  axes: PartyAxes;
  members: number;
  /** Campaign funds in weeks of average earnings. */
  fundsWeeks: number;
  press: number;
  seats: number;
  foundedDay: Day;
}
export interface AuthoritarianPressures {
  unrest: number;
  eliteSplit: number;
  armyLoyalty: number;
  economy: number;
  foreignPressure: number;
}
export interface AuthoritarianState {
  active: boolean;
  since?: Day;
  controls: { decrees: number; press: number; courts: number; police: number };
  pressures: AuthoritarianPressures;
  /** Visible risk of overthrow, 0–100. */
  risk: number;
  /** The day the ruler last faced the crowd and kept the chair. */
  faced?: Day;
}
export interface PoliticsState {
  campaign?: CampaignState;
  bills: BillRecord[];
  /** The office held through the ladder (distinct from `player.office`, which events grant for anchors). */
  office?: HeldOffice;
  /** Every seat ever held, so the gates can read a real rung. */
  terms?: PoliticalTerm[];
  standing?: PoliticsStanding;
  forces?: PoliticsForces;
  regime?: RegimeState;
  /** Own party founded by the player (systems/politicsParty.ts). */
  party?: OwnPartyState;
  /** Authoritarian controls, visible pressures and overthrow risk. */
  authoritarian?: AuthoritarianState;
}
/** A bankrolled syndicate (paths/syndicate.ts), layered on the crime path. */
export interface SyndicateState {
  name: string;
  founded: Day;
  invested: Money;
  lieutenants: { npcId: string; loyalty: number; role: string }[];
  /** Route id → control 0–100. */
  routes: Record<string, number>;
  turf: number;
  customsHeat: number;
  /** Informants inside the organisation that nobody has found yet. */
  informants: number;
  /** Laundering pipeline capacity through real fronts, 0–3. */
  pipeline: number;
  rivalWar?: { faction: string; intensity: number; since: Day };
  lastGross?: Money;
}

/** One white-collar scheme (paths/fraud.ts). */
export interface FraudScheme {
  id: string;
  kind: string;
  started: Day;
  partners: { npcId: string; cut: number; loyalty: number; role: string }[];
  /** The player's share of the take, 0–1. */
  playerCut: number;
  take: Money;
  /** Regulator and auditor attention, 0–100. */
  heat: number;
  status: 'running' | 'wound_down' | 'exposed';
  caseId?: string;
}

/** Shared bookkeeping for syndicates, schemes and the power cards (paths/ventures.ts). */
export interface VenturesState {
  /** Officials and judges currently on the payroll; a bought judge is spent when they throw out a charge. */
  bribed: { officials: number; judges: number };
  /** Day each cooldown key was last used. */
  last: Record<string, Day>;
  seq: number;
}
export interface JusticeCase { caseId: string; crimeType: string; city: City; year: number; perpetratorIds: string[]; stolenAmount: Money; forensicClues: string[]; witnessIds: string[]; status: 'unsolved' | 'investigating' | 'charged' | 'acquitted' | 'convicted' | 'settled' | 'paroled'; sentenceYears?: number; /** Fine or settlement paid (engine/bridges.ts). */ settlement?: Money; recordIds?: string[]; /** Convicted as a minor: youth court, youth disposal, shorter record-spending period. */ youth?: boolean; }
/** A court fine with a due date (systems/fines.ts). */
export interface FineRecord { id: string; amount: Money; dueDay: Day; reason: string; status: 'due' | 'paid' | 'missed'; resolvedDay?: Day; youth?: boolean; }

// ---------------------------------------------------------------------------------------------------------------------
// Serialisation (bigint-safe)

/** The player's place in the dynasty: 0 for the founder, 1 for their child, and so on. */
export function playerGeneration(state: GameState): number {
  return state.legacy.find((member) => member.id === state.player.id)?.generation ?? 0;
}

export function serialiseState(state: GameState): string {
  return JSON.stringify(state, (_k, v: unknown) => (typeof v === 'bigint' ? { $bigint: v.toString() } : v));
}

/**
 * Older saves carry two career scoreboards (`notable`, `careerDevelopment`) that never touched the real systems. They
 * are gone (docs/POLITICS_REDESIGN.md). The one trace worth undoing is the fame a made-up politician was handed.
 */
function dropInventedCareers(state: GameState): void {
  const old = state as GameState & { notable?: { tracks?: Record<string, { active?: boolean } | undefined> }; careerDevelopment?: unknown };
  const fame = state.player.paths.fame;
  if (old.notable?.tracks?.politician?.active && fame.active && !fame.lane && fame.rank === 0 && !fame.works?.length) fame.active = false;
  delete old.notable;
  delete old.careerDevelopment;
}

export function deserialiseState(json: string): GameState {
  const state = JSON.parse(json, (_k, v: unknown) =>
    v !== null && typeof v === 'object' && '$bigint' in v ? BigInt((v as { $bigint: string }).$bigint) : v,
  ) as GameState;
  if (state.version !== SAVE_VERSION) throw new Error(`unsupported save version ${state.version}`);
  state.inbox ??= [];
  state.business ??= { companies: [], positions: [] };
  state.business.marketAssets ??= [];
  state.business.optionContracts ??= [];
  state.business.deals ??= [];
  state.business.ownershipTransfers ??= [];
  for (const company of state.business.companies) {
    company.businessType ??= company.id.startsWith('venture_') ? 'startup' : company.sector === 'franchise' ? 'franchise' : company.sector === 'property' ? 'property' : 'local';
    company.neighbourhood ??= company.city === state.city
      ? state.player.neighbourhood
      : neighbourhoodsOf(company.city, yearOfDay(state.day)).working[0] ?? state.player.neighbourhood;
    const currency = company.treasury.currency;
    const zero: Money = { currency, units: 0n };
    company.quarterlyRevenue ??= zero;
    company.quarterlyCosts ??= zero;
    company.quarterToDateRevenue ??= zero;
    company.quarterToDateCosts ??= zero;
    company.operatingMonths ??= 0;
    company.sharePrice ??= { currency, units: company.valuation.units / 1000n || 1n };
    company.dividendYield ??= 0.02;
    company.publicFloatPct ??= company.public ? 20 : 0;
    company.outsideOwners ??= [];
    company.scaleTier ??= company.units >= 15 ? 'national' : company.units >= 3 ? 'city' : 'neighbourhood';
    company.reputation ??= 60;
    company.status ??= 'operating';
    company.playerManaged ??= true;
    company.executives ??= [];
    company.supplierStrategy ??= 'local';
    company.staffAgreement ??= 'standard';
    if (company.public && !company.ticker) company.ticker = company.name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'LIFE';
  }
  for (const position of state.business.positions) {
    position.assetId ??= position.companyId;
    position.shares ??= 1;
    position.currentValue ??= position.invested;
    // Older saves counted a new company's shares at a price of a penny, and a small stake became billions a month later.
    const held = state.business.companies.find((c) => c.id === position.companyId);
    if (held && position.shares > 1000 && position.equityPct > 0) {
      position.shares = position.equityPct * 10;
      position.currentValue = { currency: held.valuation.currency, units: (held.valuation.units * BigInt(Math.round(position.equityPct * 100))) / 10_000n };
    }
  }
  state.politics ??= { bills: [] };
  // Saves from the first syndicate/fraud draft used a different shape; that state is dropped rather than misread.
  const legacy = state as GameState & { fraud?: unknown; fraudContacts?: unknown };
  if (state.syndicate && typeof state.syndicate.routes !== 'object') delete state.syndicate;
  delete legacy.fraud;
  delete legacy.fraudContacts;
  state.justiceLedger ??= [];
  state.fines ??= [];
  state.world ??= {};
  state.activeLaws ??= [];
  state.policyModifiers ??= {
    housingCostBp: 0,
    incomeTaxBp: 0,
    wageBp: 0,
    employmentAccessBp: 0,
    housingAccessBp: 0,
    unrestBp: 0,
    policeHeatBp: 0,
    sentencingBp: 0,
    businessCostBp: 0,
    marketBp: 0,
    healthBp: 0,
    welfareBp: 0,
  };
  state.policyModifiers.wageBp ??= 0;
  state.policyModifiers.employmentAccessBp ??= 0;
  state.policyModifiers.housingAccessBp ??= 0;
  state.policyModifiers.unrestBp ??= 0;
  state.policyModifiers.policeHeatBp ??= 0;
  state.policyModifiers.sentencingBp ??= 0;
  state.policyModifiers.businessCostBp ??= 0;
  state.policyModifiers.marketBp ??= 0;
  state.policyModifiers.healthBp ??= 0;
  state.policyModifiers.welfareBp ??= 0;
  state.lawOverrides ??= {};
  state.sessions ??= [];
  // annals, ripples and crossLinks stay absent until first written (straight play and save→load must match).
  state.anchorLog ??= [];
  state.headlines ??= [];
  state.world ??= {};
  state.openPathSession = undefined;
  state.openBridgeSession = undefined;
  state.legacy ??= [{ id: state.player.id, name: `${state.player.firstName} ${state.player.surname}`, relation: 'founder', generation: 0, birthDay: state.player.birthDay }];
  state.player.paths = migratePaths(state.player.paths);
  dropInventedCareers(state);
  const zero: Money = { currency: currencyOfCountry(state.country), units: 0n };
  state.player.assets ??= {
    housing: { tenure: 'renting', homeValue: zero, mortgageBalance: zero, rateType: 'variable', yearsLeft: 0 },
    savings: zero, indexFund: zero, pensionPot: zero, lastValuationDay: state.day,
  };
  // Housing lifecycle fields arrived after the first saves. A save from before them is a renter with no tenancy record
  // and a mortgage with no term: both are filled in on the next tick, never guessed here.
  const housing = state.player.assets.housing;
  housing.history ??= { repossessions: 0, evictions: 0, moves: 0 };
  if (housing.tenure === 'mortgaged' && !housing.loan && housing.mortgageBalance.units > 0n) {
    housing.loan = {
      rateBp: housing.rateType === 'fixed' ? housing.fixedRateBp ?? 600 : 600,
      termMonths: Math.max(1, Math.round(housing.yearsLeft * 12)),
      monthsPaid: 0,
      arrearsMonths: 0,
      arrearsOwed: zero,
      startedDay: state.day,
    };
  }
  return state;
}
