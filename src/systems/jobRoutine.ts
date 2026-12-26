/** Small, job-specific choices that make an ordinary work month feel like that particular job. */
import { registerActionHandler, resolveAction } from '../engine/actions';
import { pace, tooSoon } from '../engine/pace';
import { createRng } from '../engine/rng';
import { addMoney, clamp, weeklyWage, type Sim } from '../engine/sim';
import { log } from '../engine/events';
import { multiply } from '../engine/money';
import { CAREERS } from '../data/careers';
import { workBoss } from './career';
import { offSick } from './doctor';
import { healthConditionStopsWork } from './healthConditions';
import { streetInjuryStopsWork } from './injuries';
import { inPrison } from '../paths/paths';

export type JobRoutineKind = 'focus' | 'help' | 'learn' | 'extra' | 'flag';

interface RoutineProfile {
  focus: string;
  help: string;
  learn: string;
  extra: string;
  flag: string;
}

/** Specific enough to sound like the shift; effects stay shared and easy to learn. */
const ROUTINES: Record<string, RoutineProfile> = {
  factory_worker: { focus: 'Keep the line moving', help: 'Show the new starter the line', learn: 'Learn the awkward machine', extra: 'Cover the late run', flag: 'Flag a machine that is drifting' },
  shop_assistant: { focus: 'Take the busy till', help: 'Help a new starter with customers', learn: 'Learn the stock room properly', extra: 'Cover the late close', flag: 'Flag stock that keeps going missing' },
  office_clerk: { focus: 'Clear the backed-up files', help: 'Help a colleague meet the deadline', learn: 'Learn the new filing system', extra: 'Stay for the month-end rush', flag: 'Flag figures that do not add up' },
  bus_driver: { focus: 'Take the awkward route', help: 'Help a trainee learn the run', learn: 'Learn the diversions before they bite', extra: 'Cover a late service', flag: 'Report a stop that is not safe' },
  nurse: { focus: 'Take the busy bay', help: 'Help a new nurse settle in', learn: 'Practise the handover properly', extra: 'Cover a short-staffed shift', flag: 'Raise a concern about a patient' },
  teacher: { focus: 'Take the difficult class', help: 'Help a pupil who has fallen behind', learn: 'Try a new way to teach the lesson', extra: 'Cover an after-school club', flag: 'Raise a concern about a pupil' },
  lawyer: { focus: 'Prepare the difficult case', help: 'Help a colleague with a hearing', learn: 'Read up on a new area of law', extra: 'Stay for a late filing', flag: 'Point out a gap in the case papers' },
  doctor: { focus: 'Take the packed clinic', help: 'Help a junior through a busy round', learn: 'Review a tricky diagnosis', extra: 'Cover an extra clinic', flag: 'Raise a concern about a patient' },
  engineer: { focus: 'Solve the design snag', help: 'Check a colleague’s calculations', learn: 'Learn a better testing method', extra: 'Stay for the project deadline', flag: 'Flag a design risk early' },
  analyst: { focus: 'Check the numbers before the meeting', help: 'Help a teammate finish the report', learn: 'Learn a new way to test a forecast', extra: 'Stay for the market close', flag: 'Flag a figure that looks wrong' },
  programmer: { focus: 'Fix the bug nobody wants', help: 'Pair up with a newer developer', learn: 'Learn a tool the team needs', extra: 'Stay for the release', flag: 'Flag a risky change before it ships' },
  journalist: { focus: 'Get the hard story checked', help: 'Help a new reporter find a source', learn: 'Practise checking claims and records', extra: 'Cover the late edition', flag: 'Challenge a claim before it prints' },
  producer: { focus: 'Keep today’s shoot on track', help: 'Help a runner learn the set', learn: 'Learn the editing handover', extra: 'Stay for the late wrap', flag: 'Flag a problem with the call sheet' },
  athlete: { focus: 'Put in a proper training session', help: 'Help a younger player settle in', learn: 'Work on the weak part of your game', extra: 'Take an extra conditioning session', flag: 'Tell the coach about a knock' },
  coach: { focus: 'Run a sharper training session', help: 'Give a player useful one-to-one time', learn: 'Study a better way to prepare the squad', extra: 'Cover another team session', flag: 'Raise a concern about a player’s load' },
  electrician: { focus: 'Finish the awkward wiring job', help: 'Show an apprentice the safe way', learn: 'Practise fault-finding', extra: 'Take an evening call-out', flag: 'Flag a job that is not safe to sign off' },
  mechanic: { focus: 'Find the fault that keeps coming back', help: 'Show the apprentice a proper check', learn: 'Learn a newer diagnostic tool', extra: 'Stay for the last repair', flag: 'Flag a repair that needs doing again' },
  estate_agent: { focus: 'Get the difficult viewing ready', help: 'Help a new negotiator with a viewing', learn: 'Learn the local prices properly', extra: 'Cover a Saturday viewing', flag: 'Flag a problem with a listing' },
  police_officer: { focus: 'Take the difficult report', help: 'Back up a new colleague', learn: 'Practise a calmer way to handle a call', extra: 'Cover a late patrol', flag: 'Raise a concern about a risky call' },
  firefighter: { focus: 'Check the kit before the call', help: 'Help a new recruit with the drill', learn: 'Practise the awkward rescue drill', extra: 'Cover an extra watch', flag: 'Report kit that is not ready' },
  paramedic: { focus: 'Take the difficult handover', help: 'Help a new crewmate on a call', learn: 'Review a tricky first response', extra: 'Cover an extra ambulance shift', flag: 'Raise a concern about a patient handover' },
  prison_officer: { focus: 'Handle a tense wing calmly', help: 'Help a new officer learn the routine', learn: 'Practise a safer de-escalation', extra: 'Cover a late unlock', flag: 'Report a safety concern on the wing' },
  security_guard: { focus: 'Check the quiet corners properly', help: 'Show a new guard the rounds', learn: 'Learn the alarm panel', extra: 'Cover a night shift', flag: 'Report a door or camera fault' },
  postal_worker: { focus: 'Clear the awkward part of the round', help: 'Help a new starter sort the bags', learn: 'Learn a quicker way to organise the route', extra: 'Cover a weekend delivery', flag: 'Report a route that is not safe' },
  courier: { focus: 'Finish the hard-to-reach drops', help: 'Help a new rider plan a day', learn: 'Learn the depot’s best route order', extra: 'Take an extra evening run', flag: 'Report a delivery address that causes trouble' },
  taxi_driver: { focus: 'Handle the busy rank', help: 'Help a new driver learn the area', learn: 'Learn the quieter routes', extra: 'Take an extra late shift', flag: 'Report a hazard on a regular route' },
  lorry_driver: { focus: 'Get the difficult delivery there intact', help: 'Help a mate with the paperwork', learn: 'Learn the new loading checks', extra: 'Take another run', flag: 'Report a load that is not secure' },
  train_driver: { focus: 'Prepare for the difficult service', help: 'Help a trainee learn the route', learn: 'Review the signals and diversions', extra: 'Cover a disrupted service', flag: 'Report a fault before the next run' },
  airline_pilot: { focus: 'Prepare for a difficult leg', help: 'Help a newer officer with the checks', learn: 'Review an unfamiliar procedure', extra: 'Take an extra duty', flag: 'Raise a concern before departure' },
  cabin_crew: { focus: 'Set up the busiest part of the flight', help: 'Help a new crew member settle in', learn: 'Practise a safety announcement', extra: 'Cover another service', flag: 'Report a cabin safety problem' },
  driving_instructor: { focus: 'Help a nervous learner through a junction', help: 'Share a useful tip with a trainee instructor', learn: 'Practise explaining a difficult manoeuvre', extra: 'Take an evening lesson', flag: 'Raise a concern about a learner’s safety' },
  chef: { focus: 'Run the busiest part of service', help: 'Show a new cook the pass', learn: 'Practise a dish the kitchen struggles with', extra: 'Stay for the late booking', flag: 'Flag a food-safety problem' },
  waiter: { focus: 'Take the largest table', help: 'Help a new waiter through the rush', learn: 'Learn the menu properly', extra: 'Cover the late table', flag: 'Flag an order that has gone wrong' },
  bartender: { focus: 'Keep the bar moving on a busy night', help: 'Show a new member of staff the bar', learn: 'Learn the house drinks and the till', extra: 'Cover closing time', flag: 'Flag trouble before it reaches the bar' },
  baker: { focus: 'Get the early bake right', help: 'Help a new hand learn the ovens', learn: 'Practise a difficult batch', extra: 'Cover another early start', flag: 'Flag an oven that is not holding heat' },
  builder: { focus: 'Take the awkward part of the build', help: 'Show a new labourer the safe routine', learn: 'Learn a better way to set out the work', extra: 'Stay for the pour', flag: 'Stop and report an unsafe setup' },
  plumber: { focus: 'Find the leak nobody has found', help: 'Show an apprentice a proper pressure check', learn: 'Learn a new repair method', extra: 'Take an evening call-out', flag: 'Flag pipework that is not safe' },
  carpenter: { focus: 'Fit the piece that has to be exact', help: 'Help an apprentice measure twice', learn: 'Practise a new joint or finish', extra: 'Stay to finish the fitting', flag: 'Flag a measurement that will not work' },
  gardener: { focus: 'Get a neglected patch back in shape', help: 'Show a new hand how to care for the beds', learn: 'Learn what the soil needs this season', extra: 'Cover a weekend opening', flag: 'Report a tree or path that is unsafe' },
  hairdresser: { focus: 'Take the tricky appointment', help: 'Help a junior get a cut right', learn: 'Practise a new style', extra: 'Stay for one more client', flag: 'Raise a concern about a product or tool' },
  photographer: { focus: 'Get the difficult shot before the light goes', help: 'Help an assistant set up a shoot', learn: 'Practise a new lighting setup', extra: 'Take an evening booking', flag: 'Flag a problem with the kit or booking' },
  graphic_designer: { focus: 'Fix the layout everyone has changed', help: 'Help a junior finish a client brief', learn: 'Learn a new print or design tool', extra: 'Stay for the deadline', flag: 'Flag a brief that keeps changing' },
  cleaner: { focus: 'Get the forgotten rooms done properly', help: 'Help a new cleaner learn the building', learn: 'Learn a quicker safe routine', extra: 'Cover another floor', flag: 'Report a spill or broken fitting' },
  refuse_collector: { focus: 'Take the difficult end of the round', help: 'Help a new loader learn the route', learn: 'Practise safer lifting and loading', extra: 'Cover another round', flag: 'Report a dangerous pickup' },
  care_worker: { focus: 'Give a resident the time they need', help: 'Help a new carer learn the routine', learn: 'Review a resident’s support plan', extra: 'Cover a short-staffed visit', flag: 'Raise a concern about someone’s care' },
  warehouse_worker: { focus: 'Clear the awkward orders', help: 'Help a new picker learn the aisle', learn: 'Practise the safe loading routine', extra: 'Cover the late shift', flag: 'Report a damaged or unsafe load' },
  docker: { focus: 'Get the difficult cargo moving', help: 'Help a new hand learn the signals', learn: 'Practise a safer lift', extra: 'Take another dock shift', flag: 'Stop an unsafe lift and report it' },
  accountant: { focus: 'Untangle the awkward accounts', help: 'Help a trainee check the figures', learn: 'Learn the new reporting rules', extra: 'Stay for the year-end books', flag: 'Flag a figure that does not belong' },
  bank_teller: { focus: 'Handle the queue without losing the details', help: 'Help a new cashier balance up', learn: 'Learn the branch’s newer services', extra: 'Cover a late opening', flag: 'Flag a payment that needs checking' },
  call_centre: { focus: 'Take the call nobody else wants', help: 'Help a new handler through a hard call', learn: 'Practise a better way to explain the answer', extra: 'Cover the evening queue', flag: 'Flag a problem customers keep reporting' },
  it_support: { focus: 'Fix the fault holding up a whole team', help: 'Talk a colleague through a fix', learn: 'Learn a system the office relies on', extra: 'Cover the evening support desk', flag: 'Flag a security or backup problem' },
  librarian: { focus: 'Sort the backlog people keep asking about', help: 'Help a reader find what they need', learn: 'Learn the catalogue properly', extra: 'Cover a late opening', flag: 'Report a gap in the collection or building' },
  translator: { focus: 'Check the passage that will not sit right', help: 'Help a colleague with a difficult phrase', learn: 'Study the terms for a new subject', extra: 'Stay for the deadline', flag: 'Flag wording that could change the meaning' },
  architect: { focus: 'Fix a drawing before it reaches site', help: 'Check a junior’s plans with them', learn: 'Learn a better way to test the design', extra: 'Stay for the planning deadline', flag: 'Flag a design that will not work on site' },
  social_worker: { focus: 'Prepare for the difficult home visit', help: 'Help a new worker with a case plan', learn: 'Review what support is actually available', extra: 'Cover an urgent visit', flag: 'Raise a concern about someone’s safety' },
  midwife: { focus: 'Prepare for a busy clinic', help: 'Help a student midwife through a handover', learn: 'Review a difficult care plan', extra: 'Cover an extra clinic', flag: 'Raise a concern before it is missed' },
  pharmacist: { focus: 'Clear the complicated prescriptions', help: 'Help a trainee check a prescription', learn: 'Review a medicine you see often', extra: 'Cover the late counter', flag: 'Pause a prescription that needs checking' },
  dentist: { focus: 'Prepare for a difficult appointment', help: 'Help an assistant set up the room', learn: 'Practise a careful new technique', extra: 'Cover another clinic', flag: 'Raise a concern about pain or infection' },
  vet: { focus: 'Prepare for the difficult case', help: 'Help a new nurse with an animal’s care', learn: 'Review a treatment you use often', extra: 'Cover an evening call', flag: 'Raise a concern about an animal’s condition' },
  undertaker: { focus: 'Get the family’s arrangements right', help: 'Help a new pall-bearer learn the service', learn: 'Learn a better way to guide a family', extra: 'Cover an evening arrangement', flag: 'Raise a concern before the service' },
  scientist: { focus: 'Get the experiment worth repeating', help: 'Help a new assistant check the method', learn: 'Read up on a result that surprised you', extra: 'Stay for the next run', flag: 'Flag a result that does not make sense' },
  robot_technician: { focus: 'Find why the machine keeps stopping', help: 'Help a new minder learn the controls', learn: 'Practise the new maintenance routine', extra: 'Cover the late plant shift', flag: 'Stop a machine that is not safe' },
};

export interface JobRoutineChoice { kind: JobRoutineKind; label: string; hint: string }

const HINTS: Record<JobRoutineKind, string> = {
  focus: 'Builds your work record and skill. It takes extra effort.',
  help: 'Builds trust with someone at work and can make the shift go better.',
  learn: 'Builds skill for future reviews. It takes time and concentration.',
  extra: 'Earns a little extra now. It costs energy and time at home.',
  flag: 'Could prevent a bigger problem. A false alarm can annoy the boss.',
};

export function jobRoutineChoices(sim: Sim): JobRoutineChoice[] {
  const id = sim.state.player.job?.careerId;
  const profile = id ? ROUTINES[id] : undefined;
  if (!profile) return [];
  return (['focus', 'help', 'learn', 'extra', 'flag'] as const).map((kind) => ({ kind, label: profile[kind], hint: HINTS[kind] }));
}

export function jobRoutineBlocker(sim: Sim): string | undefined {
  if (!sim.state.player.job) return 'There is no job to make that choice in.';
  if (inPrison(sim)) return 'Work choices stop while you are in custody.';
  if (offSick(sim) || healthConditionStopsWork(sim) || streetInjuryStopsWork(sim)) return 'You need to recover before taking on more at work.';
  if (tooSoon(sim, 'career_move')) return 'You have had your one work choice this month.';
  return undefined;
}

function applyRoutine(sim: Sim, kind: JobRoutineKind, rng: { chance: (p: number) => boolean }): string {
  const p = sim.state.player;
  const job = p.job!;
  const profile = ROUTINES[job.careerId]!;
  const career = CAREERS.find((item) => item.id === job.careerId)!;
  const workSkill = career.attributes.reduce((sum, id) => sum + (p.attributes[id] ?? 10), 0) / Math.max(1, career.attributes.length);
  const boss = workBoss(sim);
  let text: string;
  switch (kind) {
    case 'focus':
      job.performance = clamp(job.performance + 0.025 + workSkill / 1_000, 0, 1);
      job.mastery = clamp(job.mastery + 0.35, 0, 20);
      p.stress = clamp(p.stress + 2, 0, 100);
      text = `${profile.focus}. It goes well enough to be noticed.`;
      break;
    case 'help': {
      const colleague = Object.values(sim.state.npcs).find((n) => n.context === 'work' && !n.isBoss && n.deathDay === undefined && n.metDay >= job.startDay);
      const person = colleague ?? boss;
      if (person) person.relationship = clamp((person.relationship ?? 0) + 7, -100, 100);
      job.performance = clamp(job.performance + 0.015, 0, 1);
      p.stress = clamp(p.stress + 1, 0, 100);
      text = `${profile.help}. ${person ? `${person.firstName} remembers.` : 'Nobody is free to help, but the work gets done.'}`;
      break;
    }
    case 'learn':
      job.mastery = clamp(job.mastery + 0.8, 0, 20);
      job.performance = clamp(job.performance + 0.01, 0, 1);
      p.stress = clamp(p.stress + 2, 0, 100);
      text = `${profile.learn}. You are a little quicker with it next time.`;
      break;
    case 'extra': {
      const earned = multiply(weeklyWage(sim), 0.35);
      addMoney(sim, earned);
      job.performance = clamp(job.performance + 0.025, 0, 1);
      job.mastery = clamp(job.mastery + 0.15, 0, 20);
      p.stress = clamp(p.stress + 5, 0, 100);
      p.health = clamp(p.health - 1, 0, 100);
      p.happiness = clamp(p.happiness - 1, 0, 100);
      text = `${profile.extra}. You earn a little extra, but lose the evening.`;
      break;
    }
    case 'flag':
      if (rng.chance(clamp(0.62 + (workSkill - 10) * 0.025, 0.35, 0.87))) {
        job.performance = clamp(job.performance + 0.025, 0, 1);
        if (boss) boss.relationship = clamp((boss.relationship ?? 0) + 2, -100, 100);
        text = `${profile.flag}. The check finds a real problem while it is still small.`;
      } else {
        p.stress = clamp(p.stress + 2, 0, 100);
        if (boss) boss.relationship = clamp((boss.relationship ?? 0) - 2, -100, 100);
        text = `${profile.flag}. It turns out to be nothing. The boss asks you to check a little more carefully next time.`;
      }
      break;
  }
  log(sim, { kind: 'system', title: 'A day at work', text, significance: 2, eventId: `job_routine_${kind}` });
  return text;
}

registerActionHandler('life', 'job_routine', (sim, request) => {
  const kind = String(request.inputs.kind ?? '') as JobRoutineKind;
  if (!(['focus', 'help', 'learn', 'extra', 'flag'] as string[]).includes(kind) || !ROUTINES[sim.state.player.job?.careerId ?? '']) {
    return { ok: false, outcome: 'unavailable', text: 'That work choice is not available now.' };
  }
  const blocked = jobRoutineBlocker(sim);
  if (blocked) return { ok: false, outcome: 'blocked', text: blocked };
  pace(sim, 'career_move');
  const job = sim.state.player.job!;
  const rng = createRng(`${sim.state.seed}:job-routine:${job.careerId}:${job.startDay}:${sim.state.day}:${kind}`, 'events');
  const text = applyRoutine(sim, kind, rng);
  return { ok: true, outcome: kind, text, inbox: { title: 'At work', text, tone: 'neutral', importance: 2 } };
});

export function resolveJobRoutine(sim: Sim, kind: JobRoutineKind): string {
  return resolveAction(sim, {
    system: 'life', kind: 'job_routine', actor: { type: 'player' }, origin: 'player_choice',
    inputs: { kind }, stream: 'events',
  }).outcome?.text ?? '';
}

/** Test and migration guard: every ordinary career has its own five prompts. */
export const careersWithRoutineChoices = (): string[] => CAREERS.filter((career) => !ROUTINES[career.id]).map((career) => career.id);
