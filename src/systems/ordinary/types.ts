/** Everything an ordinary life can hold that is not a career: claims, jury service, side jobs, debts, family trouble. */
import type { GossipState } from '../../npc/gossip';
import type { Day } from '../../engine/calendar';
import type { Money } from '../../engine/money';
import type { Sex } from '../../engine/state';

export type ClaimKind = 'work_injury' | 'sacking' | 'retaliation' | 'accident' | 'landlord' | 'medical' | 'libel' | 'idea' | 'will' | 'faked';
export type LawyerKind = 'self' | 'local' | 'specialist' | 'shark' | 'union';
export interface Claim {
  id: string;
  kind: ClaimKind;
  day: Day;
  /** Who it is against, by name; the person too, when there is one. */
  against: string;
  npcId?: string;
  story: string;
  /** What it is worth if every word is believed, in weeks of average pay. */
  worth: number;
  /** 0–100: how right you are. Never shown. */
  merit: number;
  /** 0–100: how much of it you can show. */
  proof: number;
  witnessId?: string;
  asked?: boolean;
  expires: Day;
  stage: 'open' | 'letter' | 'offer' | 'court' | 'hearing';
  lawyer?: LawyerKind;
  nextDay?: Day;
  offer?: number;
  pushes?: number;
  /** They knew, and did it anyway. An American jury may punish that. */
  gross?: boolean;
}
export interface Suit { by: string; npcId?: string; about: string; worth: number; merit: number }

export type JurorTrait = 'follower' | 'stubborn' | 'hurry' | 'hard' | 'soft' | 'careful' | 'judge';
export interface Juror { name: string; sex: Sex; age: number; job: string; trait: JurorTrait; lean: number; talked: number }
export interface JuryState {
  caseId: string;
  defendantId: string;
  since: Day;
  stage: 'prosecution' | 'defence' | 'room';
  /** Exhibits heard so far. */
  heard: number;
  questions: number;
  /** What you noticed, in your own words. */
  notes: string[];
  jurors: Juror[];
  /** Whether they did it. Nobody is told until years later, if then. */
  truth: boolean;
  /** Whether each exhibit is as good as it sounds. */
  sound: boolean[];
  rounds: number;
  lastVote?: { guilty: number; not: number };
}
export interface PastVerdict { caseId: string; defendantId: string; guilty: boolean; truth: boolean; yourVote: boolean; due: Day; told?: boolean }

export interface CrimeAgainstYou { incidentId: string; offenderId: string; what: 'burglary' | 'mugging' | 'con' | 'car'; loss: Money; day: Day; known?: boolean; settled?: boolean; asked?: boolean }

export type HustleKind = 'stall' | 'boot' | 'minicab' | 'baking' | 'repairs' | 'garden' | 'invention';
export interface Hustle { kind: HustleKind; since: Day; skill: number; name: number; earned: Money; declared: boolean; hidden: Money; invention?: { idea: string; stage: number; patent?: boolean } }

export interface WorkFight {
  union?: boolean;
  strike?: { since: Day; months: number; support: number; crossing?: boolean };
  /** Something wrong at work that you have seen. */
  found?: { what: string; day: Day; bossId?: string };
}

export interface Neighbourly {
  feud?: { npcId: string; about: string; heat: number; since: Day };
  campaign?: { about: string; kind: 'road' | 'library' | 'factory' | 'safety'; support: number; since: Day; area: string };
  quiz?: { name: string; since: Day; wins: number; form: number };
}

export interface Loan { npcId: string; amount: Money; left: Money; since: Day; chased?: Day }
export interface SharkDebt { npcId: string; owed: Money; missed: number; since: Day }
export interface Bankruptcy { day: Day; until: Day; /** Lenders stop asking about it. */ clear: Day }

export type SecretKind = 'half_sibling' | 'not_your_father' | 'prison' | 'bigamy' | 'new_name' | 'adopted' | 'cult' | 'bankrupt' | 'faked_claim' | 'illness';
export interface FamilySecret {
  id: string;
  kind: SecretKind;
  /** Whose it is. */
  holderId?: string;
  holder: string;
  year: number;
  /** Clues turned up so far; three is enough to know. */
  clues: number;
  known?: boolean;
  /** Who else it is about. */
  otherId?: string;
  /** Yours: something the next generation may find. */
  mine?: boolean;
  told?: boolean;
  /** An illness nobody named: whose it was, which (npc/heredity.ts), and both in the family's words. */
  aboutId?: string;
  cond?: string;
  who?: string;
  what?: string;
}

export type CarePlan = 'none' | 'visits' | 'sibling' | 'moved_in' | 'carer' | 'home';
export interface ParentCare { npcId: string; need: number; plan: CarePlan; since: Day; asked?: boolean; siblingId?: string }

export interface Driving { permit?: Day; lessons: number; theory?: boolean; fails: number; passed?: Day; points: { day: Day; n: number }[]; bannedUntil?: Day }

export interface Adoption { stage: 'checks' | 'approved'; since: Day; nextDay: Day; turned: number; fostering?: boolean }
export interface AdoptedChild {
  npcId: string;
  day: Day;
  told?: boolean;
  asked?: boolean;
  found?: boolean;
  /** Saved options let a family page reopen the naming choice; absent on older saves. */
  naming?: { options: string[]; partnerSuggestions: string[]; selected?: string };
}
export interface Fostered { npcId: string; until: Day }

export type TattooPlace = 'arm' | 'back' | 'hand' | 'neck' | 'face';
export interface Tattoo { id: string; what: string; place: TattooPlace; day: Day; regret?: boolean; fading?: number; forId?: string }

export interface Cult { name: string; leaderId: string; since: Day; stage: 'guest' | 'member' | 'inner'; hold: number; given: Money; left?: Day; housed?: boolean; exposed?: boolean; cutOff: string[] }

export interface Protection {
  since: Day;
  fromId: string;
  /** The person you used to be. */
  before: { firstName: string; surname: string; neighbourhood: string; bonds: Record<string, number> };
  risk: number;
  over?: boolean;
}

/** Two people you know, and how they are with each other. */
export interface Tie { a: string; b: string; kind: 'close' | 'feud' | 'couple'; why: string; since: Day }
/** Somebody else's story, part way through (data/lives.ts). */
export interface LifeRun { id: string; story: string; npcId: string; otherId?: string; part: number; next: Day; /** What you have done for it, in hundredths. */ push: number; /** Weeks of pay put in. */ spent: number; asked?: boolean }
export interface LivesState {
  running: LifeRun[];
  told: Record<string, Day>;
  had: Record<string, Day>;
  ties: Tie[];
  away: Record<string, { why: 'far' | 'prison'; until?: Day }>;
  mourn?: string[];
  last?: Day;
  spoke?: Day;
}

export interface InLaws { childId: string; mateId: string; bossId?: string; crewId: string; stage: 'met' | 'married' | 'over'; next: Day; owed: number }

export interface OrdinaryState {
  inlaws?: InLaws;
  /** Money and a book under the floorboards, and what somebody before you left there. */
  tin?: Money;
  diary?: boolean;
  tinSet?: boolean;
  found?: { from: string; money?: Money; diary?: boolean };
  emergency?: { id: string; npcId: string; good: number };
  emergencies?: string[];
  lastEmergency?: Day;
  lives?: LivesState;
  claims: Claim[];
  past: { day: Day; text: string; won: boolean }[];
  suit?: Suit;
  /** Buildings, contents and somebody suing you. */
  insured?: boolean;
  jury?: JuryState;
  served?: Day;
  verdicts: PastVerdict[];
  crimes: CrimeAgainstYou[];
  hustle?: Hustle;
  work: WorkFight;
  /** The job as it stood last month, so a sacking can be argued about after the desk is empty. */
  lastJob?: { careerId: string; startDay: Day; bossId?: string };
  tickets?: boolean;
  /** Premium bonds. */
  bonds?: Money;
  show?: { nextDay?: Day; rung: number; asked: number[] };
  loft?: { what: string; worth: number };
  street: Neighbourly;
  lent: Loan[];
  shark?: SharkDebt;
  bankruptcy?: Bankruptcy;
  secrets: FamilySecret[];
  secretsSet?: boolean;
  buried: string[];
  care: ParentCare[];
  driving?: Driving;
  adoption?: Adoption;
  adopted: AdoptedChild[];
  fostered?: Fostered;
  fertility?: { tries: number };
  tattoos: Tattoo[];
  cult?: Cult;
  protection?: Protection;
  /** When a large sum last arrived, so the family can hear about it. */
  windfall?: Day;
  lastChance?: Day;
  gossip?: GossipState;
  look?: { hair?: string; piercing?: boolean };
  /** Months lived, so two months inside one step never share a roll. */
  months: number;
  seen: Day;
}

export const freshOrdinary = (day: Day): OrdinaryState => ({ claims: [], past: [], verdicts: [], crimes: [], work: {}, street: {}, lent: [], secrets: [], buried: [], care: [], adopted: [], tattoos: [], months: 0, seen: day });
