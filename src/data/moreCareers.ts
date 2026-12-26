/**
 * Forty-four more ways to earn a living. Pay is modelled, not sourced: see
 * docs/research/PAY.md. A job with no game that honestly fits it is worked without one.
 */
import type { VisibleAttributeId } from '../engine/attributes';
import type { MinigameArchetype } from '../minigames/types';
import type { CareerDef, QualificationLevel } from './careers';

/** No game fits it yet, and no folder in src/minigames answers to this, so the work screen offers none. */
const NO_GAME: MinigameArchetype = 'crisis_control';
interface More { game?: [MinigameArchetype, string]; years?: { from?: number; to?: number }; opens?: CareerDef['opens']; shiftStartMinute?: number; /** Pay in America and Germany against Britain. */ abroad?: readonly [us: number, de: number] }
const job = (id: string, titles: readonly [string, string, string], minAge: number, qualification: QualificationLevel, wage: readonly [number, number, number], attributes: readonly VisibleAttributeId[], advert: string, more: More = {}): CareerDef => ({
  id, titles, minAge, qualification, wage, attributes, advert, archetype: more.game?.[0] ?? NO_GAME, skin: more.game?.[1] ?? id,
  ...(more.years ? { years: more.years } : {}), ...(more.opens ? { opens: more.opens } : {}), ...(more.shiftStartMinute !== undefined ? { shiftStartMinute: more.shiftStartMinute } : {}), ...(more.abroad ? { abroad: more.abroad } : {}),
});
const TRADE = { tracks: ['vocational', 'apprenticeship'], focus: ['technical'] };

export const MORE_CAREERS: readonly CareerDef[] = [
  // ---- When somebody rings for help
  job('police_officer', ['Probationary officer', 'Police officer', 'Sergeant'], 18, 1, [0.82, 1.18, 1.5], ['assertiveness', 'stressTolerance', 'empathy'], 'Can you keep your head while somebody shouts at it? Uniform provided.', { shiftStartMinute: 420, abroad: [1.1, 0.95] }),
  job('firefighter', ['Recruit firefighter', 'Firefighter', 'Crew commander'], 18, 0, [0.78, 1.04, 1.25], ['strength', 'stamina', 'stressTolerance'], 'Must be able to carry a stranger down a ladder. Must be willing to clean the engine first.', { shiftStartMinute: 420, game: ['route_optimiser', 'fire_engine'] }),
  job('paramedic', ['Ambulance attendant', 'Paramedic', 'Senior paramedic'], 18, 1, [0.72, 1.12, 1.4], ['stressTolerance', 'empathy', 'coordination'], 'Ambulance crew wanted. You will see the inside of every stairwell in the city.', { shiftStartMinute: 420, game: ['route_optimiser', 'ambulance'], abroad: [0.72, 0.85] }),
  job('prison_officer', ['Trainee prison officer', 'Prison officer', 'Custodial manager'], 20, 0, [0.76, 0.96, 1.2], ['assertiveness', 'stressTolerance', 'empathy'], 'Firm, fair and hard to shock. The keys are heavier than they look.'),
  job('security_guard', ['Night guard', 'Security officer', 'Site supervisor'], 18, 0, [0.62, 0.7, 0.9], ['stamina', 'stressTolerance', 'assertiveness'], 'Night guard for an office block. Bring a book. Bring two.', { shiftStartMinute: 1320 }),
  // ---- On the road, the rails and in the air
  job('postal_worker', ['Relief postal worker', 'Postal worker', 'Delivery office manager'], 16, 0, [0.7, 0.86, 1.12], ['stamina', 'memory', 'fitness'], 'Early start, long walk, home by two. Must get on with dogs.', { shiftStartMinute: 360, game: ['route_optimiser', 'post_round'] }),
  job('courier', ['Delivery rider', 'Courier', 'Depot supervisor'], 18, 0, [0.55, 0.74, 0.98], ['coordination', 'stamina', 'stressTolerance'], 'Paid by the drop. The rain is not our department.', { shiftStartMinute: 480, game: ['route_optimiser', 'courier_round'], years: { from: 1980 } }),
  job('taxi_driver', ['Night driver', 'Taxi driver', 'Fleet owner'], 21, 0, [0.66, 0.9, 1.4], ['memory', 'charisma', 'stressTolerance'], 'Drivers wanted. You will hear everything and repeat none of it.', { shiftStartMinute: 1080, game: ['route_optimiser', 'taxi_rank'] }),
  job('lorry_driver', ['Driver’s mate', 'Lorry driver', 'Transport manager'], 18, 0, [0.68, 0.96, 1.25], ['stamina', 'coordination', 'stressTolerance'], 'Long distance. Good company, if you like your own.', { shiftStartMinute: 360, game: ['route_optimiser', 'freight_haul'] }),
  job('train_driver', ['Trainee driver', 'Train driver', 'Driver manager'], 21, 1, [0.9, 1.6, 1.9], ['stressTolerance', 'memory', 'coordination'], 'Trainee drivers. Eighteen months to learn the road, and a lifetime of other people being late.', { shiftStartMinute: 300, abroad: [0.85, 0.75] }),
  job('airline_pilot', ['Second officer', 'First officer', 'Captain'], 21, 2, [1.1, 2.3, 4], ['stressTolerance', 'mathAptitude', 'coordination'], 'Cadet pilots. Perfect eyes, steady hands and a voice nobody could worry about.', { shiftStartMinute: 360, years: { from: 1948 }, abroad: [1.15, 1.05] }),
  job('cabin_crew', ['Cabin crew', 'Senior cabin crew', 'Cabin manager'], 18, 1, [0.6, 0.78, 1.05], ['charisma', 'empathy', 'stressTolerance'], 'See the world, mostly from the inside of a hotel near its airports.', { shiftStartMinute: 360, game: ['order_juggling', 'cabin_trolley'], years: { from: 1948 } }),
  job('driving_instructor', ['Trainee instructor', 'Driving instructor', 'Driving school owner'], 21, 0, [0.6, 0.86, 1.25], ['stressTolerance', 'empathy', 'publicSpeaking'], 'Nerve, patience and a second brake pedal.'),
  // ---- Food and drink
  job('chef', ['Kitchen porter', 'Chef', 'Head chef'], 16, 0, [0.6, 0.84, 1.35], ['coordination', 'creativity', 'stressTolerance'], 'Kitchen porter. Everybody in this kitchen started at that sink.', { shiftStartMinute: 600, game: ['order_juggling', 'restaurant_kitchen'] }),
  job('waiter', ['Trainee waiter', 'Waiter', 'Restaurant manager'], 16, 0, [0.52, 0.66, 1.05], ['memory', 'charisma', 'stamina'], 'Waiting staff. A good memory, a straight back and a face that gives nothing away.', { shiftStartMinute: 660, game: ['order_juggling', 'restaurant_floor'] }),
  job('bartender', ['Glass collector', 'Bartender', 'Pub landlord'], 18, 0, [0.52, 0.64, 1.1], ['charisma', 'memory', 'assertiveness'], 'Bar staff. Must know when to listen and when to call time.', { shiftStartMinute: 960, game: ['order_juggling', 'pub_bar'] }),
  job('baker', ['Bakery hand', 'Baker', 'Master baker'], 16, 0, [0.58, 0.8, 1.15], ['stamina', 'creativity', 'coordination'], 'Start at three in the morning. By breakfast you will smell better than anybody in the street.', { shiftStartMinute: 180, game: ['order_juggling', 'bakery_counter'] }),
  // ---- Made and mended by hand
  job('builder', ['Labourer', 'Builder', 'Site manager'], 16, 0, [0.72, 0.96, 1.6], ['strength', 'stamina', 'coordination'], 'Labourers wanted. Boots, back and a sense of humour.', { shiftStartMinute: 420, game: ['placement_puzzle', 'loading_site'] }),
  job('plumber', ['Apprentice plumber', 'Plumber', 'Master plumber'], 16, 0, [0.5, 1.06, 1.5], ['analytical', 'coordination', 'strength'], 'Apprentice plumber. You will never be short of work, or of stories.', { game: ['node_logic', 'plumbing_workshop'], opens: TRADE }),
  job('carpenter', ['Apprentice carpenter', 'Carpenter', 'Workshop owner'], 16, 0, [0.5, 0.95, 1.45], ['coordination', 'creativity', 'mathAptitude'], 'Apprentice. Measure twice. Then ask, and measure again.', { opens: TRADE, game: ['precision_timing', 'carpenter'] }),
  job('gardener', ['Garden hand', 'Gardener', 'Head gardener'], 16, 0, [0.56, 0.72, 1.02], ['stamina', 'creativity', 'strength'], 'Garden hand for a public park. The roses are named. The pigeons are known to us.'),
  job('hairdresser', ['Salon junior', 'Hairdresser', 'Salon owner'], 16, 0, [0.42, 0.62, 1.15], ['charisma', 'creativity', 'coordination'], 'Junior to sweep, wash and learn. You will be told things priests are not.', { game: ['precision_timing', 'hairdresser'] }),
  job('photographer', ['Darkroom assistant', 'Photographer', 'Studio owner'], 16, 0, [0.5, 0.8, 1.5], ['creativity', 'networking', 'charisma'], 'Weddings, babies and the occasional councillor. Own camera an advantage.'),
  job('graphic_designer', ['Studio junior', 'Designer', 'Art director'], 18, 1, [0.62, 0.95, 1.75], ['creativity', 'analytical', 'networking'], 'Junior for a busy studio. An eye, a scalpel hand and a high opinion of margins.', { game: ['placement_puzzle', 'layout_press'], opens: { majors: ['media'], clubs: ['drama', 'film', 'student_paper'], focus: ['arts', 'humanities'] } }),
  // ---- Kept going by people nobody thanks
  job('cleaner', ['Cleaner', 'Senior cleaner', 'Cleaning contractor'], 16, 0, [0.5, 0.58, 1], ['stamina', 'resilience', 'memory'], 'Office cleaners, five till nine. You will know a great deal about people you never meet.', { shiftStartMinute: 300 }),
  job('refuse_collector', ['Refuse loader', 'Refuse driver', 'Depot foreman'], 18, 0, [0.7, 0.85, 1.08], ['strength', 'stamina', 'resilience'], 'On the bins. Finished by one, and never bored.', { shiftStartMinute: 300, game: ['route_optimiser', 'freight_bins'] }),
  job('care_worker', ['Care assistant', 'Senior carer', 'Care home manager'], 18, 0, [0.55, 0.64, 1.1], ['empathy', 'stamina', 'resilience'], 'Kind people wanted. The pay is an apology.', { shiftStartMinute: 420 }),
  job('warehouse_worker', ['Picker', 'Forklift driver', 'Shift manager'], 16, 0, [0.62, 0.74, 1.1], ['stamina', 'strength', 'memory'], 'Pickers for a very large shed. Comfortable shoes are your own affair.', { shiftStartMinute: 360, game: ['placement_puzzle', 'warehouse_loading'] }),
  job('docker', ['Casual docker', 'Registered docker', 'Ganger'], 18, 0, [0.85, 1.12, 1.35], ['strength', 'stamina', 'assertiveness'], 'Be at the gate at a quarter to eight and hope somebody likes your face.', { shiftStartMinute: 465, game: ['placement_puzzle', 'dock_loading'], years: { to: 1980 } }),
  // ---- Behind a desk, and across a counter
  job('accountant', ['Trainee accountant', 'Accountant', 'Finance director'], 18, 2, [0.75, 1.4, 2.9], ['mathAptitude', 'analytical', 'memory'], 'Articled clerk. Three years of exams, then forty of being right quietly.', { opens: { majors: ['business', 'stem'], focus: ['maths'] }, abroad: [1.1, 1.05] }),
  job('bank_teller', ['Bank cashier', 'Personal banker', 'Bank manager'], 16, 1, [0.62, 0.82, 1.5], ['mathAptitude', 'memory', 'charisma'], 'Cashiers for the high-street branch. Accuracy to the penny; sympathy at your own discretion.', { shiftStartMinute: 540 }),
  job('call_centre', ['Call handler', 'Team leader', 'Centre manager'], 17, 0, [0.58, 0.74, 1.15], ['stressTolerance', 'charisma', 'empathy'], 'Do you like people? You will not need to for long.', { shiftStartMinute: 540, game: ['negotiation', 'call_floor'], years: { from: 1988 } }),
  job('it_support', ['Helpdesk junior', 'Support technician', 'IT manager'], 17, 1, [0.66, 0.95, 1.6], ['analytical', 'empathy', 'memory'], 'Helpdesk. It will usually be the plug. Never say that it was the plug.', { game: ['diagnostic_puzzle', 'it_helpdesk'], years: { from: 1985 }, abroad: [1.1, 1.05] }),
  job('librarian', ['Library assistant', 'Librarian', 'Chief librarian'], 18, 2, [0.58, 0.88, 1.25], ['memory', 'empathy', 'languageAptitude'], 'Library assistant. It is not quiet, and it is not about books. You will love it.'),
  job('translator', ['Junior translator', 'Translator', 'Conference interpreter'], 21, 2, [0.75, 1.05, 1.8], ['languageAptitude', 'memory', 'stressTolerance'], 'Two languages, perfect. A third, for when they think you cannot hear.', { opens: { majors: ['politics'], focus: ['languages', 'humanities'] } }),
  job('architect', ['Architectural assistant', 'Architect', 'Senior partner'], 21, 3, [0.78, 1.25, 2.1], ['creativity', 'mathAptitude', 'networking'], 'Assistant for a small practice. Seven years’ training, after which you may design a porch.', { opens: { majors: ['engineering', 'media', 'stem'] } }),
  // ---- Looking after people, and animals
  job('social_worker', ['Trainee social worker', 'Social worker', 'Team manager'], 21, 3, [0.82, 1.08, 1.45], ['empathy', 'stressTolerance', 'assertiveness'], 'Every door you knock on would rather you had not. Some of them will thank you in twenty years.'),
  job('midwife', ['Student midwife', 'Midwife', 'Head of midwifery'], 18, 2, [0.5, 1.12, 1.55], ['empathy', 'stressTolerance', 'stamina'], 'The best job in the building, at the worst hours in the day.', { abroad: [1.45, 0.9] }),
  job('pharmacist', ['Trainee pharmacist', 'Pharmacist', 'Pharmacy owner'], 21, 3, [0.8, 1.4, 2.1], ['memory', 'analytical', 'empathy'], 'Can you read a doctor’s handwriting? Can you tell the doctor?', { opens: { majors: ['medicine', 'stem'] }, abroad: [1.4, 1.05] }),
  job('dentist', ['Dental associate', 'Dentist', 'Practice owner'], 23, 3, [1.25, 2.1, 3.2], ['coordination', 'empathy', 'stressTolerance'], 'Associate for a busy practice. Nobody is ever pleased to see you, and it is not personal.', { opens: { majors: ['medicine'] }, abroad: [1.25, 1.1] }),
  job('vet', ['New graduate vet', 'Vet', 'Practice partner'], 23, 3, [0.95, 1.35, 2], ['empathy', 'intelligence', 'coordination'], 'Small animals, large owners. A degree and a strong left hook with a thermometer.', { game: ['precision_timing', 'vet'], opens: { majors: ['medicine', 'stem'] }, abroad: [1.2, 0.95] }),
  job('undertaker', ['Pall-bearer', 'Funeral director', 'Family firm owner'], 18, 0, [0.6, 0.88, 1.35], ['empathy', 'publicSpeaking', 'stressTolerance'], 'A dark suit, a steady walk and the sense to say very little.'),
  // ---- What we know, and what comes next
  job('scientist', ['Research assistant', 'Research scientist', 'Head of laboratory'], 21, 3, [0.82, 1.2, 2], ['intelligence', 'analytical', 'resilience'], 'Research assistant, two-year contract. The contract after that is a matter of faith.', { opens: { majors: ['stem', 'medicine', 'engineering'] }, abroad: [1.2, 1.1] }),
  job('robot_technician', ['Machine minder', 'Robot technician', 'Head of machines'], 18, 1, [0.85, 1.25, 1.9], ['analytical', 'coordination', 'mathAptitude'], 'The machines do the work. Somebody has to do the machines.', { game: ['node_logic', 'machine_plant'], years: { from: 2031 } }),
];
