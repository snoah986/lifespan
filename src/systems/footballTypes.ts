/**
 * Football state shapes (docs/SPORTS_REDESIGN.md §2), built on the shared sport contract (src/contracts/sport.ts).
 * Everything here is optional on an older save: `ensureFootball` in football.ts fills it in on load.
 *
 * Types only.
 */
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import type { SportCareerState, SportClub, SportContract } from '../contracts/sport';
import type { Country } from '../world/historyTypes';

export type Ladder = 'men' | 'women';
export type Attitude = 'graft' | 'normal' | 'coast';
export type MatchComp = 'league' | 'cup' | 'school';

/** A named club that keeps its name, ground, colours and record for the whole game. */
export interface FootballClub extends SportClub {
  ladder: Ladder;
  /** `league` clubs live in the national pyramid; `local` clubs run the park and county sides. */
  kind: 'league' | 'local';
  ground: string;
  /** How good the side is, on the same 1–20 scale as player skills. Engine-only. */
  strength: number;
  /** Last finishes, newest last: [season start year, level, position]. */
  past: [number, number, number][];
}

/** The clubs of one country, and which division each plays in. */
export interface LeagueWorld {
  /** Season start year the ladder below is for. */
  year: Record<Ladder, number>;
  /** Club ids by level (index 0 = top division); the last list is everyone outside the simulated divisions. */
  ladder: Record<Ladder, string[][]>;
  /** Local sides: the first ten play in the stronger league. */
  local: Record<Ladder, string[]>;
  clubs: Record<string, FootballClub>;
}

export type FootballWorld = Partial<Record<Country, LeagueWorld>>;

/** A match the player's club played, with the player's part in it. */
export interface OwnMatch {
  day: Day;
  comp: MatchComp;
  opponent: string;
  opponentId?: string;
  home: boolean;
  gf: number;
  ga: number;
  /** Absent when the player did not get on. */
  rating?: number;
  goals?: number;
  assists?: number;
  /** Cup round name, or a win on penalties. */
  note?: string;
  won: boolean;
}

/** One division (or age-group league) for one season. */
export interface Season {
  id: string;
  /** `league` = the real division in the ladder; `youth` = an age-group or Sunday league. */
  kind: 'league' | 'youth' | 'academy';
  ladder: Ladder;
  level: number;
  name: string;
  startYear: number;
  pointsRule: PointsRule;
  clubs: string[];
  /** The club whose matches are "ours". */
  own: string;
  /** Match day of each round. */
  days: Day[];
  /** Scores by round, in fixture order: [home, away, home, away, …]. Length = rounds played so far. */
  scores: number[][];
  matches: OwnMatch[];
  up: number;
  down: number;
  cup?: { name: string; round: number; last: number; day: Day; opponentId: string; home: boolean };
}

export type PointsRule = 'two' | 'three' | 'six_bonus';

export interface SeasonRecord {
  year: number;
  club: string;
  clubId: string;
  league: string;
  position: number;
  of: number;
  apps: number;
  goals: number;
  outcome?: 'champions' | 'promoted' | 'relegated';
}

export type AgentKind = 'shark' | 'uncle' | 'solicitor' | 'dreamer';

export interface FootballAgent {
  npcId: string;
  kind: AgentKind;
  cutBp: number;
  since: Day;
}

export interface TransferStory {
  stage: 'rumour' | 'bid' | 'terms' | 'medical';
  toClubId: string;
  loan: boolean;
  /** Absent for a free transfer. */
  fee?: Money;
  day: Day;
  /** The player has asked for it to happen. */
  pushing: boolean;
  wage?: Money;
  years?: number;
  releaseClause?: Money;
  minutes?: boolean;
  /** Agreed on top of the fee: paid if the move works out, and the old club's share of the next sale. */
  addOns?: Money;
  sellOnBp?: number;
  /** When their scout came to watch, and how much the player's answer to it moved them (0 is not at all). */
  scoutDay?: Day;
  impressed?: number;
}

/** One line of the player's own transfer history. */
export interface TransferRecord {
  day: Day;
  from: string;
  to: string;
  kind: 'transfer' | 'loan' | 'free' | 'youth';
  fee?: Money;
  addOns?: Money;
  /** The selling club's share of whatever the player is sold for next. */
  sellOnBp?: number;
}

export interface FootballCareer extends Omit<SportCareerState, 'clubs'> {
  positionId: string;
  attitude: Attitude;
  /** The contract is a full-time living (a professional division), so football is the day job. */
  fullTime?: boolean;
  /** What each skill is naturally better or worse than the rest by. */
  bent: Record<string, number>;
  /** What training has added, by skill. */
  drilled: Record<string, number>;
  seasons: SeasonRecord[];
  /** The end of last season, until this one has results of its own. */
  lastResults?: OwnMatch[];
  transfers: TransferRecord[];
  agent?: FootballAgent;
  formerAgents?: string[];
  story?: TransferStory;
  /** Said publicly that you want out, or that you are staying. */
  stance?: 'wants_out' | 'wants_loan' | 'staying';
  stanceDay?: Day;
  /** Refused to train to force a move. */
  struckDay?: Day;
  lastMoveDay?: Day;
  lastInterviewDay?: Day;
  managerNpcId?: string;
  parentClubId?: string;
}

/** Life in football after playing. */
export interface FootballAfter {
  route: 'coaching' | 'punditry' | 'business' | 'none';
  since: Day;
  manager?: ManagerLife;
}

export type Formation = 'four_four_two' | 'four_three_three' | 'three_five_two' | 'five_four_one';
export type PlayStyle = 'direct' | 'possession' | 'press' | 'deep';

export interface SquadPlayer {
  name: string;
  age: number;
  pos: 'keeper' | 'defender' | 'midfielder' | 'forward';
  quality: number;
}

export interface ManagerLife {
  role: 'coach' | 'manager';
  clubId?: string;
  contract?: SportContract;
  /** Days spent learning the trade. */
  experience: number;
  formation: Formation;
  style: PlayStyle;
  /** 0–100. Shown as words. */
  board: number;
  squad: SquadPlayer[];
  lastCardDay?: Day;
  record: { played: number; won: number; drawn: number; lost: number };
  sackings: number;
  trophies: string[];
}

/** A chain of key moments being played on the pitch (the swipe_moment minigame). */
export interface FootballMoments {
  /** Key-moment ids from the sport pack, in order. */
  plan: string[];
  results: { id: string; success: boolean; goal: boolean; played: boolean }[];
  open?: string;
}
