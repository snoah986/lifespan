/**
 * Fame contract (docs/FAME_REDESIGN.md §3): the fame layer, devices and platforms, the social model, items and
 * shops, and the press.
 *
 * Content (sourced dates and prices, parody names only — no real app, phone, shop or paper names):
 *   `fame_rules`   — how tagged events move fame (reach by area, opinion by audience, love, heat).
 *   `devices`      — phones and screens by era: capabilities and ageing.
 *   `platforms`    — social platforms by era: features, monetisation, launch and fade years.
 *   `items`        — things to buy by era: price, effects, wear, status.
 *   `shops`        — high-street and online shops by era and neighbourhood type.
 *   `press_outlets`— papers, TV, radio and online outlets by era and region.
 * Runtime: `FameLayerState`, `SocialState`, `InventoryItem`, `PressState`.
 *
 * Pure: types and Zod only.
 */
import { z } from 'zod';
import { CitySchema, CountrySchema, MoneyAmountSchema } from '../world/historyTypes';
import type { Day } from '../engine/calendar';
import type { Money } from '../engine/money';
import { BpSchema, PackIdSchema, SignedBpSchema, sourcedFields, yearRange } from './packCommon';

// ---------------------------------------------------------------------------------------------------------------------
// Fame layer

export const FAME_AREAS = ['street', 'city', 'national', 'international'] as const;
export type FameArea = (typeof FAME_AREAS)[number];
export const FAME_AUDIENCES = ['general', 'young', 'older', 'press', 'industry', 'street', 'online', 'fans'] as const;
export type FameAudience = (typeof FAME_AUDIENCES)[number];

export const FameDeltaSchema = z.strictObject({
  reach: z.partialRecord(z.enum(FAME_AREAS), z.int().min(-100).max(100)).default({}),
  opinion: z.partialRecord(z.enum(FAME_AUDIENCES), z.int().min(-100).max(100)).default({}),
  love: z.int().min(-100).max(100).default(0),
  heat: z.int().min(-100).max(100).default(0),
});
export type FameDelta = z.infer<typeof FameDeltaSchema>;

export const FameRulesPackSchema = z.strictObject({
  kind: z.literal('fame_rules'),
  id: PackIdSchema,
  /** Event tags (from the action flow's outcome tags, sport events, press) → fame changes. */
  rules: z.array(z.strictObject({ tag: PackIdSchema, delta: FameDeltaSchema, note: z.string().optional() })).min(1),
  /** Monthly decay of reach when nothing feeds it, in bp. */
  decayBpPerMonth: BpSchema.default(300),
});
export type FameRulesPack = z.infer<typeof FameRulesPackSchema>;

export interface FameLayerState {
  /** 0–100 per area. */
  reach: Record<FameArea, number>;
  /** −100 … 100 per audience. */
  opinion: Record<FameAudience, number>;
  love: number;
  heat: number;
  lastFedDay: Day;
  /** The overlay can be turned off by the player. */
  overlayOn: boolean;
}

// ---------------------------------------------------------------------------------------------------------------------
// Devices and platforms

export const DEVICE_KINDS = ['landline', 'pager', 'mobile', 'smartphone', 'tablet', 'computer', 'laptop', 'console'] as const;
export const DEVICE_CAPABILITIES = ['calls', 'texts', 'camera', 'internet', 'apps', 'video', 'streaming', 'payments', 'location'] as const;

export const DevicesPackSchema = z.strictObject({
  kind: z.literal('devices'),
  id: PackIdSchema,
  devices: z.array(z.strictObject({
    id: PackIdSchema,
    /** Parody brand and model. */
    name: z.string().min(2),
    kind: z.enum(DEVICE_KINDS),
    ...yearRange,
    capabilities: z.array(z.enum(DEVICE_CAPABILITIES)).min(1),
    /** Years until it feels old and starts to lag. */
    ageingYears: z.int().min(1).max(30),
    price: MoneyAmountSchema,
    ...sourcedFields,
  })).min(1),
});
export type DevicesPack = z.infer<typeof DevicesPackSchema>;

export const PLATFORM_FEATURES = ['profile', 'photos', 'short_video', 'long_video', 'stories', 'live', 'dms', 'groups', 'verification', 'creator_fund', 'brand_deals', 'subscriptions', 'tips', 'trends', 'reposts'] as const;

export const PlatformsPackSchema = z.strictObject({
  kind: z.literal('platforms'),
  id: PackIdSchema,
  platforms: z.array(z.strictObject({
    id: PackIdSchema,
    /** Parody name. */
    name: z.string().min(2),
    kind: z.enum(['forum', 'blog', 'social_network', 'photo', 'video', 'short_video', 'messaging', 'streaming', 'music']),
    launchYear: z.int().min(1970).max(2200),
    fadeYear: z.int().min(1970).max(2200).optional(),
    features: z.array(z.enum(PLATFORM_FEATURES)).min(1),
    needs: z.array(z.enum(DEVICE_CAPABILITIES)).min(1),
    countries: z.array(CountrySchema).min(1),
    ...sourcedFields,
  })).min(1),
});
export type PlatformsPack = z.infer<typeof PlatformsPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Social model (runtime)

export interface SocialComment {
  id: string;
  day: Day;
  /** A known NPC, or absent for the generated crowd. */
  npcId?: string;
  crowdHandle?: string;
  text: string;
  tone: 'love' | 'neutral' | 'heat';
  likes: number;
}

export interface SocialPost {
  id: string;
  day: Day;
  platformId: string;
  /** What in the player's life the post is about (a log entry, sport event or action id). */
  aboutId?: string;
  caption: string;
  kind: 'photo' | 'video' | 'text' | 'story' | 'live';
  likes: number;
  reach: number;
  comments: SocialComment[];
  deleted: boolean;
  brandDealId?: string;
}

export interface SocialAccount {
  platformId: string;
  handle: string;
  followers: number;
  verified: boolean;
  /** 'dark' when the player stops posting on purpose. */
  status: 'active' | 'dark' | 'banned' | 'deleted';
  posts: SocialPost[];
  /** Algorithm favour, −100 … 100: posting rhythm, engagement, trend fit. */
  algorithm: number;
  earnings: Money;
}

export interface SocialDm {
  id: string;
  day: Day;
  platformId: string;
  npcId: string;
  text: string;
  fromPlayer: boolean;
  read: boolean;
}

export interface SocialState {
  accounts: SocialAccount[];
  dms: SocialDm[];
  /** Live trends this month: tag → strength 0–100. */
  trends: Record<string, number>;
  /** A pile-on in progress, if any. */
  pileOn?: { startedDay: Day; aboutPostId: string; strength: number };
}

// ---------------------------------------------------------------------------------------------------------------------
// Items, shops and inventory

export const ITEM_KINDS = ['phone', 'computer', 'clothing', 'shoes', 'jewellery', 'watch', 'car', 'bike', 'furniture', 'music', 'game', 'book', 'gift', 'food', 'other'] as const;

export const ItemsPackSchema = z.strictObject({
  kind: z.literal('items'),
  id: PackIdSchema,
  items: z.array(z.strictObject({
    id: PackIdSchema,
    name: z.string().min(2),
    kind: z.enum(ITEM_KINDS),
    ...yearRange,
    price: MoneyAmountSchema,
    /** Status in style terms, 0–100. */
    status: z.int().min(0).max(100).default(10),
    /** Months until worn out (0 = never). */
    wearMonths: z.int().min(0).max(600).default(0),
    /** Plain effect tags the engine reads (happiness, look, warmth, safety…). */
    effects: z.array(PackIdSchema).default([]),
    deviceId: PackIdSchema.optional(),
    ...sourcedFields,
  })).min(1),
});
export type ItemsPack = z.infer<typeof ItemsPackSchema>;

export const ShopsPackSchema = z.strictObject({
  kind: z.literal('shops'),
  id: PackIdSchema,
  shops: z.array(z.strictObject({
    id: PackIdSchema,
    /** Parody name. */
    name: z.string().min(2),
    kind: z.enum(['department', 'high_street', 'market', 'corner_shop', 'boutique', 'electronics', 'second_hand', 'catalogue', 'online']),
    cities: z.array(CitySchema).min(1),
    /** Which neighbourhood groups it trades in (online ignores this). */
    neighbourhoods: z.array(z.enum(['working', 'middle', 'upper'])).default(['working', 'middle', 'upper']),
    ...yearRange,
    itemKinds: z.array(z.enum(ITEM_KINDS)).min(1),
    priceBp: z.int().min(1000).max(50_000).default(10_000),
  })).min(1),
});
export type ShopsPack = z.infer<typeof ShopsPackSchema>;

export interface InventoryItem {
  id: string;
  itemId: string;
  boughtDay: Day;
  paid: Money;
  /** 0 new … 100 worn out. */
  wear: number;
  /** How it was got: bought, gift, contract, stolen, inherited. */
  how: 'bought' | 'gift' | 'contract' | 'stolen' | 'inherited';
  lost?: boolean;
}

// ---------------------------------------------------------------------------------------------------------------------
// Press

export const PressOutletsPackSchema = z.strictObject({
  kind: z.literal('press_outlets'),
  id: PackIdSchema,
  outlets: z.array(z.strictObject({
    id: PackIdSchema,
    /** Parody name. */
    name: z.string().min(2),
    kind: z.enum(['tabloid', 'broadsheet', 'local_paper', 'magazine', 'tv', 'radio', 'online', 'gossip_site']),
    country: CountrySchema,
    cities: z.array(CitySchema).default([]),
    ...yearRange,
    reachBp: BpSchema,
    /** −100 hostile … 100 friendly to the powerful. */
    stance: SignedBpSchema.default(0),
    headlineRule: PackIdSchema,
  })).min(1),
});
export type PressOutletsPack = z.infer<typeof PressOutletsPackSchema>;

export const SCANDAL_STAGES = ['rumour', 'story', 'pile_on', 'fallout', 'fading', 'gone'] as const;

export interface Scandal {
  id: string;
  startedDay: Day;
  stage: (typeof SCANDAL_STAGES)[number];
  /** What it is about (an incident, a post, an action). */
  aboutId: string;
  outletIds: string[];
  strength: number;
}

export interface PressState {
  scandals: Scandal[];
  /** PR team, if hired. */
  prNpcId?: string;
  interviews: { day: Day; outletId: string; outcome: 'good' | 'neutral' | 'bad' }[];
}
