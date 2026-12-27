/**
 * Upper-tier paths (DESIGN.md §17 Milestones 6–8, pulled forward): crime, fame, military service and intelligence.
 *
 * This file is data only — state shapes, rank tables and read helpers — so the save loader and the data-path
 * resolver can import it without pulling in the path systems. Pure: no DOM, no React, no PixiJS.
 */
import { AIR_RANKS, NAVY_RANKS, type UniformBranch } from './serviceRules';
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import { byRegion, type Region } from '../world/countries';

export const PATH_IDS = ['crime', 'fame', 'military', 'intelligence'] as const;
export type PathId = (typeof PATH_IDS)[number];

/** Why a path is temporarily out of the player's hands. */
export type PathBusy = 'prison' | 'deployment' | 'assignment' | 'tour' | 'training';

export interface PathState {
  active: boolean;
  /** Index into the path's rank table. */
  rank: number;
  /** Highest rank ever held (the Chronicle and comeback arcs read it). */
  peakRank: number;
  /** Progress towards the next rank, 0–100. */
  standing: number;
  /** Crime: police heat · Fame: press heat · Military: operational risk · Intelligence: exposure. 0–100. */
  heat: number;
  joinedDay?: Day;
  leftDay?: Day;
  /** Day the rank last changed (promotion boards look at time in rank). */
  rankSince?: Day;
  /** Last player-initiated action (one per path per month). */
  lastActionDay?: Day;
  busy?: PathBusy;
  busyUntil?: Day;
  operations: number;
  successes: number;
  setbacks: number;
  /** Practice from played or auto-resolved minigame sessions on this path, 0–20 (feeds session difficulty). */
  mastery?: number;
  /** Quality (0–1) of the session that opened the current busy spell (tour, deployment, assignment). */
  prepared?: number;

  // Crime
  /** Illicit cash that has not been laundered yet (seized on arrest). */
  stash?: Money;
  convictions?: number;
  arrests?: number;
  /** Severity of a charge awaiting trial. */
  charge?: number;
  /** Deep crime (src/paths/crime.ts, DECISIONS.md #70). */
  crew?: CrewMember[];
  /** Bribed officials and when the arrangement runs out. */
  contacts?: { kind: ContactKind; npcId: string; until: Day }[];
  /** Front businesses for laundering (bought outright). */
  fronts?: { kind: string; bought: Day }[];
  /** Working alone: bigger shares, no crew to help or betray. */
  solo?: boolean;
  /** Operation type → how many times done (expertise). */
  expertise?: Record<string, number>;
  /** Protection racket income per month (into the stash), while it lasts. */
  racket?: { weekly: Money; until: Day };
  /** Lawyer for the case in hand: 0 duty solicitor / public defender, 1 a good brief, 2 the best money can buy. */
  defence?: 0 | 1 | 2;
  /** Prison life and its sentence record. Kept after release for the Chronicle. */
  prison?: PrisonState;
  /** Supervision after release. */
  licence?: { monthsRemaining: number; startDay: Day; violations: number; lastCheckInMonth: number };
  /** Clean businesses the player can pass dirty cash through (derived count saved by the crime tab). */
  cleanBusinesses?: number;
  /** Big-score preparation beats: casing, gear, getaway. Consumed by the score. */
  prep?: { casing: number; gear: number; getaway: number };
  /** A score waiting on the player's mid-score call. */
  pendingScore?: { opId: string; take: Money; heat: number };
  /** Crime at scale: doctrine, hierarchy, turf, supply, OpSec and the endgame. */
  crimeScale?: {
    doctrine: 'tight' | 'balanced' | 'hands_off';
    lieutenants: number;
    squads: number;
    turf: number;
    safehouses: number;
    opsec: { burners: number; encryption: number; sweeps: number };
    supply: { route: 'local' | 'import'; quality: number };
    factions: Record<string, number>;
    /** The real crews behind the three rival slots (paths/street.ts keeps them current). */
    rivals?: Record<string, { crewId: string; name: string; ground: string; people: number }>;
    /** Time-limited deals with named city factions. */
    factionPacts?: Record<string, { kind: 'alliance' | 'truce'; until: Day }>;
    /** Stops an open feud from raising a new incident every month. */
    factionConflictLastDay?: Day;
    taskforce?: boolean;
    endgame?: 'legit' | 'exile' | 'evidence' | 'coup' | 'succession';
    legacy?: string[];
  };
  /** Decorations and commendations (armed forces and intelligence). */
  decorations?: string[];
  /** Mission count beyond deployments, and a cover identity at intelligence scale. */
  missions?: number;
  cover?: 'none' | 'civilian' | 'deep';
  /** Saved field mission record; optional so older lives remain valid. */
  missionLog?: IntelligenceMissionRecord[];
  activeMissionId?: string;

  // Fame
  /** Public standing, 0–100. Separate from rank: a star can be loathed. */
  reputation?: number;
  /** Active audience, 0–100. Drives royalties and sponsor tiers. */
  fanbase?: number;
  /** Public attention, separate from audience and reputation, 0–100. */
  clout?: number;
  scandals?: number;
  /** Fell from a higher rank (a comeback is possible). */
  fallen?: boolean;
  /** Deep fame (src/paths/fame.ts, DECISIONS.md #71). */
  lane?: FameLane;
  /** Careers opened by this life. `lane` remains the first/current headline lane for old saves and summaries. */
  lanes?: FameLane[];
  /** Optional plan for a film, series or book; absent from older saves. */
  careerPlan?: FameCareerPlan;
  /** Ongoing acting and writing work. Projects move on monthly beats and may overlap when time allows. */
  careerProjects?: FameCareerProject[];
  /** Acting or writing has become the main source of work income. */
  mainCareer?: 'acting' | 'author';
  /** Consecutive months that project income has covered the ordinary job threshold. */
  careerIncomeLeadMonths?: number;
  /** Last time the main-career check opened; prevents repeatedly interrupting a player who declines. */
  careerMainOfferDay?: Day;
  /** Which lane met the main-career income check. */
  careerOfferLane?: 'acting' | 'author';
  /** Last month checked for an unsolicited acting or publishing offer. */
  careerOfferCheckedMonth?: number;
  /** Released work: records, films, books, seasons, channels. Royalties decay with age. */
  works?: FameWork[];
  /** Fixed-term income: a TV series, a season contract, a sponsorship, a presenting job. */
  contracts?: { kind: string; label: string; weekly: Money; until: Day }[];
  /** Agent or manager (an NPC) taking a cut of fees and contracts in exchange for better deals. */
  agent?: { npcId: string; cut: number };
  /** A publicist on retainer until this day: scandals are less likely and less damaging. */
  publicistUntil?: Day;
  /** A public rival (an NPC). */
  rivalId?: string;
  awards?: number;
  nominations?: number;
  lastAwardsYear?: number;
  /** How much the public actually likes you, 0–100 (separate from reputation and audience size). */
  love?: number;
  /** How much the work is trusted, 0–100: merch and sell-out deals spend it. */
  credibility?: number;
  /** Career milestones recorded (hits, awards, headline shows). */
  milestones?: number;
  /** Moments that travelled further than you did. */
  viral?: number;
  /** The face sold to the public, sponsors and the press. */
  brandImage?: 'clean' | 'edgy' | 'outlaw';
  /** Exposure from lyrics, messages and money that join fame to organised crime. */
  doubleLifeExposure?: number;
  /** A public power-couple deal, linked to a real partner NPC. */
  powerCoupleId?: string;
  /** People from the inner circle who have a paid role in the public career. */
  fameCircle?: { npcId: string; role: 'day_one' | 'manager'; loyalty: number }[];
  /** Athlete's stake in a club started through public life. */
  sportsClub?: { name: string; stakePct: number; investment: Money };
  /** Chose the villain era after a fall: attention up, affection down. */
  villain?: boolean;
  /** A merch line paying weekly until this day. */
  merchUntil?: Day;

  // Military
  track?: 'enlisted' | 'officer';
  deployments?: number;
  injuries?: number;
  /** Served long enough (or was injured) for a service pension. */
  veteran?: boolean;
  pensioned?: boolean;
  disability?: boolean;
  /** Called up (National Service or the draft) rather than volunteered. */
  /** Which service (armed forces). Absent = the army. */
  branch?: UniformBranch;
  /** Where the current or last deployment was. */
  theatre?: string;
  conscript?: boolean;
  /** Re-engagement points already passed (6, 12 and 22 years). */
  engagements?: number;
  /** End of a fixed term of service (conscripts). */
  serviceUntil?: Day;

  // Intelligence
  /** 0 Confidential · 1 Secret · 2 Top Secret · 3 Top Secret (compartmented). */
  clearance?: number;
  burned?: boolean;
}

export type FameLane = 'music' | 'acting' | 'sports' | 'creator' | 'author';
export type FameCareerKind = 'film' | 'series' | 'book';
export type FameCareerDeal = 'independent' | 'small' | 'major';
export interface FameCareerPlan {
  lane: 'acting' | 'author';
  kind: FameCareerKind;
  subject: string;
  deal: FameCareerDeal;
  collaboratorId?: string;
  plannedDay: Day;
}
export interface FameCareerProject {
  id: string;
  lane: 'acting' | 'author';
  kind: FameCareerKind;
  stage: 'offer' | 'draft' | 'revision' | 'submission' | 'production' | 'premiere' | 'release';
  title: string;
  subject: string;
  source: 'audition' | 'own_pitch' | 'agent_offer' | 'publisher_offer' | 'contact';
  deal: FameCareerDeal;
  startedDay: Day;
  nextMilestoneDay: Day;
  /** Internal project quality. Never include this field in a player-facing view. */
  quality: number;
  royaltyShareBp: number;
  mastersOwner: 'artist' | 'label';
  contractUntil?: Day;
  collaboratorId?: string;
}
export interface FameWork {
  kind: string;
  title: string;
  day: Day;
  /** 0–100. 75+ is a hit. */
  quality: number;
  /** Royalties per week when new (halving every two years). */
  royalty: Money;
  /** Optional release plan details; absent from older saves. */
  platform?: string;
  collaboratorId?: string;
  mastersOwner?: 'artist' | 'label';
  contractUntil?: Day;
}

export type CrewRole = 'driver' | 'muscle' | 'fixer' | 'lookout' | 'hacker';
export type ContactKind = 'police' | 'court' | 'customs' | 'port' | 'detective' | 'politician';
export interface CrewMember {
  npcId: string;
  role: CrewRole;
  /** 0–100; low loyalty talks to the police. */
  loyalty: number;
  /** 0–100: how steady under pressure. Optional for saves written before scale play. */
  nerve?: number;
  /** Runs a squad or a cell at syndicate scale. */
  lieutenant?: boolean;
  /** People under this lieutenant. */
  squadSize?: number;
}

export interface IntelligenceMissionRecord {
  id: string;
  title: string;
  method: string;
  riskBp?: number;
  startedDay: Day;
  completedDay?: Day;
  result: 'open' | 'success' | 'failed' | 'exposed';
}

export type PathsState = Record<PathId, PathState>;

export interface PrisonState {
  facilityCategory: 'local' | 'regional' | 'high_security';
  securityTier: 1 | 2 | 3 | 4;
  sentenceMonths: number;
  monthsServed: number;
  paroleEligibleMonth: number;
  wingRep: number;
  prisonHeat: number;
  safety: number;
  behaviour: number;
  behaviourRecord: { goodMonths: number; infractions: number; solitaryDays: number };
  contraband: number;
  licenceMonths: number;
  startDay: Day;
  sentenceDays: number;
  alliance?: 'none' | 'faction';
  appealed?: boolean;
  paroleHeard?: boolean;
  /** The board approved release (kept after the transition for the record and the Chronicle). */
  paroleApproved?: boolean;
  paroleHearings?: number;
  lastParoleMonth?: number;
  lastTickMonth?: number;
  commissary?: Money;
  prisonJob?: 'workshop' | 'kitchen' | 'library';
  educationCredits?: number;
  certificates?: string[];
  rehabPrograms?: string[];
  visitors?: string[];
  visitorCount?: number;
  lettersSent?: number;
  lettersReceived?: number;
  lastContactByNpc?: Record<string, Day>;
  escapeAttempts?: number;
  parolePreparation?: number;
  /** The invented prison, whoever has the other bunk, and the landing officer (systems/prisonLife.ts). */
  name?: string;
  cellmateId?: string;
  officerId?: string;
}

export function emptyPath(): PathState {
  return { active: false, rank: 0, peakRank: 0, standing: 0, heat: 0, operations: 0, successes: 0, setbacks: 0 };
}

export function emptyPaths(): PathsState {
  return { crime: emptyPath(), fame: { ...emptyPath(), fanbase: 0, clout: 0 }, military: emptyPath(), intelligence: emptyPath() };
}

/**
 * Saves written before the path systems stored a 0–100 counter per path. Keep what it meant: a non-zero counter
 * becomes an inactive record at rank 0 with that much standing.
 */
export function migratePaths(raw: unknown): PathsState {
  const paths = emptyPaths();
  if (!raw || typeof raw !== 'object') return paths;
  for (const id of PATH_IDS) {
    const value = (raw as Record<string, unknown>)[id];
    if (typeof value === 'number') {
      if (value > 0) paths[id] = { ...emptyPath(), ...(id === 'fame' ? { fanbase: 0, clout: 0 } : {}), standing: Math.min(100, value), operations: 1 };
    } else if (value && typeof value === 'object') {
      paths[id] = { ...emptyPath(), ...(value as Partial<PathState>) };
      if (id === 'crime' && paths.crime.prison) {
        const prison = paths.crime.prison as Partial<PrisonState>;
        const startDay = prison.startDay ?? 0;
        const sentenceDays = prison.sentenceDays ?? Math.max(30, (paths.crime.busyUntil ?? startDay) - startDay);
        const sentenceMonths = prison.sentenceMonths ?? Math.max(1, Math.round(sentenceDays / 30.4));
        paths.crime.prison = {
          // Everything saved is kept; the lines below only fill in what an older save lacked.
          ...prison,
          facilityCategory: prison.facilityCategory ?? (sentenceMonths >= 60 ? 'high_security' : sentenceMonths >= 18 ? 'regional' : 'local'),
          securityTier: prison.securityTier ?? (sentenceMonths >= 60 ? 4 : sentenceMonths >= 36 ? 3 : sentenceMonths >= 18 ? 2 : 1),
          sentenceMonths,
          monthsServed: prison.monthsServed ?? 0,
          paroleEligibleMonth: prison.paroleEligibleMonth ?? Math.max(6, Math.floor(sentenceMonths / 2)),
          wingRep: prison.wingRep ?? prison.behaviour ?? 50,
          prisonHeat: prison.prisonHeat ?? 0,
          safety: prison.safety ?? 70,
          behaviour: prison.behaviour ?? 50,
          behaviourRecord: prison.behaviourRecord ?? { goodMonths: 0, infractions: 0, solitaryDays: 0 },
          contraband: prison.contraband ?? 0,
          licenceMonths: prison.licenceMonths ?? Math.max(6, Math.min(24, Math.ceil(sentenceMonths / 3))),
          startDay,
          sentenceDays,
          educationCredits: prison.educationCredits ?? 0,
          certificates: prison.certificates ?? [],
          rehabPrograms: prison.rehabPrograms ?? [],
          visitors: prison.visitors ?? [],
          visitorCount: prison.visitorCount ?? 0,
          lettersSent: prison.lettersSent ?? 0,
          lettersReceived: prison.lettersReceived ?? 0,
          lastContactByNpc: prison.lastContactByNpc ?? {},
          escapeAttempts: prison.escapeAttempts ?? 0,
          parolePreparation: prison.parolePreparation ?? 0,
        };
      }
      if (id === 'fame') {
        paths.fame.fanbase ??= 0;
        paths.fame.clout ??= 0;
      }
    }
  }
  return paths;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rank tables


const CRIME_RANKS: Record<Region, readonly string[]> = {
  uk: ['Small-time', 'Runner', 'In the firm', "The firm's fixer", 'Lieutenant', 'Head of the firm'],
  us: ['Small-time', 'Runner', 'Crew member', 'Crew chief', 'Lieutenant', 'Boss'],
  de: ['Small-time', 'Runner', 'In the ring', "The ring's fixer", 'Lieutenant', 'Head of the ring'],
};
const FAME_RANKS: readonly string[] = ['Unknown', 'Local name', 'Rising', 'Star', 'Household name', 'Icon'];
const MILITARY_RANKS: Record<Region, Record<'enlisted' | 'officer', readonly string[]>> = {
  uk: {
    enlisted: ['Private', 'Lance Corporal', 'Corporal', 'Sergeant', 'Staff Sergeant', 'Warrant Officer'],
    officer: ['Second Lieutenant', 'Lieutenant', 'Captain', 'Major', 'Lieutenant Colonel', 'Colonel'],
  },
  us: {
    enlisted: ['Private', 'Private First Class', 'Corporal', 'Sergeant', 'Staff Sergeant', 'Sergeant Major'],
    officer: ['Second Lieutenant', 'First Lieutenant', 'Captain', 'Major', 'Lieutenant Colonel', 'Colonel'],
  },
  de: {
    enlisted: ['Soldat', 'Gefreiter', 'Obergefreiter', 'Unteroffizier', 'Feldwebel', 'Hauptfeldwebel'],
    officer: ['Leutnant', 'Oberleutnant', 'Hauptmann', 'Major', 'Oberstleutnant', 'Oberst'],
  },
};
const INTELLIGENCE_RANKS: Record<Region, readonly string[]> = {
  uk: ['Probationer', 'Officer', 'Senior officer', 'Head of section', 'Director', 'Chief'],
  us: ['Trainee', 'Case officer', 'Senior case officer', 'Station chief', 'Division chief', 'Deputy Director'],
  de: ['Trainee', 'Officer', 'Senior officer', 'Head of section', 'Head of department', 'Vice President'],
};

export const MAX_RANK = 5;

export const CLEARANCE_LABELS = ['Confidential', 'Secret', 'Top Secret', 'Top Secret (compartmented)'] as const;

export function rankTitle(id: PathId, path: PathState, region: Region): string {
  const r = Math.max(0, Math.min(MAX_RANK, path.rank));
  switch (id) {
    case 'crime':
      return CRIME_RANKS[region][r]!;
    case 'fame':
      return FAME_RANKS[r]!;
    case 'military':
      // Nobody holds a commission until officer school is behind them.
      if (path.busy === 'training' && path.track === 'officer') return byRegion(region, { uk: 'Officer Cadet', us: 'Officer Candidate', de: 'Officer Cadet' });
      return (path.branch === 'navy' ? NAVY_RANKS : path.branch === 'air_force' ? AIR_RANKS : MILITARY_RANKS)[region][path.track ?? 'enlisted'][r]!;
    case 'intelligence':
      return INTELLIGENCE_RANKS[region][r]!;
  }
}

export const PATH_LABELS: Record<PathId, { name: string; heat: string; standing: string }> = {
  crime: { name: 'The underworld', heat: 'Police heat', standing: 'Standing in the trade' },
  fame: { name: 'Public life', heat: 'Press heat', standing: 'Momentum' },
  military: { name: 'Armed forces', heat: 'Operational risk', standing: 'Towards promotion' },
  intelligence: { name: 'Intelligence', heat: 'Exposure', standing: 'Towards promotion' },
};

/** Read one path field for conditions and templates: `player.paths.<path>.<field>`. */
export function pathField(paths: PathsState, id: string | undefined, field: string | undefined): unknown {
  if (!id || !(PATH_IDS as readonly string[]).includes(id)) return undefined;
  const p = paths[id as PathId];
  switch (field) {
    case undefined:
    case 'active':
      return p.active;
    case 'rank':
    case 'peakRank':
    case 'standing':
    case 'heat':
    case 'operations':
    case 'successes':
    case 'setbacks':
      return p[field];
    case 'ever':
      return p.active || p.joinedDay !== undefined;
    case 'busy':
      return p.busy ?? 'none';
    case 'convictions':
    case 'arrests':
    case 'scandals':
    case 'deployments':
    case 'injuries':
    case 'clearance':
      return p[field] ?? 0;
    case 'reputation':
      return p.reputation ?? 50;
    case 'fallen':
    case 'veteran':
    case 'burned':
      return p[field] ?? false;
    case 'track':
      return p.track ?? 'none';
    default:
      return undefined;
  }
}
