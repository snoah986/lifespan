/** Rank-specific unit decisions. The service path owns enlistment, pay, tours and rank; this adds the work in between. */
import { log } from '../../engine/events';
import { clamp, type Sim } from '../../engine/sim';
import { ensureUniform, servingAs } from '../uniform';

export interface UnitReadout {
  readiness: string;
  morale: string;
  supplies: string;
  discipline: string;
}

interface UnitDecision {
  id: string;
  label: string;
  hint: string;
  title: string;
  result: string;
  readiness?: number;
  morale?: number;
  supplies?: number;
  discipline?: number;
  standing?: number;
  stress?: number;
  mateRelationship?: number;
}

const enlistedJunior: UnitDecision[] = [
  { id: 'section_drill', label: 'Run the drill properly', hint: 'Better at the job; tiring for everyone.', title: 'A proper drill', result: 'The section gets the basics right. Nobody thanks you until it matters.', readiness: 6, discipline: 2, standing: 4, stress: 1 },
  { id: 'look_after_mate', label: 'Look out for a mate', hint: 'People trust you more. The section loses a little time.', title: 'A mate looked after', result: 'You stay back with somebody who is having a bad week. The section notices.', morale: 5, readiness: -1, standing: 2, mateRelationship: 3 },
  { id: 'report_fault', label: 'Report the fault', hint: 'Slows today down, makes the kit safer.', title: 'Fault on the record', result: 'The broken kit is tagged and taken out of use. It delays the day, which is the point.', readiness: 3, discipline: 4, standing: 4, stress: 1 },
  { id: 'take_recovery', label: 'Take the recovery time', hint: 'You feel better; the section does less today.', title: 'A quieter day', result: 'You sleep, eat and get your boots dry. The job can wait one afternoon.', morale: 2, readiness: -2, stress: -3 },
  { id: 'ask_mentor', label: 'Ask an older hand', hint: 'Learn a useful trick and build trust.', title: 'A lesson after parade', result: 'An older hand shows you the small things that keep a difficult day from becoming worse.', readiness: 2, morale: 2, standing: 3, mateRelationship: 2 },
];
const enlistedLance: UnitDecision[] = [
  { id: 'lance_watch_rota', label: 'Share out the watches', hint: 'A fairer week; a training slot goes.', title: 'Watches shared out', result: 'The awkward watches stop landing on the same two people. The section has less time to train.', morale: 5, readiness: -1, standing: 3 },
  { id: 'lance_kit_check', label: 'Check everyone’s kit', hint: 'Catches faults before they become a problem.', title: 'Section kit checked', result: 'You check the kit with the people who use it. A few faults go back to stores before the next exercise.', readiness: 4, discipline: 4, standing: 3 },
  { id: 'lance_course', label: 'Put {mate} forward for a course', hint: 'A colleague gets a chance; your word is on the form.', title: 'A course recommendation', result: 'You give {mate} a clear recommendation and name the work that earned it.', morale: 3, standing: 3, mateRelationship: 4 },
  { id: 'lance_drill', label: 'Run a short drill', hint: 'Better habits; everybody finishes tired.', title: 'A short drill', result: 'The section works through the basics until they need fewer reminders.', readiness: 6, discipline: 2, stress: 1 },
  { id: 'lance_welfare', label: 'Check in on {mate}', hint: 'Builds trust and takes time from the day.', title: 'A quiet check-in', result: 'You make time to ask how {mate} is doing, then listen to the actual answer.', morale: 4, stress: -2, mateRelationship: 3 },
];
const enlistedSection: UnitDecision[] = [
  { id: 'train_section', label: 'Train the section', hint: 'Readiness rises; everyone is tired.', title: 'Section training', result: 'You repeat the hard parts until they are boring. That is usually when they stick.', readiness: 7, discipline: 2, standing: 5, stress: 2 },
  { id: 'settle_row', label: 'Settle the row', hint: 'Improves trust, but takes you away from the work.', title: 'A row put right', result: 'You hear both sides and get them back on the same job. Neither calls it a victory.', morale: 5, discipline: 1, standing: 3, mateRelationship: 2 },
  { id: 'enforce_standards', label: 'Hold the line on standards', hint: 'The unit gets sharper; some people resent it.', title: 'Standards held', result: 'You make the rule the same for your friends and everybody else. It is noticed both ways.', discipline: 6, morale: -2, standing: 4, stress: 1 },
  { id: 'report_shortage', label: 'Report what is missing', hint: 'Gets supplies moving; the paperwork lands on you.', title: 'A shortage recorded', result: 'The list goes up the chain with dates and names. Nobody can call it a surprise later.', supplies: 6, readiness: 2, standing: 4 },
  { id: 'recommend_mate', label: 'Recommend a mate for a course', hint: 'They may get ahead; you spend some standing on them.', title: 'A name put forward', result: 'You put your name behind somebody who can do more than the file says.', morale: 3, standing: 2, mateRelationship: 4 },
];
const enlistedSergeant: UnitDecision[] = [
  { id: 'sergeant_training', label: 'Set the section’s training plan', hint: 'Improves skill; the week gets harder.', title: 'Training plan set', result: 'You set a plan the section can finish, with room to repeat what went wrong.', readiness: 7, discipline: 4, standing: 4, stress: 1 },
  { id: 'sergeant_leave', label: 'Balance leave fairly', hint: 'Morale rises; readiness takes a small hit.', title: 'Leave shared fairly', result: 'Leave is shared by need and time served, not by who asks loudest.', morale: 6, readiness: -2, standing: 3 },
  { id: 'sergeant_inspect', label: 'Inspect the living quarters', hint: 'Better standards; a few people resent the check.', title: 'Quarters inspected', result: 'You record what needs fixing and what is simply being neglected.', discipline: 5, supplies: 2, standing: 3 },
  { id: 'sergeant_mentor', label: 'Coach {mate} for the next step', hint: 'A named colleague gets support; it takes your time.', title: 'A colleague coached', result: 'You give {mate} a clear task and a chance to show they can handle more.', readiness: 2, morale: 3, standing: 3, mateRelationship: 4 },
  { id: 'sergeant_shortage', label: 'Escalate the missing supplies', hint: 'The shortage is on the record; your team waits.', title: 'Shortage escalated', result: 'You send the list up with dates, quantities and the work it is holding up.', supplies: 7, standing: 4 },
];
const enlistedSenior: UnitDecision[] = [
  { id: 'steady_rota', label: 'Fix the rota', hint: 'People get a fairer week; a training slot is lost.', title: 'A fairer rota', result: 'You share the awkward shifts instead of handing them to the same two people.', morale: 6, readiness: -1, standing: 3, stress: -1 },
  { id: 'coach_new_section', label: 'Coach the new section', hint: 'Builds skill slowly and leaves less time for your own work.', title: 'New hands coached', result: 'The new section can now do the routine jobs without waiting for you to stand over them.', readiness: 5, discipline: 3, standing: 5, stress: 1 },
  { id: 'inspect_kit', label: 'Inspect the kit', hint: 'Catches small failures early; morale may dip.', title: 'Kit checked', result: 'A few things go back to stores. Better a slow morning than a bad one later.', readiness: 4, discipline: 5, standing: 4 },
  { id: 'request_spares', label: 'Ask for spare parts', hint: 'Supplies improve if the request is accepted.', title: 'A stores request', result: 'You make the case with a list of what broke and when. Stores say they will see.', supplies: 7, standing: 3 },
  { id: 'hear_concerns', label: 'Hear the section out', hint: 'Morale improves; it takes time from the schedule.', title: 'A word after work', result: 'You let people speak without making them perform gratitude. A few problems now have names.', morale: 5, discipline: 1, standing: 3, mateRelationship: 2 },
];
const enlistedWarrant: UnitDecision[] = [
  { id: 'warrant_readiness_audit', label: 'Audit unit readiness', hint: 'Finds gaps before inspection; people lose time to checks.', title: 'Readiness audit', result: 'You compare the unit’s records with what it can actually do today.', readiness: 6, discipline: 5, standing: 5 },
  { id: 'warrant_stores', label: 'Review stores and spares', hint: 'Improves supply; the paperwork follows you home.', title: 'Stores reviewed', result: 'Shortages and waste are put on one list with a responsible name beside each.', supplies: 8, discipline: 3, standing: 4 },
  { id: 'warrant_standards', label: 'Set one standard for everyone', hint: 'The rules get clearer; morale may dip.', title: 'Standards made clear', result: 'The same rule applies to the popular and the difficult. Neither group is pleased.', discipline: 7, morale: -2, standing: 4 },
  { id: 'warrant_rest', label: 'Protect the recovery window', hint: 'People recover; the schedule slips.', title: 'Rest protected', result: 'You refuse to use tiredness as a substitute for planning.', morale: 7, readiness: -2, stress: -2, standing: 3 },
  { id: 'warrant_successor', label: 'Prepare {mate} to take over', hint: 'The unit gets a stronger second; you share what you know.', title: 'A successor prepared', result: 'You teach {mate} the work behind the checklist, not just where to sign.', readiness: 3, discipline: 3, standing: 5, mateRelationship: 3 },
];
const officerJunior: UnitDecision[] = [
  { id: 'platoon_rehearsal', label: 'Rehearse the platoon', hint: 'Readiness improves; it costs time and fuel.', title: 'A platoon rehearsal', result: 'The platoon practises the plan, then points out where it does not make sense.', readiness: 8, supplies: -2, standing: 5, stress: 2 },
  { id: 'clear_orders', label: 'Rewrite unclear orders', hint: 'Fewer mistakes, and a late finish for you.', title: 'Clear orders', result: 'You rewrite the order in plain words. The last person in the chain knows what is expected.', discipline: 4, readiness: 4, standing: 4, stress: 1 },
  { id: 'put_people_first', label: 'Protect recovery time', hint: 'Morale improves; the schedule slips.', title: 'Rest protected', result: 'You cancel an unnecessary late finish. The work waits; the people are still here tomorrow.', morale: 5, readiness: -2, standing: 2, stress: -2 },
  { id: 'back_recommendation', label: 'Back a colleague', hint: 'A strong recommendation helps them and costs you time.', title: 'A recommendation signed', result: 'You write down what the person actually did, not what a form expects to hear.', morale: 3, standing: 3, mateRelationship: 4 },
  { id: 'own_bad_news', label: 'Send the honest report', hint: 'The chain may dislike it; the record stays clear.', title: 'An honest report', result: 'You report the delay as it happened. The facts are not improved by being late.', discipline: 4, readiness: 2, morale: -1, standing: 5 },
];
const officerLieutenant: UnitDecision[] = [
  { id: 'lieutenant_platoon_plan', label: 'Plan a platoon exercise', hint: 'Readiness rises; it uses time and fuel.', title: 'Platoon exercise planned', result: 'You set an exercise, then let the platoon point out where the plan is thin.', readiness: 7, supplies: -2, standing: 4, stress: 1 },
  { id: 'lieutenant_back_nco', label: 'Back {mate}’s recommendation', hint: 'A capable person gets noticed; your name goes with theirs.', title: 'Recommendation backed', result: 'You put your name behind {mate} and explain what they have done to earn it.', morale: 3, standing: 4, mateRelationship: 4 },
  { id: 'lieutenant_clear_orders', label: 'Rewrite unclear orders', hint: 'Fewer mistakes; you finish late.', title: 'Orders clarified', result: 'You rewrite the order so the last person in the chain can act without guessing.', discipline: 5, readiness: 3, standing: 3, stress: 1 },
  { id: 'lieutenant_welfare', label: 'Take a welfare concern seriously', hint: 'Trust improves; the plan loses an afternoon.', title: 'A concern heard', result: 'You give a colleague a private hearing and arrange a proper answer instead of a quick dismissal.', morale: 5, standing: 3, stress: -1, mateRelationship: 3 },
  { id: 'lieutenant_report', label: 'Report the exercise honestly', hint: 'The record is clean; the result may disappoint command.', title: 'An honest report', result: 'You record what happened, including the part that did not go to plan.', discipline: 5, readiness: 2, standing: 5 },
];
const companyOfficer: UnitDecision[] = [
  { id: 'company_exercise', label: 'Plan a company exercise', hint: 'Strong preparation; uses fuel and leaves everyone tired.', title: 'A company exercise', result: 'The companies work together on a hard day. The gaps are visible while there is still time to fix them.', readiness: 10, supplies: -4, standing: 6, stress: 2 },
  { id: 'ask_logistics', label: 'Make the supply case', hint: 'Could improve supplies; it may draw budget questions.', title: 'A case for supplies', result: 'You put the shortages beside the tasks they block. The request goes up with your name on it.', supplies: 8, standing: 4 },
  { id: 'pair_experienced', label: 'Pair new and experienced staff', hint: 'Good for the team; experienced people lose some time.', title: 'Paired up', result: 'New people learn from somebody who has done the job. The old hands are not thrilled, but they help.', morale: 5, readiness: 3, standing: 4 },
  { id: 'review_after_action', label: 'Hold a proper debrief', hint: 'Finds mistakes without turning them into a public dressing-down.', title: 'A useful debrief', result: 'People talk about what went wrong while the details are still fresh. The notes name systems, not scapegoats.', discipline: 5, readiness: 3, standing: 5 },
  { id: 'families_briefing', label: 'Update families', hint: 'Builds trust at home; takes you away from the unit.', title: 'Families briefed', result: 'Families get a straight answer about the next few weeks and when they may hear from you.', morale: 4, standing: 3, stress: -1 },
];
const battalionOfficer: UnitDecision[] = [
  { id: 'major_battalion_exercise', label: 'Prepare a battalion exercise', hint: 'Readiness rises; supplies and weekends are used.', title: 'Battalion exercise prepared', result: 'The companies practise working together. The weak handovers show up before a real operation.', readiness: 9, supplies: -3, standing: 5, stress: 2 },
  { id: 'major_manage_postings', label: 'Recommend balanced postings', hint: 'Fills gaps; someone good leaves your unit.', title: 'Posting list sent up', result: 'You name where experience is missing, even though the answer takes a good person from your team.', readiness: 3, morale: 2, standing: 4, mateRelationship: -2 },
  { id: 'major_logistics', label: 'Make the supply case', hint: 'A stronger case; budget staff may say no.', title: 'Supply case submitted', result: 'You connect each request to a task and give the cost of leaving it unmet.', supplies: 8, standing: 4 },
  { id: 'major_after_action', label: 'Run a no-blame debrief', hint: 'Finds system failures; people must speak plainly.', title: 'Debrief held', result: 'The debrief records what failed and what should change, without picking a convenient scapegoat.', discipline: 5, readiness: 4, morale: 2, standing: 4 },
  { id: 'major_family_briefing', label: 'Give families a straight update', hint: 'Builds trust at home; takes you off the desk.', title: 'Families updated', result: 'Families get dates, limits and a contact route instead of promises nobody can keep.', morale: 5, standing: 3, stress: -1 },
];
const seniorOfficer: UnitDecision[] = [
  { id: 'readiness_priority', label: 'Set a readiness priority', hint: 'The unit sharpens up; another task waits.', title: 'Priority set', result: 'You choose the work the unit must be ready for, and say what can wait.', readiness: 8, morale: -1, standing: 5 },
  { id: 'protect_rest', label: 'Protect the rest window', hint: 'Keeps people well; readiness rises more slowly.', title: 'Rest window kept', result: 'The rota holds. People are not asked to make up for planning by skipping sleep.', morale: 7, readiness: -2, standing: 3, stress: -2 },
  { id: 'brief_minister', label: 'Brief the defence office', hint: 'Puts the real limits on record; the answer may be no.', title: 'A straight briefing', result: 'You describe what the force can do, what it cannot, and what the gap costs.', readiness: 2, supplies: 2, standing: 6 },
  { id: 'inspect_supply', label: 'Inspect supply and stores', hint: 'Finds waste and shortages; the visit puts people on edge.', title: 'Stores inspected', result: 'The figures are checked against what is actually on the shelves.', supplies: 6, discipline: 3, standing: 4 },
  { id: 'recommend_posting', label: 'Recommend a capable officer', hint: 'Helps the service plan ahead; your team loses a good person.', title: 'A posting recommendation', result: 'You recommend somebody who is ready for more responsibility, even though the unit will miss them.', morale: 2, standing: 4, mateRelationship: 3 },
];
const colonelOfficer: UnitDecision[] = [
  { id: 'colonel_set_priority', label: 'Set the force’s readiness priority', hint: 'One task gets stronger; another has to wait.', title: 'Readiness priority set', result: 'You name what the force must be ready to do and what will wait for another quarter.', readiness: 8, morale: -1, standing: 5 },
  { id: 'colonel_defence_brief', label: 'Brief the defence office', hint: 'The limits are clear; the minister may not like them.', title: 'Defence briefing sent', result: 'You put capability, shortfalls and cost in plain words for the minister to answer.', supplies: 3, discipline: 2, standing: 6 },
  { id: 'colonel_review_commanders', label: 'Review {mate} for a bigger command', hint: 'A named colleague may move up; your unit loses them.', title: 'Command review completed', result: 'You recommend {mate} for a bigger command and list the results behind the recommendation.', readiness: 2, morale: 2, standing: 5, mateRelationship: 3 },
  { id: 'colonel_inspect_supply', label: 'Inspect the supply chain', hint: 'Finds waste and risk; local command feels watched.', title: 'Supply chain inspected', result: 'You compare orders, deliveries and shelves. The gap is sent to the office that can fix it.', supplies: 7, discipline: 4, standing: 4 },
  { id: 'colonel_protect_people', label: 'Refuse an unsafe timetable', hint: 'People get rest; the deadline moves.', title: 'Timetable changed', result: 'You explain why the timetable is unsafe and take responsibility for the delay.', morale: 6, readiness: -2, stress: -2, standing: 4 },
];

function board(sim: Sim): UnitDecision[] {
  const path = sim.state.player.paths.military;
  if (!path.active) return [];
  const rank = clamp(Math.floor(path.rank), 0, 5);
  if (path.track === 'officer') return [officerJunior, officerLieutenant, companyOfficer, battalionOfficer, seniorOfficer, colonelOfficer][rank]!;
  return [enlistedJunior, enlistedLance, enlistedSection, enlistedSergeant, enlistedSenior, enlistedWarrant][rank]!;
}

const level = (value: number): string => value < 35 ? 'Needs attention' : value < 68 ? 'Steady' : 'Strong';

export function serviceUnitReadout(sim: Sim): UnitReadout {
  const u = ensureUniform(sim)!;
  const unit = u.unitState!;
  return { readiness: level(unit.readiness), morale: level(unit.morale), supplies: level(unit.supplies), discipline: level(unit.discipline) };
}

export function serviceDecisions(sim: Sim): Array<Pick<UnitDecision, 'id' | 'label' | 'hint'>> {
  const mate = sim.state.uniform?.mateIds[0] ? sim.state.npcs[sim.state.uniform.mateIds[0]] : undefined;
  const name = mate ? `${mate.firstName} ${mate.surname}` : 'a colleague';
  return board(sim).map(({ id, label, hint }) => ({ id, label: label.replaceAll('{mate}', name), hint }));
}

export function applyServiceDecision(sim: Sim, id: string) {
  const path = sim.state.player.paths.military;
  if (servingAs(sim.state) !== 'military') return { ok: false, outcome: 'not_serving', text: 'You need to be serving in uniform to make a unit decision.' };
  if (path.busy) return { ok: false, outcome: 'away', text: path.busy === 'training' ? 'Finish training before taking a unit decision.' : 'You are away from the unit. Ask when you are back.' };
  const decision = board(sim).find((item) => item.id === id);
  if (!decision) return { ok: false, outcome: 'not_available', text: 'That decision is not available at your current rank.' };
  const uniform = ensureUniform(sim)!;
  const unit = uniform.unitState!;
  if (unit.lastDecisionDay !== undefined && sim.state.day - unit.lastDecisionDay < 28) return { ok: false, outcome: 'already_decided', text: 'You have made your unit decision this month. See how it lands before choosing again.' };
  if (decision.readiness) unit.readiness = clamp(unit.readiness + decision.readiness, 0, 100);
  if (decision.morale) unit.morale = clamp(unit.morale + decision.morale, 0, 100);
  if (decision.supplies) unit.supplies = clamp(unit.supplies + decision.supplies, 0, 100);
  if (decision.discipline) unit.discipline = clamp(unit.discipline + decision.discipline, 0, 100);
  if (decision.standing) path.standing = clamp(path.standing + decision.standing, 0, 100);
  if (decision.stress) sim.state.player.stress = clamp(sim.state.player.stress + decision.stress, 0, 100);
  if (decision.mateRelationship) {
    const mate = sim.state.npcs[uniform.mateIds[0] ?? ''];
    if (mate) mate.relationship = clamp(mate.relationship + decision.mateRelationship, -100, 100);
  }
  const mate = decision.mateRelationship ? sim.state.npcs[uniform.mateIds[0] ?? ''] : undefined;
  const resultText = decision.result.replaceAll('{mate}', mate ? `${mate.firstName} ${mate.surname}` : 'a colleague');
  unit.lastDecisionDay = sim.state.day;
  unit.decisions.push({ day: sim.state.day, id, title: decision.title, note: resultText });
  if (unit.decisions.length > 40) unit.decisions.splice(0, unit.decisions.length - 40);
  log(sim, { kind: 'system', title: decision.title, text: resultText, significance: 2, ...(mate ? { npcIds: [mate.id] } : {}), eventId: `army_${id}` });
  return { ok: true, outcome: id, text: resultText, inbox: { title: decision.title, text: resultText, tone: 'neutral' as const, importance: 2 }, tags: ['service', 'unit_decision', id] };
}

/** Resolve on demand so this module does not pull the actions/events/lawmaking cycle into startup. */
export async function resolveServiceDecision(sim: Sim, id: string) {
  const { registerActionHandler, resolveAction } = await import('../../engine/actions');
  registerActionHandler('life', 'army_unit_decision', (live, request) => applyServiceDecision(live, String(request.inputs.id ?? '')));
  return resolveAction(sim, { system: 'life', kind: 'army_unit_decision', actor: { type: 'player' }, origin: 'player_choice', inputs: { id }, stream: 'world' });
}


