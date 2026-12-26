import { z } from 'zod';

export const HealthConditionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: z.string().min(2),
  kind: z.enum(['injury', 'illness']),
  severity: z.number().int().min(1).max(5),
  course: z.enum(['acute', 'relapsing', 'chronic']),
  /** Null means long-term, not a promise that the condition will go away. */
  recoveryDays: z.number().int().min(1).max(3650).nullable(),
  workDaysOff: z.number().int().min(0).max(730),
  sportDaysOff: z.number().int().min(0).max(730),
  lastingEffect: z.enum(['none', 'pain', 'mobility', 'breathing', 'energy', 'vision', 'hearing', 'sensation', 'mood']),
  treatment: z.string().min(5),
  firstYear: z.number().int().min(1945).max(2200).optional(),
  sourceIds: z.array(z.string().min(2)).min(1),
});

export const HealthConditionsPackSchema = z.object({
  kind: z.literal('health_conditions'),
  id: z.string().min(2),
  confidence: z.enum(['high', 'medium', 'low']),
  note: z.string().min(10),
  sources: z.array(z.object({ id: z.string().min(2), title: z.string().min(3), url: z.string().url() })).min(1),
  injuries: z.array(HealthConditionSchema.extend({ kind: z.literal('injury') })).min(50),
  illnesses: z.array(HealthConditionSchema.extend({ kind: z.literal('illness') })).min(20),
}).superRefine((pack, ctx) => {
  const known = new Set(pack.sources.map((source) => source.id));
  for (const [group, conditions] of [['injuries', pack.injuries], ['illnesses', pack.illnesses]] as const) {
    const seen = new Set<string>();
    conditions.forEach((condition, index) => {
      if (seen.has(condition.id)) ctx.addIssue({ code: 'custom', path: [group, index, 'id'], message: `duplicate condition id ${condition.id}` });
      seen.add(condition.id);
      if (condition.course === 'acute' && condition.recoveryDays === null) {
        ctx.addIssue({ code: 'custom', path: [group, index, 'recoveryDays'], message: 'acute conditions need a recovery estimate' });
      }
      if (condition.course === 'chronic' && condition.recoveryDays !== null) {
        ctx.addIssue({ code: 'custom', path: [group, index, 'recoveryDays'], message: 'chronic conditions do not have a fixed recovery day' });
      }
      condition.sourceIds.forEach((source, sourceIndex) => {
        if (!known.has(source)) ctx.addIssue({ code: 'custom', path: [group, index, 'sourceIds', sourceIndex], message: `unknown source id ${source}` });
      });
    });
  }
});

export type HealthCondition = z.infer<typeof HealthConditionSchema>;
export type HealthConditionsPack = z.infer<typeof HealthConditionsPackSchema>;
