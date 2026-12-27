/**
 * Public inquiries (docs/CASES_REDESIGN.md, feature 4). Years after something grave that you were part of or saw, you
 * are called to say what happened, over three days. A report comes later, and it says who lied.
 */
import type { Incident } from '../../contracts/incidents';
import { formatDate, yearOfDay } from '../../engine/calendar';
import { log, systemCard } from '../../engine/events';
import { ageOf, clamp, fullName, newId, playerAge, type Sim } from '../../engine/sim';
import type { Card, GameState, Npc } from '../../engine/state';
import { inPrison } from '../../paths/paths';
import { remember } from '../../paths/streetCore';
import { byRegion } from '../../world/countries';
import { feedFame } from '../fameLayer';
import { evidenceStrength, fileIncident, investigateIncident } from '../investigation';
import { bond, cap, charge, feel, he, him, paid, person, pick } from '../ordinary/kit';
import { ruling } from '../statutes';
import { alive, deed, echoesOf, name, roll } from './coldCases';

export const INQUIRY_CARD = 'inquiry_';
const PUBLIC = new Set<Incident['kind']>(['war_crime', 'unlawful_order', 'negligence', 'corruption', 'abuse_of_power', 'business_misconduct', 'electoral_fraud']);

export interface Inquiry {
  id: string;
  incidentId: string;
  chairId: string;
  stage: 'called' | 'sitting' | 'writing' | 'over';
  day: number;
  due: number;
  read?: boolean;
  lawyer?: boolean;
  truths: number;
  lies: number;
  blanks: number;
  named?: string;
  covered?: string;
  end?: string;
}

const incident = (s: GameState, q: Inquiry): Incident | undefined => s.incidents?.find((x) => x.id === q.incidentId);
export const inquiryLive = (s: GameState): Inquiry | undefined => (s.echoes?.inquiries ?? []).find((q) => q.stage !== 'over');
/** The other person it turns on: somebody else who did it, or failing that somebody who was there. */
const other = (sim: Sim, x: Incident): Npc | undefined => alive(sim, [...x.offenderIds, ...x.witnessIds]).find((n) => ageOf(n, sim.state.day) >= 18);

/** Grave, public, never tried, at least two years old, and you were in the room. */
export function subjects(sim: Sim): Incident[] {
  const s = sim.state;
  const me = s.player.id;
  const had = new Set((s.echoes?.inquiries ?? []).map((q) => q.incidentId));
  return (s.incidents ?? []).filter((x) => PUBLIC.has(x.kind) && x.severity >= 4 && !had.has(x.id) && !['charged', 'tried'].includes(x.status) && (x.offenderIds.includes(me) || x.witnessIds.includes(me)) && s.day - x.day > 730);
}

export function callInquiry(sim: Sim, x: Incident): Card {
  const s = sim.state;
  const rng = roll(sim, `inquiry:${x.id}`);
  const chair = person(sim, rng, { from: 58, to: 72, job: 'retired judge', context: 'other' });
  const q: Inquiry = { id: newId(sim, 'inq'), incidentId: x.id, chairId: chair.id, stage: 'called', day: s.day, due: s.day, truths: 0, lies: 0, blanks: 0 };
  (echoesOf(sim).inquiries ??= []).push(q);
  const them = other(sim, x);
  const card = systemCard(sim, `${INQUIRY_CARD}called:${q.id}`, {
    title: 'You are asked to give evidence', category: 'justice', interrupt: 'danger', significance: 5, roles: { chair: chair.id, ...(them ? { witness: them.id } : {}) },
    body: `A long envelope. There is to be ${byRegion(s.region, { uk: 'a public inquiry', us: 'a public commission', de: 'a committee of inquiry' })} into ${yearOfDay(x.day)}: “${deed(x)}.” ${fullName(chair)}, who used to be a judge, is in the chair. You are down for three days in the spring.${them ? ` So is ${fullName(them)}.` : ''} It is not a trial. It will be on the news every night like one.`,
    choices: [pick('read', 'Read everything they send you', 'Four boxes. It takes every evening for a month.'), paid(sim, 'lawyer', 'Bring a lawyer', 12, 'They will sit beside you and object to commas.'), pick('cold', 'Just turn up', 'You were there. You know what happened.')],
  });
  log(sim, { kind: 'milestone', title: card.title, text: card.body, significance: 5, eventId: `${INQUIRY_CARD}called`, threads: [x.id], npcIds: [chair.id] });
  return card;
}

function dayCard(sim: Sim, q: Inquiry, x: Incident, day: 1 | 2 | 3): Card {
  const s = sim.state;
  const chair = s.npcs[q.chairId]!;
  const them = other(sim, x);
  const mine = x.offenderIds.includes(s.player.id);
  const make = (title: string, body: string, choices: Card['choices']) => systemCard(sim, `${INQUIRY_CARD}day${day}:${q.id}`, { title, body, choices, category: 'justice', interrupt: 'danger', significance: 4, roles: { chair: chair.id, ...(them ? { witness: them.id } : {}) } });
  const hint = q.read ? 'It is on page 212 of the second box. They have it.' : 'You are not sure what they have.';
  if (day === 1) return make('The first day', `A plain room, a jug of water, and more people than chairs. ${fullName(chair)} asks where you were on ${formatDate(x.day, s.region)}, and what you saw.`, [
    pick('truth', 'Say where you were, and what you saw'), pick('blank', '“I do not recall”', hint), pick('lie', 'Say you were not there', hint),
  ]);
  if (day === 2) return make('The second day', them ? `“Who else knew?” ${fullName(them)} is in the third row, looking at the back of the chair in front.` : '“Who else knew?” You look along the rows. Nobody who knew is alive to look back.', them ? [
    pick('truth', `Say that ${them.firstName} knew`, x.offenderIds.includes(them.id) ? `${cap(he(them))} did more than know.` : `${cap(he(them))} was there, and did nothing wrong.`), pick('blank', '“I would not like to guess”'), pick('lie', `Say ${them.firstName} had nothing to do with it`, `${cap(he(them))} would owe you. The families are in the second row.`),
  ] : [pick('truth', 'Say who, and that they are dead'), pick('blank', '“I would not like to guess”')]);
  return make('The third day', `“Did you say anything at the time?” It is very quiet. ${mine ? 'A woman in the second row has a photograph on her lap, face up.' : 'Somebody has stopped typing to listen.'}`, [
    pick('truth', mine ? 'Say that you did it, and told nobody' : 'Say what you did, and what you did not do'), pick('blank', '“I followed the procedure”', 'It is true of nearly everything.'), pick('lie', 'Say you raised it at once', hint),
  ]);
}

function report(sim: Sim, q: Inquiry, x: Incident): void {
  const s = sim.state;
  const me = s.player.id;
  const mine = x.offenderIds.includes(me);
  const chair = s.npcs[q.chairId];
  const them = other(sim, x);
  const rng = roll(sim, `${q.id}:report`);
  const caught = q.lies > 0 && rng.chance(clamp(0.1 + q.lies * 0.14 + evidenceStrength(x) / 350 + alive(sim, x.witnessIds).length * 0.04 - (q.lawyer ? 0.15 : 0), 0.1, 0.85));
  q.stage = 'over';
  const pages = `${rng.int(4, 11)} volumes`;
  let title: string; let text: string;
  if (caught) {
    q.end = 'The report says you lied.';
    title = 'The report says you lied';
    text = `${pages}, and you are in the third. ${fullName(chair!)} writes that your evidence was “not true, and known by the witness not to be true”. It is one sentence. People read it out to each other.`;
    name(sim, -14, 'family_scandal');
    feel(sim, { stress: 16, happiness: -12 });
    feedFame(sim, { tag: 'caught_lying', title: 'Named by a public inquiry', about: `inquiry:${q.id}` });
    fileIncident(sim, { kind: 'other', place: { where: s.city, country: s.country }, offenderIds: [me], severity: 3, summary: 'A public inquiry was told something that was not true, on oath.', evidence: [{ kind: 'document', strength: 55, heldBy: 'the inquiry', note: 'What you said, and what the papers say, side by side.' }] });
  } else if (q.truths >= 2) {
    q.end = mine ? 'The report names you. It also says that you said so.' : 'The report believed you.';
    title = 'The report';
    text = mine ? `${pages}. You are named in it, with what you did, in the same size of print as everybody else. There is a footnote. It says that of the forty-one witnesses you were the only one who said it before being asked.` : `${pages}. It says what happened, in order, and a good part of the order is yours. Somebody you do not know stops you outside a bank and holds your arm for a moment.`;
    name(sim, mine ? -4 : 6);
    feel(sim, { stress: -18, happiness: mine ? 2 : 8 });
    for (const n of alive(sim, x.victimIds)) bond(sim, n.id, { grudge: -40, liking: 15 });
    // The person who really gave the order, or signed it, answers for it, if you did not do it with them.
    if (!mine && q.named && x.offenderIds.includes(q.named)) {
      x.evidence.push({ id: newId(sim, 'ev'), kind: 'witness', strength: 45, heldBy: 'the inquiry', note: 'What you said on the second day.' });
      x.status = 'reported';
      investigateIncident(sim, x.id);
    }
  } else {
    q.end = q.lies > 0 ? 'Nobody noticed what you left out.' : 'You recalled very little.';
    title = 'The report';
    text = `${pages}, and it finds that lessons should be learned. ${q.lies > 0 ? `You look for your name, and find it, and it says that you were “helpful”.` : `It says that several witnesses, and it lists them, and you are the second, “remembered less than might have been hoped”.`}`;
    name(sim, q.lies ? 0 : -5);
    feel(sim, { stress: q.lies ? 6 : 0, happiness: -4 });
  }
  if (q.covered && them) {
    if (caught) bond(sim, them.id, { liking: -5 });
    else { bond(sim, them.id, { favour: 40, liking: 20 }); remember(sim, them.id, 'You stood up in that room and kept them out of it.', 4, 9); }
  }
  log(sim, { kind: 'milestone', title, text, significance: 5, eventId: `${INQUIRY_CARD}report`, threads: [x.id], npcIds: them ? [them.id] : [] });
}

export function resolveInquiry(sim: Sim, card: Card, choice: string): { text: string; cards?: Card[] } {
  const s = sim.state;
  const [what, id] = card.eventId.slice(INQUIRY_CARD.length).split(':');
  const q = s.echoes?.inquiries?.find((k) => k.id === id);
  const x = q && incident(s, q);
  if (!q || !x || q.stage === 'over') return { text: '' };
  if (what === 'called') {
    if (choice === 'read') { q.read = true; feel(sim, { stress: 8 }); }
    if (choice === 'lawyer') { charge(sim, 12); q.lawyer = true; q.read = true; }
    q.stage = 'sitting';
    return { text: choice === 'cold' ? 'You put the envelope behind the clock. In the spring you take it out again.' : choice === 'lawyer' ? 'She reads the four boxes for you, and gives you one page, and on it are the four things not to be clever about.' : 'You find yourself in the second box. It is a photocopy of your own handwriting, and it takes you a moment to know it.', cards: [dayCard(sim, q, x, 1)] };
  }
  const day = Number(what!.slice(3)) as 1 | 2 | 3;
  const them = other(sim, x);
  if (choice === 'truth') q.truths++; else if (choice === 'lie') q.lies++; else q.blanks++;
  if (day === 2 && them) {
    if (choice === 'truth') { q.named = them.id; bond(sim, them.id, { grudge: x.offenderIds.includes(them.id) ? 40 : 8, liking: -25 }); remember(sim, them.id, 'You said their name out loud, in front of everybody.', -4, 9); }
    if (choice === 'lie') q.covered = them.id;
  }
  const text = [
    { truth: 'You say it in order. It takes twenty minutes. The only sound is the typing.', blank: '“You do not recall,” says the chair, and lets you hear it back.', lie: 'You say it to the jug of water. The chair turns over a page, and then turns it back.' },
    { truth: them ? `You say ${him(them)} by name. ${them.firstName} nods, very slightly, as if you had got a date right.` : 'You say the name. It sounds odd, out loud, after so long.', blank: '“Then I shall have to,” says the chair.', lie: them ? `“Nothing at all,” you say. ${them.firstName} breathes out. Somebody in the second row does not.` : '' },
    { truth: 'You say it. Nobody shouts. You had been ready for shouting.', blank: 'There is a laugh from somewhere at the back, a short one, and it is not a kind one.', lie: '“At once,” says the chair, writing it down. “To whom?” You give a name. It is a dead man’s.' },
  ][day - 1]![choice as 'truth' | 'blank' | 'lie'] ?? '';
  if (day < 3) return { text, cards: [dayCard(sim, q, x, (day + 1) as 2 | 3)] };
  q.stage = 'writing';
  q.due = s.day + roll(sim, `${q.id}:due`).int(12, 30) * 30;
  if (q.truths === 3) feel(sim, { stress: -10 });
  log(sim, { kind: 'milestone', title: 'Three days in a plain room', text: q.truths === 3 ? 'You told them all of it.' : q.lies ? 'You told them some of it, and some things that were not it.' : 'You told them as little as you could.', significance: 4, eventId: `${INQUIRY_CARD}gave`, threads: [x.id] });
  return { text: `${text} You are thanked, and given a form for your train fare.` };
}

export function inquiryMonthly(sim: Sim, busy: boolean): Card[] {
  const s = sim.state;
  const live = inquiryLive(s);
  if (live) {
    const x = incident(s, live);
    if (!x) { live.stage = 'over'; return []; }
    if (live.stage === 'writing' && s.day >= live.due) report(sim, live, x);
    return [];
  }
  if (busy || inPrison(sim) || ruling(s) || playerAge(sim) < 20 || (s.echoes?.inquiries ?? []).length >= 2 || !s.incidents?.length || !roll(sim, 'inquiry').chance(0.09 / 12)) return [];
  const list = subjects(sim);
  return list.length ? [callInquiry(sim, roll(sim, 'subject').pick(list))] : [];
}

export function inquiryLines(state: GameState): { id: string; title: string; text: string; open: boolean }[] {
  return (state.echoes?.inquiries ?? []).flatMap((q) => {
    const x = incident(state, q);
    return x ? [{ id: q.id, title: `The inquiry into ${yearOfDay(x.day)}`, text: q.stage === 'over' ? q.end ?? 'Over.' : q.stage === 'writing' ? 'You have given evidence. They are writing the report.' : 'You are giving evidence.', open: q.stage !== 'over' }] : [];
  });
}
