/** A business you run yourself: what it sells, who works it, who supplies it, what it charges, and who it is up against. */
export const TRADE_IDS = ['fast_food', 'pub', 'shop', 'gym', 'devices', 'software', 'clothes', 'cars', 'studio', 'airline'] as const;
export type TradeId = (typeof TRADE_IDS)[number];
/** What a thing says about itself. People in a place, or a decade, want one of these more than the others. */
export type Taste = 'plain' | 'smart' | 'bold';

export interface Option {
  id: string; label: string; taste: Taste;
  /** How much better or worse it makes the thing, in points out of a hundred. */
  good: number;
  /** What it adds to the cost of each one, in hundredths of the usual price. */
  cost: number;
  /** How much more or less each pair of hands gets through, in per cent. */
  pace: number;
  /** How much more likely something is to go wrong. */
  risk: number;
  from?: number; to?: number;
}
export interface Slot { id: string; label: string; options: readonly Option[] }
/** How the month is run. Stays until it is changed. */
export interface Plan { id: string; label: string; hint: string; want?: number; pace?: number; cost?: number; morale?: number; name?: number; risk?: number; /** How many to make against what should sell, for things made before they are sold. */ run?: number }
export interface Post { id: string; label: string; does: 'good' | 'pace' | 'risk' | 'known'; hint: string }
export interface Answer { id: string; label: string; hint: string; text: string; /** Weeks of ordinary pay out of the till. */ costs?: number; name?: number; morale?: number; /** Per cent on what people want, and for how many months. */ want?: readonly [per: number, months: number] }
export interface Trouble { id: string; title: string; text: string; /** The last one is what happens if nobody decides. */ answers: readonly Answer[] }

export interface Trade {
  id: TradeId; label: string; line: string; sector: 'hospitality' | 'retail' | 'media' | 'tech' | 'logistics';
  /** One of what it sells, and more than one. */
  unit: readonly [one: string, many: string];
  /** A place on a street, or something sold everywhere. */
  local: boolean;
  from?: number;
  /** Weeks of ordinary pay: to open, to take in a usual month at one site, for the building, and to change the design. */
  open: number; takes: number; rent: number; redo: number;
  /** Materials as hundredths of the price, before the design adds its own. */
  stuff: number;
  hands: number; /** Pay for each pair of hands against the average wage. */ pay: number;
  /** Usual number sold in a month at one site, for the screen. */
  sells: number;
  /** How fast people tire of the same thing, in points a month. */
  tires: number;
  /** Made before anybody has bought one, so it can be left over. */
  stock?: boolean;
  slots: readonly Slot[]; plans: readonly Plan[]; posts: readonly Post[]; troubles: readonly Trouble[]; rivals: readonly string[];
}

export interface Rival { name: string; npcId?: string; /** Out of a hundred. */ good: number; /** Per cent of the usual price. */ price: number; size: number; /** Something wrong in the books, found out by looking first or afterwards. */ rot?: boolean; looked?: boolean }
export interface Hired { npcId: string; name: string; skill: number; /** Against the average wage. */ pay: number; since: number }
export interface Lift { why: string; per: number; until: number }
export interface TradeReport { month: number; wanted: number; sold: number; away: number; left: number; lines: { label: string; weeks: number; why?: string }[]; news: string[] }

export interface TradeState {
  id: TradeId;
  design: Record<string, string>;
  /** Per cent of the usual price. */
  price: number;
  /** 0 to 3 for each way of being heard of. */
  ads: Record<string, number>;
  supplier: string;
  plan: string;
  team: Record<string, Hired>;
  rivals: Rival[];
  lifts: Lift[];
  /** Months since the design was last changed. */
  stale: number;
  months: number;
  /** A running average of what a month makes, in weeks of ordinary pay. */
  earns: number;
  trouble?: { id: string; month: number };
  /** So the same thing does not happen twice running. */
  lastTrouble?: string;
  applicants?: { post: string; people: (Hired & { friend?: true })[] };
  /** Two firms still learning to be one. */
  merging?: { until: number; name: string };
  report?: TradeReport;
}
