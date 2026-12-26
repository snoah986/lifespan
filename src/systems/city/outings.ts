/**
 * Things worth doing yourself: drive to work and home again, take a child to school, an evening out, court, a call-out.
 * Each is the way there, one thing to decide, and the way home. A trip is offered only when this life really has it to
 * make, once a month, and leaving it unplayed costs nothing. Skipping one rolls the same dice and lands in the same place.
 */
import type { PlaceKind, SceneBrief, TravelMode } from '../../contracts/city';
import { registerActionHandler, resolveAction } from '../../engine/actions';
import { ymdFromDay } from '../../engine/calendar';
import { log } from '../../engine/events';
import { clamp, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { VisibleAttributeId } from '../../engine/attributes';
import type { Npc } from '../../engine/state';
import { inPrison } from '../../paths/paths';
import { placeIn } from '../../world/places';
import { chargesWaiting } from '../localJustice';
import { licenceReason } from '../ordinary/driving';
import { ageNow, bond, cap, canPay, charge, feel, give, he, him, his, knack, parents, partner, price } from '../ordinary/kit';
import { childrenOf } from '../parenting';
import { doTogether, partnerView, togetherBlocker, type Together } from '../partner';
import { briefBase, type Sky } from './brief';
import { SCENE_SPEED, journeyBrief, knocks, playedThisMonth, wayToWork, workDistrict } from './journey';
import { cityOf, cityView, dice } from './state';

export type OutingId = 'work' | 'callout' | 'school_run' | 'evening' | 'night_out' | 'court' | 'hospital' | 'parent';

interface Effect { text: string; happiness?: number; stress?: number; liking?: number; /** Weeks of pay, in or out. */ money?: number; work?: number; together?: Together }
export interface Decision { id: string; label: string; hint?: string; reason?: string; /** Tried against something you are good or bad at; `bad` is what happens when it does not come off. */ knack?: VisibleAttributeId; good: Effect; bad?: Effect }
export interface Outing {
  id: OutingId;
  label: string;
  line: string;
  there: SceneBrief;
  title: string;
  /** What is waiting when you get there. */
  moment: { title: string; body: string; choices: Decision[] };
  back?: SceneBrief;
  /** The other person in it. */
  who?: string;
  late: Effect;
}

const monthOf = (sim: Sim): number => { const { year, month } = ymdFromDay(sim.state.day); return year * 12 + month; };
const done = (sim: Sim, id: OutingId): boolean => cityView(sim.state).outings?.[id] === monthOf(sim);
const rollFor = (sim: Sim, id: string) => dice(sim, `outing:${id}:${monthOf(sim)}`);
const drives = (sim: Sim): boolean => Boolean(sim.state.player.assets?.vehicle) && !licenceReason(sim);

/** A trip between two doors of one district. No `slack` means there is no hurry. */
function leg(sim: Sim, sky: Sky, o: { id: string; district: string; from: PlaceKind; to: PlaceKind; name?: string; mode: TravelMode; hour: number; slack?: number; vehicle?: SceneBrief['vehicle']; /** Already out in it, at the far side of the district. */ far?: boolean }): SceneBrief {
  const base = briefBase(sim, o.district, sky, o.mode);
  const to = placeIn(base.plan, o.to);
  const away = (a: { x: number; z: number }): number => Math.abs(a.x - to.door.x) + Math.abs(a.z - to.door.z);
  const ends = base.plan.roads.filter((r) => r.along === 'z').map((r) => ({ x: r.x, z: r.z - r.length / 2 + 12 }));
  const from = o.far && ends.length ? ends.sort((a, b) => away(b) - away(a))[0]! : placeIn(base.plan, o.from).door;
  const metres = Math.max(60, away(from));
  const late = o.hour >= 20 || o.hour < 6;
  return {
    ...base, id: `${o.id}:${sim.state.day}`, kind: 'dash', hour: o.hour, traffic: late ? 0.25 : 0.5, crowds: late ? 0.25 : 0.55, from,
    to: { spot: to.door, name: o.name ?? to.name }, neighbours: [],
    ...(o.slack ? { seconds: Math.round((metres / SCENE_SPEED[o.mode]) * o.slack + 9) } : {}), ...(o.vehicle ? { vehicle: o.vehicle } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Each trip

function work(sim: Sim, sky: Sky): Outing | undefined {
  const there = journeyBrief(sim, sky);
  const way = wayToWork(sim);
  const where = workDistrict(sim.state);
  if (!there || !way || !where) return undefined;
  const moments: Outing['moment'][] = [
    { title: 'One short', body: 'Somebody has rung in sick, and everybody has gone quiet and started looking at you.', choices: [
      { id: 'cover', label: 'Do both jobs', hint: 'It will be noticed. So will your back.', knack: 'stamina', good: { text: 'You do the work of two people and nobody dies of it. The extra goes in your packet.', work: 0.04, stress: 4, money: 0.12 }, bad: { text: 'You do two jobs, both of them badly, and stay late putting one of them right.', work: -0.01, stress: 6, money: 0.12 } },
      { id: 'share', label: 'Share it out between everybody', hint: 'Fair, if they will have it.', knack: 'charisma', good: { text: 'Everybody takes a corner of it. It is nearly a good day.', work: 0.02, happiness: 2 }, bad: { text: 'Everybody agrees it should be shared, and then goes to lunch.', stress: 3 } },
      { id: 'own', label: 'Do your own work and go home on time', good: { text: 'Your work is done and done properly. The rest is on somebody else’s desk in the morning.', happiness: 1, stress: -2 } },
    ] },
    { title: 'A mistake, and it is yours', body: 'You find it before anybody else does. It is small now. It will not be small on Friday.', choices: [
      { id: 'own_up', label: 'Say so straight away', knack: 'assertiveness', good: { text: 'You get a look, then a nod. It is fixed by eleven and nobody mentions it again.', work: 0.03, stress: -2 }, bad: { text: 'You are thanked for your honesty at some length, in front of people.', work: 0.01, stress: 3 } },
      { id: 'mend', label: 'Put it right quietly', knack: 'analytical', good: { text: 'Nobody will ever know. You know, which turns out to be enough.', work: 0.01, stress: 1 }, bad: { text: 'It turns out to be holding up two other things. Now there are three mistakes.', work: -0.04, stress: 5 } },
      { id: 'leave', label: 'Leave it and hope', good: { text: 'You think about it all the way home, and again at three in the morning.', work: -0.02, stress: 5 } },
    ] },
  ];
  // Home again: the same way, through your own streets.
  const back = leg(sim, sky, { id: 'work_home', district: sim.state.player.neighbourhood, from: 'station', to: 'home', name: 'Home', mode: way.mode === 'car' || way.mode === 'bicycle' ? way.mode : 'walk', hour: 17.6 });
  return {
    id: 'work', label: 'Do a whole day at work', line: `${way.mode === 'car' ? 'Drive in' : way.mode === 'bicycle' ? 'Cycle in' : 'Get yourself in'}, take charge of the shift, and get yourself home.`,
    title: `The way to work, ${where}`, there, back, moment: rollFor(sim, 'work').pick(moments), late: { text: '' },
  };
}

const CREWS: Record<string, { vehicle: NonNullable<SceneBrief['vehicle']>; from: PlaceKind; label: string; line: string }> = {
  police_officer: { vehicle: 'police', from: 'police', label: 'Answer a police call', line: 'The radio has your number on it. Take the car.' },
  paramedic: { vehicle: 'ambulance', from: 'hospital', label: 'Take an ambulance call', line: 'Somebody has rung, and you are nearest.' },
  firefighter: { vehicle: 'fire', from: 'garage', label: 'Turn out with the engine', line: 'The bell has gone. You are driving.' },
};
const CALLS: Record<string, { to: PlaceKind; at: string; moment: Outing['moment'] }[]> = {
  police_officer: [
    { to: 'pub', at: 'a fight', moment: { title: 'Two men and a car park', body: 'Neither of them wants to go on with it. Neither of them wants to be the one who stops.', choices: [
      { id: 'talk', label: 'Talk them down', knack: 'empathy', good: { text: 'You ask one of them about his dog. It takes ten minutes. They leave by different gates.', work: 0.04, happiness: 2 }, bad: { text: 'You are doing well until somebody laughs. It takes four of you, and a van.', work: -0.01, stress: 5 } },
      { id: 'arrest', label: 'Arrest the one doing the hitting', knack: 'assertiveness', good: { text: 'He is in the back of the car before he has finished his sentence. The paperwork is longer than the fight.', work: 0.03, stress: 2 }, bad: { text: 'You take the wrong man. It is all on somebody’s camera, or in somebody’s memory, and it is put right with an apology.', work: -0.05, stress: 6 } },
      { id: 'wait', label: 'Wait for a second car', good: { text: 'By the time it comes, one of them has a broken nose. You did it by the book. You think about the nose.', stress: 4 } },
    ] } },
    { to: 'shop', at: 'somebody caught stealing', moment: { title: 'Nappies and a tin of ham', body: 'The manager wants her charged. She will not look up. It is not a clever theft.', choices: [
      { id: 'warn', label: 'Warn her, and see her home', knack: 'charisma', good: { text: 'The manager huffs, and then puts the ham back in the bag. Nobody writes that part down.', work: 0.02, happiness: 3 }, bad: { text: 'The manager writes to your sergeant. You have a conversation about discretion.', work: -0.03, happiness: 1 } },
      { id: 'charge', label: 'Do it by the book', good: { text: 'It is a clean piece of work and it goes on your record. She thanks you, which is worse.', work: 0.03, stress: 4 } },
    ] } },
  ],
  paramedic: [
    { to: 'cafe', at: 'a man on the floor', moment: { title: 'He says he is fine', body: 'He is grey, he is sweating, and he would like everybody to stop looking at him.', choices: [
      { id: 'insist', label: 'Tell him plainly he is coming with you', knack: 'assertiveness', good: { text: 'He argues as far as the doors. The hospital says another hour would have done it.', work: 0.05, happiness: 5 }, bad: { text: 'He refuses in front of witnesses and you have to let him. You ring back twice before the end of the shift.', stress: 7 } },
      { id: 'sit', label: 'Sit on the floor with him first', knack: 'empathy', good: { text: 'After a minute he says it started on Tuesday. After two he holds your sleeve. He comes.', work: 0.04, happiness: 5 }, bad: { text: 'You are gentle and it costs four minutes. He lives. You count the minutes anyway.', work: 0.01, stress: 6 } },
    ] } },
    { to: 'park', at: 'a child who has fallen', moment: { title: 'A bad arm and a worse audience', body: 'The arm is broken. The child is quite calm. It is the father who has gone white.', choices: [
      { id: 'child', label: 'Give the child a job to do', knack: 'charisma', good: { text: 'You put her in charge of the siren. She is very strict about it.', work: 0.03, happiness: 6 }, bad: { text: 'She does not want a job. She wants her arm back. You go quickly instead.', work: 0.01, stress: 2 } },
      { id: 'father', label: 'Get the father sitting down first', good: { text: 'He faints on the grass, tidily. You take two of them in.', work: 0.02, stress: 1, happiness: 2 } },
    ] } },
  ],
  firefighter: [
    { to: 'cafe', at: 'smoke over the café', moment: { title: 'Everybody is out, she says', body: 'She counts her children in the road. She counts them again. There is a light on upstairs.', choices: [
      { id: 'in', label: 'Go up', knack: 'fitness', good: { text: 'He is under the bed with the cat. You bring down both, and the cat is not grateful.', work: 0.06, happiness: 7, stress: 3 }, bad: { text: 'You have to turn back on the stairs. The second crew brings him out. You are glad, and you are ashamed, and you cough for a week.', work: 0.01, stress: 9 } },
      { id: 'ladder', label: 'Put a ladder to the window', knack: 'coordination', good: { text: 'It takes a minute longer and it is the right minute. He comes down on your shoulder.', work: 0.05, happiness: 7 }, bad: { text: 'The ladder will not sit. Somebody else goes in while you are fighting with it. Everybody lives.', work: -0.01, stress: 6 } },
    ] } },
    { to: 'work', at: 'a fire alarm at a works', moment: { title: 'It goes off every week', body: 'The manager says it is the toast again and could you be quick, because the whole shift is standing in the yard.', choices: [
      { id: 'search', label: 'Search it properly', good: { text: 'It is not the toast. It is a cable behind a wall, brown and warm. The manager goes quiet for the first time in his life.', work: 0.05, happiness: 3 } },
      { id: 'reset', label: 'Look at the toaster and reset it', knack: 'analytical', good: { text: 'It was the toast.', work: 0.01, stress: -1 }, bad: { text: 'You are back at midnight, and this time you can see it from the road.', work: -0.06, stress: 8 } },
    ] } },
  ],
};
function callout(sim: Sim, sky: Sky): Outing | undefined {
  const crew = CREWS[sim.state.player.job?.careerId ?? ''];
  const district = workDistrict(sim.state);
  if (!crew || !district) return undefined;
  const rng = rollFor(sim, 'callout');
  const call = rng.pick(CALLS[sim.state.player.job!.careerId]!);
  return {
    id: 'callout', label: crew.label, line: crew.line, title: `A call: ${call.at}`, moment: call.moment,
    there: leg(sim, sky, { id: 'callout', district, from: crew.from, to: call.to, name: cap(call.at), mode: 'car', hour: rng.pick([3, 11, 16, 22]), slack: 1.45, far: true, vehicle: crew.vehicle }),
    late: { text: 'You are not first there, and somebody has written down the time.', work: -0.03, stress: 3 },
  };
}

function schoolRun(sim: Sim, sky: Sky): Outing | undefined {
  const child = childrenOf(sim).find((c) => ageNow(sim, c) >= 5 && ageNow(sim, c) <= 10);
  if (!child || playerAge(sim) < 18) return undefined;
  const n = child.firstName;
  const mode: TravelMode = drives(sim) ? 'car' : 'walk';
  const moments: Outing['moment'][] = [
    { title: `${n} has remembered something`, body: `At the gate, with one arm in ${his(child)} coat, ${n} says that today was the day for bringing a thing in. Everybody else has a thing.`, choices: [
      { id: 'make', label: 'Make a thing out of what is in your pockets', knack: 'creativity', good: { text: `A bus ticket, a paper clip and a mint become a boat. ${n} carries it in with both hands.`, liking: 5, happiness: 3 }, bad: { text: `It looks like what it is. ${n} takes it, to be kind to you.`, liking: 1 } },
      { id: 'teacher', label: 'Go in and tell the teacher', good: { text: 'The teacher says four of them forgot. You are not the worst parent at the gate, only one of them.', liking: 2 } },
      { id: 'cope', label: `Tell ${him(child)} it will be all right`, knack: 'publicSpeaking', good: { text: `${cap(he(child))} thinks about it and decides that it will. You wish you were as sure.`, liking: 2 }, bad: { text: `It is not all right. You hear about it at tea, and at bath time, and in the dark.`, liking: -3, stress: 2 } },
    ] },
    { title: `${n} does not want to go in`, body: `There is a boy, it turns out. ${n} tells this to your sleeve.`, choices: [
      { id: 'listen', label: 'Get down and hear all of it', knack: 'empathy', good: { text: `It takes six minutes. It is about a pencil, and it is not about a pencil. ${n} goes in.`, liking: 6 }, bad: { text: `The more you ask, the less there is. ${n} goes in without looking round.`, liking: 1, stress: 3 } },
      { id: 'school', label: 'Go and see the head', knack: 'assertiveness', good: { text: 'You say it once, politely, standing up. By Friday the boy sits somewhere else.', liking: 5, stress: 1 }, bad: { text: 'You are told that they are all friends really. You recognise the sentence from your own school.', liking: 2, stress: 4 } },
      { id: 'push', label: 'Tell them everybody has to go', good: { text: `${n} goes in, because everybody has to. You think about it until three o’clock.`, liking: -2, stress: 3 } },
    ] },
  ];
  const here = sim.state.player.neighbourhood;
  return {
    id: 'school_run', label: `Take ${n} to school`, line: `${mode === 'car' ? 'Drive' : 'Walk'} ${him(child)} in before the bell.`, title: `School, with ${n}`, who: child.id, moment: rollFor(sim, 'school').pick(moments),
    there: leg(sim, sky, { id: 'school', district: here, from: 'home', to: 'school', mode, hour: 8.6, slack: 1.6 }),
    back: leg(sim, sky, { id: 'school_home', district: here, from: 'school', to: 'home', name: 'Home', mode, hour: 9 }),
    late: { text: `The gate is shut. ${n} has to go in through the office and sign a book, in capitals.`, liking: -2, stress: 2 },
  };
}

function evening(sim: Sim, sky: Sky): Outing | undefined {
  const p = partner(sim);
  if (!p || playerAge(sim) < 18 || ageNow(sim, p) < 18 || (togetherBlocker(sim, 'out') && togetherBlocker(sim, 'talk'))) return undefined;
  const n = p.firstName;
  const here = sim.state.player.neighbourhood;
  const apart = partnerView(sim)?.living !== 'together';
  const mode: TravelMode = drives(sim) ? 'car' : 'walk';
  const why = togetherBlocker(sim, 'out');
  return {
    id: 'evening', label: `An evening out with ${n}`, line: apart ? `Meet ${him(p)} on time, go out, and get home.` : `The two of you, a table, and the way home.`, title: `Out with ${n}`, who: p.id,
    moment: { title: `${n}, across a table`, body: `${n} has made an effort, and is waiting to see whether you noticed.`, choices: [
      { id: 'table', label: 'Notice. Order the good one', hint: `${price(sim, 0.25)}. The table, a film, the walk home.`, ...(why ? { reason: why } : {}), knack: 'charisma', good: { text: `You say it before you have sat down. ${n} pretends it was nothing and is pleased until Thursday.`, together: 'out', liking: 2 }, bad: { text: `You notice the wrong thing. It is still a good evening, once you have both stopped laughing.`, together: 'out' } },
      { id: 'talk', label: 'Skip the film and talk properly', hint: 'The conversation you have both been walking around.', knack: 'empathy', good: { text: 'The waiter comes three times and goes away three times.', together: 'talk', liking: 1 }, bad: { text: 'It comes out in the wrong order, but it comes out.', together: 'talk', stress: 2 } },
    ] },
    there: leg(sim, sky, { id: 'evening', district: here, from: 'home', to: 'cafe', name: `${n}, and a table`, mode, hour: 19.2, slack: 1.7 }),
    back: leg(sim, sky, { id: 'evening_home', district: here, from: 'cafe', to: 'home', name: 'Home', mode, hour: 22.4 }),
    late: { text: `${n} has read the menu twice and knows the names of the fish.`, liking: -3 },
  };
}

const bestFriend = (sim: Sim): Npc | undefined => Object.values(sim.state.npcs).filter((n) => isAlive(n) && !n.relation && !['spouse', 'partner', 'ex', 'family'].includes(n.bond) && n.relationship >= 25 && ageNow(sim, n) >= 18 && Math.abs(ageNow(sim, n) - playerAge(sim)) < 15).sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id))[0];
function nightOut(sim: Sim, sky: Sky): Outing | undefined {
  const f = playerAge(sim) >= 18 ? bestFriend(sim) : undefined;
  if (!f) return undefined;
  const n = f.firstName;
  const here = sim.state.player.neighbourhood;
  return {
    id: 'night_out', label: `A night out with ${n}`, line: 'On foot, both ways. That is the rule, and it is a good one.', title: `Out with ${n}`, who: f.id,
    moment: { title: 'Last orders, nearly', body: `It has been a good night and it could stop here. ${n} has the look of somebody about to suggest something.`, choices: [
      { id: 'round', label: 'Your round', hint: `${price(sim, 0.06)}.`, ...(canPay(sim, 0.06) ? {} : { reason: 'You have nothing left to buy it with.' }), knack: 'charisma', good: { text: `${n} tells the story about the wedding again. It is better than last time, and less true.`, liking: 5, happiness: 5, money: -0.06 }, bad: { text: `One too many. ${n} says something about your family and you both go home on it.`, liking: -4, stress: 2, money: -0.06 } },
      { id: 'chips', label: 'Something to eat, on a wall', hint: `${price(sim, 0.02)}.`, ...(canPay(sim, 0.02) ? {} : { reason: 'Not even that.' }), good: { text: `You sit on a wall in the cold and say the thing you came out to say. ${n} hands you the last one.`, liking: 4, happiness: 3, stress: -4, money: -0.02 } },
      { id: 'go', label: 'Call it a night', good: { text: 'You are in bed by midnight, and very pleased with yourself about it.', happiness: 1, stress: -3 } },
    ] },
    there: leg(sim, sky, { id: 'night', district: here, from: 'home', to: 'pub', mode: 'walk', hour: 19.6, slack: 1.8 }),
    back: leg(sim, sky, { id: 'night_home', district: here, from: 'pub', to: 'home', name: 'Home', mode: 'walk', hour: 23.4 }),
    late: { text: `${n} has already drunk yours.`, liking: -1 },
  };
}

function court(sim: Sim, sky: Sky): Outing | undefined {
  const file = chargesWaiting(sim).find((k) => { const to = (k.hearingDay ?? k.filedDay + 60) - sim.state.day; return to >= 0 && to <= 31; });
  if (!file) return undefined;
  const mode: TravelMode = drives(sim) ? 'car' : 'walk';
  const here = sim.state.player.neighbourhood;
  return {
    id: 'court', label: 'Get to court on time', line: 'A first appearance: your name, your address, and a date. They start without you.', title: 'Court, ten o’clock',
    moment: { title: 'The corridor outside', body: 'There is a bench, and a vending machine or a tea urn, and a man asleep in a suit. In a minute they will call your name.', choices: [
      { id: 'read', label: 'Read the papers again', knack: 'analytical', good: { text: 'You find the page they had wrong. It does not win anything. It means you know your own case.', stress: -5 }, bad: { text: 'It is worse written down. You read the same line until they call you.', stress: 4 } },
      { id: 'breathe', label: 'Sit still, and breathe', knack: 'stressTolerance', good: { text: 'You say your name in a steady voice and you are given a date. It takes four minutes.', stress: -6 }, bad: { text: 'You say your name twice, because the first time nothing came out.', stress: 2 } },
    ] },
    there: leg(sim, sky, { id: 'court', district: here, from: 'home', to: 'police', name: 'The court', mode, hour: 9.6, slack: 1.5 }),
    back: leg(sim, sky, { id: 'court_home', district: here, from: 'police', to: 'home', name: 'Home', mode, hour: 11.5 }),
    late: { text: 'They have called your name twice. The bench is not amused, and the costs of the wasted hour are yours.', money: -0.3, stress: 6 },
  };
}

function hospital(sim: Sim, sky: Sky): Outing | undefined {
  const due = sim.state.partner?.expecting;
  const mother = due && sim.state.npcs[due.otherId];
  if (!due || !mother || !isAlive(mother) || mother.sex !== 'female' || due.due - sim.state.day > 45 || due.due <= sim.state.day) return undefined;
  const n = mother.firstName;
  const here = sim.state.player.neighbourhood;
  const mode: TravelMode = drives(sim) ? 'car' : 'walk';
  return {
    id: 'hospital', label: `Get ${n} to the hospital`, line: `${n} is holding the kitchen table and says it is probably nothing.`, title: `The hospital, with ${n}`, who: mother.id,
    moment: { title: 'It is not tonight', body: `The midwife is kind about it. It happens to everybody. ${n} is embarrassed, and frightened, and trying not to be either.`, choices: [
      { id: 'hand', label: 'Say you would do it every night', knack: 'empathy', good: { text: `${n} laughs, and then cries, and then wants toast. You find toast.`, liking: 6, stress: -2 }, bad: { text: 'It comes out sounding like a complaint. You try again with toast.', liking: 2 } },
      { id: 'ask', label: 'Ask the midwife everything you have been afraid to', good: { text: 'She answers all eleven questions. You go home knowing which bag, which door and which bell.', liking: 3, stress: -5 } },
    ] },
    there: leg(sim, sky, { id: 'hospital', district: here, from: 'home', to: 'hospital', mode, hour: 2.5, slack: 1.4 }),
    back: leg(sim, sky, { id: 'hospital_home', district: here, from: 'hospital', to: 'home', name: 'Home', mode, hour: 5.4 }),
    late: { text: `It takes too long, and ${n} does not say so.`, liking: -1, stress: 5 },
  };
}

function parentTrip(sim: Sim, sky: Sky): Outing | undefined {
  const old = parents(sim).find((x) => ageNow(sim, x) >= 72);
  if (!old || playerAge(sim) < 18) return undefined;
  const n = old.firstName;
  const here = sim.state.player.neighbourhood;
  const mode: TravelMode = drives(sim) ? 'car' : 'walk';
  return {
    id: 'parent', label: `Take ${n} to an appointment`, line: `Your ${old.relation} says ${he(old)} can get the bus. ${cap(he(old))} cannot really get the bus.`, title: `The hospital, with ${n}`, who: old.id,
    moment: { title: 'In the waiting room', body: `${n} has brought every letter the hospital ever sent, in a carrier bag. ${cap(he(old))} has not opened the last two.`, choices: [
      { id: 'read', label: 'Read them out, slowly', knack: 'empathy', good: { text: `It is not as bad as ${he(old)} thought. ${cap(he(old))} had been thinking it since March.`, liking: 6, stress: -1 }, bad: { text: `${cap(he(old))} says you are doing the voice you do for children. You are.`, liking: 1, stress: 2 } },
      { id: 'go_in', label: `Go in with ${him(old)}`, knack: 'assertiveness', good: { text: 'You ask the question twice, until the answer is in ordinary words.', liking: 5, stress: 1 }, bad: { text: `${n} tells the doctor that everything is fine, and gives you a look about it.`, liking: 1, stress: 3 } },
      { id: 'wait', label: `Let ${him(old)} go in alone`, good: { text: `${cap(he(old))} comes out with a new letter and says it was nothing. You will read it when ${he(old)} is making the tea.`, liking: 2, stress: 2 } },
    ] },
    there: leg(sim, sky, { id: 'parent', district: here, from: 'home', to: 'hospital', mode, hour: 10.4, slack: 1.8 }),
    back: leg(sim, sky, { id: 'parent_home', district: here, from: 'hospital', to: 'home', name: 'Home, and tea', mode, hour: 12.5 }),
    late: { text: `The appointment has gone, and they will write with another. ${n} says it does not matter, in that way.`, liking: -2, stress: 3 },
  };
}

const MAKE: Record<OutingId, (sim: Sim, sky: Sky) => Outing | undefined> = { court, hospital, work, callout, school_run: schoolRun, evening, night_out: nightOut, parent: parentTrip };
const ORDER = Object.keys(MAKE) as OutingId[];

/** What there is to do yourself this month, most pressing first. Looks and does not write. */
export function outingsOpen(sim: Sim, sky: Sky): Outing[] {
  if (sim.state.ended || inPrison(sim)) return [];
  return ORDER.filter((id) => !done(sim, id) && !(id === 'work' && playedThisMonth(sim.state))).flatMap((id) => MAKE[id](sim, sky) ?? []);
}

// ---------------------------------------------------------------------------------------------------------------------
// What came of it

function apply(sim: Sim, e: Effect, who: string | undefined): void {
  if (e.together) doTogether(sim, e.together);
  feel(sim, e);
  if (e.liking) bond(sim, who, { liking: e.liking });
  if (e.money) (e.money > 0 ? give : charge)(sim, Math.abs(e.money));
  const job = sim.state.player.job;
  if (e.work && job) job.performance = clamp(job.performance + e.work, 0, 1);
}

const KIND = 'outing';
/** The choice given when the middle of a working day was the job's own game or its difficult day. */
export const SHIFT = 'shift';
registerActionHandler('life', KIND, (sim, request) => {
  const { id, choice, onTime, bumps, skipped } = request.inputs as { id: OutingId; choice: string; onTime: boolean; bumps: number; skipped: boolean };
  // `clear` weather: what is decided never depends on the sky it was drawn under.
  const o = done(sim, id) ? undefined : MAKE[id]?.(sim, 'clear');
  if (!o) return { ok: false, outcome: 'gone', text: 'That can wait until next month.' };
  const city = cityOf(sim);
  const rng = dice(sim, `outing-result:${id}`);
  (city.outings ??= {})[id] = monthOf(sim);
  const parts: string[] = [];
  const prompt = skipped ? rng.chance(0.82) : onTime;
  if (!prompt) { apply(sim, o.late, o.who); if (o.late.text) parts.push(o.late.text); }
  const moment = o.moment;
  // A shift that was really worked has already been counted by the job.
  const c = choice === SHIFT ? undefined : (moment.choices.find((x) => x.id === choice && !x.reason) ?? moment.choices.find((x) => !x.reason));
  if (c) {
    const well = !c.bad || !c.knack || rng.chance(clamp(0.58 + knack(sim, c.knack) * 0.3, 0.15, 0.92));
    const e = well ? c.good : c.bad!;
    apply(sim, e, o.who);
    parts.push(e.text);
    log(sim, { kind: 'system', title: o.id === 'callout' ? o.title : moment.title, text: e.text, significance: 1, ...(o.who ? { npcIds: [o.who] } : {}), eventId: `outing_${id}` });
  }
  if (bumps > 0 && !skipped) {
    if (id === 'callout') { apply(sim, { text: '', work: -0.01 * Math.min(5, bumps) }, undefined); parts.push('The paint on it is a matter for a form in three parts.'); }
    else { const hit = knocks(sim, bumps).trim(); if (hit) parts.push(hit); }
  }
  return { ok: true, outcome: prompt ? 'on_time' : 'late', text: parts.join(' ') };
});

export interface OutingResult { choice?: string; onTime?: boolean; bumps?: number; skipped?: boolean }
export function finishOuting(sim: Sim, id: OutingId, r: OutingResult): string {
  return resolveAction(sim, { system: 'life', kind: KIND, actor: { type: 'player' }, origin: 'player_choice', stream: 'world', inputs: { id, choice: r.choice ?? '', onTime: r.onTime ?? true, bumps: Math.min(99, r.bumps ?? 0), skipped: r.skipped ?? false } }).outcome?.text ?? '';
}
