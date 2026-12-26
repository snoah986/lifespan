/**
 * A line out of the city: a phone, a train, a small town and somebody else's flat (docs/HAPPINESS_REDESIGN.md).
 * London calls it county lines; New York sends people upstate; Berlin sends them into Brandenburg.
 *
 * Worked as a child, it is exploitation and written as that: a debt that was arranged, school missed, a way out on
 * every card, and an officer who may see a victim. Run as an adult, it is the player who chooses who carries and whose
 * flat it is, and the law has a word for each answer.
 */
import { log, systemCard } from '../engine/events';
import { multiply } from '../engine/money';
import { recordCrimeCase } from '../engine/justiceLedger';
import { birthDayForAge, clamp, createNpc, newId, playerAge, write, type Sim } from '../engine/sim';
import type { Card, CardChoice, Npc } from '../engine/state';
import { childFoundAs } from '../systems/localJustice';
import { byRegion } from '../world/countries';
import { currentTie } from '../world/streets';
import type { Line, LineState, StreetState } from '../world/streetState';
import { resolveErrand, takeWayOut, waysOut, type WayOut } from './belonging';
import { exits } from './beef';
import { nudge } from './effects';
import { addToStash, awe, card, paths, type ActionDef } from './paths';
import { clearOf, fullName, heOf, himOf, mark, myCrew, parentOf, remember, streetRoll, yearNow } from './streetCore';

const opt = (id: string, label: string, hint: string): CardChoice => ({ id, label, hint });

export interface LineWords { towns: readonly string[]; name: string; ride: string; to: string }
/** What it is called here, in the years there is one. */
export function lineWords(sim: Sim): LineWords | undefined {
  const y = yearNow(sim);
  return byRegion<LineWords | undefined>(sim.state.region, {
    uk: y >= 2009 && y < 2050 ? { towns: ['Hastings', 'Ipswich', 'Margate', 'Great Yarmouth', 'Swindon', 'Southend'], name: 'a county line', ride: 'the 7.12', to: 'by the sea' } : undefined,
    us: y >= 1987 && y < 2045 ? { towns: ['Newburgh', 'Poughkeepsie', 'Utica', 'Binghamton', 'Elmira'], name: 'an upstate run', ride: 'the bus from Port Authority', to: 'upstate' } : undefined,
    de: y >= 1994 && y < 2050 ? { towns: ['Eberswalde', 'Cottbus', 'Frankfurt (Oder)', 'Schwedt'], name: 'a run into Brandenburg', ride: 'the regional train', to: 'an hour out' } : undefined,
  });
}
const lineOf = (st: StreetState): LineState => (st.line ??= { trips: 0, mine: [], opened: 0 });
const townFor = (sim: Sim, w: LineWords, key: string): string => streetRoll(sim, `town:${key}`).pick(w.towns);

/** Whoever lived there first. They let one person in, once. */
function holder(sim: Sim, key: string): Npc {
  const rng = streetRoll(sim, `holder:${key}`);
  const n = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(34, 68)), context: 'other', relationship: 0, occupation: 'on the sick' });
  n.tier = 'background';
  n.happiness = 25;
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------
// Sent, as a child

function childCard(sim: Sim, st: StreetState, w: LineWords): Card {
  const l = lineOf(st);
  const age = playerAge(sim);
  const town = townFor(sim, w, 'mine');
  const rng = streetRoll(sim, 'line_child');
  const parent = parentOf(sim);
  const make = (id: string, title: string, body: string, go: CardChoice, no: CardChoice = opt('refuse', 'Say you can’t', 'There will be a conversation. Say it often enough and they stop asking.')) =>
    systemCard(sim, id, { title, body: write(sim, body), choices: [go, no, ...exits(sim, 3)], category: 'path', interrupt: 'danger' });
  if (l.trips === 0) return make('path_line_first', 'A return ticket', `${w.ride.replace(/^./, (c) => c.toUpperCase())}, on Friday, to ${town}. You have never been. There is a phone in the bag, and an address, and a thing you are told not to open and shown how to hide. You are ${age}. Two nights, they say. You will be back for school. They buy you trainers for it, and the box is already in your hands.`, opt('go', 'Go', 'It feels like being picked. That is what it is supposed to feel like.'));
  if (!l.flatId || !sim.state.npcs[l.flatId]) l.flatId = holder(sim, 'child').id;
  const flat = sim.state.npcs[l.flatId]!;
  const list = [
    () => make('path_line_flat', `${flat.firstName}’s flat`, `It is ${flat.firstName}’s flat. ${flat.firstName} sleeps in the bath now, because there are people in the bedroom. ${heOf(flat) === 'he' ? 'He' : 'She'} gives you half of ${heOf(flat) === 'he' ? 'his' : 'her'} toast, and asks how old you are, and looks at the wall for a bit when you say.`, opt('go', 'Stay until Sunday', 'The phone rings every four minutes. You learn to sleep in between.')),
    () => make('path_line_robbed', 'They took everything', `Two men at the door in ${town}, who knew which door. It is all gone: the phone, the money, your coat. Back home you are told what it cost. It is a number you have only seen on the side of a car. You can pay it off, they say kindly, if you go every week. It is a trick, and an old one: the two men work for them.`, opt('go', 'Go every week', 'You will never pay it off. You were never meant to.')),
    () => make('path_line_missing', 'Missing', `${parent ? `${parent.firstName} has been to the police station with your school photograph.` : 'The school has rung every number they have for you.'} It is on a lamp post in ${sim.state.player.neighbourhood}, and you see it from the bus. You look so young in it. You have been in ${town} for nine days.`, opt('go', 'Go back out there', `They ring while you are looking at it.`), opt('refuse', 'Go home and say nothing', 'A bath, a plate of food, and somebody standing in the doorway watching you eat.')),
    () => make('path_line_younger', 'The new one', `There is a new one on ${w.ride}. He is twelve. They want you to show him how it works, and he keeps looking at your trainers. You remember exactly what that felt like.`, opt('go', 'Show him', 'You are good at it. You hear yourself say it: you’re the only one I trust.'), opt('refuse', 'Tell him to go home', 'Give him the fare. Say anything that works.')),
  ];
  return (l.trips === 1 ? list[0]! : l.trips === 2 ? list[1]! : rng.pick(list))();
}

function resolveChild(sim: Sim, c: Card, choice: string): string {
  const st = sim.state.streets!;
  const l = lineOf(st);
  const p = sim.state.player;
  if (choice.startsWith('exit:')) { l.trips = Math.max(l.trips, 1); st.debt = undefined; return takeWayOut(sim, choice.slice(5) as WayOut['id']); }
  if (choice === 'refuse') {
    if (c.eventId === 'path_line_younger') { p.happiness = clamp(p.happiness + 5, 0, 100); return `You give him the fare and tell him the worst thing you can think of, and most of it is true. He cries, and calls you something, and gets on the other train. ${resolveErrand(sim, 'refuse', 'victim')}`; }
    return resolveErrand(sim, 'refuse', 'victim');
  }
  l.trips++;
  const tie = currentTie(st);
  if (tie) tie.tests++;
  p.stress = clamp(p.stress + 9, 0, 100);
  p.happiness = clamp(p.happiness - 4, 0, 100);
  if (p.schooling) { p.schooling.conduct = clamp(p.schooling.conduct - 7, 0, 100); p.schooling.record.truancies += 2; p.schooling.grades = clamp(p.schooling.grades - 3, 0, 100); }
  const parent = parentOf(sim);
  if (parent) { parent.stress = clamp(parent.stress + 10, 0, 100); parent.relationship = clamp(parent.relationship - 2, -100, 100); }
  const rng = streetRoll(sim, 'line_go');
  if (c.eventId === 'path_line_robbed' && tie) st.debt = { crewId: tie.crewId, amount: multiply(awe(sim), 6), sinceDay: sim.state.day, arranged: true };
  if (rng.chance(0.17)) {
    l.foundAt = sim.state.day;
    if (childFoundAs(sim) === 'victim') {
      const text = takeWayOut(sim, waysOut(sim)[0]!.id);
      st.debt = undefined;
      return `The door comes in at six. You are on the sofa in your school shirt. An officer crouches down until her face is level with yours, and asks your name, and then asks who told you to come here. She writes “child” in one box and “victim” in another. You had thought you were going to prison. ${text}`;
    }
    nudge(p.paths.crime, { heat: 14 });
    recordCrimeCase(sim, { crimeType: 'conspiracy_to_supply', perpetratorIds: [p.id], forensicClues: ['What was in the bag'] });
    return 'The door comes in at six. They take down your name, your school and your shoe size. Nobody asks who bought the shoes.';
  }
  addToStash(sim, p.paths.crime, multiply(awe(sim), 0.35));
  nudge(p.paths.crime, { heat: 3, standing: 3 });
  switch (c.eventId) {
    case 'path_line_first': return 'It smells of damp and other people. The phone never stops. By Sunday you know the names of nine people who would sell their own kettle, and one of them told you that you have lovely manners. You are home at four in the morning, and at school at nine, with sand in your trainers.';
    case 'path_line_flat': return `You stay until Sunday. ${sim.state.npcs[l.flatId ?? '']?.firstName ?? 'Somebody'} asks you, on the last night, if you could ask them to leave. You say you will. You are a child, and nobody does what you say.`;
    case 'path_line_robbed': return 'You go every week. The number gets smaller and then, for reasons nobody can explain to you, it gets bigger.';
    case 'path_line_younger': return 'He is quick. He is better at it than you were. On the train back he falls asleep on your shoulder, and you sit very still so as not to wake him, and look out of the window at nothing at all.';
    default: return 'You go back out there. The lamp post is on the way to the station.';
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Run, as an adult

const NAMES = ['Mango', 'Tony', 'Bigz', 'Summer', 'Ace', 'Rio', 'Jay', 'Coco'];
function openCard(sim: Sim, w: LineWords): Card {
  return systemCard(sim, 'path_line_open', {
    title: 'A phone with a name',
    body: write(sim, `It needs three things: a phone people know the number of, somebody to carry, and somewhere to sit in ${townFor(sim, w, 'open')}. The phone is the easy part. How it runs is up to you, and nobody else will ever be able to say it was not.`),
    choices: [
      opt('grown', 'Grown-ups, and a room you pay for', 'It earns less, and they answer back. If it goes wrong it is supply, and only supply.'),
      opt('kids', 'The young ones, and a room you pay for', 'They are cheap and they do not ask. The law calls it slavery, and it is.'),
      opt('taken', 'The young ones, and somebody else’s flat', 'There is always somebody lonely with a spare room. It earns the most. You know what this is.'),
      opt('no', 'Leave it', 'Put the phone in a drain.'),
    ],
    category: 'path', interrupt: 'danger',
  });
}

function startLine(sim: Sim, how: 'grown' | 'kids' | 'taken'): string {
  const st = sim.state.streets!;
  const w = lineWords(sim)!;
  const l = lineOf(st);
  const rng = streetRoll(sim, 'line_start');
  const used = new Set(l.mine.map((x) => x.town));
  const town = rng.pick(w.towns.filter((t) => !used.has(t)));
  const line: Line = { id: newId(sim, 'line'), town, name: rng.pick(NAMES), since: sim.state.day, hands: how === 'grown' ? 'grown' : 'kids', base: how === 'taken' ? 'taken' : 'rented', watched: 0 };
  let who = '';
  if (how === 'taken') {
    const n = holder(sim, line.id);
    n.grudge = 14; n.relationship = -40;
    line.holderId = n.id;
    remember(sim, n.id, 'took over the flat, and stayed', -5, 8);
    who = ` The flat is ${fullName(n)}’s. ${n.firstName} let one of yours in to use the toilet.`;
  }
  l.mine.push(line);
  l.opened++;
  nudge(paths(sim).crime, { heat: 6, standing: 8 });
  log(sim, { kind: 'milestone', title: 'A line out of town', text: `${town}, and a phone called ${line.name}. ${how === 'grown' ? 'Grown people, and a room with a lease.' : 'You said they offered.'}`, significance: 4, eventId: 'crime_line' });
  return `By the end of the month people in ${town} are ringing ${line.name}, who does not exist, at all hours.${who} ${how === 'grown' ? 'The two you hired want petrol money.' : 'The one you send first is fifteen. You buy him trainers. You remember, or somebody told you, that it works.'}`;
}

const rankFor = [2, 3, 4];
function openBlocker(sim: Sim): string | undefined {
  const st = sim.state.streets!;
  const n = st.line?.mine.length ?? 0;
  const c = paths(sim).crime;
  if (n >= 3) return 'Three phones is as many as one person can lie about.';
  const tie = currentTie(st);
  if (n === 0 && ((tie && tie.rank >= 1) || (st.line?.trips ?? 0) >= 4)) return undefined;
  return c.rank >= rankFor[n]! ? undefined : n ? 'One line is a job. Another one needs people who are afraid of you.' : 'Nobody would supply you yet.';
}

export const LINE_GROUP = 'A line';
export function lineActions(): ActionDef[] {
  const mine = (sim: Sim) => sim.state.streets?.line?.mine ?? [];
  const run = (sim: Sim) => playerAge(sim) >= 18 && Boolean(sim.state.streets);
  return [
    {
      id: 'line_open', path: 'crime', group: LINE_GROUP,
      label: (sim) => (mine(sim).length ? 'Start another line' : `Start ${lineWords(sim)?.name ?? 'a line'}`),
      hint: 'A small town with nobody holding it. Money every week, and somebody on a train for it.',
      show: (sim) => run(sim) && paths(sim).crime.active && Boolean(lineWords(sim)) && (Boolean(myCrew(sim)) || paths(sim).crime.rank >= 2 || mine(sim).length > 0),
      blocker: openBlocker,
      run: (sim) => [openCard(sim, lineWords(sim)!)],
    },
    {
      id: 'line_home', path: 'crime', group: LINE_GROUP, free: true,
      label: () => 'Send the young ones home',
      hint: 'Use grown people and a rented room. It earns about half. They go back to school, some of them.',
      show: (sim) => run(sim) && mine(sim).some((x) => x.hands === 'kids' || x.base === 'taken'),
      run: (sim) => {
        for (const x of mine(sim)) { x.hands = 'grown'; x.base = 'rented'; const n = x.holderId ? sim.state.npcs[x.holderId] : undefined; if (n) n.happiness = clamp(n.happiness + 20, 0, 100); }
        return [card(sim, 'path_line', 'The fare home', 'You give them the fare and tell them not to come back. One of them asks what he did wrong. You cannot think of an answer that is short enough.', { significance: 3 })];
      },
    },
    {
      id: 'line_close', path: 'crime', group: LINE_GROUP, free: true,
      label: (sim) => (mine(sim).length > 1 ? 'Turn the phones off' : `Turn ${mine(sim)[0]?.name ?? 'the phone'} off`),
      hint: 'It stops the day you say so. Everything already done stays done.',
      show: (sim) => run(sim) && mine(sim).length > 0,
      run: (sim) => {
        const names = mine(sim).map((x) => x.town).join(' and ');
        sim.state.streets!.line!.mine = [];
        nudge(paths(sim).crime, { heat: -6, standing: -8 });
        return [card(sim, 'path_line', 'It rings once more', `You take the back off, and the battery out, and drop it off a bridge in two pieces. In ${names} somebody else’s phone starts ringing within the week. It is not you, though. That is the only part you had any say in.`, { significance: 4 })];
      },
    },
  ];
}

function adultMonth(sim: Sim, st: StreetState): Card | undefined {
  const l = st.line;
  const c = paths(sim).crime;
  if (!l?.mine.length || c.busy) return undefined;
  const rng = streetRoll(sim, 'line_month');
  for (const x of l.mine) {
    addToStash(sim, c, multiply(awe(sim), (x.hands === 'kids' ? 2.6 : 1.4) + (x.base === 'taken' ? 0.7 : 0)));
    x.watched = clamp(x.watched + (x.hands === 'kids' ? 3 : 1.6) + (x.base === 'taken' ? 1.4 : 0) + rng.int(0, 2), 0, 100);
    nudge(c, { heat: x.hands === 'kids' ? 2.4 : 1.6 });
  }
  if (sim.state.queue.length) return undefined;
  const x = [...l.mine].sort((a, b) => b.watched - a.watched)[0]!;
  if (rng.chance((x.watched / 100) ** 2 * 0.22)) return raid(sim, st, x);
  if (!clearOf(sim, st, 'line', 120) || !rng.chance(0.3)) return undefined;
  mark(sim, st, 'line');
  const flat = x.holderId ? sim.state.npcs[x.holderId] : undefined;
  const make = (id: string, title: string, body: string, choices: CardChoice[]) => systemCard(sim, id, { title, body: write(sim, body), choices, category: 'path', interrupt: 'danger' });
  const kids = x.hands === 'kids';
  const list = [
    () => make('path_line_rival', 'Somebody else’s number', `There is another phone in ${x.town} now, and it is cheaper. Two of yours came home on foot with no shoes.`, [opt('war', 'Send people up there', 'It is a small town with a small hospital.'), opt('split', 'Agree who has which side', 'Half of it, and nobody hurt. Business.'), opt('drop', `Let ${x.town} go`, 'Turn it off. There are other ways to be tired.')]),
    ...(kids ? [
      () => make('path_line_mother', 'A mother rings', `You do not know how she got the number. She does not shout. She says his name, and that he is fourteen, and that he has asthma, and asks if you could just tell her whether he has got his inhaler.`, [opt('home', 'Send him home tonight', 'He will be on the last train. You will not hear from either of them again.'), opt('lie', 'Say she has the wrong number', 'She says thank you. She actually says thank you.')]),
      () => make('path_line_arrest', 'One of yours has been picked up', `He is fifteen, and he is in a police station in ${x.town}, and he has not said anything. Somebody has to decide what happens about the stock he lost.`, [opt('leave', 'Leave him be', 'It is gone. He is a child. You had nearly forgotten.'), opt('debt', 'Tell him he owes it', 'It is how it is done. It was very likely how it was done to you.')]),
    ] : []),
    ...(flat && flat.deathDay === undefined ? [() => make('path_line_holder', flat.firstName, `${flat.firstName} is ill. One of yours rings to say ${heOf(flat)} has been on the kitchen floor since last night, and do they ring somebody, because if they ring somebody that is the flat gone.`, [opt('ring', 'Ring an ambulance', `That is the flat gone, and probably the line. ${flat.firstName} lives.`), opt('wait', 'Tell them to wait', 'You say it quite quickly.')])] : []),
  ];
  return rng.pick(list)();
}

function raid(sim: Sim, st: StreetState, x: Line): Card {
  const l = st.line!;
  l.mine = l.mine.filter((y) => y !== x);
  const c = paths(sim).crime;
  const slavery = x.hands === 'kids' || x.base === 'taken';
  recordCrimeCase(sim, { crimeType: slavery ? 'supply_line' : 'conspiracy_to_supply', perpetratorIds: [sim.state.player.id], forensicClues: [`The ${x.name} phone, and where it slept`, slavery ? 'A boy who told them who bought his shoes' : 'A tenancy agreement'], witnessIds: x.holderId ? [x.holderId] : [] });
  nudge(c, { heat: slavery ? 50 : 32 });
  sim.state.player.stress = clamp(sim.state.player.stress + 18, 0, 100);
  return card(sim, 'path_line_raid', `${x.town}, six in the morning`, slavery ? `They take the door off. There are two boys asleep in their coats${x.holderId ? ', and a grown man in the bath' : ''}. Nobody puts handcuffs on the boys. They are given a blanket each and asked, gently, who sent them. On the paperwork the word is not supply. The word is slavery, and your phone was next to theirs every Friday for a year.` : `They take the door off. It is two men and a set of scales, and one of the men has already asked for a lawyer. Your phone was next to theirs every Friday for a year.`, { significance: 5, interrupt: 'danger' });
}

function resolveAdult(sim: Sim, c: Card, choice: string): string {
  const st = sim.state.streets!;
  const l = lineOf(st);
  const p = sim.state.player;
  const x = [...l.mine].sort((a, b) => b.watched - a.watched)[0];
  const rng = streetRoll(sim, 'line_answer');
  if (c.eventId === 'path_line_open') return choice === 'no' ? 'You put the phone in a drain. It rings once, on the way down.' : startLine(sim, choice as 'grown' | 'kids' | 'taken');
  if (c.eventId === 'path_line_offer') {
    if (choice === 'take') { joinTrade(sim); return startLine(sim, 'grown'); }
    if (choice === 'out') { const tie = currentTie(st); if (tie) { tie.leftDay = sim.state.day; tie.leftHow = 'too old to be sent, and old enough to stop'; } paths(sim).crime.active = false; paths(sim).crime.leftDay = sim.state.day; p.happiness = clamp(p.happiness + 6, 0, 100); return 'You put it back on the table. You say you were a kid. Nobody argues with that, since everybody there was one. You are on a bus before your hands start shaking, and you do not go back for your coat.'; }
    return 'You say you will think about it. They say of course. The phone stays on the table, ringing.';
  }
  if (!x) return 'There is no line any more.';
  const heat = (n: number) => nudge(p.paths.crime, { heat: n });
  switch (`${c.eventId}:${choice}`) {
    case 'path_line_rival:war': heat(14); x.watched = clamp(x.watched + 18, 0, 100); if (rng.chance(0.3)) { p.stress = clamp(p.stress + 10, 0, 100); return `It is in the local paper under a photograph of a carnival queen. A man nobody meant to hit is in the small hospital. ${x.town} had not had one of those in eleven years.`; } return 'They have gone by the weekend. They leave the flat very tidy, which bothers you.';
    case 'path_line_rival:split': return `You meet a boy of twenty-two in a car park with a sea view. He is polite. You shake hands over a town neither of you could find on a map two years ago.`;
    case 'path_line_rival:drop': l.mine = l.mine.filter((y) => y !== x); return `You let ${x.town} go. It does not notice.`;
    case 'path_line_mother:home': p.happiness = clamp(p.happiness + 4, 0, 100); return 'He is on the last train. You never find out if he got the seat by the window. A week later there is a message with no name on it that just says thank you, and you delete it, and then wish you had not.';
    case 'path_line_mother:lie': x.watched = clamp(x.watched + 14, 0, 100); p.happiness = clamp(p.happiness - 5, 0, 100); return 'You say she has the wrong number. She says thank you, and sorry for bothering you. She writes the number down, and the time, and takes both to a desk sergeant who has a son.';
    case 'path_line_arrest:leave': return 'You let it go. It costs you a month’s money. He goes back to school, and is told by a teacher that he looks tired.';
    case 'path_line_arrest:debt': x.watched = clamp(x.watched + 9, 0, 100); p.happiness = clamp(p.happiness - 3, 0, 100); return 'You tell him he owes it. You use the kind voice. You did not know that you had learned it.';
    case 'path_line_holder:ring': { const n = sim.state.npcs[x.holderId ?? '']; l.mine = l.mine.filter((y) => y !== x); if (n) n.health = clamp(n.health + 10, 0, 100); return `They ring. There are uniforms in the kitchen inside ten minutes, and your two are out of the window with a phone each. ${n?.firstName ?? 'He'} lives, and gets ${n && himOf(n) === 'her' ? 'her' : 'his'} door back, and sleeps in ${n && himOf(n) === 'her' ? 'her' : 'his'} own bed.`; }
    case 'path_line_holder:wait': {
      const n = sim.state.npcs[x.holderId ?? ''];
      if (n && rng.chance(0.5)) { n.deathDay = sim.state.day; n.deathCause = 'alone, on a kitchen floor'; n.tier = 'frozen'; x.watched = clamp(x.watched + 45, 0, 100); heat(20); p.stress = clamp(p.stress + 20, 0, 100); p.happiness = clamp(p.happiness - 12, 0, 100); log(sim, { kind: 'milestone', title: n.firstName, text: `${fullName(n)} died in ${x.town}, in ${himOf(n) === 'her' ? 'her' : 'his'} own kitchen. Somebody had been told to wait.`, significance: 5, npcIds: [n.id], eventId: 'crime_line_death' }); return `${fullName(n)} dies at about eleven. ${heOf(n) === 'he' ? 'He' : 'She'} used to drive a school bus. One of yours, who is fifteen, sits with ${himOf(n)} the whole time, because somebody ought to, and will tell that to the police word for word.`; }
      return `${n?.firstName ?? 'He'} is sitting up by the evening, asking for tea. You had told them to wait. Everybody in that flat heard you say it.`;
    }
    default: return '';
  }
}
function joinTrade(sim: Sim): void { const c = paths(sim).crime; if (!c.active) { c.active = true; c.joinedDay ??= sim.state.day; } }

// ---------------------------------------------------------------------------------------------------------------------

export function tickLines(sim: Sim, st: StreetState): Card | undefined {
  const w = lineWords(sim);
  const age = playerAge(sim);
  const tie = currentTie(st);
  if (paths(sim).crime.busy) return undefined;
  if (age >= 18) {
    if (w && tie && !st.line?.offered && (st.line?.trips ?? 0) >= 3 && !st.line!.mine.length && !sim.state.queue.length) {
      st.line!.offered = true;
      return systemCard(sim, 'path_line_offer', { title: 'Your turn', body: write(sim, 'You are eighteen, which is no use to them on a train. They put the phone on the table instead. You could run it, they say. You know how it works better than anybody. You do. You know exactly how it works.'), choices: [opt('take', 'Pick it up', 'You would do it differently. Everybody says that.'), opt('out', 'Walk away from all of it', 'You are grown now. You can simply not be there.'), opt('later', 'Say you will think about it', 'It is still ringing.')], category: 'path', interrupt: 'danger' });
    }
    return adultMonth(sim, st);
  }
  if (!w || !tie || age < 12 || sim.state.queue.length || !clearOf(sim, st, 'errand', 100)) return undefined;
  if (!streetRoll(sim, 'line_child_go').chance(0.24)) return undefined;
  mark(sim, st, 'errand');
  return childCard(sim, st, w);
}

const CHILD = new Set(['path_line_first', 'path_line_flat', 'path_line_robbed', 'path_line_missing', 'path_line_younger']);
export const resolveLine = (sim: Sim, c: Card, choice: string): string => (CHILD.has(c.eventId) ? resolveChild(sim, c, choice) : resolveAdult(sim, c, choice));

/** The line, in words, for the page. */
export function linePage(sim: Sim): string[] {
  const l = sim.state.streets?.line;
  if (!l) return [];
  const out = l.mine.map((x) => `${x.town}. The phone is called ${x.name}. ${x.hands === 'kids' ? 'Children carry for it' : 'Two grown men carry for it'}, and it sits in ${x.base === 'taken' ? `${sim.state.npcs[x.holderId ?? '']?.firstName ?? 'somebody'}’s flat, which was not offered` : 'a room you pay for'}. ${x.watched >= 60 ? 'The police there have a map with your phone on it.' : x.watched >= 30 ? 'Somebody in the police there has noticed a pattern.' : 'Nobody has joined it up yet.'}`);
  if (!out.length && playerAge(sim) < 18 && l.trips && currentTie(sim.state.streets)) out.push(`You have been sent out of the city ${l.trips === 1 ? 'once' : `${l.trips} times`}. ${sim.state.streets?.debt?.arranged ? 'You are told that you owe them for it. You do not.' : 'You have been told not to talk about it.'}`);
  return out;
}
