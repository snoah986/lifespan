/**
 * Life pages contract (docs/LIFE_PAGES_REDESIGN.md §4): career doors and life-story chapters.
 *
 * A door is a career offer that opened because something happened: who opened it (a persistent NPC), why, and when
 * it closes. Fit is hidden. A chapter is a stretch of the life with a title and a written summary.
 *
 * Pure: types and Zod only.
 */
import { z } from 'zod';

export const DOOR_STATUSES = ['open', 'taken', 'declined', 'expired'] as const;

export const DoorRecordSchema = z.strictObject({
  id: z.string(),
  /** Career or path id the door leads to (sport, law, military, music, crime, politics, business, notable career…). */
  careerId: z.string().min(1),
  /** The person who opened it: a scout, a teacher, a cousin, a recruiter. Persistent NPC id. */
  openerNpcId: z.string().min(1),
  /** The action, log entry or event that opened it. */
  reasonId: z.string().optional(),
  /** Grammar rule that writes the offer (content/grammar/life_pages_doors.yaml). */
  reasonRule: z.string().min(1),
  openedDay: z.int(),
  expiresDay: z.int(),
  status: z.enum(DOOR_STATUSES),
  /** How well the player fits, 0–100. Hidden: never shown in live UI. */
  fitHidden: z.int().min(0).max(100),
  /** A declined door can come back later, rarer. */
  returnsAfterDay: z.int().optional(),
});
export type DoorRecord = z.infer<typeof DoorRecordSchema>;

export const ChapterRecordSchema = z.strictObject({
  id: z.string(),
  fromAge: z.int().min(0).max(130),
  toAge: z.int().min(0).max(130),
  fromDay: z.int(),
  toDay: z.int().optional(),
  /** Grammar rules for the title and summary (content/grammar/life_pages_chapters.yaml). */
  titleRule: z.string().min(1),
  summaryRule: z.string().min(1),
  /** Written text, frozen when the chapter closes so a reload never rewrites a life. */
  title: z.string().optional(),
  summary: z.string().optional(),
  /** The moments that define it: log entry indexes, event ids or action ids. */
  keyIds: z.array(z.string()).default([]),
});
export type ChapterRecord = z.infer<typeof ChapterRecordSchema>;
