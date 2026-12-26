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
  /** The game a shift is played with. An id with no folder in src/minigames means the job has none and settles on ability. */
  archetype: MinigameArchetype;
  /** Visible attributes that drive performance (and are passed to the minigame). */
  attributes: readonly VisibleAttributeId[];
  /** Default minigame skin id for the era (Freebuff/content provide the visuals). */
  skin: string;
  /** Short line for the job advert. */
  advert: string;
  /**
   * Education pipeline (src/engine/pipelines.ts, DECISIONS.md #69): if set, the job is open only through at least one
   * of these routes (degree major, college track, subject focus, club or society, sports level reached).
   */
  opens?: { majors?: string[]; tracks?: string[]; focus?: string[]; clubs?: string[]; sportLevel?: number };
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
    id: 'cleaner',
    titles: ['Cleaner', 'Cleaning supervisor', 'Cleaning manager'],
    minAge: 15,
    qualification: 0,
    wage: [0.5, 0.68, 0.9],
    archetype: 'order_juggling',
    attributes: ['stamina', 'resilience', 'stressTolerance'],
    skin: 'hotel_cleaning',
    advert: 'Cleaner wanted for homes, offices and public buildings. Early starts; steady work.',
  },
  {
    id: 'care_worker',
    titles: ['Care assistant', 'Senior care worker', 'Care home manager'],
    minAge: 18,
    qualification: 0,
    wage: [0.65, 0.9, 1.2],
    archetype: 'resource_management',
    attributes: ['empathy', 'stamina', 'stressTolerance'],
    skin: 'hospital_ward',
    advert: 'Care team needs patient people for shifts in homes and local visits. Training provided.',
  },
  {
    id: 'cook',
    titles: ['Kitchen assistant', 'Cook', 'Head cook'],
    minAge: 16,
    qualification: 0,
    wage: [0.62, 0.92, 1.25],
    archetype: 'order_juggling',
    attributes: ['coordination', 'stamina', 'stressTolerance'],
    skin: 'cafe_kitchen',
    advert: 'A busy kitchen needs another pair of hands. Meals, prep and a hot pass.',
  },
  {
    id: 'warehouse_worker',
    titles: ['Warehouse worker', 'Shift leader', 'Warehouse manager'],
    minAge: 16,
    qualification: 0,
    wage: [0.72, 0.98, 1.3],
    archetype: 'conveyor_rhythm',
    attributes: ['stamina', 'coordination', 'strength'],
    skin: 'warehouse_conveyor',
    advert: 'Warehouse staff wanted. Sorting, loading and keeping the orders straight.',
  },
  {
    id: 'construction_worker',
    titles: ['Building labourer', 'Skilled builder', 'Site supervisor'],
    minAge: 16,
    qualification: 0,
    wage: [0.82, 1.08, 1.42],
    archetype: 'training_circuit',
    attributes: ['strength', 'stamina', 'coordination'],
    skin: 'building_site',
    advert: 'Building crew needs a reliable hand. Site training and protective kit provided.',
  },
  {
    id: 'postal_worker',
    titles: ['Postal worker', 'Delivery supervisor', 'Depot manager'],
    minAge: 18,
    qualification: 0,
    wage: [0.82, 1.05, 1.34],
    archetype: 'route_optimiser',
    attributes: ['stamina', 'resilience', 'coordination'],
    skin: 'postal_round',
    advert: 'A local delivery depot needs staff. Reliable starts and a route to learn.',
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
    advert: 'Join the local bus service. Training given. Uniform provided.',
  },
  {
    id: 'nurse',
    titles: ['Student nurse', 'Staff nurse', 'Ward sister'],
    minAge: 18,
    qualification: 1,
    wage: [0.55, 0.95, 1.3],
    archetype: 'resource_management',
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
    advert: 'Graduate teachers sought for a local school. Long holidays, longer days.',
  },
  // ---- Education pipelines (DECISIONS.md #69) ----
  {
    id: 'lawyer',
    titles: ['Trainee lawyer', 'Lawyer', 'Partner'],
    minAge: 21,
    qualification: 3,
    wage: [1.1, 1.9, 3.2],
    archetype: 'negotiation',
    attributes: ['languageAptitude', 'assertiveness', 'publicSpeaking'],
    skin: 'law_chambers',
    advert: 'Training contract with a local law firm. Law graduates only.',
    opens: { majors: ['law'] },
  },
  {
    id: 'doctor',
    titles: ['Junior doctor', 'Registrar', 'Consultant'],
    minAge: 23,
    qualification: 3,
    wage: [1.2, 1.9, 3.0],
    archetype: 'diagnostic_puzzle',
    attributes: ['intelligence', 'stressTolerance', 'empathy'],
    skin: 'hospital_ward',
    advert: 'House officer posts at a teaching hospital. Medical degree required.',
    opens: { majors: ['medicine'] },
  },
  {
    id: 'engineer',
    titles: ['Graduate engineer', 'Engineer', 'Chief engineer'],
    minAge: 21,
    qualification: 3,
    wage: [1.1, 1.5, 2.2],
    archetype: 'node_logic',
    attributes: ['mathAptitude', 'analytical', 'coordination'],
    skin: 'drawing_office',
    advert: 'Graduate engineers for a growing firm. Bridges, plant and power.',
    opens: { majors: ['engineering', 'stem'] },
  },
  {
    id: 'analyst',
    titles: ['Junior analyst', 'Analyst', 'Head of desk'],
    minAge: 21,
    qualification: 3,
    years: { from: 1960 },
    wage: [1.2, 1.9, 3.5],
    archetype: 'evidence_builder',
    attributes: ['mathAptitude', 'analytical', 'stressTolerance'],
    skin: 'trading_floor',
    advert: 'Analysts for a merchant bank. Numerate graduates; long hours, longer bonuses.',
    opens: { majors: ['business', 'stem'] },
  },
  {
    id: 'programmer',
    titles: ['Trainee programmer', 'Software developer', 'Lead engineer'],
    minAge: 18,
    qualification: 2,
    years: { from: 1965 },
    wage: [1.0, 1.6, 2.4],
    archetype: 'code_puzzle',
    attributes: ['analytical', 'mathAptitude', 'memory'],
    skin: 'computer_room',
    advert: 'Programmers wanted. Logical minds; no experience of computers necessary (nobody has any).',
    opens: { majors: ['stem', 'engineering'], focus: ['maths', 'sciences'] },
  },
  {
    id: 'journalist',
    titles: ['Cub reporter', 'Reporter', 'Editor'],
    minAge: 18,
    qualification: 2,
    wage: [0.8, 1.2, 1.9],
    archetype: 'source_verification',
    attributes: ['languageAptitude', 'networking', 'analytical'],
    skin: 'newsroom',
    advert: 'Reporter wanted for a busy newsroom. Shorthand an advantage; nerve essential.',
    opens: { majors: ['media', 'politics'], clubs: ['student_paper'], focus: ['humanities'] },
  },
  {
    id: 'producer',
    titles: ['Runner', 'Producer', 'Executive producer'],
    minAge: 18,
    qualification: 2,
    wage: [0.6, 1.3, 2.5],
    archetype: 'order_juggling',
    attributes: ['creativity', 'networking', 'stressTolerance'],
    skin: 'tv_studio',
    advert: 'Runner for a television production company. Fetch, carry, learn.',
    opens: { majors: ['media'], clubs: ['drama', 'film'] },
  },
  {
    id: 'athlete',
    titles: ['Academy player', 'Professional', 'Club captain'],
    minAge: 16,
    qualification: 0,
    wage: [0.6, 2.0, 6.0],
    archetype: 'athletic_match',
    attributes: ['fitness', 'coordination', 'stamina'],
    skin: 'training_ground',
    advert: 'Trial offer: athletics, cricket, boxing, whatever you are best at. Scouts have been watching.',
    opens: { sportLevel: 4 },
  },
  {
    id: 'coach',
    titles: ['Assistant coach', 'Coach / physio', 'Head of performance'],
    minAge: 18,
    qualification: 2,
    wage: [0.8, 1.1, 1.6],
    archetype: 'training_circuit',
    attributes: ['fitness', 'empathy', 'publicSpeaking'],
    skin: 'training_ground',
    advert: 'Coaching and physiotherapy staff for a sports club.',
    opens: { majors: ['sports_science'], sportLevel: 3 },
  },
  {
    id: 'electrician',
    titles: ['Apprentice electrician', 'Electrician', 'Master electrician'],
    minAge: 16,
    qualification: 0,
    wage: [0.6, 1.1, 1.5],
    archetype: 'node_logic',
    attributes: ['coordination', 'analytical', 'stamina'],
    skin: 'electrical_trade',
    advert: 'Apprentice electrician. Day release to college; tools provided.',
    opens: { tracks: ['vocational', 'apprenticeship'], focus: ['technical'] },
  },
  {
    id: 'mechanic',
    titles: ['Apprentice mechanic', 'Mechanic', 'Garage owner'],
    minAge: 16,
    qualification: 0,
    wage: [0.6, 1.0, 1.4],
    archetype: 'diagnostic_puzzle',
    attributes: ['coordination', 'strength', 'analytical'],
    skin: 'garage',
    advert: 'Apprentice wanted for a busy garage. Must not mind oil.',
    opens: { tracks: ['vocational', 'apprenticeship'], focus: ['technical'] },
  },
  {
    id: 'estate_agent',
    titles: ['Junior negotiator', 'Estate agent', 'Branch manager'],
    minAge: 18,
    qualification: 1,
    wage: [0.65, 1.0, 1.55],
    archetype: 'negotiation',
    attributes: ['charisma', 'assertiveness', 'networking'],
    skin: 'office_ledgers',
    advert: 'Negotiator wanted for a busy high-street agency. Commission, a company car and Saturdays.',
  },
];

export const careerById = (id: string): CareerDef | undefined => CAREERS.find((c) => c.id === id);
