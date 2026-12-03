/**
 * Milestone 1 starter careers (DECISIONS.md T7: 4–5 starter careers, plus one graduate route).
 * Wages are multiples of national average weekly earnings, so they stay era-correct with any economics data.
 */
import type { VisibleAttributeId } from '../engine/attributes';
import type { MinigameArchetype } from '../minigames/types';

/** 0 none · 1 O-levels/GCSEs · 2 A-levels · 3 degree */
export type QualificationLevel = 0 | 1 | 2 | 3;

export interface CareerDef {
  id: string;
  /** Job title per level (junior → senior). */
  titles: readonly [string, string, string];
  minAge: number;
  qualification: QualificationLevel;
  years?: { from?: number; to?: number };
  /** Weekly wage as a multiple of average weekly earnings, per level. */
  wage: readonly [number, number, number];
  archetype: MinigameArchetype;
  /** Visible attributes that drive performance (and are passed to the minigame). */
  attributes: readonly VisibleAttributeId[];
  /** Default minigame skin id for the era (Freebuff/content provide the visuals). */
  skin: string;
  /** Short line for the job advert. */
  advert: string;
}

export const CAREERS: readonly CareerDef[] = [
  {
    id: 'factory_worker',
    titles: ['Machine operative', 'Charge hand', 'Foreman'],
    minAge: 15,
    qualification: 0,
    wage: [0.8, 0.95, 1.15],
    archetype: 'conveyor_rhythm',
    attributes: ['coordination', 'stamina', 'stressTolerance'],
    skin: 'conveyor_factory',
    advert: 'Hands wanted for the line. Steady work, shift allowance, canteen on site.',
  },
  {
    id: 'shop_assistant',
    titles: ['Shop assistant', 'Senior sales assistant', 'Shop manager'],
    minAge: 15,
    qualification: 0,
    wage: [0.6, 0.75, 1.0],
    archetype: 'order_juggling',
    attributes: ['charisma', 'memory', 'stamina'],
    skin: 'shop_counter',
    advert: 'Smart, honest assistant required. Must be good with customers and quick with change.',
  },
  {
    id: 'office_clerk',
    titles: ['Junior clerk', 'Senior clerk', 'Office manager'],
    minAge: 16,
    qualification: 1,
    wage: [0.7, 1.0, 1.4],
    archetype: 'evidence_builder',
    attributes: ['analytical', 'memory', 'mathAptitude'],
    skin: 'office_ledgers',
    advert: 'Clerk wanted for busy office. Neat hand and head for figures essential.',
  },
  {
    id: 'bus_driver',
    titles: ['Bus conductor', 'Bus driver', 'Inspector'],
    minAge: 18,
    qualification: 0,
    wage: [0.85, 1.0, 1.2],
    archetype: 'route_optimiser',
    attributes: ['coordination', 'stressTolerance', 'charisma'],
    skin: 'london_bus',
    advert: 'Join London Transport. Training given. Uniform provided.',
  },
  {
    id: 'nurse',
    titles: ['Student nurse', 'Staff nurse', 'Ward sister'],
    minAge: 18,
    qualification: 1,
    wage: [0.55, 0.95, 1.3],
    archetype: 'order_juggling',
    attributes: ['empathy', 'stressTolerance', 'stamina'],
    skin: 'hospital_ward',
    advert: 'Train as a nurse in a London teaching hospital. Accommodation available.',
  },
  {
    id: 'teacher',
    titles: ['Probationary teacher', 'Teacher', 'Head of department'],
    minAge: 21,
    qualification: 3,
    wage: [0.95, 1.2, 1.6],
    archetype: 'negotiation',
    attributes: ['publicSpeaking', 'empathy', 'intelligence'],
    skin: 'classroom',
    advert: 'Graduate teachers sought for an inner-London school. Long holidays, longer days.',
  },
];

export const careerById = (id: string): CareerDef | undefined => CAREERS.find((c) => c.id === id);
