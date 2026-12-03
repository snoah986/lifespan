/**
 * Every kind of content pack, discriminated by its top-level `kind` field.
 * One file = one pack. Files live anywhere under content/ as .yaml, .yml or .json.
 */
import { z } from 'zod';
import { EventPackSchema, type EventPack } from '../engine/eventTypes';
import { GrammarPackSchema, type GrammarPack } from '../writing/types';
import {
  EconomicsPackSchema,
  LawsPackSchema,
  OfficeHoldersPackSchema,
  TimelinePackSchema,
  type EconomicsPack,
  type LawsPack,
  type OfficeHoldersPack,
  type TimelinePack,
} from '../world/historyTypes';

export const PACK_SCHEMAS = {
  events: EventPackSchema,
  grammar: GrammarPackSchema,
  timeline: TimelinePackSchema,
  economics: EconomicsPackSchema,
  laws: LawsPackSchema,
  office_holders: OfficeHoldersPackSchema,
} as const;

export type PackKind = keyof typeof PACK_SCHEMAS;
export const PACK_KINDS = Object.keys(PACK_SCHEMAS) as PackKind[];

export type ContentPack = EventPack | GrammarPack | TimelinePack | EconomicsPack | LawsPack | OfficeHoldersPack;

/** Validates `kind` first so errors talk about the right schema. */
export const PackHeaderSchema = z.looseObject({
  kind: z.enum(PACK_KINDS as [PackKind, ...PackKind[]], {
    error: `"kind" must be one of: ${PACK_KINDS.join(', ')}`,
  }),
  id: z.string(),
});
