/**
 * State for the Home page (docs/HOME_REDESIGN.md): the dwelling a household lives in, what stands in its rooms, the
 * homes it lets and the listings on the market. Types only; the rules live in homeMarket / homeState / homeMoves /
 * furniture / lettings / homeLife. The whole record is optional on the save, so older saves load without it.
 */
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import type { City } from '../world/historyTypes';

export type DwellingKind = 'room' | 'bedsit' | 'one_bed' | 'two_bed' | 'house' | 'big_house' | 'shared_house' | 'shop_flat';

export type CatchId =
  | 'plain' | 'railway' | 'no_bath' | 'damp' | 'needs_work' | 'top_floor' | 'pub' | 'short_lease' | 'north_facing'
  | 'thin_walls' | 'meter' | 'cold' | 'the_wall' | 'steam_heat' | 'main_road';

export type WorkId = 'decorate' | 'refurbish' | 'damp' | 'bathroom' | 'heating' | 'kitchen' | 'glazing' | 'attic';

/** One real place: a kind of home at an address in an area. */
export interface Dwelling {
  id: string;
  kind: DwellingKind;
  address: string;
  area: string;
  city: City;
  builtYear: number;
  sqm: number;
  garden: boolean;
  catch: CatchId;
  /** How far this one sits from a typical home of its kind and area, in basis points of price. */
  quirkBp: number;
  /** State of repair, 0–100. */
  condition: number;
  /** Work done that stays done. */
  works: WorkId[];
  /** The year the walls were last papered, when the player had it done. */
  papered?: number;
  /** Comes with the landlord's furniture. */
  furnished?: boolean;
  /** A room the housing authority found in a hurry. */
  hostel?: boolean;
  /** Paint, paper and floors chosen for each room (systems/decor.ts), by room id. */
  decor?: Record<string, { wall?: string; floor?: string; year: number; /** Done by a tenant without a yes. */ unapproved?: boolean }>;
  /** The landlord's or housing office's answer about decorating, and when it was given. */
  consent?: { yes: boolean; day: Day };
}

export interface FurnitureItem {
  id: string;
  /** Catalogue id (systems/furniture.ts). */
  model: string;
  /** Room id in the current home; absent while it waits in a box. */
  room?: string;
  /** Where it stands on the floor plan's grid and which way it faces (systems/placement.ts). Absent on older saves until
   * the next arrangement finds it a spot. */
  at?: { x: number; y: number; rot: 0 | 1 | 2 | 3 };
  /** The colour or material it was bought in (systems/decor.ts). */
  finish?: string;
  /** Bought used, from the second-hand shop. */
  secondHand?: boolean;
  bought: Day;
  paid: Money;
  /** 0–100; it wears with the years. */
  condition: number;
}

export type RepairKind = 'boiler' | 'damp' | 'roof' | 'lock' | 'cooker' | 'window';
export type PayHabit = 'steady' | 'late' | 'patchy';

export interface TenantApplicant {
  firstName: string;
  surname: string;
  sex: 'female' | 'male';
  age: number;
  occupation: string;
  household: string;
  habit: string;
  /** What the last landlord wrote: the only clue to how they pay. */
  reference: string;
  pays: PayHabit;
}

export interface Tenant {
  npcId: string;
  since: Day;
  household: string;
  habit: string;
  /** How they turn out to pay. Never shown; the record of payments is. */
  pays: PayHabit;
  /** 0–100, how content they are with the place. */
  content: number;
  monthsPaid: number;
  monthsMissed: number;
  owed: Money;
  repair?: { kind: RepairKind; cost: Money; since: Day; months: number };
  /** They, or you, have ended it: the day the keys come back. */
  leaving?: { day: Day; by: 'you' | 'them' };
}

/** A home the player owns and does not live in. Money sits on the matching OwnedProperty row. */
export interface LetRecord {
  dwelling: Dwelling;
  finance: 'cash' | 'mortgage' | 'btl';
  /** Months left on a repayment mortgage. Interest-only loans have none. */
  monthsLeft?: number;
  tenant?: Tenant;
  applicants?: TenantApplicant[];
  emptySince?: Day;
  /** The owner means to live here once it is empty. */
  wanted?: boolean;
  tenants: number;
  lastRise?: Day;
  notes: { day: Day; text: string }[];
}

export interface HomeListing {
  id: string;
  slot: number;
  dwelling: Dwelling;
  tenure: 'rent' | 'sale';
  /** A house of bedsits or a shop: bought to let, not to live in. */
  letOnly?: boolean;
  /** Asking price (sale) or weekly rent (rent), as fixed when it went on the market. */
  price: Money;
  rentWeekly: Money;
  /** What came of the one offer made on it. */
  offered?: 'taken' | 'met' | 'refused';
  /** Comes off the market on this month. */
  untilMonth: number;
}

/** One lot at the monthly auction: a tired home, or a row of them sold together. */
export interface AuctionLot { id: string; homes: Dwelling[]; /** What it is worth as it stands. */ worth: Money; guide: Money }
export interface AuctionBidder { name: string; tell: string; /** The most they will pay. Never shown. */ limit: Money; out: boolean }
export interface AuctionState {
  city: City;
  month: number;
  lots: AuctionLot[];
  sold: { id: string; to: string; price: Money }[];
  live?: { lotId: string; finance: 'cash' | 'mortgage' | 'btl'; bid: Money; mine: boolean; leader: string; said: string; turn: number; room: AuctionBidder[] };
}

export interface Lodger {
  npcId: string;
  since: Day;
  rentWeekly: Money;
  habit: string;
  monthsPaid: number;
  monthsMissed: number;
}

export interface Neighbour {
  npcId: string;
  habit: string;
  /** This habit comes through the wall until you are on better terms. */
  noisy: boolean;
}

export interface HeightMark {
  who: string;
  name: string;
  age: number;
  cm: number;
  day: Day;
  dwellingId: string;
}

export interface PastHome {
  address: string;
  area: string;
  city: City;
  kind: DwellingKind;
  from: Day;
  to: Day;
}

export interface HomeState {
  /** Whose home record this is; an heir keeps the house and the furniture, not the parent's old addresses. */
  who?: string;
  /** The home signed for or owned; absent while living with family or in a room nobody wrote down. */
  dwelling?: Dwelling;
  basis?: 'own' | 'private' | 'council';
  since?: Day;
  furniture: FurnitureItem[];
  /** The family's old bed and table have been handed over. */
  started?: boolean;
  lets: Record<string, LetRecord>;
  market?: { city: City; month: number; items: HomeListing[]; taken: string[] };
  auction?: AuctionState;
  lastPurchaseMonth?: number;
  lastMonth?: number;
  lodger?: Lodger;
  neighbours?: { dwellingId: string; people: Neighbour[] };
  /** Homes that have had their house-warming. */
  warmed?: string[];
  marks?: HeightMark[];
  past?: PastHome[];
  /** The home the furniture was last carried into. */
  arrangedFor?: string;
  /** Fractions of a point of mood carried from month to month. */
  carry?: { stress: number; happiness: number; company: number; health?: number };
  lastVisit?: number;
  seq: number;
}
