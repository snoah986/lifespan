/** Saved state of the public life around contracts/fame.ts: what was said about you, where, and what is still pending. */
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import type { FameArea } from '../contracts/fame';

/** One thing the world heard about this life. Always made from something that happened (`about`), never invented. */
export interface PublicStory {
  id: string;
  day: Day;
  tag: string;
  /** The plain fact, as the life's own log has it. */
  what: string;
  detail: string;
  /** The log entry, post, case or scandal it came from. */
  about: string;
  tone: 'good' | 'bad' | 'neutral';
  /** The furthest area it travelled. */
  area: FameArea;
  npcIds?: string[];
  /** Who ran it, and under what line. Empty when nobody outside the street cared. */
  coverage: { outletId: string; headline: string }[];
  scandalId?: string;
}

export type VerificationMode = 'invitation' | 'apply' | 'paid';

export interface VerificationApplication {
  id: string;
  platformId: string;
  day: Day;
  dueDay: Day;
  status: 'waiting' | 'accepted' | 'refused';
  reason?: string;
  /** No new application before this day. */
  retryDay?: Day;
}

export type DealKind = 'shop_opening' | 'print_advert' | 'radio_spot' | 'tv_advert' | 'sponsored_posts' | 'ambassador';

/** Paid work that comes from being known (not from the lanes, which keep their own contracts). */
export interface PublicDeal {
  id: string;
  kind: DealKind;
  brand: string;
  /** Total pay, spread over the months it runs. */
  pay: Money;
  months: number;
  paidMonths: number;
  platformId?: string;
  offeredDay: Day;
  /** The offer lapses after this day. */
  answerBy: Day;
  status: 'offered' | 'running' | 'done' | 'declined' | 'dropped' | 'lapsed';
  /** A brand that will not stand next to a scandal. */
  clean: boolean;
  /** Sponsored posts still owed. */
  postsOwed?: number;
  dropReason?: string;
}

export type DmKind = 'chat' | 'old_friend' | 'loan' | 'collab' | 'journalist' | 'brand' | 'scam';

/** What a direct message is really about, by message id (contracts/fame.ts SocialDm carries only the words). */
export interface DmThread {
  kind: DmKind;
  status: 'open' | 'answered' | 'blocked';
  amount?: Money;
  dealId?: string;
  outletId?: string;
  result?: string;
}

/** A phone contract: a real monthly bill. */
export interface PhoneContract {
  deviceId: string;
  monthly: Money;
  until: Day;
  missed: number;
}

export type RumourAngle = 'money' | 'work' | 'private_life';
export interface RumourPlot {
  id: string;
  targetNpcId: string;
  startedDay: Day;
  resolvesDay: Day;
  angle: RumourAngle;
  status: 'pending' | 'published' | 'traced' | 'fizzled';
}

export interface PublicLifeState {
  peak: Record<FameArea, number>;
  stories: PublicStory[];
  /** How far into the log the layer has read. */
  logSeen: number;
  /** Last values seen, so only changes are fed. */
  seen: {
    fameRank: number;
    successes: number;
    workDay: Day;
    reputation?: number;
    pathHeat?: number;
    scandals: number;
    goals: number;
    apps: number;
    cases: Record<string, string>;
    office?: string;
  };
  /** First day more than one neighbourhood knew the name. */
  knownDay?: Day;
  /** When the last phone was stolen, cut off or died: nobody replaces one the same afternoon. */
  phoneGone?: Day;
  applications: VerificationApplication[];
  deals: PublicDeal[];
  dms: Record<string, DmThread>;
  contract?: PhoneContract;
  /** How each live scandal was answered. */
  answers: Record<string, 'apologise' | 'deny' | 'lawyer' | 'ride'>;
  /** Card and offer cooldowns: key → last day. */
  last: Record<string, Day>;
  /** Everything ever earned from deals and creator funds. */
  earned?: Money;
  /** Unsupported stories paid for by the character. These are explicitly rumours, never stored as facts. */
  rumourPlots?: RumourPlot[];
}
