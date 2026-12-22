/**
 * npm run schemas
 * Writes JSON Schema files for every content-pack kind and the minigame contract to docs/schemas/.
 * Give these to Gemini / Freebuff. They are generated from the Zod schemas — never edit them by hand.
 * Note: cross-field rules (Decimal Day units, role references, template syntax) are enforced by
 * `npm run validate:content`, not by JSON Schema.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { PACK_SCHEMAS } from '../src/content/schemas';
import { MinigameInputSchema, MinigameResultSchema } from '../src/minigames/types';
import { ActionOutcomeSchema, ActionRequestSchema, InboxEntrySchema } from '../src/contracts/actions';
import { CourtCaseSchema, IncidentDraftSchema, IncidentSchema } from '../src/contracts/incidents';
import { CityEconomySchema, EconomyShockSchema } from '../src/contracts/economy';
import { SportCareerStateSchema, SportEventSchema, SwipeMomentContextSchema } from '../src/contracts/sport';
import { FameDeltaSchema } from '../src/contracts/fame';
import { ChapterRecordSchema, DoorRecordSchema } from '../src/contracts/lifePages';

const outDir = process.argv[2] ?? 'docs/schemas';
mkdirSync(outDir, { recursive: true });

const targets: Record<string, z.ZodType> = {
  ...Object.fromEntries(Object.entries(PACK_SCHEMAS).map(([kind, schema]) => [`pack.${kind}`, schema])),
  'minigame.input': MinigameInputSchema,
  'minigame.result': MinigameResultSchema,
  'action.request': ActionRequestSchema,
  'action.outcome': ActionOutcomeSchema,
  'action.inbox_entry': InboxEntrySchema,
  'incident.draft': IncidentDraftSchema,
  'incident': IncidentSchema,
  'court_case': CourtCaseSchema,
  'economy.city': CityEconomySchema,
  'economy.shock': EconomyShockSchema,
  'sport.event': SportEventSchema,
  'sport.state': SportCareerStateSchema,
  'sport.swipe_context': SwipeMomentContextSchema,
  'fame.delta': FameDeltaSchema,
  'life.door': DoorRecordSchema,
  'life.chapter': ChapterRecordSchema,
};

for (const [name, schema] of Object.entries(targets)) {
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any', cycles: 'ref' });
  writeFileSync(join(outDir, `${name}.schema.json`), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`wrote ${outDir}/${name}.schema.json`);
}
