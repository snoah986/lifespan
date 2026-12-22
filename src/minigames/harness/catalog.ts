/**
 * The games and skins the shared harness can open.
 *
 * One entry per registered minigame, with the same job/skin ids their own previews use. The catalog
 * is pure metadata: no DOM, no module imports, so tests can walk every skin without booting a game.
 */
import { MinigameInputSchema, type Intensity, type MinigameInput } from '../types';
import type { VisibleAttributeId } from '../../engine/attributes';

export interface HarnessSkin {
  readonly id: string;
  readonly jobId: string;
  readonly label: string;
  readonly palette: string;
  readonly year: number;
}

export interface HarnessGame {
  readonly archetype: string;
  readonly moduleId: string;
  readonly name: string;
  readonly blurb: string;
  readonly pointer: boolean;
  readonly attributes: Partial<Record<VisibleAttributeId, number>>;
  readonly skins: readonly HarnessSkin[];
}

export const TARGET_DURATIONS = [30, 75, 150] as const;
export type TargetDuration = (typeof TARGET_DURATIONS)[number];
export const HARNESS_INTENSITIES = ['minimal', 'standard', 'intense'] as const;

const COMMON_ATTRIBUTES: Partial<Record<VisibleAttributeId, number>> = {
  coordination: 13,
  charisma: 13,
  stressTolerance: 13,
  analytical: 13,
  memory: 13,
  resilience: 13,
  empathy: 13,
};

function skins(entries: ReadonlyArray<Omit<HarnessSkin, 'year'> & { year?: number }>): HarnessSkin[] {
  return entries.map((entry) => ({
    ...entry,
    year: entry.year ?? Number(/(19|20)[0-9]{2}/.exec(entry.id)?.[0] ?? '1960'),
  }));
}

export const HARNESS_GAMES: readonly HarnessGame[] = [
  {
    archetype: 'conveyor_rhythm',
    moduleId: 'factory_conveyor',
    name: 'Factory Conveyor',
    blurb: 'PixiJS belt line: bin, pass or scrap items before the shift ends.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, stamina: 13 },
    skins: skins([
      { id: 'conveyor_factory_1970s', jobId: 'factory_worker', label: 'Line operative', palette: '1970s' },
      { id: 'conveyor_factory_1990s', jobId: 'factory_worker', label: 'Line operative', palette: '1990s' },
      { id: 'conveyor_factory_2010s', jobId: 'factory_worker', label: 'Line operative', palette: '2010s' },
      { id: 'lab_practical_2010s', jobId: 'engineering_student', label: 'Engineering student', palette: '2010s' },
    ]),
  },
  {
    archetype: 'order_juggling',
    moduleId: 'order_juggling',
    name: 'Order Juggling',
    blurb: 'Tickets, timers and a queue: keep the counter moving without burning it.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, stamina: 13 },
    skins: skins([
      { id: 'shop_counter_1970s', jobId: 'shop_assistant', label: 'Shop assistant', palette: '1970s' },
      { id: 'cafe_kitchen_1950s', jobId: 'waitress', label: 'Counter hand', palette: '1950s' },
      { id: 'hospital_ward_1960s', jobId: 'nurse', label: 'Staff nurse', palette: '1960s' },
      { id: 'exam_revision_1950s', jobId: 'student', label: 'Student revising', palette: '1950s' },
      { id: 'sports_day_1960s', jobId: 'sports_coach', label: 'PE coach', palette: '1960s' },
      { id: 'world_tour_1980s', jobId: 'tour_manager', label: 'Tour manager', palette: '1980s' },
    ]),
  },
  {
    archetype: 'evidence_builder',
    moduleId: 'evidence_builder',
    name: 'Evidence Builder',
    blurb: 'Link contradictory documents into a case before the room closes.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, languageAptitude: 13, mathAptitude: 12 },
    skins: skins([
      { id: 'office_ledgers_1950s', jobId: 'office_clerk', label: 'Office clerk', palette: '1950s' },
      { id: 'police_caseboard_1950s', jobId: 'detective', label: 'Detective', palette: '1950s' },
      { id: 'court_brief_1950s', jobId: 'barrister', label: 'Barrister', palette: '1950s' },
      { id: 'newsroom_factcheck_1950s', jobId: 'journalist', label: 'Reporter', palette: '1950s' },
      { id: 'dissertation_1960s', jobId: 'postgrad', label: 'Postgraduate', palette: '1960s' },
      { id: 'forensic_coverup_1980s', jobId: 'forensic_analyst', label: 'Forensic analyst', palette: '1980s' },
    ]),
  },
  {
    archetype: 'route_optimiser',
    moduleId: 'route_optimiser',
    name: 'Route Optimiser',
    blurb: 'Street-grid dispatch: collect, deliver and keep enough fuel for the last stop.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, stamina: 12 },
    skins: skins([
      { id: 'taxi_rank_1950s', jobId: 'taxi_driver', label: 'Cab driver', palette: '1950s' },
      { id: 'courier_run_1950s', jobId: 'courier', label: 'Courier', palette: '1950s' },
      { id: 'ambulance_control_1950s', jobId: 'paramedic', label: 'Paramedic', palette: '1950s' },
      { id: 'freight_yard_1950s', jobId: 'lorry_driver', label: 'Lorry driver', palette: '1950s' },
      { id: 'school_sports_day_1960s', jobId: 'sports_coach', label: 'PE coach', palette: '1960s' },
      { id: 'getaway_run_1970s', jobId: 'getaway_driver', label: 'Wheelman', palette: '1970s' },
    ]),
  },
  {
    archetype: 'negotiation',
    moduleId: 'negotiation',
    name: 'Negotiation',
    blurb: 'Leverage and patience: read hidden priorities and close before they walk.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, publicSpeaking: 13 },
    skins: skins([
      { id: 'classroom_1950s', jobId: 'teacher', label: 'Teacher', palette: '1950s' },
      { id: 'union_1970s', jobId: 'docker', label: 'Docker', palette: '1970s' },
      { id: 'deal_1980s', jobId: 'estate_agent', label: 'Estate agent', palette: '1980s' },
      { id: 'diplomacy_1960s', jobId: 'diplomat', label: 'Diplomat', palette: '1960s' },
      { id: 'school_debate_1950s', jobId: 'student_debater', label: 'Student debater', palette: '1950s' },
      { id: 'campus_union_1960s', jobId: 'student_union_officer', label: 'Union officer', palette: '1960s' },
      { id: 'fence_deal_1970s', jobId: 'fence', label: 'Fence', palette: '1970s' },
      { id: 'record_label_1980s', jobId: 'label_executive', label: 'Label executive', palette: '1980s' },
    ]),
  },
  {
    archetype: 'crisis_control',
    moduleId: 'crisis_control',
    name: 'Crisis Control',
    blurb: 'Risk versus exposure: dispatch crews across escalating incidents before the room breaks.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 14 },
    skins: skins([
      { id: 'crime_1950s', jobId: 'gangster', label: 'Gangster', palette: '1950s' },
      { id: 'fame_1960s', jobId: 'actor', label: 'Actor', palette: '1960s' },
      { id: 'military_1970s', jobId: 'officer', label: 'Officer', palette: '1970s' },
      { id: 'executive_1980s', jobId: 'executive', label: 'Executive', palette: '1980s' },
      { id: 'raid_containment_1970s', jobId: 'fixer', label: 'Fixer', palette: '1970s' },
      { id: 'pr_meltdown_2000s', jobId: 'publicist', label: 'Publicist', palette: '2000s' },
    ]),
  },
  {
    archetype: 'market_terminal',
    moduleId: 'market_terminal',
    name: 'Market Terminal',
    blurb: 'Candles, spreads and private stakes: trade three asset books without blowing the account.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 15, stressTolerance: 14 },
    skins: skins([
      { id: 'equities_desk_1980s', jobId: 'equity_trader', label: 'Equity desk', palette: '1980s' },
      { id: 'venture_deal_2010s', jobId: 'private_equity_scout', label: 'Private equity scout', palette: '2010s' },
      { id: 'memecoin_desk_2020s', jobId: 'degen_trader', label: 'Degen trader', palette: '2020s' },
    ]),
  },
  {
    archetype: 'heist_ops',
    moduleId: 'heist_ops',
    name: 'Heist Ops',
    blurb: 'Crews, floorplans and response clocks: street crime, vaults, laundering or the case file.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, coordination: 15, analytical: 15, stressTolerance: 14 },
    skins: skins([
      { id: 'street_hustle_1970s', jobId: 'street_hustler', label: 'Street operator', palette: '1970s' },
      { id: 'syndicate_heist_1980s', jobId: 'crew_leader', label: 'Crew lead', palette: '1980s' },
      { id: 'turf_launder_1990s', jobId: 'money_mover', label: 'Money mover', palette: '1990s' },
      { id: 'detective_case_2010s', jobId: 'detective', label: 'Detective', palette: '2010s' },
      { id: 'prison_break_1990s', jobId: 'inmate', label: 'Escape crew', palette: '1990s' },
      { id: 'yard_contraband_1990s', jobId: 'yard_fixer', label: 'Yard fixer', palette: '1990s' },
    ]),
  },
  {
    archetype: 'courtroom_trial',
    moduleId: 'courtroom_trial',
    name: 'Courtroom Trial',
    blurb: 'Objection windows and witness pressure: build a record that moves the jury.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 15, publicSpeaking: 15, stressTolerance: 14 },
    skins: skins([
      { id: 'criminal_trial_1950s', jobId: 'barrister', label: 'Defence counsel', palette: '1950s' },
      { id: 'prosecution_brief_1980s', jobId: 'prosecutor', label: 'Prosecuting counsel', palette: '1980s' },
      { id: 'civil_negligence_2010s', jobId: 'solicitor', label: 'Civil-regulatory advocate', palette: '2010s' },
      { id: 'parole_board_2020s', jobId: 'probation_officer', label: "Prisoner's advocate", palette: '2020s' },
      { id: 'prison_appeal_1990s', jobId: 'appeal_counsel', label: 'Appeal counsel', palette: '1990s' },
    ]),
  },
  {
    archetype: 'live_performance',
    moduleId: 'live_performance',
    name: 'Live Performance',
    blurb: 'Hype, composure and stamina: hit the cue window or gamble on a showstopper.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, charisma: 15, stamina: 14, stressTolerance: 14 },
    skins: skins([
      { id: 'concert_tour_1980s', jobId: 'musician', label: 'Headliner', palette: '1980s' },
      { id: 'film_shoot_1960s', jobId: 'actor', label: 'Lead actor', palette: '1960s' },
      { id: 'championship_final_1980s', jobId: 'athlete', label: 'Playmaker', palette: '1980s' },
      { id: 'talk_show_2000s', jobId: 'host', label: 'Broadcast host', palette: '2000s' },
      { id: 'election_debate_2010s', jobId: 'candidate', label: 'Candidate', palette: '2010s' },
    ]),
  },
  {
    archetype: 'live_arena',
    moduleId: 'live_arena',
    name: 'Live Arena',
    blurb: 'Club to stadium, studio to town hall: ride the crowd, protect composure and time the big swing.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, charisma: 15, stamina: 15, stressTolerance: 14 },
    skins: skins([
      { id: 'concert_tour_2020s', jobId: 'musician', label: 'Headliner', palette: '2020s' },
      { id: 'film_broadcast_2010s', jobId: 'actor', label: 'Lead / host', palette: '2010s' },
      { id: 'pro_match_1980s', jobId: 'athlete', label: 'Playmaker', palette: '1980s' },
      { id: 'election_debate_2020s', jobId: 'candidate', label: 'Candidate', palette: '2020s' },
    ]),
  },
  {
    archetype: 'interrogation_vetting',
    moduleId: 'interrogation_vetting',
    name: 'Interrogation & Vetting',
    blurb: 'Keep the story straight: answer, deflect or bluff while the investigator tests the proof.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 15, stressTolerance: 15, memory: 14 },
    skins: skins([
      { id: 'police_interview_1950s', jobId: 'solicitor', label: 'Duty solicitor', palette: '1950s' },
      { id: 'dv_vetting_2010s', jobId: 'vetting_officer', label: 'Vetting officer', palette: '2010s' },
      { id: 'press_sting_2000s', jobId: 'publicist', label: 'Media target', palette: '2000s' },
      { id: 'backroom_lobby_2010s', jobId: 'party_whip', label: 'Party whip', palette: '2010s' },
      { id: 'parole_board_1990s', jobId: 'resettlement_officer', label: "Applicant's advocate", palette: '1990s' },
    ]),
  },
  {
    archetype: 'swipe_moment',
    moduleId: 'swipe_moment',
    name: 'Swipe Moment',
    blurb: 'One chance in a big match: draw the shot, the pass or the free kick, and watch them react.',
    pointer: true,
    attributes: { coordination: 13, stressTolerance: 13 },
    skins: skins([
      { id: 'football_park', jobId: 'footballer', label: 'Edge of the box', palette: '1960s', year: 1962 },
      { id: 'football_stadium', jobId: 'footballer', label: 'Edge of the box', palette: '1990s', year: 1994 },
    ]),
  },
  {
    archetype: 'athletic_match',
    moduleId: 'athletic_match',
    name: 'Athletic Match',
    blurb: 'Timing and energy: hit the zone, spend energy and breathe between efforts.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, stamina: 13, fitness: 13 },
    skins: skins([
      { id: 'sprint_track_1950s', jobId: 'athlete', label: 'Sprinter', palette: '1950s' },
      { id: 'boxing_ring_1960s', jobId: 'boxer', label: 'Boxer', palette: '1960s' },
      { id: 'field_event_1970s', jobId: 'athlete', label: 'Field athlete', palette: '1970s' },
      { id: 'distance_race_1980s', jobId: 'runner', label: 'Distance runner', palette: '1980s' },
      { id: 'sprint_meet_2000s', jobId: 'athlete', label: 'Track sprinter', palette: '2000s' },
      { id: 'boxing_night_2020s', jobId: 'boxer', label: 'Boxing bout', palette: '2020s' },
    ]),
  },
  {
    archetype: 'training_circuit',
    moduleId: 'training_circuit',
    name: 'Training Circuit',
    blurb: 'Pace, form and rest: choose your effort each beat and finish with something left.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, stamina: 13, fitness: 13 },
    skins: skins([
      { id: 'training_ground_1950s', jobId: 'athlete', label: 'Academy training', palette: '1950s' },
      { id: 'boot_camp_1960s', jobId: 'recruit', label: 'Army boot camp', palette: '1960s' },
      { id: 'gym_circuit_1970s', jobId: 'boxer', label: 'Boxing gym circuit', palette: '1970s' },
      { id: 'pre_season_1980s', jobId: 'athlete', label: 'Pre-season training', palette: '1980s' },
      { id: 'fitness_class_2000s', jobId: 'fitness_instructor', label: 'Health club circuit', palette: '2000s' },
      { id: 'squad_training_2020s', jobId: 'coach', label: 'Squad session', palette: '2020s' },
    ]),
  },
  {
    archetype: 'precision_timing',
    moduleId: 'precision_timing',
    name: 'Precision Timing',
    blurb: 'Steady hand, narrow band: steer the needle, brace the tremor and commit before the hand tires.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES },
    skins: skins([
      { id: 'surgery_theatre_1950s', jobId: 'surgeon', label: 'Surgeon', palette: '1950s' },
      { id: 'craft_bench_1960s', jobId: 'joiner', label: 'Joiner', palette: '1960s' },
      { id: 'machining_shop_1970s', jobId: 'machinist', label: 'Machinist', palette: '1970s' },
      { id: 'craft_watch_1980s', jobId: 'watchmaker', label: 'Watchmaker', palette: '1980s' },
      { id: 'electronics_bench_2000s', jobId: 'technician', label: 'Electronics technician', palette: '2000s' },
      { id: 'surgery_theatre_2020s', jobId: 'surgeon', label: 'Surgeon', palette: '2020s' },
    ]),
  },
  {
    archetype: 'diagnostic_puzzle',
    moduleId: 'diagnostic_puzzle',
    name: 'Diagnostic Puzzle',
    blurb: 'Read the symptoms, pick the tests that narrow the causes and commit a diagnosis before the clock runs down.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 15, memory: 14 },
    skins: skins([
      { id: 'garage_bay_1950s', jobId: 'mechanic', label: 'Motor mechanic', palette: '1950s' },
      { id: 'radio_shop_1960s', jobId: 'radio_repairer', label: 'Radio repairer', palette: '1960s' },
      { id: 'clinic_room_1970s', jobId: 'doctor', label: 'House doctor', palette: '1970s' },
      { id: 'hospital_ward_1980s', jobId: 'doctor', label: 'Registrar', palette: '1980s' },
      { id: 'helpdesk_1990s', jobId: 'it_technician', label: 'IT technician', palette: '1990s' },
      { id: 'clinic_2020s', jobId: 'doctor', label: 'Clinic lead', palette: '2020s' },
    ]),
  },
  {
    archetype: 'surveillance_monitor',
    moduleId: 'surveillance_monitor',
    name: 'Surveillance Monitor',
    blurb: 'Watch four feeds, flag real incidents and dismiss routine activity before the countdown clears.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES },
    skins: skins([
      { id: 'factory_line_1950s', jobId: 'foreman', label: 'Line foreman', palette: '1950s' },
      { id: 'signal_box_1960s', jobId: 'signal_operator', label: 'Signal operator', palette: '1960s' },
      { id: 'cctv_room_1980s', jobId: 'security_guard', label: 'Security guard', palette: '1980s' },
      { id: 'customs_desk_1990s', jobId: 'customs_officer', label: 'Customs officer', palette: '1990s' },
      { id: 'network_ops_2000s', jobId: 'operations_analyst', label: 'Operations analyst', palette: '2000s' },
      { id: 'security_desk_2020s', jobId: 'security_officer', label: 'Security officer', palette: '2020s' },
    ]),
  },
  {
    archetype: 'placement_puzzle',
    moduleId: 'placement_puzzle',
    name: 'Placement Puzzle',
    blurb: 'Pack the bay under rules: fragile pieces stay clear above, heavy pieces sit on the floor.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES },
    skins: skins([
      { id: 'warehouse_loading_1950s', jobId: 'warehouse_hand', label: 'Warehouse hand', palette: '1950s' },
      { id: 'shop_window_1960s', jobId: 'window_dresser', label: 'Window dresser', palette: '1960s' },
      { id: 'composing_room_1970s', jobId: 'typesetter', label: 'Typesetter', palette: '1970s' },
      { id: 'circuit_board_1980s', jobId: 'electronics_assembler', label: 'Electronics assembler', palette: '1980s' },
      { id: 'cargo_packing_1990s', jobId: 'freight_handler', label: 'Freight handler', palette: '1990s' },
      { id: 'display_staging_2020s', jobId: 'display_designer', label: 'Display designer', palette: '2020s' },
    ]),
  },
  {
    archetype: 'source_verification',
    moduleId: 'source_verification',
    name: 'Source Verification',
    blurb: 'Weigh a claim against three exhibits: pick the decisive record, or say none settles it.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES },
    skins: skins([
      { id: 'press_desk_1950s', jobId: 'journalist', label: 'Fact-checker', palette: '1950s' },
      { id: 'police_records_1960s', jobId: 'police_clerk', label: 'Records clerk', palette: '1960s' },
      { id: 'archive_room_1970s', jobId: 'archivist', label: 'Archivist', palette: '1970s' },
      { id: 'audit_office_1980s', jobId: 'auditor', label: 'Auditor', palette: '1980s' },
      { id: 'archive_records_1990s', jobId: 'records_officer', label: 'Records officer', palette: '1990s' },
      { id: 'compliance_desk_2020s', jobId: 'compliance_officer', label: 'Compliance officer', palette: '2020s' },
    ]),
  },
  {
    archetype: 'resource_management',
    moduleId: 'resource_management',
    name: 'Resource Management',
    blurb: 'Scarce stock, three loud needs: allocate units, serve urgent demand and keep a reserve for the next beat.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES },
    skins: skins([
      { id: 'corner_shop_1950s', jobId: 'shopkeeper', label: 'Shopkeeper', palette: '1950s' },
      { id: 'farm_harvest_1960s', jobId: 'farmer', label: 'Farmer', palette: '1960s' },
      { id: 'ward_supplies_1970s', jobId: 'nurse', label: 'Ward sister', palette: '1970s' },
      { id: 'depot_loading_1980s', jobId: 'storekeeper', label: 'Storekeeper', palette: '1980s' },
      { id: 'control_room_2000s', jobId: 'controller', label: 'Network controller', palette: '2000s' },
      { id: 'control_room_2020s', jobId: 'controller', label: 'Control room operator', palette: '2020s' },
    ]),
  },
  {
    archetype: 'node_logic',
    moduleId: 'node_logic',
    name: 'Node Logic',
    blurb: 'Fuse-board wiring: switch wires on to feed every load from the mains without overloading a wire.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 14, coordination: 13 },
    skins: skins([
      { id: 'electrician_workshop_1950s', jobId: 'electrician', label: "Electrician's mate", palette: '1950s' },
      { id: 'theatre_electrics_1960s', jobId: 'theatre_electrician', label: 'Theatre electrician', palette: '1960s' },
      { id: 'substation_engineer_1970s', jobId: 'power_engineer', label: 'Power engineer', palette: '1970s' },
      { id: 'mill_maintenance_1980s', jobId: 'maintenance_electrician', label: 'Maintenance electrician', palette: '1980s' },
      { id: 'site_electrician_2000s', jobId: 'site_electrician', label: 'Site electrician', palette: '2000s' },
      { id: 'server_floor_2020s', jobId: 'data_centre_engineer', label: 'Data centre engineer', palette: '2020s' },
    ]),
  },
  {
    archetype: 'legal_argument',
    moduleId: 'legal_argument',
    name: 'Legal Argument',
    blurb: 'Match the right point of law and the right piece of evidence to each challenge before the clock runs out.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 14, publicSpeaking: 14, languageAptitude: 13 },
    skins: skins([
      { id: 'magistrates_1950s', jobId: 'solicitor', label: 'Duty solicitor', palette: '1950s' },
      { id: 'legal_aid_1970s', jobId: 'solicitor', label: 'Legal aid solicitor', palette: '1970s' },
      { id: 'commercial_1980s', jobId: 'barrister', label: 'Commercial counsel', palette: '1980s' },
      { id: 'tribunal_2000s', jobId: 'solicitor', label: 'Employment lawyer', palette: '2000s' },
      { id: 'digital_2020s', jobId: 'solicitor', label: 'Data lawyer', palette: '2020s' },
    ]),
  },
  {
    archetype: 'code_puzzle',
    moduleId: 'code_puzzle',
    name: 'Code Puzzle',
    blurb: 'Order a short program by hand: every line runs in turn and prints the target output.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, analytical: 14, mathAptitude: 13 },
    skins: skins([
      { id: 'punch_room_1950s', jobId: 'key_punch_operator', label: 'Card punch operator', palette: '1950s' },
      { id: 'mainframe_terminal_1960s', jobId: 'computer_operator', label: 'Mainframe operator', palette: '1960s' },
      { id: 'micro_desk_1980s', jobId: 'programmer', label: 'Home computer programmer', palette: '1980s' },
      { id: 'office_pc_1990s', jobId: 'it_support', label: 'Office IT support', palette: '1990s' },
      { id: 'web_studio_2000s', jobId: 'web_developer', label: 'Web developer', palette: '2000s' },
      { id: 'laptop_2020s', jobId: 'software_engineer', label: 'Software engineer', palette: '2020s' },
    ]),
  },
  {
    archetype: 'music_composition',
    moduleId: 'music_composition',
    name: 'Music Composition',
    blurb: 'Build a short tune part by part: match each phrase to the shape and range the brief asks for.',
    pointer: true,
    attributes: { ...COMMON_ATTRIBUTES, creativity: 14, coordination: 13 },
    skins: skins([
      { id: 'dance_hall_1950s', jobId: 'musician', label: 'Dance band arranger', palette: '1950s' },
      { id: 'beat_group_1960s', jobId: 'musician', label: 'Beat group songwriter', palette: '1960s' },
      { id: 'session_1970s', jobId: 'session_musician', label: 'Session arranger', palette: '1970s' },
      { id: 'synth_studio_1980s', jobId: 'songwriter', label: 'Synth pop writer', palette: '1980s' },
      { id: 'studio_demo_2000s', jobId: 'producer', label: 'Studio producer', palette: '2000s' },
      { id: 'bedroom_producer_2020s', jobId: 'producer', label: 'Bedroom producer', palette: '2020s' },
    ]),
  },
];

export function findHarnessGame(archetype: string): HarnessGame | undefined {
  return HARNESS_GAMES.find((game) => game.archetype === archetype);
}

export function findHarnessSkin(game: HarnessGame, skinId: string): HarnessSkin {
  return game.skins.find((skin) => skin.id === skinId) ?? game.skins[0]!;
}

export interface HarnessInputOptions {
  readonly intensity: Intensity;
  readonly difficulty: number;
  readonly targetDurationSec: number;
  readonly mastery?: number;
}

/** Build the exact input a session uses; stable session ids keep manual runs repeatable. */
export function buildHarnessInput(
  game: HarnessGame,
  skinId: string,
  options: HarnessInputOptions,
): MinigameInput {
  const skin = findHarnessSkin(game, skinId);
  const difficulty = Math.min(1, Math.max(0, options.difficulty));
  return MinigameInputSchema.parse({
    sessionId: `harness-${game.archetype}-${skin.id}-${options.intensity}-${Math.round(difficulty * 100)}-${options.targetDurationSec}`,
    archetype: game.archetype,
    skin: { id: skin.id, jobId: skin.jobId, label: skin.label, palette: skin.palette },
    intensity: options.intensity,
    difficulty,
    year: skin.year,
    city: 'london',
    attributes: game.attributes,
    mastery: options.mastery ?? 4,
    targetDurationSec: options.targetDurationSec,
    params: {},
  });
}
