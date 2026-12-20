/**
 * Shared building blocks for the redesign content packs (sport, crime, fame). Pure: Zod only.
 * Historical facts carry sources and a confidence level (AGENTS.md §5), like every history pack.
 */
import { z } from 'zod';
import { ConfidenceSchema, SourceSchema } from '../world/historyTypes';

export const sourcedFields = {
  sources: z.array(SourceSchema).min(1, 'every historical fact needs at least one source'),
  confidence: ConfidenceSchema.default('medium'),
};

export const YearSchema = z.int().min(1900).max(2200);
/** A year range: from is inclusive; to is inclusive and absent while it still applies. */
export const yearRange = { from: YearSchema, to: YearSchema.optional() };
export const BpSchema = z.int().min(0).max(10_000);
export const SignedBpSchema = z.int().min(-10_000).max(10_000);
export const PackIdSchema = z.string().regex(/^[a-z][a-z0-9_]*$/, 'ids are lower_snake_case');
