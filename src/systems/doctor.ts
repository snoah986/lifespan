/**
 * Your doctor and someone to talk to. A visit is booked for a date; the doctor finds what the life has earned (age,
 * health, strain, habits) and says what can be done about it in that year and country: tablets, a waiting list, a bill.
 * Nothing here is a health purchase: a treatment only mends the thing it treats, once.
 */
import { statuteOf } from './statutes';
import { yearOfDay, type Day } from '../engine/calendar';
import { log } from '../engine/events';
import { multiply, neg, zero, type Money } from '../engine/money';
import { createRng } from '../engine/rng';
import { addMoney, birthDayForAge, clamp, createNpc, fullName, isAlive, playerAge, type Sim } from '../engine/sim';
import type { CareState, Npc, TalkTopic } from '../engine/state';
import { pace, tooSoon } from '../engine/pace';
import { byCountry, byRegion } from '../world/countries';
import { kinView, settleKin, type Ill } from '../npc/heredity';
import { habitsOf, viceState } from './vices';

const awe = (sim: Sim): Money => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);
const care = (sim: Sim): CareState => (sim.state.care ??= { past: {} });
const year = (sim: Sim) => yearOfDay(sim.state.day);

// ---------------------------------------------------------------------------------------------------------------------
// Who pays

/** What the player pays here: nothing, a share, or all of it. */
export function share(sim: Sim): number {
  const law = statuteOf(sim.state, 'health_care');
  if (law !== 'as_is') return law === 'free' ? 0 : 1;
  const y = year(sim);
  return byCountry(sim.state.country, {
    UK: y >= 1949 ? 0 : 1,
    DE: 0,
    // Work brings insurance; the old have Medicare from 1966.
    US: sim.state.player.job || (playerAge(sim) >= 65 && y >= 1966) ? 0.15 : 1,
  });
}

/** Who is paying, in one line. */
export function whoPays(sim: Sim): string {
  const law = statuteOf(sim.state, 'health_care');
  if (law !== 'as_is') return law === 'free' ? 'It costs nothing, here or anywhere in the country. That is the law you made.' : 'You pay, in full, like everybody else. That is the law you made.';
  const s = share(sim);
  return byCountry(sim.state.country, {
    UK: s ? 'There is no health service yet. The doctor sends a bill.' : 'The NHS pays. What it asks of you is patience.',
    DE: 'Your Krankenkasse pays.',
    US: s === 1 ? 'You have no insurance. Every visit is a bill.' : sim.state.player.job ? 'Your job’s insurance pays most of it.' : 'Medicare pays most of it.',
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The doctor

export const doctorWord = (sim: Sim): string => byRegion(sim.state.region, { uk: 'GP', us: 'Family doctor', de: 'Hausarzt' });

/** The doctor on the books, if there is one: people keep theirs until they move, retire or die. */
export function yourDoctor(sim: Sim): Npc | undefined {
  const c = sim.state.care;
  const n = c?.doctorId ? sim.state.npcs[c.doctorId] : undefined;
  return n && isAlive(n) && c!.city === sim.state.city && sim.state.day - n.birthDay < 68 * 365.25 ? n : undefined;
}

function register(sim: Sim): Npc {
  const known = yourDoctor(sim);
  if (known) return known;
  const rng = createRng(`${sim.state.seed}:doctor:${sim.state.day}`, 'npc');
  const n = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(34, 56)), context: 'other', occupation: 'doctor', relationship: 5 });
  Object.assign(care(sim), { doctorId: n.id, city: sim.state.city });
  return n;
}

const visitDays = (sim: Sim): number => {
  const y = year(sim);
  return byRegion(sim.state.region, { uk: y < 1990 ? 3 : y < 2015 ? 7 : 16, us: 7, de: 4 });
};
export const visitCost = (sim: Sim): Money => multiply(awe(sim), 0.15 * share(sim));

export function bookBlocker(sim: Sim): string | undefined {
  const c = sim.state.care;
  if (c?.appointment !== undefined) return 'You already have an appointment.';
  if (c?.found && c.found.booked === undefined) return 'Decide about what the doctor found first.';
  // What is free is free to somebody in debt.
  const fee = visitCost(sim).units;
  if (fee > 0n && sim.state.player.money.units < fee) return 'You cannot pay for it.';
  return tooSoon(sim, 'doctor', 28);
}

export function bookDoctor(sim: Sim): string {
  const why = bookBlocker(sim);
  if (why) return why;
  pace(sim, 'doctor', 28);
  const doctor = register(sim);
  const cost = visitCost(sim);
  if (cost.units > 0n) addMoney(sim, neg(cost));
  care(sim).appointment = sim.state.day + visitDays(sim);
  return visitDays(sim) > 10 ? `You ring at eight, and are fourteenth in the queue. Dr ${doctor.surname} can see you in a fortnight or so.` : `Dr ${doctor.surname} can see you this week or next.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// What the doctor finds

export interface Ailment {
  id: string;
  name: (y: number) => string;
  /** The doctor's own words. */
  says: string;
  is: (x: { age: number; health: number; stress: number; happiness: number; year: number; drink: number; ill: ReadonlySet<Ill> }) => boolean;
  /** The inherited illness this is, when it is one (npc/heredity.ts). */
  ill?: Ill;
  how: 'tablets' | 'operation' | 'talk' | 'stop' | 'none';
  treatment: (y: number) => string;
  /** Health the cure gives back. */
  gain: number;
}

const AILMENTS: readonly Ailment[] = [
  { id: 'heart', ill: 'heart', name: () => 'Your heart', says: 'That is not indigestion. I would like someone to look at it soon.', is: (x) => x.ill.has('heart') || (x.age >= 50 && x.health < 45), how: 'operation', treatment: (y) => (y < 1970 ? 'Six weeks in bed on a ward, and no stairs after it.' : y < 1985 ? 'A bypass. They open the chest.' : 'A small tube up through the wrist or the leg.'), gain: 16 },
  { id: 'breast', ill: 'breast', name: () => 'A lump', says: 'I would like somebody to look at that this week. I am not going to guess.', is: (x) => x.ill.has('breast'), how: 'operation', treatment: (y) => (y < 1978 ? 'They take the breast, and more than the breast.' : y < 1995 ? 'They take the lump out, and then there are weeks of radiotherapy.' : 'The lump, then radiotherapy, then a tablet every day for years.'), gain: 8 },
  { id: 'ovary', ill: 'ovary', name: () => 'Something on the ovary', says: 'You have been told it was your age, I expect. I do not think it is your age.', is: (x) => x.ill.has('ovary'), how: 'operation', treatment: (y) => (y < 1978 ? 'They take out what they can see.' : 'They take out what they can see, and then there are the drips.'), gain: 6 },
  { id: 'bowel', ill: 'bowel', name: () => 'Something in the bowel', says: 'I would rather ask an embarrassing question than miss something. So I am going to ask you four.', is: (x) => x.ill.has('bowel'), how: 'operation', treatment: () => 'They take a piece out, and join up the rest.', gain: 8 },
  { id: 'huntington', ill: 'huntington', name: () => 'Huntington’s', says: 'I have known one family with this before. I am not going to pretend to you.', is: (x) => x.ill.has('huntington'), how: 'none', treatment: () => 'There is no cure. There are people who know how to help with the rest of it.', gain: 0 },
  { id: 'dementia', ill: 'dementia', name: () => 'Your memory', says: 'I am going to give you an address to remember. Then we will talk about something else.', is: (x) => x.ill.has('dementia'), how: 'none', treatment: (y) => (y < 1998 ? 'There is nothing to take for it. There is a good deal to arrange.' : 'There is a tablet that slows it, for some people, for a while.'), gain: 0 },
  { id: 'diabetes', ill: 'diabetes', name: () => 'Diabetes', says: 'You have had three glasses of water since you sat down.', is: (x) => x.ill.has('diabetes'), how: 'tablets', treatment: (y) => (y < 1957 ? 'You weigh your bread, and there is a needle if it comes to that.' : 'Tablets, no puddings, and somebody to look at your feet.'), gain: 6 },
  { id: 'glaucoma', ill: 'glaucoma', name: () => 'Glaucoma', says: 'You have been turning your head to look at me. The edges are going.', is: (x) => x.ill.has('glaucoma'), how: 'tablets', treatment: () => 'Drops, every night, for good. They keep what is left.', gain: 4 },
  { id: 'liver', name: () => 'Your liver', says: 'How much do you drink? Now double it, because everybody halves it. It has to stop.', is: (x) => x.drink >= 45, how: 'stop', treatment: () => 'There is no tablet for this. It mends if you stop.', gain: 0 },
  { id: 'ulcer', name: () => 'A stomach ulcer', says: 'You have been living on nerves and coffee.', is: (x) => x.stress >= 65 && x.age >= 25 && x.year < 1995, how: 'tablets', treatment: (y) => (y < 1977 ? 'Milk, white fish and three weeks off.' : 'Tablets, morning and night.'), gain: 8 },
  { id: 'joint', name: () => 'A worn hip', says: 'It is worn out. That is what they do.', is: (x) => x.age >= 64 && x.health < 65 && x.year >= 1965, how: 'operation', treatment: () => 'A new one. You will be on sticks for six weeks.', gain: 10 },
  { id: 'pressure', ill: 'pressure', name: () => 'High blood pressure', says: 'It is too high, and you would never have known.', is: (x) => x.ill.has('pressure') || (x.age >= 40 && (x.health < 65 || x.stress >= 60)), how: 'tablets', treatment: (y) => (y < 1958 ? 'No salt, no arguments and early nights.' : 'One tablet a day, for good.'), gain: 8 },
  { id: 'nerves', ill: 'depression', name: (y) => (y < 1970 ? 'Nerves' : 'Depression'), says: 'How long have you felt like this? You should have come before.', is: (x) => x.ill.has('depression') || x.happiness < 32 || x.stress >= 72, how: 'talk', treatment: () => 'Someone to talk to, every week.', gain: 0 },
  { id: 'chest', name: () => 'A chest infection', says: 'You have been walking about with that for a month, I expect.', is: (x) => x.health < 60, how: 'tablets', treatment: () => 'Antibiotics. Finish the bottle.', gain: 9 },
];
export const ailmentById = (id: string): Ailment | undefined => AILMENTS.find((a) => a.id === id);

export const ailmentFor = (c: Ill): Ailment | undefined => AILMENTS.find((a) => a.ill === c);
/** The doctor, a letter or a scan has put a name to something: it is on the page until something is decided. */
export function findAilment(sim: Sim, id: string): void {
  const s = sim.state;
  care(sim).found = { id, day: s.day };
  const c = ailmentById(id)?.ill;
  const il = c && settleKin(sim).people[s.player.id]?.ill[c];
  if (il) il.known ??= s.day;
}
function treated(sim: Sim, a: Ailment): void {
  const il = a.ill && sim.state.kin?.people[sim.state.player.id]?.ill[a.ill];
  if (il && a.how !== 'none') { il.known ??= sim.state.day; il.treated = sim.state.day; }
}

/** How long a thing stays mended before it can come back. */
const clearDays = (a: Ailment): number => (a.how === 'operation' ? 12 : 3) * 365;

function examine(sim: Sim): Ailment | undefined {
  const s = sim.state;
  const p = s.player;
  const own = kinView(s).people[p.id]?.ill ?? {};
  const ill = new Set((Object.keys(own) as Ill[]).filter((c) => own[c]!.treated === undefined && !(own[c]!.known !== undefined && ailmentFor(c)?.how === 'none')));
  const x = { ill, age: playerAge(sim), health: p.health, stress: p.stress, happiness: p.happiness, year: year(sim), drink: viceState(sim).habits?.drink?.level ?? 0 };
  // What is really there comes before what anybody of that age might have.
  return AILMENTS.find((a) => a.ill && ill.has(a.ill) && s.day - (care(sim).past[a.id] ?? -1e6) > 180) ?? AILMENTS.find((a) => a.is(x) && s.day - (care(sim).past[a.id] ?? -1e6) > clearDays(a));
}

const listDays = (sim: Sim): number => {
  const y = year(sim);
  return byRegion(sim.state.region, { uk: y < 1970 ? 90 : y < 2002 ? 300 : y < 2016 ? 110 : 270, us: 21, de: 40 });
};
const OPERATION_WEEKS = 16;
const TABLET_WEEKS = 0.4;

export interface TreatmentOffer {
  id: 'list' | 'private' | 'leave';
  label: string;
  hint: string;
  cost: Money;
  reason?: string;
}

/** What can be done about what was found. */
export function treatmentOffers(sim: Sim): TreatmentOffer[] {
  const found = sim.state.care?.found;
  const a = found && ailmentById(found.id);
  if (!a || found.booked !== undefined) return [];
  const short = (cost: Money) => (cost.units > 0n && sim.state.player.money.units < cost.units ? 'You cannot pay for it.' : undefined);
  const cost = multiply(awe(sim), (a.how === 'operation' ? OPERATION_WEEKS : TABLET_WEEKS) * share(sim));
  const nothing = zero(cost.currency);
  const months = Math.round(listDays(sim) / 30);
  const out: TreatmentOffer[] = [];
  if (a.how === 'none') out.push({ id: 'list', label: 'Ask what can be done', hint: a.treatment(year(sim)), cost: nothing });
  else if (a.how === 'talk') out.push({ id: 'list', label: 'Ask to be referred', hint: 'Somebody to talk to, at no charge.', cost: nothing });
  else if (a.how === 'stop') out.push({ id: 'list', label: 'Promise to stop', hint: 'You will have to mean it.', cost: nothing });
  else if (a.how === 'tablets') out.push({ id: 'list', label: 'Do as you are told', hint: a.treatment(year(sim)), cost, reason: short(cost) });
  else {
    out.push({ id: 'list', label: months > 1 ? 'Go on the list' : 'Have it done', hint: `${a.treatment(year(sim))} ${months > 1 ? `The wait is about ${months} months.` : 'They can take you within the month.'}`, cost, reason: short(cost) });
    if (byCountry(sim.state.country, { UK: true, US: false, DE: false }) && share(sim) === 0) {
      const own = multiply(awe(sim), OPERATION_WEEKS);
      out.push({ id: 'private', label: 'Pay to have it done now', hint: 'The same surgeon, three weeks from now, with a menu.', cost: own, reason: short(own) });
    }
  }
  out.push({ id: 'leave', label: 'Leave it', hint: 'It will not leave you.', cost: nothing });
  return out;
}

export function takeOffer(sim: Sim, id: TreatmentOffer['id']): string {
  const offer = treatmentOffers(sim).find((o) => o.id === id);
  const c = care(sim);
  const a = c.found && ailmentById(c.found.id);
  if (!offer || !a) return 'There is nothing to decide.';
  if (offer.reason) return offer.reason;
  const s = sim.state;
  if (offer.cost.units > 0n) addMoney(sim, neg(offer.cost));
  if (id === 'leave') {
    c.past[a.id] = s.day - clearDays(a) + 365; // it is back within the year
    c.found = undefined;
    s.player.health = clamp(s.player.health - 4, 0, 100);
    return 'You thank them, fold the leaflet in half and put it in a drawer.';
  }
  if (a.how === 'operation') {
    c.found = { ...c.found!, booked: s.day + (id === 'private' ? 21 : listDays(sim)), private: id === 'private' };
    return id === 'private' ? 'They ring you back within the hour. That is what the money is for.' : 'You are on the list. A letter will come.';
  }
  c.past[a.id] = s.day;
  c.found = undefined;
  treated(sim, a);
  if (a.how === 'none') return 'You ask. It takes the doctor a long time to answer, and all of it is about help, and none of it is about stopping it.';
  if (a.how === 'talk') {
    c.referred = true;
    return 'The doctor writes a letter while you watch. Your name is down.';
  }
  if (a.how === 'stop') {
    const drink = viceState(sim).habits?.drink;
    if (drink) drink.effort = 'stop';
    return 'You say you will. The doctor has heard it before, and writes it down anyway.';
  }
  s.player.health = clamp(s.player.health + a.gain, 0, 100);
  return 'It takes a few weeks to notice, and then you notice you are not noticing it.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Off work

export const offSick = (sim: Sim): boolean => (sim.state.care?.awayUntil ?? 0) > sim.state.day;
/** The part of a wage paid to someone off sick. */
export const sickPay = (sim: Sim): number => byCountry(sim.state.country, { UK: 0.5, US: 0, DE: year(sim) >= 1970 ? 1 : 0.6 });

// ---------------------------------------------------------------------------------------------------------------------
// Someone to talk to

/** What the person is called in that year and place. */
export function talkerWord(sim: Sim): string {
  const y = year(sim);
  return byRegion(sim.state.region, { uk: y < 1965 ? 'psychiatrist' : y < 1985 ? 'psychotherapist' : 'counsellor', us: y < 1970 ? 'analyst' : 'therapist', de: 'psychotherapist' });
}

const TALK_MONTHS = 3;
export const talkCost = (sim: Sim): Money => multiply(awe(sim), sim.state.care?.referred ? 0 : 0.5);

const TOPICS: Record<TalkTopic, string> = { work: 'Work', loss: 'The person you lost', habit: 'The habit', home: 'You and your partner', self: 'Yourself' };
export const topicLabel = (t: TalkTopic): string => TOPICS[t];

const partnerOf = (sim: Sim): Npc | undefined => Object.values(sim.state.npcs).find((n) => isAlive(n) && (n.bond === 'spouse' || n.bond === 'partner'));
const lately = (sim: Sim): Npc | undefined => Object.values(sim.state.npcs).find((n) => n.deathDay !== undefined && sim.state.day - n.deathDay < 3 * 365 && (n.context === 'family' || n.bond === 'spouse' || n.relationship >= 50));

/** What there is to talk about in this life now. */
export function talkTopics(sim: Sim): TalkTopic[] {
  const out: TalkTopic[] = [];
  if (sim.state.player.job && sim.state.player.stress >= 40) out.push('work');
  if (lately(sim)) out.push('loss');
  if (habitsOf(sim).length) out.push('habit');
  if (partnerOf(sim)) out.push('home');
  return [...out, 'self'];
}

export function talkBlocker(sim: Sim): string | undefined {
  if (sim.state.care?.talk) return 'You are already seeing someone.';
  return sim.state.player.money.units < talkCost(sim).units ? 'You cannot pay for it.' : tooSoon(sim, 'talking', 180);
}

/** Once a week for three months. */
export function startTalking(sim: Sim, topic: TalkTopic): string {
  const why = talkBlocker(sim);
  if (why) return why;
  if (!talkTopics(sim).includes(topic)) return 'There is nothing to say about that.';
  pace(sim, 'talking', 180);
  const c = care(sim);
  const rng = createRng(`${sim.state.seed}:talker:${sim.state.day}`, 'npc');
  const n = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(38, 60)), context: 'other', occupation: talkerWord(sim), relationship: 5 });
  c.talk = { npcId: n.id, topic, months: 0, paid: !c.referred };
  c.referred = undefined;
  return `${fullName(n)} has a box of tissues and a clock you cannot see. For the first half hour you talk about the traffic.`;
}

export function stopTalking(sim: Sim): string {
  care(sim).talk = undefined;
  return 'You say you are feeling much better. They say the door is open.';
}

const TALK_LINES: Record<TalkTopic, string> = {
  work: 'You went to talk about work, and mostly you did. It is a job again, and it stops at the door.',
  loss: 'You can say the name now, and then go on with the sentence.',
  habit: 'You know what the habit was for. That does not end it, but it is no longer a mystery.',
  home: 'You go home and say the thing you had been saying to a stranger.',
  self: 'Nothing was solved. You sleep better all the same.',
};

function talkMonth(sim: Sim): void {
  const c = care(sim);
  const t = c.talk;
  if (!t) return;
  const s = sim.state;
  const p = s.player;
  if (t.paid) {
    const cost = multiply(awe(sim), 0.5);
    if (p.money.units < cost.units) {
      c.talk = undefined;
      log(sim, { kind: 'event', title: 'You stopped going', text: 'The bill came to more than there was, so you cancelled the Thursday.', significance: 2, npcIds: [t.npcId], eventId: 'talk_over' });
      return;
    }
    addMoney(sim, neg(cost));
  }
  t.months += 1;
  p.stress = clamp(p.stress - (t.topic === 'work' ? 7 : 3), 0, 100);
  p.happiness = clamp(p.happiness + (t.topic === 'loss' ? 6 : 3), 0, 100);
  if (t.topic === 'habit') for (const { habit } of habitsOf(sim)) habit.level = clamp(habit.level - 8, 0, 100);
  const partner = t.topic === 'home' ? partnerOf(sim) : undefined;
  if (partner) partner.relationship = clamp(partner.relationship + 4, -100, 100);
  if (t.months >= TALK_MONTHS) {
    c.talk = undefined;
    log(sim, { kind: 'milestone', title: 'Someone to talk to', text: TALK_LINES[t.topic], significance: 2, npcIds: [t.npcId], eventId: 'talk_over' });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Time passing

const LAST_CARE = 'care:month';

/** Appointments, operations and conversations fall due as the days pass. Free for a life that never saw a doctor. */
export function careTick(sim: Sim): void {
  const c = sim.state.care;
  if (!c) return;
  const s = sim.state;
  if (c.appointment !== undefined && s.day >= c.appointment) {
    const seen: Day = c.appointment;
    c.appointment = undefined;
    const doctor = register(sim);
    const a = examine(sim);
    if (a) { findAilment(sim, a.id); c.found = { id: a.id, day: seen }; }
    else if (s.player.happiness < 90) s.player.happiness = clamp(s.player.happiness + 2, 0, 100);
    log(sim, { kind: 'event', title: a ? a.name(year(sim)) : 'Nothing wrong with you', text: a ? `Dr ${doctor.surname}: “${a.says}”` : `Dr ${doctor.surname} listens to your chest, looks at the clock and tells you to go home.`, significance: a ? 3 : 1, npcIds: [doctor.id], eventId: 'doctor_visit' });
  }
  const booked = c.found?.booked;
  if (c.found && booked !== undefined && s.day >= booked) {
    const a = ailmentById(c.found.id);
    c.past[c.found.id] = s.day;
    c.found = undefined;
    if (a) {
      s.player.health = clamp(s.player.health + a.gain, 0, 100);
      c.awayUntil = s.day + 42;
      treated(sim, a);
      log(sim, { kind: 'milestone', title: 'In hospital', text: `${a.treatment(year(sim))} It went as it should. You are home, and not to lift anything until the stitches say so.`, significance: 3, eventId: `operation_${a.id}` });
    }
  }
  if (tooSoon(sim, LAST_CARE, 28)) return;
  pace(sim, LAST_CARE, 28);
  // What was found does not wait politely.
  if (c.found) s.player.health = clamp(s.player.health - 1, 0, 100);
  talkMonth(sim);
}
