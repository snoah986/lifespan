/**
 * Wrong convictions (docs/CASES_REDESIGN.md, feature 5). Either somebody is in prison for what you did, or you are in
 * prison for what somebody else did. Both start from one real incident with one real culprit, and both can be put right.
 */
import type { Incident } from '../../contracts/incidents';
import { formatDate, yearOfDay } from '../../engine/calendar';
import { log, systemCard } from '../../engine/events';
import { recordCrimeCase, setCaseStatus } from '../../engine/justiceLedger';
import { formatMoney } from '../../engine/money';
import { addMoney, ageOf, clamp, fullName, isAlive, newId, playerAge, type Sim } from '../../engine/sim';
import type { Card, GameState, Npc } from '../../engine/state';
import { imprison, inPrison } from '../../paths/paths';
import { remember } from '../../paths/streetCore';
import { feedFame } from '../fameLayer';
import { crimeOfIncident, fileIncident, investigateIncident } from '../investigation';
import { bond, cap, charge, feel, he, him, his, living, paid, person, pick } from '../ordinary/kit';
import { ruling } from '../statutes';
import { alive, candidates, deed, echoesOf, gravity, name, ownUp, roll } from './coldCases';
import { DATABASE_YEAR } from './coldLaw';
import { logVerdict } from './thread';
import { awardFor } from './wrongLaw';

export const WRONG_CARD = 'wrong_';

export interface Wrong {
  id: string;
  incidentId: string;
  who: 'them' | 'you';
  /** Who was convicted, when it was not you; who really did it, when it was. */
  npcId: string;
  stage: 'charged' | 'inside' | 'after' | 'over';
  day: number;
  /** The first day inside, and the day the sentence ends. */
  from?: number;
  until?: number;
  /** When anything next happens. */
  due: number;
  /** How far the campaign has got, 0–100. */
  case: number;
  asked: number;
  caseId?: string;
  end?: string;
}

const incident = (s: GameState, w: Wrong): Incident | undefined => s.incidents?.find((x) => x.id === w.incidentId);
const wrongs = (sim: Sim): Wrong[] => (echoesOf(sim).wrongs ??= []);
const over = (w: Wrong, how: string): void => { w.stage = 'over'; w.end = how; };
export const wrongLive = (s: GameState, who: Wrong['who']): Wrong | undefined => (s.echoes?.wrongs ?? []).find((w) => w.who === who && w.stage !== 'over');

// ---------------------------------------------------------------------------------------------------------------------
// Somebody else is in prison for what you did

export function chargeSomebodyElse(sim: Sim, x: Incident): Card {
  const s = sim.state;
  const rng = roll(sim, `wrong:${x.id}`);
  const near = living(sim).filter((n) => !n.relation && !x.offenderIds.includes(n.id) && !x.victimIds.includes(n.id) && !x.witnessIds.includes(n.id) && !['spouse', 'partner'].includes(n.bond) && n.relationship < 60 && ageOf(n, s.day) >= 20 && ageOf(n, s.day) <= 55 && n.context === 'neighbourhood');
  const them = near.length ? rng.pick(near) : person(sim, rng, { from: 20, to: 44, context: 'neighbourhood', liking: 5 });
  const w: Wrong = { id: newId(sim, 'wrong'), incidentId: x.id, who: 'them', npcId: them.id, stage: 'charged', day: s.day, due: s.day + 90, case: 0, asked: 0 };
  wrongs(sim).push(w);
  // As far as the police are concerned it is solved.
  x.status = 'closed';
  s.echoes!.loose = (s.echoes!.loose ?? []).filter((id) => id !== x.id);
  const card = systemCard(sim, `${WRONG_CARD}charged:${w.id}`, {
    title: 'They have charged somebody', category: 'justice', interrupt: 'danger', significance: 5, roles: { accused: them.id },
    body: `It is in the paper, on the page with the weather. In ${yearOfDay(x.day)}: “${deed(x)}.” They say it was ${fullName(them)}, who is ${ageOf(them, s.day)}, and lives four streets away, and was seen near there in a coat. It was not ${fullName(them)}. You know that better than anybody.`,
    choices: [
      pick('own', 'Go in and say it was you', `You go to prison. ${them.firstName} goes home.`),
      paid(sim, 'help', `Pay for ${his(them)} lawyer, without a name`, 14, 'It might be enough.'),
      pick('quiet', 'Say nothing', 'It might not stick.'),
    ],
  });
  log(sim, { kind: 'milestone', title: card.title, text: card.body, significance: 5, eventId: `${WRONG_CARD}charged`, threads: [x.id], npcIds: [them.id] });
  return card;
}

function walkFree(sim: Sim, w: Wrong, x: Incident, how: string): void {
  over(w, how);
  // It is unsolved again, and the police know it.
  if (x.status === 'closed') x.status = 'investigating';
}

function answerThem(sim: Sim, w: Wrong, x: Incident, what: string, choice: string): string {
  const s = sim.state;
  const them = s.npcs[w.npcId]!;
  if (choice === 'own') {
    const served = w.from ? Math.round((s.day - w.from) / 365.25) : 0;
    over(w, 'You said it was you, and they went home.');
    remember(sim, them.id, served ? `It was you. You let it run for ${served === 1 ? 'a year' : `${served} years`}, and then you said so.` : 'You went in and said it was you, before it was too late.', served ? -2 : 4, 10);
    bond(sim, them.id, served > 1 ? { grudge: 40 } : { favour: 40, liking: 20 });
    return ownUp(sim, x, `You ask the man on the desk for whoever is dealing with ${fullName(them)}. He says it is dealt with. You say that it is not. ${cap(he(them))} is out ${served ? 'in a week' : 'by the evening'}, and nobody tells ${him(them)} why until the morning.`);
  }
  if (what === 'letter') {
    w.due = s.day + roll(sim, `${w.id}:next:${w.asked}`).int(36, 60) * 30;
    if (choice === 'money') { charge(sim, 10); feel(sim, { stress: 2 }); return `You send it in an envelope with no address on the back. Two weeks later there is a card in the post office window, thanking somebody.`; }
    feel(sim, { stress: 8, happiness: -4 });
    return 'You put it back in the envelope, and the envelope in the bin, and later on you move it to the bin outside.';
  }
  const rng = roll(sim, `${w.id}:trial`);
  if (choice === 'help') charge(sim, 14);
  else feel(sim, { stress: 8 });
  if (!rng.chance(choice === 'help' ? 0.3 : 0.68)) {
    walkFree(sim, w, x, `${fullName(them)} was cleared.`);
    const text = `It falls apart in court on the second day. The coat was a different colour. ${fullName(them)} walks out into the rain and stands in it. The police go back to the beginning.`;
    log(sim, { kind: 'milestone', title: `${fullName(them)} was cleared`, text, significance: 4, eventId: `${WRONG_CARD}cleared`, threads: [x.id], npcIds: [them.id] });
    return text;
  }
  const years = { 3: 4, 4: 7, 5: 14 }[gravity(x)] ?? 4;
  w.stage = 'inside';
  w.from = s.day;
  w.until = s.day + Math.round(years * 365.25);
  w.due = s.day + rng.int(20, 34) * 30;
  const text = `${fullName(them)} gets ${years} years. ${cap(he(them))} says ${he(them)} did not do it, once, clearly, to the whole room, and the room looks at its papers.`;
  feel(sim, { stress: 6, happiness: -8 });
  log(sim, { kind: 'milestone', title: `${fullName(them)} was convicted`, text, significance: 5, eventId: `${WRONG_CARD}convicted`, threads: [x.id], npcIds: [them.id] });
  return text;
}

function followThem(sim: Sim, w: Wrong, x: Incident): Card[] {
  const s = sim.state;
  const them = s.npcs[w.npcId];
  if (!them) { over(w, ''); return []; }
  if (w.stage === 'charged') return [];
  if (!isAlive(them)) {
    over(w, `${fullName(them)} died still saying it.`);
    feel(sim, { stress: 10, happiness: -10 });
    log(sim, { kind: 'milestone', title: `${fullName(them)} died in prison`, text: `A small paragraph. It says what ${he(them)} was in for. It is wrong, and you are the last person who knows that.`, significance: 5, eventId: `${WRONG_CARD}died`, threads: [x.id], npcIds: [them.id] });
    return [];
  }
  if (s.day >= (w.until ?? 0)) {
    const knows = roll(sim, `${w.id}:out`).chance(0.35);
    over(w, `${fullName(them)} served all of it.`);
    if (knows) { bond(sim, them.id, { grudge: 80, liking: -80 }); remember(sim, them.id, `They did your time. Somebody inside told them whose it was.`, -5, 10); }
    log(sim, { kind: 'milestone', title: `${fullName(them)} came out`, text: `${Math.round((s.day - w.from!) / 365.25)} years. ${knows ? `${cap(he(them))} walks past your door twice on the first evening, slowly, and the second time ${he(them)} looks up.` : `You see ${him(them)} in the queue at the chemist’s. ${cap(he(them))} lets you go first.`}`, significance: 5, eventId: `${WRONG_CARD}out`, threads: [x.id], npcIds: [them.id] });
    return [];
  }
  if (s.day < w.due || w.asked >= 2 || inPrison(sim)) return [];
  w.asked++;
  return [systemCard(sim, `${WRONG_CARD}letter:${w.id}`, {
    title: `About ${fullName(them)}`, category: 'justice', interrupt: 'people', significance: 4, roles: { accused: them.id },
    body: w.asked === 1 ? `${cap(his(them))} mother has written to every house within half a mile, by hand. She would like to know if anybody saw anything. She has put a stamp in with it, for the reply.` : `There is a table outside the library with a photograph of ${fullName(them)} on it, and a petition. The photograph is from before. The woman behind the table asks if you live locally.`,
    choices: [pick('own', 'Say it was you', 'It has been a long time. It would still get them out.'), paid(sim, 'money', 'Send money, without a name', 10), pick('quiet', 'Walk on')],
  })];
}

/** Proof sent in without a name. It gets them out; now and then it leads back. */
export function freeWith(sim: Sim, x: Incident): string {
  const s = sim.state;
  const w = wrongs(sim).find((k) => k.incidentId === x.id && k.who === 'them' && k.stage === 'inside');
  const them = w && s.npcs[w.npcId];
  if (!w || !them) return 'There is nobody left for it to help.';
  walkFree(sim, w, x, `${fullName(them)} was released. Somebody sent something in.`);
  const traced = roll(sim, `${w.id}:post`).chance(0.25);
  x.evidence.push({ id: newId(sim, 'ev'), kind: 'document', strength: traced ? 60 : 10, heldBy: 'police', note: 'Something that came in the post, without a name.' });
  if (traced) x.status = 'reported';
  feel(sim, { stress: traced ? 4 : -12, happiness: 5 });
  const text = `You post it from a town you have no reason to be in. Seven weeks later ${fullName(them)} comes out of a side door with a plastic bag. ${traced ? 'The envelope is on a detective’s desk. He is not looking at the letter. He is looking at the stamp.' : 'Nobody ever finds out who sent it. You are the only person who would like to know if that was brave.'}`;
  log(sim, { kind: 'milestone', title: `${fullName(them)} was released`, text, significance: 5, eventId: `${WRONG_CARD}freed`, threads: [x.id], npcIds: [them.id] });
  return text;
}

// ---------------------------------------------------------------------------------------------------------------------
// You are in prison for what somebody else did

/** Something real happens nearby, somebody real does it, and a tired witness points at your photograph. */
export function accuseYou(sim: Sim): Card {
  const s = sim.state;
  const rng = roll(sim, 'accused');
  const real = person(sim, rng, { from: 19, to: 40, sex: s.player.sex, context: 'neighbourhood' });
  const saw = person(sim, rng, { from: 30, to: 70, context: 'neighbourhood' });
  const x = fileIncident(sim, {
    kind: 'robbery', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [real.id], witnessIds: [saw.id], severity: 3,
    summary: `The takings of a shop in ${s.player.neighbourhood} were snatched at closing time, and the owner was pushed over.`,
    evidence: [{ kind: 'witness', strength: 15, heldBy: 'police', note: `${fullName(saw)}, who saw it from across the road, in the dark.` }],
  });
  x.day -= rng.int(20, 45);
  x.status = 'investigating';
  const w: Wrong = { id: newId(sim, 'wrong'), incidentId: x.id, who: 'you', npcId: real.id, stage: 'charged', day: s.day, due: s.day, case: 0, asked: 0 };
  wrongs(sim).push(w);
  const beside = living(sim).filter((n) => (n.bond === 'spouse' || n.bond === 'partner' || n.bond === 'friend') && ageOf(n, s.day) >= 16).sort((a, b) => b.relationship - a.relationship)[0];
  const card = systemCard(sim, `${WRONG_CARD}accused:${w.id}`, {
    title: 'They think it was you', category: 'justice', interrupt: 'danger', significance: 5, roles: { witness: saw.id, ...(beside ? { alibi: beside.id } : {}) },
    body: `You did not do this. On ${formatDate(x.day, s.region)} somebody took the till from a shop in ${s.player.neighbourhood} and knocked the owner down. ${fullName(saw)} saw it from across the road, in the dark, and has picked your face out of a folder. ${cap(he(saw))} is quite sure. ${cap(he(saw))} is a decent person, which makes it worse.`,
    choices: [
      ...(beside ? [pick('alibi', `Say you were with ${beside.firstName}`, beside.relationship >= 40 ? `It is true, and ${he(beside)} will say so.` : `It is true. Whether ${he(beside)} will say so is another matter.`)] : []),
      paid(sim, 'lawyer', 'Hire somebody good', 18, 'People do ask what you need one for.'),
      pick('truth', 'Tell them the truth, by yourself', 'It ought to be enough.'),
    ],
  });
  log(sim, { kind: 'milestone', title: card.title, text: card.body, significance: 5, eventId: `${WRONG_CARD}accused`, threads: [x.id], npcIds: [saw.id] });
  return card;
}

function answerAccused(sim: Sim, w: Wrong, x: Incident, choice: string, card: Card): string {
  const s = sim.state;
  const beside = s.npcs[card.roles.alibi ?? ''];
  if (choice === 'lawyer') charge(sim, 18);
  const risk = choice === 'lawyer' ? 0.3 : choice === 'alibi' && beside ? clamp(0.5 - beside.relationship / 200, 0.12, 0.6) : 0.55;
  const crimeType = crimeOfIncident(x);
  if (!roll(sim, `${w.id}:trial`).chance(risk)) {
    over(w, 'You were cleared. You had not done it.');
    feel(sim, { stress: 6, happiness: 4 });
    const text = `${choice === 'alibi' && beside ? `${beside.firstName} stands up and says where you were, and what you had both had for tea.` : choice === 'lawyer' ? 'Your lawyer asks the witness what colour your eyes are, and stands where they cannot be seen.' : 'You say what happened, which is that you were at home. The street light, it turns out, had been broken since March.'} They let you go. Nobody says sorry. A man gives you your belt back.`;
    logVerdict(sim, { offence: 'a robbery you had nothing to do with', guilty: false, text, threads: [x.id] });
    return text;
  }
  const months = roll(sim, `${w.id}:term`).int(36, 84);
  const file = recordCrimeCase(sim, { crimeType, perpetratorIds: [s.player.id], witnessIds: [...x.witnessIds] });
  setCaseStatus(sim, file.caseId, 'convicted', { sentenceYears: Math.ceil(months / 12), recordIds: [`record_${file.caseId}`] });
  Object.assign(w, { stage: 'inside', from: s.day, until: s.day + Math.round(months * 30.4), due: s.day + 240, caseId: file.caseId });
  imprison(sim, months);
  // The police have their answer. It is the wrong one.
  x.status = 'closed';
  const text = `${choice === 'alibi' && beside ? `They ask ${beside.firstName} if ${he(beside)} would lie for you, and ${he(beside)} takes a moment too long to say no.` : 'The witness is asked if there is any doubt, and looks at you kindly, and says none.'} ${Math.round(months / 12)} years. You did not do it. You will find that everybody in there says that, and that they say it in the same voice as you.`;
  logVerdict(sim, { offence: 'a robbery you did not commit', guilty: true, text, threads: [x.id, file.caseId] });
  return text;
}

/** How likely the next court is to listen, 0–1. */
export const appealOdds = (w: Wrong): number => clamp((w.case - 20) / 100, 0, 0.9);

function campaign(sim: Sim, w: Wrong, x: Incident): Card[] {
  const s = sim.state;
  if (s.day < w.due) return [];
  if (w.stage === 'inside' && !inPrison(sim)) w.stage = 'after';
  if (w.asked >= 6) { over(w, 'It was never put right.'); return []; }
  w.asked++;
  const news: string[] = [];
  const real = s.npcs[w.npcId];
  if (yearOfDay(s.day) >= DATABASE_YEAR(sim) && !x.evidence.some((e) => e.kind === 'forensic') && roll(sim, `${w.id}:lab:${w.asked}`).chance(0.35)) {
    x.evidence.push({ id: newId(sim, 'ev'), kind: 'forensic', strength: 60, heldBy: 'police', note: 'The till drawer, tested at last. It was not you.' });
    w.case += 45;
    news.push('Somebody has found the till drawer in a storeroom, and tested it. There is a print on it, and it is not yours.');
  } else if (real && isAlive(real) && roll(sim, `${w.id}:talk:${w.asked}`).chance(0.18)) {
    w.case += 30;
    news.push(`A man on another wing says that ${fullName(real)} has been telling people about a shop. He would like something for saying so.`);
  }
  return [systemCard(sim, `${WRONG_CARD}appeal:${w.id}`, {
    title: w.stage === 'after' ? 'It still says you did it' : 'You did not do it', category: 'justice', interrupt: 'people', significance: 4,
    body: `${w.stage === 'after' ? 'You are out. The record is not. Every form has a box on it, and you know where in the form the box comes.' : `${w.asked === 1 ? 'It takes most of a year to stop waking up surprised.' : 'You have the papers in a shoebox, in order. You could say them.'}`} ${news.join(' ')} ${w.case >= 60 ? 'For the first time, a court might have to listen.' : w.case >= 25 ? 'There is something there now. It is not yet enough.' : 'You have the truth, and so far nothing else.'}`.replace(/ {2,}/g, ' '),
    choices: [
      pick('write', 'Write to everybody', 'Members, bishops, a woman on the radio. It is slow, and it is free.'),
      paid(sim, 'lawyer', 'Pay somebody to go through it again', 12, 'They will find what the first one missed.'),
      pick('appeal', 'Ask for an appeal now', w.case >= 60 ? 'This is the time.' : w.case >= 25 ? 'It could go either way, and mostly the other.' : 'They will turn it down.'),
      ...(w.stage === 'inside' ? [pick('admit', 'Say you did it', 'They let sorry people out. It would be on paper for good.')] : [pick('leave', 'Let it go', 'You have already given it enough years.')]),
    ],
  })];
}

function setFree(sim: Sim, w: Wrong, x: Incident): string {
  const s = sim.state;
  const p = s.player;
  const crime = p.paths.crime;
  const days = Math.max(1, Math.min(s.day, w.until ?? s.day) - (w.from ?? s.day));
  if (inPrison(sim)) { crime.busy = undefined; crime.busyUntil = undefined; }
  crime.licence = undefined;
  if (w.caseId) {
    setCaseStatus(sim, w.caseId, 'acquitted');
    crime.convictions = Math.max(0, (crime.convictions ?? 1) - 1);
    if (!(s.justiceLedger ?? []).some((c) => c.perpetratorIds.includes(p.id) && ['convicted', 'paroled'].includes(c.status))) p.flags = p.flags.filter((f) => f !== 'criminal_record');
  }
  over(w, 'Put right.');
  const award = awardFor(sim, days);
  if (award.amount) addMoney(sim, award.amount);
  const real = s.npcs[w.npcId];
  if (real && isAlive(real)) {
    x.status = 'reported';
    x.evidence.push({ id: newId(sim, 'ev'), kind: 'report', strength: 30, heldBy: 'police', note: 'What came out at your appeal.' });
    investigateIncident(sim, x.id);
  }
  name(sim, 8);
  feel(sim, { stress: -25, happiness: 25 });
  feedFame(sim, { tag: 'cleared', title: `Cleared after ${days >= 700 ? `${Math.round(days / 365.25)} years` : `${Math.round(days / 30)} months`}`, about: `wrong:${w.id}` });
  const text = `Three judges, and it takes them eleven minutes. The conviction is unsafe, which is their word for not true. You go down the steps with a plastic bag, and the traffic is louder than you remember. ${award.amount ? `They pay you ${formatMoney(award.amount, { date: s.day })}. ` : ''}${award.law}${real && isAlive(real) ? ` ${fullName(real)} is arrested on the Thursday.` : ''}`;
  logVerdict(sim, { offence: 'what you never did', guilty: false, text, threads: [x.id, ...(w.caseId ? [w.caseId] : [])] });
  return text;
}

function answerAppeal(sim: Sim, w: Wrong, x: Incident, choice: string): string {
  const s = sim.state;
  const rng = roll(sim, `${w.id}:${choice}:${w.asked}`);
  w.due = s.day + rng.int(8, 13) * 30;
  if (choice === 'write') { w.case = Math.min(100, w.case + rng.int(8, 22)); feel(sim, { stress: -2 }); return `Forty letters. Nine replies. One of them is from somebody who has read yours twice, and has a question.`; }
  if (choice === 'lawyer') { charge(sim, 12); w.case = Math.min(100, w.case + rng.int(20, 38)); return 'She finds the shift rota for the street lights. She finds that the first lawyer had it too, and had put his cup on it.'; }
  if (choice === 'leave') { over(w, 'You let it go.'); feel(sim, { stress: -6 }); return 'You put the shoebox on top of the wardrobe. You did not do it. You will go on not having done it, whatever they have written down.'; }
  if (choice === 'admit') {
    over(w, 'You said you did it, to get out.');
    const crime = s.player.paths.crime;
    crime.busyUntil = s.day;
    feel(sim, { happiness: -14, stress: 4 });
    const text = 'You say it to a panel of three, with your hands on your knees. They are pleased with you. It is the only lie you have told about any of it, and it is the only thing that anybody has believed.';
    log(sim, { kind: 'milestone', title: 'You said you did it', text, significance: 5, eventId: `${WRONG_CARD}admitted`, threads: [x.id] });
    return text;
  }
  if (rng.chance(appealOdds(w))) return setFree(sim, w, x);
  w.case = Math.max(0, w.case - 12);
  feel(sim, { stress: 10, happiness: -10 });
  const text = 'It is turned down on paper. There is a sentence about the witness having been “impressive”. You read it standing up, and then you go and wash your cup.';
  log(sim, { kind: 'event', title: 'The appeal was turned down', text, significance: 4, eventId: `${WRONG_CARD}refused`, threads: [x.id] });
  return text;
}

// ---------------------------------------------------------------------------------------------------------------------

export function resolveWrong(sim: Sim, card: Card, choice: string): string {
  const [what, id] = card.eventId.slice(WRONG_CARD.length).split(':');
  const w = sim.state.echoes?.wrongs?.find((k) => k.id === id);
  const x = w && incident(sim.state, w);
  if (!w || !x || w.stage === 'over') return '';
  if (what === 'accused') return answerAccused(sim, w, x, choice, card);
  if (what === 'appeal') return answerAppeal(sim, w, x, choice);
  return answerThem(sim, w, x, what!, choice);
}

/** What somebody else could be blamed for: serious, unsolved, yours, and recent enough that people still want an answer. */
export const blamable = (sim: Sim): Incident[] => candidates(sim, 0.3).filter((c) => c.who === 'you' && ['robbery', 'violence', 'theft'].includes(c.x.kind) && c.x.status !== 'unreported' && sim.state.day - c.x.day < 6 * 365).map((c) => c.x);

export function wrongMonthly(sim: Sim, busy: boolean): Card[] {
  const s = sim.state;
  const out: Card[] = [];
  for (const w of s.echoes?.wrongs ?? []) {
    if (w.stage === 'over') continue;
    const x = incident(s, w);
    if (!x) { over(w, ''); continue; }
    if (w.who === 'them') out.push(...followThem(sim, w, x));
    else if (w.stage !== 'charged') out.push(...campaign(sim, w, x));
  }
  if (out.length || busy || playerAge(sim) < 18 || inPrison(sim) || ruling(s)) return out;
  const all = s.echoes?.wrongs ?? [];
  const rng = roll(sim, 'wrong');
  if (!all.some((w) => w.who === 'them') && s.incidents?.length && rng.chance(0.09 / 12)) {
    const list = blamable(sim);
    if (list.length) return [chargeSomebodyElse(sim, rng.pick(list))];
  }
  if (!all.some((w) => w.who === 'you') && playerAge(sim) < 60 && roll(sim, 'accuse').chance(0.0022 / 12)) return [accuseYou(sim)];
  return [];
}

export function wrongLines(state: GameState): { id: string; title: string; text: string; open: boolean }[] {
  return (state.echoes?.wrongs ?? []).flatMap((w) => {
    const x = incident(state, w);
    const them: Npc | undefined = state.npcs[w.npcId];
    if (!x) return [];
    const open = w.stage !== 'over';
    if (w.who === 'you') return [{ id: w.id, title: `${yearOfDay(x.day)}: what you did not do`, text: open ? (w.stage === 'charged' ? 'They think it was you.' : w.case >= 60 ? 'You have enough to make a court listen.' : w.case >= 25 ? 'You have something. It is not enough yet.' : 'Nobody believes you yet.') : w.end ?? '', open }];
    return [{ id: w.id, title: `${them ? fullName(them) : 'Somebody'}, for ${yearOfDay(x.day)}`, text: open ? (w.stage === 'inside' ? `Inside until ${yearOfDay(w.until!)}, for what you did.` : 'Charged with what you did.') : w.end ?? '', open }];
  });
}
