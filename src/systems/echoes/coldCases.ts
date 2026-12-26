/**
 * Old cases reopen (docs/CASES_REDESIGN.md, feature 1). Only a real incident can come back, only for a reason the file
 * supports, and never quickly: at least eight years on, at most twice in a life. Three ways it can find you: it was
 * you, it was your parent, or it was done to you.
 */
import type { Evidence, Incident } from '../../contracts/incidents';
import { yearOfDay } from '../../engine/calendar';
import { systemCard, log } from '../../engine/events';
import { recordCrimeCase, setCaseStatus } from '../../engine/justiceLedger';
import { createRng, type RandomStream } from '../../engine/rng';
import { ageOf, clamp, fullName, isAlive, newId, playerAge, type Sim } from '../../engine/sim';
import type { AncestorRecord, Card, CardChoice, GameState, JusticeCase, Npc } from '../../engine/state';
import { imprison, inPrison } from '../../paths/paths';
import { remember } from '../../paths/streetCore';
import { byRegion } from '../../world/countries';
import { ensureFamily } from '../family';
import { evidenceStrength, fileIncident, incidentKindForCrime, investigateIncident } from '../investigation';
import { bond, cap, charge, feel, he, him, his, paid, pick } from '../ordinary/kit';
import { offenceWords } from '../youthJustice';
import type { HomeFromWar } from './aftermath';
import type { Inquiry } from './inquiry';
import type { Story } from './reporter';
import type { Wrong } from './wrongly';
import { DATABASE_YEAR, tooLate, wasKilling } from './coldLaw';
import { logVerdict } from './thread';

export const ECHO_CARD = 'echo_';
export const YEARS_COLD = 8;
export const YEARS_BETWEEN = 9;
export const MOST_RETURNS = 2;

export type Spark = 'science' | 'confession' | 'witness' | 'object' | 'memoir' | 'press' | 'conscience';
export interface ColdCase {
  id: string;
  incidentId: string;
  /** The older file in the justice ledger, when there is one. */
  caseId?: string;
  spark: Spark;
  who: 'you' | 'elder' | 'done_to_you';
  /** The dead relative it is about. */
  elderId?: string;
  /** Who spoke, when somebody did. */
  sourceId?: string;
  /** Too late for any court; not for anybody else. */
  late?: boolean;
  stage: 'asking' | 'looking' | 'trial' | 'court' | 'over';
  day: number;
  due: number;
  strength: number;
  lawyer?: boolean;
  /** The living person you said it was. */
  blamed?: string;
  /** You kept quiet about a relative, and it may come out anyway. */
  hushed?: boolean;
  /** How it ended, for the page. */
  end?: string;
}
export interface EchoesState {
  cold: ColdCase[];
  returns: number;
  last?: number;
  /** Incidents a trial cleared off the desk without anybody asking about them. */
  loose?: string[];
  /** Reporters who have looked into you (reporter.ts), and people in prison for what somebody else did (wrongly.ts). */
  stories?: Story[];
  wrongs?: Wrong[];
  /** Inquiries you were called to (inquiry.ts), and what came back from a war with you (aftermath.ts). */
  inquiries?: Inquiry[];
  home?: HomeFromWar;
  /** Incidents that have already left, or not left, something in a drawer (keepsakes.ts). */
  drawers?: string[];
  /** The parent whose life came before this one, so they are “your mother” and not a name. */
  parent?: { id: string; sex: 'female' | 'male' };
}

export const echoesOf = (sim: Sim): EchoesState => (sim.state.echoes ??= { cold: [], returns: 0 });
export const roll = (sim: Sim, key: string): RandomStream => createRng(`${sim.state.seed}:echoes:${key}:${sim.state.day}`, 'events');
const incidentOf = (state: GameState, c: ColdCase): Incident | undefined => state.incidents?.find((x) => x.id === c.incidentId);
const DONE: readonly Incident['status'][] = ['tried', 'closed'];
/** Street crime is filed as minor whatever was done. Doing it to somebody's face is never minor afterwards. */
export const gravity = (x: Incident): number => Math.max(x.severity, ['robbery', 'violence', 'war_crime'].includes(x.kind) ? 3 : 1);
/** What happened, without the police's guess at who. */
export const deed = (x: Incident): string => lower(x.summary.replace(/: (reported to police|attempted, and seen)\.?/, '.').split(/(?<=\.)\s+/).filter((s) => !/is said to have/.test(s)).join(' ') || x.summary);
const threads = (c: ColdCase): string[] => [c.incidentId, ...(c.caseId ? [c.caseId] : [])];
const lower = (t: string): string => t.replace(/[.\s]+$/, '');

/** The file in the ledger that goes with an incident: same people, same year, same kind of thing. */
function ledgerFor(sim: Sim, x: Incident): JusticeCase | undefined {
  return (sim.state.justiceLedger ?? []).find((c) => c.year === yearOfDay(x.day) && incidentKindForCrime(c.crimeType) === x.kind && c.perpetratorIds.some((id) => x.offenderIds.includes(id)) && ['unsolved', 'investigating', 'charged'].includes(c.status));
}

export const alive = (sim: Sim, ids: readonly string[]): Npc[] => ids.map((id) => sim.state.npcs[id]).filter((n): n is Npc => n !== undefined && isAlive(n));
/** The others who were in on it and are still about. */
const partners = (sim: Sim, x: Incident): Npc[] => alive(sim, x.offenderIds).filter((n) => ageOf(n, sim.state.day) >= 18);

/** Every true reason this one could come back today. */
export function sparksFor(sim: Sim, x: Incident): { spark: Spark; weight: number; sourceId?: string }[] {
  const out: { spark: Spark; weight: number; sourceId?: string }[] = [];
  const year = yearOfDay(sim.state.day);
  const kept = x.evidence.some((e) => e.kind === 'forensic');
  if (kept && yearOfDay(x.day) < DATABASE_YEAR(sim) + 5 && year >= DATABASE_YEAR(sim)) out.push({ spark: 'science', weight: 5 });
  for (const n of partners(sim, x)) if (ageOf(n, sim.state.day) >= 58 || n.grudge >= 8) out.push({ spark: 'confession', weight: 2, sourceId: n.id });
  for (const n of alive(sim, x.witnessIds)) out.push({ spark: 'witness', weight: 3, sourceId: n.id });
  if (['violence', 'robbery', 'theft', 'weapons', 'war_crime', 'unlawful_order'].includes(x.kind)) out.push({ spark: 'object', weight: 1 });
  return out;
}

type Candidate = { x: Incident; who: ColdCase['who']; elder?: AncestorRecord };

/** Worth a detective's time years later: anything done to somebody, and the better class of theft. Not shoplifting. */
const REOPENED = new Set(['burglary', 'car_theft', 'fraud', 'heist']);
const worthIt = (sim: Sim, x: Incident): boolean => gravity(x) >= 3 || REOPENED.has(ledgerFor(sim, x)?.crimeType ?? '');

export function candidates(sim: Sim, years = YEARS_COLD): Candidate[] {
  const s = sim.state;
  const me = s.player.id;
  const used = new Set([...echoesOf(sim).cold.map((c) => c.incidentId), ...(s.echoes?.wrongs ?? []).filter((w) => w.stage !== 'over').map((w) => w.incidentId)]);
  const loose = new Set(s.echoes?.loose);
  return (s.incidents ?? []).flatMap((x): Candidate[] => {
    if (used.has(x.id) || (DONE.includes(x.status) && !loose.has(x.id)) || x.status === 'charged' || s.day - x.day < years * 365.25) return [];
    if (x.offenderIds.includes(me)) return worthIt(sim, x) ? [{ x, who: 'you' }] : [];
    const elder = (s.ancestors ?? []).find((a) => x.offenderIds.includes(a.id));
    if (elder) return worthIt(sim, x) ? [{ x, who: 'elder', elder }] : [];
    const settled = s.courtCases?.some((c) => c.incidentId === x.id);
    if (x.victimIds.includes(me) && !settled && x.offenderIds.some((id) => s.npcs[id] && isAlive(s.npcs[id]!))) return [{ x, who: 'done_to_you' }];
    return [];
  });
}

/** Bring one back now. Exported for the memoir, which can do it by itself. */
export function reopen(sim: Sim, pickOne: Candidate, spark: Spark, sourceId?: string): Card {
  const e = echoesOf(sim);
  const rng = roll(sim, `open:${pickOne.x.id}`);
  const old = pickOne.who === 'done_to_you' ? undefined : ledgerFor(sim, pickOne.x);
  const c: ColdCase = {
    id: newId(sim, 'cold'), incidentId: pickOne.x.id, spark, who: pickOne.who, stage: 'asking', day: sim.state.day, due: sim.state.day,
    strength: Math.min(90, evidenceStrength(pickOne.x)) * 0.6 + { science: 45, confession: 40, witness: 35, object: 25, memoir: 45, press: 45, conscience: 90 }[spark],
    ...(pickOne.who !== 'elder' && tooLate(sim, pickOne.x) ? { late: true } : {}), ...(old ? { caseId: old.caseId } : {}), ...(pickOne.elder ? { elderId: pickOne.elder.id } : {}), ...(sourceId ? { sourceId } : {}),
  };
  pickOne.x.evidence.push(newProof(sim, c, rng));
  e.cold.push(c);
  e.returns++;
  e.last = sim.state.day;
  if (e.loose) e.loose = e.loose.filter((id) => id !== pickOne.x.id);
  const card = openCard(sim, c, pickOne.x);
  log(sim, { kind: 'milestone', title: card.title, text: card.body, significance: 5, eventId: `${ECHO_CARD}open`, threads: threads(c), npcIds: Object.values(card.roles) });
  return card;
}

function newProof(sim: Sim, c: ColdCase, rng: RandomStream): Evidence {
  const from = c.sourceId ? sim.state.npcs[c.sourceId] : undefined;
  const base = { id: newId(sim, 'ev'), heldBy: 'police' };
  switch (c.spark) {
    case 'science': return { ...base, kind: 'forensic', strength: rng.int(60, 85), note: `In ${yearOfDay(sim.state.day)} a laboratory read what it could not read before.` };
    case 'confession': return { ...base, kind: 'confession', strength: rng.int(50, 75), note: `${from ? fullName(from) : 'Somebody who was there'} told the whole of it, years later.` };
    case 'witness': return { ...base, kind: 'witness', strength: rng.int(45, 70), note: `${from ? fullName(from) : 'A witness'} finally said what they saw.` };
    case 'memoir': return { ...base, kind: 'document', strength: rng.int(55, 75), note: 'Your own book, with one page marked.' };
    case 'press': return { ...base, kind: 'document', strength: rng.int(50, 70), note: 'A newspaper, and the notebook behind it.' };
    case 'conscience': return { ...base, kind: 'confession', strength: 90, note: 'You came in by yourself, and said it.' };
    case 'object': return { ...base, kind: 'forensic', strength: rng.int(35, 60), note: 'Something found years later, still in its bag.' };
  }
}

/** Why now, in a sentence or two. */
function why(sim: Sim, c: ColdCase, x: Incident): string {
  const from = c.sourceId ? sim.state.npcs[c.sourceId] : undefined;
  const old = from !== undefined && ageOf(from, sim.state.day) >= 70;
  const rng = roll(sim, `why:${c.id}`);
  const did = from !== undefined && x.offenderIds.includes(from.id);
  switch (c.spark) {
    case 'science': return rng.pick(['A box was kept, because nobody signed the form to throw it away. A laboratory has been through it, and there is a result where there used to be a smudge.', 'They have been working through a storeroom, oldest first. This one had an envelope in it, and the envelope had a stamp somebody had licked.']);
    case 'confession':
      if (!from) return 'Somebody who was there has been to the police.';
      if (did && c.who === 'done_to_you') return old ? `${fullName(from)} is ${ageOf(from, sim.state.day)} and ill, and asked for a detective before ${he(from)} asked for a priest.` : `${fullName(from)} walked into a police station on a Sunday and said ${he(from)} had done it. Nobody had been looking.`;
      return `${fullName(from)} has been to the ${c.late ? 'papers' : 'police'}. ${old ? `${cap(he(from))} is ill, and says ${he(from)} would like to go tidily.` : `${cap(he(from))} was there. ${cap(he(from))} says ${he(from)} is tired of being the only one who remembers.`}`;
    case 'witness': return from ? `${fullName(from)} saw it, and said nothing for ${yearOfDay(sim.state.day) - yearOfDay(x.day)} years. Now ${he(from)} has said it, slowly, to a ${c.late ? 'reporter' : 'detective'} who takes it down by hand.` : 'A witness has spoken at last.';
    case 'memoir': return 'It was in your book. A detective bought it in paperback, and turned down the corner of one page.';
    case 'press': return 'It was in the paper. Detectives take the paper.';
    case 'conscience': return 'You rang them yourself.';
    case 'object':
      if (c.who === 'done_to_you') return rng.pick(['A shed was cleared after a funeral. Something of yours was in it, with your name still inside.', 'A dealer looked twice at something in a box of odds and ends, and rang the number on the back. It was yours.', 'They searched a flat about something else, and found a drawer of other people’s things. One of them is yours.']);
      return rng.pick([`Builders took a floor up${x.place.neighbourhood ? ` in ${x.place.neighbourhood}` : ''} and found a bag. Somebody was careful once. Somebody else has been careful since.`, 'The canal was drained for repairs. There were eleven bicycles, and one other thing.', 'A lock-up was sold with everything in it. The new owner opened one box, and shut it, and rang the police.']);
  }
}

const elderOf = (state: GameState, c: ColdCase): AncestorRecord | undefined => state.ancestors?.find((a) => a.id === c.elderId);
/** "Your father, John Smith" when they are known by a word, their name when not. */
function elderName(sim: Sim, c: ColdCase): string {
  const a = elderOf(sim.state, c);
  const parent = sim.state.echoes?.parent;
  return a ? (parent?.id === a.id ? `your ${parent.sex === 'female' ? 'mother' : 'father'}` : a.name) : 'your family';
}

function openCard(sim: Sim, c: ColdCase, x: Incident): Card {
  const year = yearOfDay(x.day);
  const what = deed(x);
  const from = c.sourceId ? sim.state.npcs[c.sourceId] : undefined;
  const id = `${ECHO_CARD}${c.who}:${c.id}`;
  const roles: Record<string, string> = from ? { [x.offenderIds.includes(from.id) ? 'accomplice' : 'witness']: from.id } : {};
  const make = (title: string, body: string, choices: CardChoice[], more: Record<string, string> = {}): Card =>
    systemCard(sim, id, { title, body, choices, category: 'justice', interrupt: 'danger', significance: 5, roles: { ...roles, ...more } });
  if (c.late && c.who === 'you') return make(`Somebody is asking about ${year}`, `It is a reporter, not a detective. “${what}.” ${c.spark === 'memoir' ? 'It was in your book.' : why(sim, c, x)} The law gave up on it years ago, and says so. The reporter has not, and would like to know if you want to say anything before Sunday.`, [
    pick('speak', 'Say it was you', 'No court can touch you. Everybody else can.'),
    pick('deny', 'Say you have no idea what they mean', 'Then it depends what else they have.'),
    paid(sim, 'mend', 'Say it was you, and pay it back', 20, 'With the years added on.'),
  ]);
  if (c.who === 'you') {
    const others = partners(sim, x).filter((n) => n.id !== c.sourceId);
    const young = ageAt(sim, x) < 18 ? ` You were ${ageAt(sim, x)}.` : '';
    return make(`They have reopened ${year}`, `Two detectives, both polite. It is about ${year}. “${what}.”${young} ${why(sim, c, x)} They would like you to come in, when it suits you, this week.`, [
      pick('confess', 'Tell them', 'All of it, from the beginning. A shorter sentence, and it is finished.'),
      paid(sim, 'lawyer', 'Say nothing, and hire somebody good', 18, 'Better odds if it comes to a trial.'),
      pick('silent', 'Say nothing', 'They have what they have.'),
      ...(from ? [pick('lean', `Go and see ${from.firstName}`, `${cap(he(from))} might think again. If ${he(from)} tells them you came, it is worse.`)] : []),
      ...(others[0] && !from ? [pick('blame', `Say it was ${others[0].firstName}`, `${fullName(others[0])} was there too. ${cap(he(others[0]))} is alive to hear about it.`)] : []),
    ], others[0] && !from ? { accomplice: others[0].id } : {});
  }
  if (c.who === 'elder') {
    const who = elderName(sim, c);
    const hurt = alive(sim, x.victimIds)[0];
    return make(`It is about ${who}`, `A detective rings, and asks first whether you are sitting down. In ${year}: “${what}.” ${why(sim, c, x)} They believe it was ${who}. Nobody can be tried for it now. They are asking you what you know${hurt ? `, and ${fullName(hurt)} is asking them` : ''}.`, [
      pick('truth', 'Tell them what you know', 'The name will be in the papers. Somebody will be able to stop wondering.'),
      pick('protect', 'Say you know nothing', 'It keeps the name clean, unless it comes out anyway.'),
      paid(sim, 'pay', hurt ? `Find ${hurt.firstName}, and pay what can be paid` : 'Give to the people who look after the ones it was done to', 30, 'It mends nothing. It is something.'),
    ], hurt ? { victim: hurt.id } : {});
  }
  const them = alive(sim, x.offenderIds)[0]!;
  return make('They have a name for you', `A letter, then a call, about ${year}. “${what}.” ${why(sim, c, x)} ${c.spark === 'confession' ? '' : `It was ${fullName(them)}. `}${cap(he(them))} is ${ageOf(them, sim.state.day)} now. ${c.late ? 'It is too late for a court. They thought you should have the name.' : 'They want to know whether you would still stand up and say so.'}`, [
    c.late ? pick('tell', 'Tell people who it was', `${them.firstName} has neighbours too.`) : pick('court', 'Yes', `It goes to court. ${them.firstName} will know who said it.`),
    pick('meet', `Ask to meet ${him(them)} first`, 'There are things you would like to hear in a voice.'),
    pick('leave', 'Leave it where it is', 'You have built a good deal on top of it.'),
  ], { accused: them.id });
}

const ageAt = (sim: Sim, x: Incident): number => Math.floor((x.day - sim.state.player.birthDay) / 365.25);

function end(c: ColdCase, how: string): void { c.stage = 'over'; c.end = how; }

/** Months inside, from what it was, how old they were and how they stood up in court. */
function sentence(sim: Sim, x: Incident, manner: number): number {
  const base = wasKilling(sim, x) ? 180 : x.kind === 'war_crime' ? 240 : ({ 3: 18, 4: 44, 5: 96 } as Record<number, number>)[gravity(x)] ?? 12;
  return Math.max(3, Math.round(base * manner * (ageAt(sim, x) < 18 ? 0.5 : 1)));
}

function convict(sim: Sim, c: ColdCase, x: Incident, manner: number, note: string): string {
  const s = sim.state;
  const p = s.player;
  const crimeType = (s.justiceLedger ?? []).find((j) => j.caseId === c.caseId)?.crimeType ?? (wasKilling(sim, x) ? 'manslaughter' : x.kind);
  let file = (s.justiceLedger ?? []).find((j) => j.caseId === c.caseId);
  file ??= recordCrimeCase(sim, { crimeType, perpetratorIds: [p.id], forensicClues: x.evidence.map((e) => e.note).slice(0, 3) });
  c.caseId = file.caseId;
  const months = sentence(sim, x, manner);
  // The very old and the very ill are convicted all the same, and mostly go home.
  const home = months < 60 && (playerAge(sim) >= 75 || p.health < 25);
  setCaseStatus(sim, file.caseId, 'convicted', { sentenceYears: home ? 0 : Math.ceil(months / 12), recordIds: [`record_${file.caseId}`] });
  x.status = 'closed';
  for (const n of alive(sim, x.victimIds)) bond(sim, n.id, { grudge: -30, liking: 8 });
  const term = months >= 24 ? `${Math.round(months / 12)} years` : `${months} months`;
  const text = `${note} ${home ? `The sentence is ${term}, suspended, on account of your ${p.health < 25 ? 'health' : 'age'}. Somebody at the back says something you are glad not to hear.` : `The sentence is ${term}. You had put a suit on for it.`}`;
  if (home) feel(sim, { stress: -5, happiness: -12 });
  else imprison(sim, months);
  logVerdict(sim, { offence: crimeType === 'manslaughter' ? 'a killing' : offenceWords(crimeType), guilty: true, text, threads: threads(c) });
  end(c, `Convicted, ${yearOfDay(s.day)}.`);
  return text;
}

function answerYou(sim: Sim, c: ColdCase, x: Incident, choice: string): string {
  const rng = roll(sim, `${c.id}:${choice}`);
  const from = c.sourceId ? sim.state.npcs[c.sourceId] : undefined;
  if (c.late) {
    x.status = 'closed';
    const caught = choice === 'deny' && rng.chance(clamp(c.strength / 110, 0.2, 0.85));
    const p = sim.state.player;
    if (choice === 'mend') charge(sim, 20);
    const text = choice === 'deny' ? (caught ? 'You say you have no idea what they mean. They print that, next to a picture of what they meant.' : 'You say you have no idea what they mean. Sunday comes, and the page has a story about parking on it.')
      : choice === 'mend' ? 'You say it was you, and you send the money, with the years added on. The paper prints both. People mention the money second.'
      : 'You tell it plainly. It takes up less of the page than it has of your life. A man in the shop serves you without a word, and the next day says good morning.';
    if (choice !== 'deny' || caught) {
      name(sim, choice === 'mend' ? -3 : caught ? -14 : -8, 'family_scandal');
      feel(sim, { stress: caught ? 14 : -8, happiness: caught ? -10 : -2 });
      if (p.paths.fame.active) p.paths.fame.reputation = clamp((p.paths.fame.reputation ?? 50) - (caught ? 18 : 8), 0, 100);
    }
    for (const n of alive(sim, x.victimIds)) bond(sim, n.id, { grudge: caught ? 30 : choice === 'mend' ? -40 : -15 });
    end(c, choice === 'deny' && !caught ? 'Too late for a court. Nothing was printed.' : 'Too late for a court. It was in the paper.');
    log(sim, { kind: 'milestone', title: caught ? 'They had more than you thought' : choice === 'deny' ? 'Nothing on Sunday' : 'You said it was you', text, significance: 5, eventId: `${ECHO_CARD}late`, threads: threads(c) });
    return text;
  }
  const wait = (months: number) => { c.stage = 'looking'; c.due = sim.state.day + months * 30; };
  if (choice === 'confess') {
    feel(sim, { stress: -20 });
    return convict(sim, c, x, 0.55, 'You begin with the weather that day, and go on until you have finished. It takes an hour and ten minutes. Nobody interrupts.');
  }
  if (choice === 'lawyer') { charge(sim, 18); c.lawyer = true; wait(rng.int(3, 6)); return 'She reads the file twice and asks you one question, and tells you not to answer it. Now you wait for them to make up their minds.'; }
  if (choice === 'lean' && from) {
    if (rng.chance(0.42)) {
      c.strength -= 45;
      remember(sim, from.id, 'You came to the door, and were very polite.', -4, 7);
      bond(sim, from.id, { grudge: 25, liking: -30 });
      wait(rng.int(2, 4));
      return `${from.firstName} makes tea, and ${his(from)} hands are not steady. On Monday ${he(from)} tells them ${he(from)} may have been mistaken.`;
    }
    c.strength += 30;
    remember(sim, from.id, 'You came to frighten them, and they told the police.', -5, 9);
    bond(sim, from.id, { grudge: 35, liking: -50 });
    const seen = fileIncident(sim, { kind: 'other', place: x.place, offenderIds: [sim.state.player.id], victimIds: [from.id], severity: 3, summary: `A witness in an old case, ${fullName(from)}, was visited at home and asked to think again.`, evidence: [{ kind: 'witness', strength: 55, heldBy: 'police', note: `${fullName(from)}, who wrote down the time.` }] });
    seen.status = 'closed'; // It is heard with the old case, not as a second one.
    wait(rng.int(2, 3));
    return `${from.firstName} listens, and closes the door, and picks up the telephone before you have reached the gate.`;
  }
  if (choice === 'blame') {
    const other = partners(sim, x).find((n) => n.id !== c.sourceId);
    if (other) {
      c.blamed = other.id;
      c.strength -= 25;
      remember(sim, other.id, 'You gave the police their name, and kept yours out of it.', -5, 10);
      bond(sim, other.id, { grudge: 45, liking: -70 });
      wait(rng.int(3, 5));
      return `You say it was ${fullName(other)}. It is half of the truth, and you say it well. They write down which half.`;
    }
  }
  wait(rng.int(3, 6));
  return '“No comment” is easy the first time. By the thirtieth it sounds like an answer.';
}

/** The charge, or the letter that says there will not be one. */
function decide(sim: Sim, c: ColdCase, x: Incident): Card | undefined {
  // They search the house first. What is in the drawer is in the drawer.
  const item = (sim.state.heirlooms ?? []).find((h) => h.ownerId === sim.state.player.id && h.proof?.incidentId === x.id && !h.proof.hidden && !['sold', 'lost'].includes(h.provenance.at(-1)?.kind ?? ''));
  if (item) {
    c.strength += 25;
    item.provenance.push({ day: sim.state.day, kind: 'lost', ownerId: item.ownerId, ownerName: item.ownerName, note: 'taken by the police' });
    x.evidence.push({ id: newId(sim, 'ev'), kind: 'document', strength: 40, heldBy: 'police', note: `${item.name}, found in your house.` });
    log(sim, { kind: 'event', title: 'They searched the house', text: `They are careful with the books. They find ${item.name.charAt(0).toLowerCase()}${item.name.slice(1)} in the drawer, and the one who finds it does not call out. She just stops moving.`, significance: 4, eventId: `${ECHO_CARD}search`, threads: threads(c) });
  }
  if (c.strength < 55) {
    end(c, 'Not enough to charge anybody.');
    x.status = 'reported';
    feel(sim, { stress: -10, happiness: 4 });
    log(sim, { kind: 'milestone', title: 'No further action', text: `One page about ${yearOfDay(x.day)}. There is not enough, and there will not be more unless there is. You read it standing up.`, significance: 4, eventId: `${ECHO_CARD}dropped`, threads: threads(c) });
    return undefined;
  }
  c.stage = 'trial';
  x.status = 'charged';
  const strong = c.strength >= 95 ? 'They have a great deal.' : c.strength >= 75 ? 'They have enough to be confident.' : 'It is old, and thin in places, and both sides know which.';
  const card = systemCard(sim, `${ECHO_CARD}trial:${c.id}`, {
    title: `Charged over ${yearOfDay(x.day)}`, category: 'justice', interrupt: 'danger', significance: 5,
    body: `“${deed(x)}.” ${strong} The gallery has two people in it who have waited ${yearOfDay(sim.state.day) - yearOfDay(x.day)} years for a seat.${c.lawyer ? ' Your lawyer has a clean pad, and has written one word on it.' : ''}`,
    choices: [pick('plead', 'Plead guilty', 'A lighter sentence, and nobody has to describe it.'), pick('fight', 'Fight it', c.lawyer ? 'You paid for this. It may work.' : 'Memories are old. So is your defence.')],
  });
  log(sim, { kind: 'milestone', title: card.title, text: card.body, significance: 5, eventId: 'path_arrest', threads: threads(c) });
  return card;
}

function answerTrial(sim: Sim, c: ColdCase, x: Incident, choice: string): string {
  if (choice === 'plead') return convict(sim, c, x, 0.7, 'You say the word. It is one word, after all this time.');
  const rng = roll(sim, `${c.id}:trial`);
  const guilty = clamp(0.2 + c.strength / 160 - (c.lawyer ? 0.2 : 0), 0.1, 0.93);
  if (rng.chance(guilty)) return convict(sim, c, x, 1, 'They read it all out: the street, the time, what was on the ground. The jury does not look at you when it comes back.');
  const s = sim.state;
  x.status = 'closed';
  if (c.caseId) setCaseStatus(sim, c.caseId, 'acquitted');
  const text = 'Too many years, says the judge, for anybody to be sure. You go down the steps. Across the road a woman folds a photograph and puts it back in her bag.';
  feel(sim, { stress: -12 });
  for (const n of alive(sim, x.victimIds)) bond(sim, n.id, { grudge: 25 });
  logVerdict(sim, { offence: offenceWords((s.justiceLedger ?? []).find((j) => j.caseId === c.caseId)?.crimeType ?? x.kind), guilty: false, text, threads: threads(c) });
  end(c, `Cleared, ${yearOfDay(s.day)}.`);
  return text;
}

export function name(sim: Sim, by: number, tag?: string): void {
  const f = ensureFamily(sim.state);
  f.reputation = clamp(f.reputation + by, 0, 100);
  if (tag && !f.tags.includes(tag)) f.tags.push(tag);
}

function answerElder(sim: Sim, c: ColdCase, x: Incident, choice: string): string {
  const who = elderName(sim, c);
  const hurt = alive(sim, x.victimIds)[0];
  const write = (title: string, text: string): string => {
    log(sim, { kind: 'milestone', title, text, significance: 5, eventId: `${ECHO_CARD}elder`, threads: threads(c), npcIds: hurt ? [hurt.id] : [] });
    return text;
  };
  if (choice === 'truth') {
    x.status = 'closed';
    end(c, `You told them, in ${yearOfDay(sim.state.day)}.`);
    name(sim, -8, 'family_scandal');
    feel(sim, { stress: -8, happiness: -3 });
    if (hurt) { bond(sim, hurt.id, { grudge: -60, favour: 20, liking: 25 }); remember(sim, hurt.id, 'You told the truth about your own family.', 5, 9); }
    return write(`What you said about ${who}`, `You tell them about ${who}: the thing said once at a table, the drawer that stayed locked. ${hurt ? `${fullName(hurt)} writes to you afterwards. It is four lines, and one of them is “thank you”.` : 'It is in the paper on Thursday, with an old photograph. Some people cross the road. One stops, and shakes your hand.'}`);
  }
  if (choice === 'pay') {
    charge(sim, 30);
    x.status = 'closed';
    end(c, `You paid what could be paid, in ${yearOfDay(sim.state.day)}.`);
    name(sim, 3);
    if (hurt) { bond(sim, hurt.id, { grudge: -35, favour: 10 }); remember(sim, hurt.id, 'You paid for something you did not do.', 4, 8); }
    return write('A debt that was not yours', hurt ? `${fullName(hurt)} looks at the cheque for a long time, and at you for longer. “You have ${sim.state.echoes?.parent?.id === c.elderId ? `your ${sim.state.echoes?.parent?.sex === 'female' ? 'mother' : 'father'}’s` : 'the family'} chin,” ${he(hurt)} says, and takes it.` : 'You send it without a name on it. They write back to thank you anyway, care of the bank.');
  }
  c.stage = 'looking';
  c.hushed = true;
  c.due = sim.state.day + roll(sim, c.id).int(8, 22) * 30;
  const then = ageAt(sim, x);
  return `You say ${then < 0 ? 'it was before you were born' : then < 18 ? 'you were a child' : 'you were living your own life by then'}, and that ${who} never spoke of it. The first part is true. The detective thanks you, and leaves a card on the table where you will have to move it.`;
}

function answerDone(sim: Sim, c: ColdCase, x: Incident, choice: string): { text: string; cards?: Card[] } {
  const them = alive(sim, x.offenderIds)[0];
  if (!them) { end(c, 'Too late to ask anybody.'); return { text: `By the time you ring back, there is nobody left to charge.` }; }
  if (choice === 'leave') {
    end(c, 'You let it lie.');
    x.status = 'closed';
    feel(sim, { stress: -4 });
    return { text: 'You thank them, and say no. You sleep that night. You had not been certain that you would.' };
  }
  if (choice === 'tell') {
    end(c, 'Too late for a court. You said who it was.');
    x.status = 'closed';
    bond(sim, them.id, { grudge: 30, liking: -30 });
    remember(sim, them.id, 'You told everybody what they did.', -4, 7);
    feel(sim, { happiness: 4, stress: 3 });
    const text = `You say it out loud, with the name in it, to the people who ought to know. By the end of the week ${them.firstName} has stopped using the front door.`;
    log(sim, { kind: 'milestone', title: `You said it was ${fullName(them)}`, text, significance: 4, eventId: `${ECHO_CARD}told`, threads: threads(c), npcIds: [them.id] });
    return { text };
  }
  if (choice === 'meet') {
    feel(sim, { stress: 6 });
    const sorry = roll(sim, `${c.id}:meet`).chance(0.6);
    bond(sim, them.id, { liking: sorry ? 15 : -10 });
    remember(sim, them.id, 'You sat across a table and asked them why.', sorry ? 2 : -3, 7);
    const text = sorry ? `A room with a box of tissues in it. ${them.firstName} has written something down, and does not read it. ${cap(he(them))} says ${he(them)} was ${ageOf(them, x.day)}, which is not an excuse, and does not offer it as one.` : `A room with a box of tissues in it. ${them.firstName} says ${he(them)} does not remember you. You watch ${him(them)} remember you.`;
    log(sim, { kind: 'milestone', title: `Across a table from ${fullName(them)}`, text, significance: 4, eventId: `${ECHO_CARD}met`, threads: threads(c), npcIds: [them.id] });
    return { text, cards: [systemCard(sim, `${ECHO_CARD}after:${c.id}`, { title: 'And now?', body: 'The detective is waiting in the corridor, looking at a poster about fire doors.', category: 'justice', interrupt: 'people', significance: 4, roles: { accused: them.id }, choices: [c.late ? pick('tell', 'Tell people who it was') : pick('court', 'Go ahead with it'), pick('leave', 'That was enough')] })] };
  }
  x.evidence.push({ id: newId(sim, 'ev'), kind: 'witness', strength: 45, heldBy: 'police', note: 'The person it was done to, who stood up and said so.' });
  if (!x.witnessIds.includes(sim.state.player.id)) x.witnessIds.push(sim.state.player.id);
  if (x.status === 'unreported') x.status = 'reported';
  bond(sim, them.id, { grudge: 20 });
  c.stage = 'court';
  c.due = sim.state.day + 60;
  investigateIncident(sim, x.id);
  return { text: `You say yes before they have finished asking. ${them.firstName} is charged on a Tuesday, in front of people who had thought ${him(them)} a quiet neighbour.` };
}

/** Whether anything from the past is in the middle of happening. */
export const coldLive = (state: GameState): boolean => (state.echoes?.cold ?? []).some((c) => c.stage !== 'over');

/** One question at a time, and an old case is never the next thing after another one. */
export function echoesMonthly(sim: Sim): Card[] {
  const s = sim.state;
  if (s.ended) return [];
  const live = s.echoes?.cold.find((c) => c.stage !== 'over');
  if (live) return follow(sim, live);
  if (somethingElse(s)) return [];
  const e = s.echoes;
  if (playerAge(sim) < 20 || inPrison(sim) || !s.incidents?.length || (e?.returns ?? 0) >= MOST_RETURNS || (e?.last !== undefined && s.day - e.last < YEARS_BETWEEN * 365.25)) return [];
  const rng = roll(sim, 'month');
  if (!rng.chance(0.06 / 12)) return [];
  const found = candidates(sim).map((x) => ({ x, sparks: sparksFor(sim, x.x) })).filter((y) => y.sparks.length > 0);
  if (!found.length) return [];
  const one = rng.weighted(found.map((y) => ({ item: y, weight: gravity(y.x.x) ** 2 * (y.x.who === 'done_to_you' ? 0.5 : 1) * (wasKilling(sim, y.x.x) ? 4 : 1) })));
  // Most burglaries stay what they were.
  if (gravity(one.x.x) < 3 && !rng.chance(one.x.who === 'done_to_you' ? 0.35 : 0.6)) return [];
  const spark = rng.weighted(one.sparks.map((y) => ({ item: y, weight: y.weight })));
  return [reopen(sim, one.x, spark.spark, spark.sourceId)];
}

const somethingElse = (s: GameState): boolean => (s.echoes?.inquiries ?? []).some((q) => q.stage !== 'over') || (s.echoes?.stories ?? []).some((x) => x.stage !== 'over') || (s.echoes?.wrongs ?? []).some((w) => w.who === 'you' && w.stage !== 'over');

function follow(sim: Sim, c: ColdCase): Card[] {
  const x = incidentOf(sim.state, c);
  if (!x) { end(c, 'The file is lost.'); return []; }
  // Another court got there first.
  if (c.who === 'you' && c.stage === 'looking' && x.status === 'tried') { end(c, 'Dealt with in another case.'); return []; }
  if (c.stage === 'court') {
    const court = sim.state.courtCases?.find((k) => k.incidentId === x.id);
    const them = sim.state.npcs[x.offenderIds.find((id) => sim.state.npcs[id]) ?? ''];
    if (court?.verdict) {
      const guilty = court.verdict === 'guilty' || court.verdict === 'plea';
      end(c, guilty ? 'Convicted, in the end.' : 'Acquitted.');
      feel(sim, guilty ? { happiness: 8, stress: -10 } : { happiness: -6, stress: 6 });
      log(sim, { kind: 'milestone', title: guilty ? 'After all this time' : 'Not proved', text: guilty ? `${them ? fullName(them) : 'They'} did it, says a court, ${yearOfDay(sim.state.day) - yearOfDay(x.day)} years late. You had expected to feel more. You feel it on the bus, all at once.` : `${them ? fullName(them) : 'They'} did not do it, as far as the law is concerned. You were there, and it was not.`, significance: 5, eventId: `${ECHO_CARD}settled`, threads: threads(c), npcIds: them ? [them.id] : [] });
    } else if (sim.state.day - c.due > 3 * 365) end(c, 'It never came to court.');
    return [];
  }
  if (c.stage !== 'looking' || sim.state.day < c.due) return [];
  if (c.who === 'you') { const card = inPrison(sim) ? undefined : decide(sim, c, x); return card ? [card] : []; }
  // You said you knew nothing.
  const out = roll(sim, `${c.id}:out`).chance(0.4);
  const who = elderName(sim, c);
  x.status = 'closed';
  end(c, out ? 'It came out anyway.' : 'Nobody asked again.');
  if (!out) return [];
  name(sim, -15, 'family_scandal');
  feel(sim, { stress: 10, happiness: -8 });
  for (const n of alive(sim, x.victimIds)) { bond(sim, n.id, { grudge: 30 }); remember(sim, n.id, 'You knew, and said you did not.', -4, 8); }
  log(sim, { kind: 'milestone', title: 'It came out anyway', text: `They found the rest of it without you. The paper has ${who}, and then it has you, and what you told the detective.`, significance: 5, eventId: `${ECHO_CARD}out`, threads: threads(c), npcIds: alive(sim, x.victimIds).map((n) => n.id) });
  return [];
}

export function resolveEcho(sim: Sim, card: Card, choice: string): { text: string; cards?: Card[] } {
  const [what, id] = card.eventId.slice(ECHO_CARD.length).split(':');
  const c = sim.state.echoes?.cold.find((k) => k.id === id);
  const x = c && incidentOf(sim.state, c);
  if (!c || !x || c.stage === 'over') return { text: '' };
  if (what === 'you') return { text: answerYou(sim, c, x, choice) };
  if (what === 'trial') return { text: answerTrial(sim, c, x, choice) };
  if (what === 'elder') return { text: answerElder(sim, c, x, choice) };
  return answerDone(sim, c, x, choice);
}

/** You walk in and say so, with nobody asking. */
export function ownUp(sim: Sim, x: Incident, note: string): string {
  const c: ColdCase = { id: newId(sim, 'cold'), incidentId: x.id, spark: 'conscience', who: 'you', stage: 'asking', day: sim.state.day, due: sim.state.day, strength: 100 };
  x.evidence.push(newProof(sim, c, roll(sim, `own:${x.id}`)));
  echoesOf(sim).cold.push(c);
  feel(sim, { stress: -20 });
  return convict(sim, c, x, 0.5, note);
}

/** Your own book can do it. Says whether there was anything in it to find. */
export function bookReopens(sim: Sim): Card | undefined {
  const worst = candidates(sim).filter((y) => y.who === 'you').sort((a, b) => b.x.severity - a.x.severity)[0];
  if (!worst || sim.state.echoes?.cold.some((c) => c.stage !== 'over')) return undefined;
  return reopen(sim, worst, 'memoir');
}

/** What passes to a child. The count starts again. */
export function inheritEchoes(state: GameState): EchoesState {
  const old = state.echoes;
  const parent = { id: state.player.id, sex: state.player.sex };
  if (!old) return { cold: [], returns: 0, parent };
  // Anything never settled is left out, so it can come back as a question about a parent.
  // Stories and prison terms were about the one who died. What is in the drawers is still in the drawers.
  const cold = old.cold.filter((c) => { const x = incidentOf(state, c); return c.stage === 'over' && x !== undefined && DONE.includes(x.status); }).map((c) => ({ ...c }));
  return { cold: cold.slice(-20), returns: 0, parent, ...(old.last !== undefined ? { last: old.last } : {}), ...(old.loose ? { loose: old.loose } : {}), ...(old.drawers ? { drawers: old.drawers } : {}) };
}

/** For the page: what is open, in one line each. */
export function coldLines(state: GameState): { id: string; title: string; text: string; open: boolean }[] {
  return (state.echoes?.cold ?? []).flatMap((c) => {
    const x = incidentOf(state, c);
    if (!x) return [];
    const text = c.stage === 'over' ? c.end ?? 'Closed.' : c.stage === 'court' ? 'It is waiting to be heard.' : c.stage === 'trial' ? 'You are on trial.' : c.who === 'elder' ? 'They are still asking other people.' : 'They are deciding whether to charge you.';
    return [{ id: c.id, title: `${yearOfDay(x.day)}: ${deed(x)}`, text, open: c.stage !== 'over' }];
  });
}
