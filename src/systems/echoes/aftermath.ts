/**
 * Wars come home (docs/CASES_REDESIGN.md, feature 3). The people you served with carry the same tour differently; a
 * family from the place you were sent to opens a shop near you; and one order, once, should not have been given.
 * Treated soberly: no gore, no jokes about it, and nobody is a lesson.
 *
 * ASSUMED: which places sent people to these cities, and when, is general knowledge and carries no numbers; the wars and
 * their dates come from the postings in paths/paths.ts.
 */
import { yearOfDay } from '../../engine/calendar';
import { log, systemCard } from '../../engine/events';
import { ageOf, clamp, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { Card, GameState, Npc } from '../../engine/state';
import { inPrison } from '../../paths/paths';
import { remember } from '../../paths/streetCore';
import { fileIncident } from '../investigation';
import { bond, cap, charge, feel, he, him, his, paid, person, pick } from '../ordinary/kit';
import { echoesOf, roll } from './coldCases';

export const WAR_CARD = 'after_';

export type Carry = 'steady' | 'quiet' | 'bad' | 'lost' | 'mended';
export interface Mate { id: string; carry: Carry; place: string; due: number; asked: number }
export interface Newcomers { ids: string[]; place: string; day: number; due: number; stage: 'arrived' | 'known' | 'over'; kind?: boolean }
export interface HomeFromWar {
  /** The order card has come. */
  order?: string;
  mates: Mate[];
  /** Tours already looked at, by the day they ended. */
  seen: number[];
  family?: Newcomers;
  /** Your own bad nights: when they next come, and whether you have done anything about them. */
  self?: { due: number; helped: boolean };
}

const home = (sim: Sim): HomeFromWar => (echoesOf(sim).home ??= { mates: [], seen: [] });
/** Names of people from there. Places not listed simply send nobody to this street. */
const FROM: Record<string, { first: readonly [readonly string[], readonly string[]]; last: readonly string[]; trade: string }> = {
  Vietnam: { first: [['Lan', 'Hoa', 'Mai'], ['Minh', 'Duc', 'Tuan']], last: ['Nguyen', 'Tran', 'Pham'], trade: 'a small restaurant with six tables' },
  Bosnia: { first: [['Amra', 'Lejla', 'Selma'], ['Emir', 'Adnan', 'Samir']], last: ['Hadzic', 'Kovacevic', 'Begic'], trade: 'a bakery that is lit by four in the morning' },
  Kosovo: { first: [['Arta', 'Vjosa', 'Drita'], ['Agim', 'Besnik', 'Arben']], last: ['Krasniqi', 'Gashi', 'Berisha'], trade: 'a car wash' },
  Somalia: { first: [['Amina', 'Hodan', 'Sahra'], ['Yusuf', 'Abdi', 'Omar']], last: ['Warsame', 'Farah', 'Jama'], trade: 'a café with a long counter' },
  Iraq: { first: [['Zainab', 'Noor', 'Huda'], ['Ali', 'Hassan', 'Karim']], last: ['Al-Jaburi', 'Al-Tamimi', 'Saleh'], trade: 'a grocer’s, with lemons outside' },
  Afghanistan: { first: [['Zahra', 'Laila', 'Mariam'], ['Farid', 'Najib', 'Hamid']], last: ['Ahmadi', 'Rahimi', 'Noori'], trade: 'a tailor’s' },
  Lebanon: { first: [['Rima', 'Nadia', 'Salma'], ['Elias', 'Sami', 'Fadi']], last: ['Khoury', 'Haddad', 'Nassar'], trade: 'a sweet shop' },
};

const living = (s: GameState, id?: string): Npc | undefined => { const n = id ? s.npcs[id] : undefined; return n && isAlive(n) ? n : undefined; };

// ---------------------------------------------------------------------------------------------------------------------
// One order

function theOrder(sim: Sim, place: string): Card | undefined {
  const s = sim.state;
  const boss = living(s, s.uniform?.commanderId);
  if (!boss) return undefined;
  home(sim).order = place;
  return systemCard(sim, `${WAR_CARD}order`, {
    title: 'An order', category: 'service', interrupt: 'danger', significance: 5, roles: { boss: boss.id },
    body: `${place}, before it is light. ${fullName(boss)} wants the houses along the road cleared and burnt by noon, because somebody fired from one of them. You have seen washing on the lines. There are people in there who have not fired at anybody. ${boss.firstName} says it quietly, looks at the map while saying it, and does not write it down.`,
    choices: [
      pick('do', 'Carry it out', 'Everybody else is already standing up.'),
      pick('refuse', 'Say no', 'In front of the others.'),
      pick('report', 'Say no, and write down what was said', 'With the time, and the names of who heard.'),
    ],
  });
}

function answerOrder(sim: Sim, card: Card, choice: string): string {
  const s = sim.state;
  const p = s.player;
  const boss = s.npcs[card.roles.boss!]!;
  const place = s.echoes?.home?.order ?? 'the field';
  const mates = (s.uniform?.mateIds ?? []).filter((id) => living(s, id));
  const did = choice === 'do';
  const x = fileIncident(sim, {
    kind: 'unlawful_order', place: { where: place, country: place }, offenderIds: did ? [p.id, boss.id] : [boss.id], witnessIds: [...mates, ...(did ? [] : [p.id])], severity: 5,
    summary: did ? `Houses with families in them were cleared and burnt on an order that should not have been given, in ${place}.` : `An order was given in ${place} to burn houses with families in them.`,
    evidence: choice === 'report' ? [{ kind: 'document', strength: 40, heldBy: 'military police', note: 'A page from your notebook, with the time on it.' }] : [], jurisdiction: 'military',
  }, { status: choice === 'report' ? 'reported' : 'unreported' });
  if (!did) bond(sim, boss.id, { grudge: choice === 'report' ? 60 : 30, liking: -40 });
  p.paths.military.standing = clamp(p.paths.military.standing + (did ? 3 : choice === 'report' ? -12 : -8), 0, 100);
  for (const id of mates) { bond(sim, id, { liking: did ? 0 : 6 }); remember(sim, id, did ? `You were both there that morning in ${place}.` : `You said no, that morning in ${place}, and they heard you say it.`, did ? -2 : 4, 9); }
  feel(sim, did ? { stress: 18, happiness: -15 } : { stress: 12, happiness: -4 });
  const text = did ? 'It is done by eleven. People stand in the road with what they could carry. A boy is holding a clock. Nobody speaks on the way back, and nobody speaks about it in the evening, and that is how you know that everybody will remember.'
    : choice === 'report' ? `You say no. Then you sit on a box and write it down while your hand is still shaking: the time, the words, who was standing where. ${boss.firstName} watches you do it. The houses are still there at noon.`
    : `You say no. It is very quiet. Then somebody behind you says it too. ${boss.firstName} looks at the map for a long time, and finds something else for everybody to do.`;
  log(sim, { kind: 'milestone', title: `The order in ${place}`, text, significance: 5, eventId: `${WAR_CARD}order`, threads: [x.id], npcIds: [boss.id, ...mates] });
  return text;
}

// ---------------------------------------------------------------------------------------------------------------------
// The people you served with

/** When a war tour ends, the ones beside you go home as well, each with their own amount of it. */
function noteTours(sim: Sim): void {
  const s = sim.state;
  const u = s.uniform;
  if (!u || u.as !== 'military') return;
  for (const t of u.tours) {
    if (!t.war || t.to === undefined || s.echoes?.home?.seen.includes(t.to)) continue;
    const h = home(sim);
    h.seen.push(t.to);
    const rng = roll(sim, `tour:${t.to}`);
    h.self ??= { due: s.day + rng.int(8, 40) * 30, helped: false };
    for (const id of u.mateIds.filter((k) => living(s, k) && !h.mates.some((m) => m.id === k)).slice(0, 2)) {
      h.mates.push({ id, place: t.place, asked: 0, due: s.day + rng.int(14, 80) * 30, carry: rng.weighted([{ item: 'steady' as Carry, weight: 5 }, { item: 'quiet' as Carry, weight: 3 }, { item: 'bad' as Carry, weight: 2 }]) });
    }
  }
}

function mateCard(sim: Sim, m: Mate, n: Npc): Card {
  const id = `${WAR_CARD}mate:${m.id}`;
  const make = (title: string, body: string, choices: Card['choices']) => systemCard(sim, id, { title, body, choices, category: 'people', interrupt: 'people', significance: 3, roles: { mate: n.id } });
  const order = sim.state.echoes?.home?.order === m.place;
  if (m.carry === 'steady') return make(`${n.firstName}, from ${m.place}`, `A wedding, and ${fullName(n)} is at the next table. ${cap(he(n))} is telling people about ${m.place}, and it is a good story, with a goat in it. ${order ? 'You were in that story. It stops the evening before the morning you remember.' : 'You were there. There was no goat until about a year ago.'}`, [
    pick('laugh', 'Laugh with everybody else', 'It is how some people carry it.'), pick('ask', 'Ask, later, how it really is', `${cap(he(n))} may not thank you.`),
  ]);
  if (m.asked === 0) return make('Two in the morning', `The phone. It is ${fullName(n)}, who has not rung for years. ${cap(he(n))} asks if you ever hear it. ${cap(he(n))} does not say what. You served in ${m.place} together, so ${he(n)} does not have to.`, [
    pick('talk', 'Stay on the line until it gets light', 'You have work in the morning.'), pick('go', 'Get dressed and go round', 'You know the way.'), pick('leave', 'Say you will ring back', 'You both know what that means.'),
  ]);
  return make(`${n.firstName} has lost the flat`, `Somebody saw ${fullName(n)} sleeping in ${his(n)} car behind the swimming baths, with ${his(n)} boots lined up outside it, very neatly. ${cap(he(n))} has not asked anybody for anything.`, [
    pick('room', `Give ${him(n)} your sofa`, 'For as long as it takes. It takes longer than you would think.'), paid(sim, 'pay', 'Pay for a room, and somebody to talk to', 8), pick('leave', `Leave ${him(n)} be`, 'It is a free country. That was the idea.'),
  ]);
}

function answerMate(sim: Sim, m: Mate, n: Npc, choice: string): string {
  const s = sim.state;
  m.asked++;
  const next = (from: number, to: number) => { m.due = s.day + roll(sim, `${m.id}:next`).int(from, to) * 30; };
  const note = (title: string, text: string) => { log(sim, { kind: 'milestone', title, text, significance: 3, eventId: `${WAR_CARD}mate`, npcIds: [n.id] }); return text; };
  if (m.carry === 'steady') {
    m.due = Number.MAX_SAFE_INTEGER;
    if (choice === 'laugh') { bond(sim, n.id, { liking: 6 }); return `You laugh, and add a bit about the goat. ${n.firstName} looks at you across the table, and lifts ${his(n)} glass about an inch.`; }
    bond(sim, n.id, { liking: 12 });
    feel(sim, { stress: -5 });
    return note(`What ${n.firstName} said by the coats`, `You ask by the coats. ${n.firstName} says fine, fine, and has ${his(n)} arm in the wrong sleeve. Then ${he(n)} says, “There was no goat.” You say that you know.`);
  }
  if (choice === 'leave') {
    if (m.asked >= 2) {
      m.carry = 'lost';
      m.due = Number.MAX_SAFE_INTEGER;
      bond(sim, n.id, { liking: -30 });
      feel(sim, { happiness: -8, stress: 6 });
      return note(`You lost touch with ${fullName(n)}`, `The car is gone the week after. Somebody thinks ${he(n)} went north. You have the number. It rings, and then it does not.`);
    }
    m.carry = 'bad';
    next(8, 30);
    bond(sim, n.id, { liking: -8 });
    return `“Course,” says ${n.firstName}. “You get some sleep.” You do not.`;
  }
  if (choice === 'pay') charge(sim, 8);
  bond(sim, n.id, { liking: 25, favour: 25 });
  remember(sim, n.id, choice === 'talk' ? 'You stayed on the line until it got light.' : choice === 'go' ? 'You came round in the middle of the night, with your coat over your pyjamas.' : 'You found them a place to sleep, and did not make them ask.', 5, 9);
  if (choice === 'room' || choice === 'pay' || m.carry === 'quiet' || roll(sim, `${m.id}:mend`).chance(0.45)) { m.carry = 'mended'; m.due = Number.MAX_SAFE_INTEGER; }
  else { m.carry = 'bad'; next(10, 30); }
  feel(sim, { stress: 4, happiness: 5 });
  return note(`You and ${n.firstName}`, choice === 'talk' ? `You talk about engines, mostly, and a dog ${he(n)} had. Around five ${he(n)} says the birds have started where ${he(n)} is. You say they have here too.`
    : choice === 'go' ? `${cap(he(n))} opens the door before you knock. There is every light in the place on. You make toast. Neither of you mentions ${m.place} until the toast is gone.`
    : `It is four months before ${he(n)} sleeps with the door shut, and six before ${he(n)} forgets to fold the blanket. You find it on the floor one morning and stand there looking at it, very pleased.`);
}

function selfCard(sim: Sim): Card {
  const year = yearOfDay(sim.state.day);
  const place = sim.state.echoes!.home!.seen.length > 0 ? sim.state.uniform?.tours.filter((t) => t.war).at(-1)?.place ?? 'there' : 'there';
  return systemCard(sim, `${WAR_CARD}self`, {
    title: 'A car backfires', category: 'people', interrupt: 'people', significance: 3,
    body: `You are outside a shop, with a bag in each hand, and then you are sitting on the pavement behind a letter box, and the eggs are broken. It was a car. It was ${year}, and here. For a moment it had been ${place}. A child asks if you have lost something.`,
    choices: [
      pick('see', 'Tell a doctor', year < 1980 ? 'They will call it nerves. One of them might listen.' : 'They have a name for it now.'),
      pick('tell', 'Tell somebody at home', 'Some of it.'),
      pick('nothing', 'Buy more eggs', 'And go home another way from now on.'),
    ],
  });
}

function answerSelf(sim: Sim, choice: string): string {
  const s = sim.state;
  const h = home(sim);
  if (choice === 'nothing') { h.self = { due: s.day + 1100, helped: false }; feel(sim, { stress: 10, happiness: -5 }); return 'You buy more eggs. You go home by the canal, and then by the canal every day, and nobody asks why.'; }
  h.self = { due: Number.MAX_SAFE_INTEGER, helped: true };
  feel(sim, { stress: -14, happiness: 6 });
  if (choice === 'tell') {
    const near = Object.values(s.npcs).filter((n) => isAlive(n) && ageOf(n, s.day) >= 16 && (n.bond === 'spouse' || n.bond === 'partner' || n.bond === 'family' || n.bond === 'friend')).sort((a, b) => b.relationship - a.relationship)[0];
    if (near) { bond(sim, near.id, { liking: 10 }); return `You tell ${near.firstName} some of it, facing the sink. ${cap(he(near))} does not say anything, and picks up a cloth, and dries what you wash.`; }
  }
  return 'The doctor has a clock on the wall behind you, so as not to be seen looking at it. You talk for the whole of the hour, and are surprised by the end of it.';
}

// ---------------------------------------------------------------------------------------------------------------------
// People from there

/** A family from a war this country was in: your own tour if you had one, or the war in the news. */
function arrive(sim: Sim, place: string): Card {
  const s = sim.state;
  const rng = roll(sim, `family:${place}`);
  const from = FROM[place]!;
  const last = rng.pick(from.last);
  const a = person(sim, rng, { from: 32, to: 50, context: 'neighbourhood', job: 'shopkeeper' });
  a.firstName = rng.pick(from.first[a.sex === 'female' ? 0 : 1]);
  a.surname = last;
  const f: Newcomers = { ids: [a.id], place, day: s.day, due: s.day + rng.int(16, 50) * 30, stage: 'arrived' };
  home(sim).family = f;
  const served = s.uniform?.tours.some((t) => t.place === place || t.place === `the ${place}`);
  return systemCard(sim, `${WAR_CARD}arrive`, {
    title: 'New people on the corner', category: 'people', interrupt: 'people', significance: 3, roles: { newcomer: a.id },
    body: `The ${last} family have taken the empty shop, and it is going to be ${from.trade}. They are from ${place}. ${served ? 'You have been there. You have not told them.' : 'You have seen it on the news.'} ${a.firstName} was a teacher. Somebody has already written a word on the shutter, and ${a.firstName} is outside, scrubbing it off, in a good coat.`,
    choices: [pick('help', 'Get a brush', `It is a short word. It takes both of you an hour.`), pick('buy', 'Go in on the first morning', 'And buy something.'), pick('pass', 'Cross the road', 'You have things to do.')],
  });
}

function answerArrive(sim: Sim, f: Newcomers, n: Npc, choice: string): string {
  f.kind = choice !== 'pass';
  if (choice === 'pass') { feel(sim, { stress: 2 }); return `You cross over. ${n.firstName} sees you do it, and goes on scrubbing.`; }
  n.tier = 'active';
  bond(sim, n.id, { liking: choice === 'help' ? 30 : 18, favour: choice === 'help' ? 10 : 0 });
  remember(sim, n.id, choice === 'help' ? 'You came over with a brush, and did not say anything about it.' : 'You were the first customer.', 4, 8);
  feel(sim, { happiness: 4 });
  const text = choice === 'help' ? `You do not have the same words, so you scrub. When it is gone ${n.firstName} goes in and comes out with two glasses of tea, and you drink it standing on the wet pavement, looking at a clean shutter.` : `You buy more than you need. ${n.firstName} counts the change into your hand slowly, and gets it right, and is so plainly pleased to have got it right that you come back on Thursday.`;
  log(sim, { kind: 'milestone', title: `The ${n.surname} family`, text, significance: 2, eventId: `${WAR_CARD}arrive`, npcIds: [n.id] });
  return text;
}

/** They have worked out that you were there. If something was done there, they are somebody who saw it. */
function knownCard(sim: Sim, f: Newcomers, n: Npc): Card {
  const x = sim.state.incidents?.find((k) => k.kind === 'unlawful_order' && k.place.country === f.place);
  return systemCard(sim, `${WAR_CARD}known`, {
    title: `${n.firstName} asks you something`, category: 'people', interrupt: 'people', significance: 4, roles: { newcomer: n.id },
    body: `It is late, and you are the last one in the shop. “You were in ${f.place},” says ${n.firstName}. It is not quite a question. There is a photograph by the till that has always been there, of a road with houses along it.${x ? ' You know the road.' : ' You do not know the road. You know a dozen like it.'}`,
    choices: [pick('yes', 'Say yes', x ? 'And say what happened there.' : 'And say what you did there.'), pick('no', 'Say it was somebody else', 'You have that sort of face.'), pick('go', 'Put the money down and go')],
  });
}

function answerKnown(sim: Sim, f: Newcomers, n: Npc, choice: string): string {
  const s = sim.state;
  f.stage = 'over';
  const x = s.incidents?.find((k) => k.kind === 'unlawful_order' && k.place.country === f.place);
  const mine = x?.offenderIds.includes(s.player.id);
  if (x && !x.witnessIds.includes(n.id)) x.witnessIds.push(n.id);
  const write = (text: string) => { log(sim, { kind: 'milestone', title: `${fullName(n)} knew`, text, significance: 4, eventId: `${WAR_CARD}known`, npcIds: [n.id], ...(x ? { threads: [x.id] } : {}) }); return text; };
  if (choice === 'yes') {
    feel(sim, { stress: -10, happiness: 2 });
    if (mine) { bond(sim, n.id, { liking: -35, grudge: 20 }); return write(`You tell ${him(n)}. You do not leave out the clock. ${n.firstName} listens with both hands on the counter. Then ${he(n)} says the name of the boy, so that you will have it too, and turns the sign on the door to closed.`); }
    bond(sim, n.id, { liking: 25 });
    return write(`${x ? `You tell ${him(n)} what was ordered, and what you said to it.` : 'You tell what there is to tell: roads, mostly, and heat, and being twenty and frightened and polite.'} ${n.firstName} pours two glasses. “I was frightened of you,” ${he(n)} says, meaning all of you. “I was frightened of you,” you say.`);
  }
  feel(sim, { stress: 8 });
  bond(sim, n.id, { liking: -20, grudge: mine ? 30 : 6 });
  return write(choice === 'no' ? `“It must have been,” says ${n.firstName}, and gives you your change. From then on ${he(n)} calls you by your full name.` : `You leave too much and do not wait for it. In the morning it is through your letter box, in an envelope, to the penny.`);
}

// ---------------------------------------------------------------------------------------------------------------------

/** Places this country has soldiers now, from the tours you had, or the wars in the news by year. */
function placeInTheNews(sim: Sim): string | undefined {
  const s = sim.state;
  const mine = [...(s.uniform?.tours ?? [])].reverse().find((t) => t.to !== undefined && s.day - t.to > 400 && FROM[t.place]);
  if (mine) return mine.place;
  const year = yearOfDay(s.day);
  const list = ([['Vietnam', 1976, 1985], ['Lebanon', 1978, 1990], ['Bosnia', 1993, 1998], ['Somalia', 1992, 2002], ['Kosovo', 1999, 2002], ['Iraq', 2004, 2012], ['Afghanistan', 2002, 2024]] as const).filter(([, from, to]) => year >= from && year <= to);
  return list.length ? roll(sim, 'news').pick(list)[0] : undefined;
}

export function aftermathMonthly(sim: Sim, busy: boolean): Card[] {
  const s = sim.state;
  noteTours(sim);
  const h = s.echoes?.home;
  const tour = s.uniform?.tours.at(-1);
  if (tour?.war && tour.to === undefined && !h?.order && !busy && roll(sim, 'order').chance(0.035)) { const card = theOrder(sim, tour.place); return card ? [card] : []; }
  if (busy || inPrison(sim) || playerAge(sim) < 16 || s.player.paths.military.busy) return [];
  if (h) {
    const m = h.mates.find((k) => s.day >= k.due && living(s, k.id));
    if (m) return [mateCard(sim, m, s.npcs[m.id]!)];
    if (h.self && s.day >= h.self.due) { h.self.due = Number.MAX_SAFE_INTEGER; return [selfCard(sim)]; }
    const f = h.family;
    const n = living(s, f?.ids[0]);
    if (f && n && f.stage === 'arrived' && s.day >= f.due) {
      const there = s.uniform?.tours.some((t) => t.place === f.place);
      if (!there) { f.stage = 'over'; return []; }
      f.stage = 'known';
      return [knownCard(sim, f, n)];
    }
  }
  if (!h?.family && playerAge(sim) >= 18 && roll(sim, 'arrive').chance(0.05 / 12)) {
    const place = placeInTheNews(sim);
    if (place) return [arrive(sim, place)];
  }
  return [];
}

export function resolveAftermath(sim: Sim, card: Card, choice: string): string {
  const s = sim.state;
  const [what, id] = card.eventId.slice(WAR_CARD.length).split(':');
  if (what === 'order') return answerOrder(sim, card, choice);
  if (what === 'self') return answerSelf(sim, choice);
  const h = home(sim);
  if (what === 'mate') { const m = h.mates.find((k) => k.id === id); const n = living(s, id); return m && n ? answerMate(sim, m, n, choice) : ''; }
  const n = living(s, h.family?.ids[0]);
  if (!h.family || !n) return '';
  return what === 'arrive' ? answerArrive(sim, h.family, n, choice) : answerKnown(sim, h.family, n, choice);
}
