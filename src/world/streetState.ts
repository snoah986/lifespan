/**
 * Everything the street layer keeps in a save beside the contract state (`GameState.crimeWorld`): the people crews are
 * made of, where the player has lived, and the player's own ties, choices and aftermath. One optional field on
 * GameState (`streets`), so saves from before it load unchanged.
 *
 * Crew members the player has never met live here as light records rather than as full NPCs: a city has a few dozen of
 * them and they must not crowd the life's own people. Meeting one turns the record into an ordinary NPC (world/crews.ts
 * `meetPerson`). Records are never deleted (AGENTS.md invariant 5).
 *
 * Pure: types and small readers only.
 */
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import type { City, CityCode } from './historyTypes';

export interface StreetPerson {
  id: string;
  firstName: string;
  surname: string;
  sex: 'female' | 'male';
  birthDay: Day;
  deathDay?: Day;
  /** A relative of the player's, through an aunt or uncle. */
  cousin?: boolean;
  /** Set once the player has met them: the full person in `GameState.npcs`. */
  npcId?: string;
}

/** Something that happened on the streets, for the screen and the map. */
export interface StreetNews {
  day: Day;
  text: string;
  district: string;
  crewId?: string;
  /** 1 (talk) … 3 (a funeral). */
  weight: 1 | 2 | 3;
}

/** The player's place in a crew. */
export interface CrewTie {
  crewId: string;
  /** Index into the crew's rank ladder. */
  rank: number;
  joinedDay: Day;
  /** How it began, for the Chronicle and the wording. */
  how: 'groomed' | 'asked' | 'built_ties' | 'legacy' | 'founded';
  /** Jobs done for them: what "tests passed" counts. */
  tests: number;
  leftDay?: Day;
  /** Why it ended. */
  leftHow?: string;
}

/** A child being drawn in. Written as what it is; there is a way out at every stage. */
export interface Grooming {
  crewId: string;
  /** The older one doing it (NPC id). */
  byId: string;
  startedDay: Day;
  /** 1 kindness, 2 a favour, 3 a debt that was arranged. */
  stage: 1 | 2 | 3;
  nextDay: Day;
}

export interface KnifeState {
  carrying: boolean;
  sinceDay?: Day;
  /** Convictions for possession, with the day of the offence: the repeat minimum counts them. */
  convictions: Day[];
  /** People the player has hurt or lost: they stay in the world. */
  victims: { npcId: string; day: Day; died: boolean; by: 'player' | 'other'; district: string }[];
}

/** The drill / rap way out (paths/musicExit.ts). */
export interface MusicExitState {
  sceneId: string;
  /** Rung on the scene's ladder. */
  rung: number;
  /** 0–100. */
  craft: number;
  following: number;
  releases: { day: Day; title: string; theme: string; result: 'nothing' | 'local' | 'moved' | 'broke_out' }[];
  startedDay: Day;
  lastReleaseDay?: Day;
  /** The street stopped calling: the way out held. */
  outDay?: Day;
}

export interface Score { us: number; them: number; said: { day: Day; text: string; by: 'ours' | 'theirs' }[] }

export interface Line {
  id: string;
  town: string;
  /** What the phone is called. */
  name: string;
  since: Day;
  /** Who carries for it, and where it sits. Both are choices the player made. */
  hands: 'grown' | 'kids';
  base: 'rented' | 'taken';
  /** Whose flat it was. */
  holderId?: string;
  /** 0–100. */
  watched: number;
}
export interface LineState { trips: number; flatId?: string; mine: Line[]; opened: number; offered?: boolean; foundAt?: Day }

/** A local dispute that can outlast school and grow into a crew rivalry. */
export interface PostcodeFeud {
  id: string;
  startedDay: Day;
  lastIncidentDay?: Day;
  homeArea: string;
  rivalArea: string;
  peerIds: string[];
  status: 'tension' | 'feud' | 'cooling' | 'ended';
  intensity: number;
  playerStance: 'none' | 'staying_out' | 'mediating' | 'involved';
  rideoutCount: number;
  incidentIds: string[];
}

/** A joined group outing. This records the result and any evidence even on a save before a court case is filed. */
export interface RideoutRecord {
  id: string;
  feudId: string;
  day: Day;
  joined: boolean;
  sloppy: boolean;
  incidentId?: string;
  chatId?: string;
  outcome: 'stood_back' | 'cooled_down' | 'no_incident' | 'incident_reported';
}

export type StreetChatAction = 'invite' | 'accept' | 'leave' | 'call_for_help' | 'keep_distance' | 'decline' | 'cool_down';

/** Short, saved group-chat beats. The text never contains routes, weapons or instructions. */
export interface StreetChatMessage {
  id: string;
  day: Day;
  speakerId: string;
  action: StreetChatAction;
  text: string;
}

export interface StreetGroupChat {
  id: string;
  feudId: string;
  createdDay: Day;
  memberIds: string[];
  messages: StreetChatMessage[];
  closedDay?: Day;
}

/** One saved check per phone search; a chat alone is never proof of an offence. */
export interface StreetPhoneSearch {
  id: string;
  day: Day;
  holderId: string;
  deviceId: string;
  result: 'not_read' | 'read_no_relevant_chat' | 'messages_read';
  chatIds: string[];
}

/** Lasting harm and the early recovery window after a serious street injury. */
export interface LastingStreetInjury {
  id: string;
  kind: 'limited_breathing' | 'ongoing_pain' | 'stoma';
  day: Day;
  /** Days when work and sport are medically off limits, even if the wound looks closed. */
  recoveryUntilDay: Day;
  /** Kept as a plain reminder, never shown as a diagnosis score. */
  followUp: 'due' | 'kept' | 'missed';
  lastCheckDay?: Day;
}

export interface StreetState {
  city: City;
  /** Calendar year the areas and crews were last brought up to. */
  year: number;
  /** Per city: the last year its crews were run, so a city left behind can catch up. */
  cityYear: Partial<Record<City, number>>;
  /** Month index of the last monthly pass. */
  month: number;
  nextId: number;
  people: Record<string, StreetPerson>;
  news: StreetNews[];
  /** Years in a row a cell has been bad enough for a crew to form. */
  pressureYears: Record<string, number>;
  /** What the player's own acts have done to a district, in basis points; fades yearly. Key: `city:district`. */
  push: Record<string, { violence: number; youth: number }>;
  /** Days lived in each district. Key: `city:district`. */
  lived: Record<string, number>;
  /** Districts lived in before sixteen. Same key. */
  grewUp: string[];
  ties: CrewTie[];
  grooming?: Grooming;
  /** Crews the player has turned down or walked away from: when. */
  refused: Record<string, Day>;
  /** Money the player was told they owe a crew. */
  debt?: { crewId: string; amount: Money; sinceDay: Day; arranged: boolean };
  knife?: KnifeState;
  music?: MusicExitState;
  /** Who vouched for the player, per crew. */
  vouched: Record<string, string>;
  /** Crews served time beside. */
  insideWith: string[];
  /** Monthly passes so far: seeds the street layer's own rolls. */
  ticks?: number;
  /** Whether a relative in a local crew has been looked for (once a life). */
  cousinChecked?: boolean;
  /** Refusals since the last errand, while under age. */
  refusals?: number;
  /** How an outsider gets by: selling to their own circle, not on somebody's corner. */
  route?: 'street' | 'outsider';
  /** Somebody above: the supplier an outsider deals with (NPC id). */
  linkId?: string;
  /** A street death the time loop still has to carry out: how the Chronicle words it. */
  fatal?: string;
  /** Who has hurt whom, crew by crew, since the player joined (paths/beef.ts). */
  scores?: Record<string, Score>;
  /** Somebody of ours was hurt, and people are waiting to see what is done about it. */
  owed?: { crewId: string; npcId: string; day: Day; died: boolean };
  /** Deaths people put to a name, by person id; the player is `you`. */
  bodies?: Record<string, number>;
  /** A line out of the city: worked as a child, or run as an adult (paths/countyLines.ts). */
  line?: LineState;
  /** Last day each kind of street card came up. */
  last: Record<string, Day>;
  /** 0–100: how careful the player has learned to be about where they walk. Shown in words only. */
  wary: number;
  /** Optional for saves made before postcode feuds were modelled. */
  postcodeFeuds?: PostcodeFeud[];
  rideouts?: RideoutRecord[];
  groupChats?: StreetGroupChat[];
  phoneSearches?: StreetPhoneSearch[];
  /** Optional so older street saves have no migration requirement. */
  lastingInjuries?: LastingStreetInjury[];
}

export const districtKey = (city: CityCode, district: string): string => `${city}:${district}`;

export function newStreetState(city: City, year: number, month: number): StreetState {
  return {
    city, year, month, cityYear: {}, nextId: 1, people: {}, news: [], pressureYears: {}, push: {}, lived: {}, grewUp: [], ties: [],
    refused: {}, vouched: {}, insideWith: [], last: {}, wary: 0,
  };
}
