/**
 * Every kind of content pack, discriminated by its top-level `kind` field.
 * One file = one pack. Files live anywhere under content/ as .yaml, .yml or .json.
 */
import { z } from 'zod';
import { EventPackSchema, type EventPack } from '../engine/eventTypes';
import { LifeEventsPackSchema, type LifeEventsPack } from '../engine/lifeEvents';
import { GrammarPackSchema, type GrammarPack } from '../writing/types';
import {
  EconomicsPackSchema,
  EducationPackSchema,
  JusticePackSchema,
  LawsPackSchema,
  MediaRulesPackSchema,
  MigrationRulesPackSchema,
  OfficeHoldersPackSchema,
  QualificationPackSchema,
  SportsPathwayPackSchema,
  TimelinePackSchema,
  WorldRulesPackSchema,
  type EconomicsPack,
  type EducationPack,
  type JusticePack,
  type LawsPack,
  type MediaRulesPack,
  type MigrationRulesPack,
  type OfficeHoldersPack,
  type QualificationPack,
  type SportsPathwayPack,
  type TimelinePack,
  type WorldRulesPack,
} from '../world/historyTypes';
import { SportPackSchema, type SportPack } from '../contracts/sport';
import {
  CourtLaddersPackSchema,
  ElectionRulesPackSchema,
  MilitaryRanksPackSchema,
  SanctionsRegimesPackSchema,
  SectorSeedsPackSchema,
  SpySettingsPackSchema,
  WarAnchorsPackSchema,
  type CourtLaddersPack,
  type ElectionRulesPack,
  type MilitaryRanksPack,
  type SanctionsRegimesPack,
  type SectorSeedsPack,
  type SpySettingsPack,
  type WarAnchorsPack,
} from '../contracts/worldPacks';
import {
  CrimeAreasPackSchema,
  CrimeErasPackSchema,
  JusticeExtensionsPackSchema,
  MusicScenesPackSchema,
  TurfCellsPackSchema,
  type CrimeAreasPack,
  type CrimeErasPack,
  type JusticeExtensionsPack,
  type MusicScenesPack,
  type TurfCellsPack,
} from '../contracts/crime';
import {
  DevicesPackSchema,
  FameRulesPackSchema,
  ItemsPackSchema,
  PlatformsPackSchema,
  PressOutletsPackSchema,
  ShopsPackSchema,
  type DevicesPack,
  type FameRulesPack,
  type ItemsPack,
  type PlatformsPack,
  type PressOutletsPack,
  type ShopsPack,
} from '../contracts/fame';
import { HealthConditionsPackSchema, type HealthConditionsPack } from './health';

export const PACK_SCHEMAS = {
  events: EventPackSchema,
  grammar: GrammarPackSchema,
  timeline: TimelinePackSchema,
  economics: EconomicsPackSchema,
  laws: LawsPackSchema,
  office_holders: OfficeHoldersPackSchema,
  education: EducationPackSchema,
  qualifications: QualificationPackSchema,
  sports_pathways: SportsPathwayPackSchema,
  justice: JusticePackSchema,
  media_rules: MediaRulesPackSchema,
  world_rules: WorldRulesPackSchema,
  migration_rules: MigrationRulesPackSchema,
  life_events: LifeEventsPackSchema,
  sport: SportPackSchema,
  crime_areas: CrimeAreasPackSchema,
  turf_cells: TurfCellsPackSchema,
  crime_eras: CrimeErasPackSchema,
  music_scenes: MusicScenesPackSchema,
  justice_extensions: JusticeExtensionsPackSchema,
  fame_rules: FameRulesPackSchema,
  devices: DevicesPackSchema,
  platforms: PlatformsPackSchema,
  items: ItemsPackSchema,
  shops: ShopsPackSchema,
  press_outlets: PressOutletsPackSchema,
  war_anchors: WarAnchorsPackSchema,
  military_ranks: MilitaryRanksPackSchema,
  court_ladders: CourtLaddersPackSchema,
  election_rules: ElectionRulesPackSchema,
  sanctions_regimes: SanctionsRegimesPackSchema,
  spy_settings: SpySettingsPackSchema,
  sector_seeds: SectorSeedsPackSchema,
  health_conditions: HealthConditionsPackSchema,
} as const;

export type PackKind = keyof typeof PACK_SCHEMAS;
export const PACK_KINDS = Object.keys(PACK_SCHEMAS) as PackKind[];

export type ContentPack = EventPack | GrammarPack | TimelinePack | EconomicsPack | LawsPack | OfficeHoldersPack | EducationPack | QualificationPack | SportsPathwayPack | JusticePack | MediaRulesPack | WorldRulesPack | MigrationRulesPack | LifeEventsPack | SportPack | CrimeAreasPack | TurfCellsPack | CrimeErasPack | MusicScenesPack | JusticeExtensionsPack | FameRulesPack | DevicesPack | PlatformsPack | ItemsPack | ShopsPack | PressOutletsPack | WarAnchorsPack | MilitaryRanksPack | CourtLaddersPack | ElectionRulesPack | SanctionsRegimesPack | SpySettingsPack | SectorSeedsPack | HealthConditionsPack;

/** Validates `kind` first so errors talk about the right schema. */
export const PackHeaderSchema = z.looseObject({
  kind: z.enum(PACK_KINDS as [PackKind, ...PackKind[]], {
    error: `"kind" must be one of: ${PACK_KINDS.join(', ')}`,
  }),
  id: z.string(),
});
