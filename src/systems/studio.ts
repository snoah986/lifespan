/**
 * A record label or a small film company: people you sign, things you put out, and what they earn.
 *
 * Artists are real people in the life. You hear a few each season, sign one, and pay for something with their name on
 * it. It comes out months later, is reviewed, and may lose money. What sold keeps paying a little every month without
 * being asked for. Artists who are ignored or badly served leave. Rolls use the isolated `showbiz` stream; the people
 * on offer use a side roll so looking at the page changes nothing.
 */
import { givenName, surname } from '../data/names';
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { multiply, neg, type Money } from '../engine/money';
import { createRng } from '../engine/rng';
import { addMoney, clamp, createNpc, playerAge, newId, type Sim } from '../engine/sim';
import type { GameState, StudioProject, StudioState, StudioTalent } from '../engine/state';
import { roomFor } from './week';

export type StudioKind = 'label' | 'studio';
export type ReleaseKind = 'album' | 'film' | 'tour';
export type ReleaseSize = 'small' | 'proper' | 'everything';

type Result = { ok: boolean; text: string };
const no = (text: string): Result => ({ ok: false, text });

/** What starting costs, in weeks of average pay. */
const START_WEEKS = 8;
const ADVANCE_WEEKS = 2;
const SIZE: Record<ReleaseSize, { weeks: number; push: number; months: number }> = {
  small: { weeks: 3, push: 0, months: 2 },
  proper: { weeks: 12, push: 0.06, months: 4 },
  everything: { weeks: 40, push: 0.12, months: 7 },
};
/** Films and tours cost more to make than a record. */
const COST: Record<ReleaseKind, number> = { album: 1, tour: 1.5, film: 2.5 };

const FIRST = ['Paper', 'Second', 'Long', 'Cold', 'Borrowed', 'Quiet', 'Late', 'Broken', 'Ordinary', 'Northern', 'Empty', 'Small', 'Last', 'Honest', 'Wet', 'Electric', 'Forgotten', 'Sunday', 'Plain', 'Hollow'];
const SECOND = ['Rooms', 'Season', 'Harbour', 'Letters', 'Weather', 'Mornings', 'Ledger', 'Kitchens', 'Stations', 'Money', 'Gardens', 'Neighbours', 'Manners', 'Lights', 'Bridges', 'Saints', 'Hours', 'Engines', 'Windows', 'Promises'];

const LABEL_SOUNDS: readonly { from: number; to: number; sound: string }[] = [
  { from: 1900, to: 1969, sound: 'a dance-band singer' }, { from: 1900, to: 1985, sound: 'a folk singer with a guitar' }, { from: 1955, to: 1975, sound: 'a rock and roll singer' },
  { from: 1960, to: 2100, sound: 'a soul singer' }, { from: 1965, to: 2100, sound: 'the front of a loud band' }, { from: 1976, to: 1995, sound: 'a singer who mostly shouts' },
  { from: 1980, to: 2100, sound: 'a singer with a keyboard' }, { from: 1984, to: 2100, sound: 'a rapper' }, { from: 1990, to: 2100, sound: 'a producer who does not sing' }, { from: 1900, to: 2100, sound: 'a pop singer' },
];
const SCREEN = ['an actor from the theatre', 'a comic who wants to be taken seriously', 'an actor nobody has filmed yet', 'an actor from television', 'a stunt rider who can say lines'];

const awe = (sim: Sim): Money => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);
export const weeksOf = (sim: Sim, weeks: number): Money => multiply(awe(sim), weeks);

function spend(sim: Sim, weeks: number): boolean {
  const cost = weeksOf(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, neg(cost));
  return true;
}

export function studioOf(sim: Sim): StudioState | undefined {
  return sim.state.studio;
}

export function studioView(s: GameState): StudioState | undefined {
  return s.studio?.active ? s.studio : undefined;
}

export const startCost = (sim: Sim): Money => weeksOf(sim, START_WEEKS);
export const advanceCost = (sim: Sim): Money => weeksOf(sim, ADVANCE_WEEKS);
export const releaseCost = (sim: Sim, kind: ReleaseKind, size: ReleaseSize): Money => weeksOf(sim, SIZE[size].weeks * COST[kind]);
export const releaseMonths = (size: ReleaseSize): number => SIZE[size].months;

export function startStudio(sim: Sim, kind: StudioKind, name: string): Result {
  const s = sim.state;
  if (s.studio?.active) return no(`You already run ${s.studio.name}.`);
  if (playerAge(sim) < 18) return no('You have to be 18 to sign the lease.');
  const full = roomFor(sim, 'studio');
  if (full) return no(full);
  if (!spend(sim, START_WEEKS)) return no('The lease and the lawyer cost more than you have.');
  s.studio = { active: true, kind, name: name.trim() || (kind === 'label' ? 'Second Take Records' : 'Lantern Pictures'), roster: [], projects: [], reputation: 42, scandal: 0, royaltiesWeeks: 0 };
  log(sim, { kind: 'milestone', title: kind === 'label' ? 'A record label' : 'A film company', text: `${s.studio.name} opens, in two rooms up a flight of stairs.`, significance: 4, eventId: 'studio_start' });
  return { ok: true, text: `${s.studio.name} is open. Now you need somebody to put on the door.` };
}

export interface Hopeful {
  id: string;
  name: string;
  first: string;
  last: string;
  sex: 'female' | 'male';
  age: number;
  what: string;
  /** How known they already are, 0–100; shown only in words. */
  fame: number;
}

const season = (sim: Sim) => Math.floor(sim.state.day / 91);

/** The three people worth hearing this season; the same three however often you look. */
export function hopefuls(sim: Sim): Hopeful[] {
  const s = sim.state;
  const studio = studioOf(sim);
  if (!studio?.active) return [];
  const year = yearOfDay(s.day);
  const sounds = LABEL_SOUNDS.filter((x) => year >= x.from && year <= x.to).map((x) => x.sound);
  return [0, 1, 2].flatMap((i) => {
    const rng = createRng(`${s.seed}:hopeful:${season(sim)}:${i}`, 'showbiz');
    const sex = rng.chance(0.5) ? 'female' : 'male';
    const age = rng.int(18, 34);
    const first = givenName(s.region, sex, year - age, rng);
    const last = surname(s.region, rng);
    const id = `hopeful-${season(sim)}-${i}`;
    if (studio.roster.some((t) => t.id === id)) return [];
    // A better name on the door brings better people up the stairs.
    return [{ id, first, last, name: `${first} ${last}`, sex, age, what: rng.pick(studio.kind === 'label' ? sounds : SCREEN), fame: clamp(rng.int(12, 55) + Math.round(studio.reputation / 5), 0, 90) }];
  });
}

export function signBlocker(sim: Sim): string | undefined {
  const studio = studioOf(sim);
  if (!studio?.active) return 'You have no company to sign them to.';
  if (studio.roster.length >= 8) return 'Eight people is all two rooms can look after.';
  return sim.state.player.money.units < advanceCost(sim).units ? 'You cannot cover the advance.' : undefined;
}

export function signTalent(sim: Sim, hopefulId?: string): Result & { talent?: StudioTalent } {
  const why = signBlocker(sim);
  if (why) return no(why);
  const studio = studioOf(sim)!;
  const list = hopefuls(sim);
  const who = list.find((h) => h.id === hopefulId) ?? (hopefulId ? undefined : list[0]);
  if (!who) return no('They have signed with somebody else.');
  spend(sim, ADVANCE_WEEKS);
  const npc = createNpc(sim, sim.rng.showbiz, { sex: who.sex, birthDay: sim.state.day - Math.round((who.age + 0.4) * 365.25), surname: who.last, context: 'work', occupation: who.what.replace(/^(an?|the) /, ''), relationship: 25 });
  npc.firstName = who.first;
  const talent: StudioTalent = { id: who.id, npcId: npc.id, name: who.name, genre: who.what, fame: who.fame, costWeeks: ADVANCE_WEEKS, signedDay: sim.state.day };
  studio.roster.push(talent);
  log(sim, { kind: 'event', title: `Signed ${who.name}`, text: `${who.name}, ${who.what}, signs with ${studio.name} on your kitchen table.`, significance: 2, eventId: 'studio_sign', npcIds: [npc.id] });
  return { ok: true, text: `${who.first} signs, reads it afterwards, and spends the advance by Friday.`, talent };
}

export function dropTalent(sim: Sim, id: string): Result {
  const studio = studioOf(sim);
  const t = studio?.roster.find((x) => x.id === id);
  if (!studio || !t) return no('They are not signed to you.');
  if (studio.projects.some((p) => p.status === 'greenlit' && p.lead === t.name)) return no('Not with something of theirs about to come out.');
  leave(sim, studio, t, 30);
  return { ok: true, text: `You let ${t.name} go. It is a short phone call.` };
}

function leave(sim: Sim, studio: StudioState, t: StudioTalent, grudge: number): void {
  studio.roster = studio.roster.filter((x) => x.id !== t.id);
  if (studio.trouble?.talentId === t.id) studio.trouble = undefined;
  const npc = t.npcId ? sim.state.npcs[t.npcId] : undefined;
  if (npc) {
    npc.relationship = clamp(npc.relationship - 35, -100, 100);
    npc.grudge = clamp(npc.grudge + grudge, 0, 100);
  }
}

function newTitle(sim: Sim, studio: StudioState, kind: ReleaseKind, lead: StudioTalent): string {
  if (kind === 'tour') return `${lead.name}, ${yearOfDay(sim.state.day)} tour`;
  const used = new Set(studio.projects.map((p) => p.title));
  for (let i = 0; i < 60; i++) {
    const title = `${sim.rng.showbiz.pick(FIRST)} ${sim.rng.showbiz.pick(SECOND)}`;
    if (!used.has(title)) return title;
  }
  return `${lead.name}, volume ${studio.projects.length + 1}`;
}

export function releaseBlocker(sim: Sim, leadId: string, kind: ReleaseKind, size: ReleaseSize): string | undefined {
  const studio = studioOf(sim);
  const lead = studio?.roster.find((t) => t.id === leadId);
  if (!studio?.active || !lead) return 'Sign somebody first.';
  if (studio.projects.some((p) => p.status === 'greenlit' && p.lead === lead.name)) return `${lead.name} is still finishing the last one.`;
  return sim.state.player.money.units < releaseCost(sim, kind, size).units ? 'That is more than you have.' : undefined;
}

export function greenlight(sim: Sim, kind: ReleaseKind, leadId: string, size: ReleaseSize = 'small'): Result {
  const why = releaseBlocker(sim, leadId, kind, size);
  if (why) return no(why);
  const studio = studioOf(sim)!;
  const lead = studio.roster.find((t) => t.id === leadId)!;
  const weeks = SIZE[size].weeks * COST[kind];
  spend(sim, weeks);
  const title = newTitle(sim, studio, kind, lead);
  studio.projects.push({ id: newId(sim, 'release'), title, kind, lead: lead.name, budgetWeeks: weeks, marketing: SIZE[size].push, status: 'greenlit', readyDay: sim.state.day + SIZE[size].months * 30 });
  return { ok: true, text: `${title}. It should be ready in ${SIZE[size].months} months, and the money has already gone.` };
}

const REVIEW = {
  hit: ['The papers fight over who said so first.', 'Four stars, and a queue outside.', 'Strangers hum it, or quote it, at bus stops.'],
  fair: ['Three stars, and one of them for trying.', 'Politely received, which is not the same as loved.', 'It finds its people. There are not many of them.'],
  flop: ['One review calls it "available".', 'It is in the bargain bin before the posters are down.', 'Even the good notice spelled the name wrong.'],
} as const;

function land(sim: Sim, studio: StudioState, p: StudioProject): string {
  const lead = studio.roster.find((t) => t.name === p.lead);
  const fame = lead?.fame ?? 30;
  const roll = sim.rng.showbiz.next();
  // Older saves kept marketing in weeks of pay.
  const push = p.marketing > 1 ? Math.min(0.12, p.marketing / 90) : p.marketing;
  const score = clamp(0.08 + fame / 350 + push + studio.reputation / 1000 + roll * 0.6, 0.02, 0.98);
  // Most things lose money; a few pay for the rest.
  const back = score > 0.75 ? 1.3 + (score - 0.75) * 5 : score > 0.5 ? 0.6 + (score - 0.5) * 2.2 : score;
  const revenue = Math.round(p.budgetWeeks * back * 10) / 10;
  const word = score > 0.75 ? 'hit' : score > 0.5 ? 'fair' : 'flop';
  const chart = p.kind !== 'tour' && score > 0.5 ? Math.max(1, Math.round((0.98 - score) * 80)) : undefined;
  p.status = 'released';
  p.result = { score, revenueWeeks: revenue, note: sim.rng.showbiz.pick(REVIEW[word]), ...(chart ? { chart } : {}) };
  if (p.kind !== 'tour') p.tail = revenue * 0.006;
  addMoney(sim, weeksOf(sim, revenue));
  studio.reputation = clamp(studio.reputation + (word === 'hit' ? 6 : word === 'flop' ? -4 : 1), 0, 100);
  if (lead) {
    lead.fame = clamp(lead.fame + (word === 'hit' ? 14 : word === 'flop' ? -8 : 3), 0, 100);
    const npc = lead.npcId ? sim.state.npcs[lead.npcId] : undefined;
    if (npc) npc.relationship = clamp(npc.relationship + (word === 'hit' ? 14 : word === 'flop' ? -12 : 4), -100, 100);
  }
  const text = `${p.result.note} ${chart === 1 ? 'It goes to number one.' : chart ? `It gets to number ${chart}.` : ''}`.trim();
  log(sim, { kind: 'milestone', title: `${p.title} releases`, text: `${p.lead}. ${text}`, significance: word === 'hit' ? 5 : 3, eventId: 'studio_release', ...(lead?.npcId ? { npcIds: [lead.npcId] } : {}) });
  return `${p.title}: ${text}`;
}

const TROUBLES = ['was photographed asleep in a flower bed', 'said something about the fans that the fans have now read', 'did not turn up, and did not ring', 'has been singing other people’s songs and calling them new', 'threw a chair, and then the interviewer’s chair'];

/** What the back catalogue brings in each month. */
export function royaltiesMonthly(sim: Sim): Money {
  return weeksOf(sim, (studioOf(sim)?.projects ?? []).reduce((t, p) => t + (p.tail ?? 0), 0));
}

/** Each month: finished work comes out, what sold keeps paying, and people lose patience or make the papers. */
export function studioMonthly(sim: Sim): string[] {
  const s = sim.state;
  const studio = studioOf(sim);
  if (!studio) return [];
  const notes: string[] = [];
  // Money from what already sold keeps coming even after the doors close.
  if (studio.royaltiesWeeks > 0) {
    addMoney(sim, weeksOf(sim, studio.royaltiesWeeks));
    studio.royaltiesWeeks = 0;
  }
  const coming = royaltiesMonthly(sim);
  if (coming.units > 0n) addMoney(sim, coming);
  for (const p of studio.projects) if (p.tail) p.tail = p.tail < 0.001 ? undefined : p.tail * 0.985;
  if (!studio.active) return notes;
  for (const p of studio.projects.filter((x) => x.status === 'greenlit' && x.readyDay <= s.day)) notes.push(land(sim, studio, p));
  if (studio.trouble && s.day - studio.trouble.day > 60) {
    // Said nothing: it blew over, and cost something.
    studio.reputation = clamp(studio.reputation - 4, 0, 100);
    studio.trouble = undefined;
  }
  for (const t of [...studio.roster]) {
    const last = Math.max(t.signedDay, ...studio.projects.filter((p) => p.lead === t.name).map((p) => p.readyDay));
    const npc = t.npcId ? s.npcs[t.npcId] : undefined;
    const fedUp = s.day - last > 2 * 365 || (npc !== undefined && npc.relationship < 0);
    if (npc?.deathDay !== undefined) { studio.roster = studio.roster.filter((x) => x.id !== t.id); continue; }
    if (fedUp && sim.rng.showbiz.chance(0.12)) {
      leave(sim, studio, t, 15);
      log(sim, { kind: 'event', title: `${t.name} leaves ${studio.name}`, text: `${t.name} says it in the paper before saying it to you. ${s.day - last > 730 ? 'Two years, and nothing out.' : 'After the last one, nobody is surprised.'}`, significance: 3, eventId: 'studio_leave', ...(t.npcId ? { npcIds: [t.npcId] } : {}) });
      notes.push(`${t.name} has left.`);
    }
  }
  if (!studio.trouble && studio.roster.length > 0 && sim.rng.showbiz.chance(0.012 * studio.roster.length)) {
    const t = sim.rng.showbiz.pick(studio.roster);
    studio.trouble = { talentId: t.id, day: s.day, text: `${t.name} ${sim.rng.showbiz.pick(TROUBLES)}.` };
    notes.push(studio.trouble.text);
  }
  return notes;
}

/** Your artist is in the papers: stand by them, make them say sorry, or let them go. */
export function answerTrouble(sim: Sim, how: 'stand_by' | 'apologise' | 'drop'): Result {
  const studio = studioOf(sim);
  const t = studio?.roster.find((x) => x.id === studio.trouble?.talentId);
  if (!studio || !studio.trouble || !t) return no('Nobody is asking any more.');
  const npc = t.npcId ? sim.state.npcs[t.npcId] : undefined;
  studio.trouble = undefined;
  if (how === 'drop') {
    leave(sim, studio, t, 45);
    studio.reputation = clamp(studio.reputation + 2, 0, 100);
    return { ok: true, text: `${t.name} is gone by lunchtime. The other artists notice how quickly.` };
  }
  if (how === 'apologise') {
    if (npc) npc.relationship = clamp(npc.relationship - 10, -100, 100);
    return { ok: true, text: `${t.name} reads out a statement you wrote. It ends there.` };
  }
  studio.reputation = clamp(studio.reputation - 5, 0, 100);
  if (npc) npc.relationship = clamp(npc.relationship + 15, -100, 100);
  return { ok: true, text: `You say they were tired. Nobody believes it, and ${t.name} will not forget that you said it.` };
}

export function closeStudio(sim: Sim): Result {
  const studio = studioOf(sim);
  if (!studio?.active) return no('It is already closed.');
  if (studio.projects.some((p) => p.status === 'greenlit')) return no('Not with something about to come out.');
  for (const t of [...studio.roster]) leave(sim, studio, t, 10);
  studio.active = false;
  log(sim, { kind: 'milestone', title: `${studio.name} closes`, text: 'The keys go back. What sold keeps paying a little.', significance: 3, eventId: 'studio_close' });
  return { ok: true, text: `${studio.name} is closed. Old royalties will still arrive.` };
}
