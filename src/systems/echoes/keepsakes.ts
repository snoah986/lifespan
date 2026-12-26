/**
 * Evidence you can hold (docs/CASES_REDESIGN.md, feature 6). A letter, a photograph, a tape or a phone from a real
 * incident, kept with the family's other named things. It can be hidden, shown to the person in it, handed over, sold,
 * sent without a name, burnt or left in a will, and whoever gets it has the same choice to make.
 */
import type { Evidence, Incident } from '../../contracts/incidents';
import { yearOfDay } from '../../engine/calendar';
import { log, systemCard } from '../../engine/events';
import { ageOf, addMoney, clamp, fullName, isAlive, playerAge, newId, type Sim } from '../../engine/sim';
import type { Card, GameState, Heirloom, Npc } from '../../engine/state';
import { zero } from '../../engine/money';
import { inPrison } from '../../paths/paths';
import { remember } from '../../paths/streetCore';
import { bequeathHeirloom, createHeirloom, playerHeirlooms, recordHeirloomEvent } from '../heirlooms';
import { fileIncident, investigateIncident } from '../investigation';
import { bond, cap, feel, he, him, his, living, pick, price, weeks } from '../ordinary/kit';
import { alive, deed, echoesOf, gravity, roll } from './coldCases';
import { tooLate } from './coldLaw';
import { freeWith } from './wrongly';

export const PROOF_CARD = 'proof_';
const YEARS_BETWEEN = 6;

export const proofsOf = (sim: Sim): Heirloom[] => playerHeirlooms(sim).filter((h) => h.proof);
export const proofIncident = (s: GameState, h: Heirloom): Incident | undefined => s.incidents?.find((x) => x.id === h.proof?.incidentId);
/** The living person it points at, other than you. */
export const pointsAt = (sim: Sim, x: Incident): Npc | undefined => alive(sim, x.offenderIds).find((n) => ageOf(n, sim.state.day) >= 18);
const myOwn = (s: GameState, x: Incident): boolean => x.offenderIds.includes(s.player.id);
/** Still in your hands: not sold, sent away or burnt. */
export const gone = (h: Heirloom): boolean => ['sold', 'lost'].includes(h.provenance.at(-1)?.kind ?? '');

/** What sort of thing it would be, in that year and for that kind of matter. */
function thingFor(sim: Sim, x: Incident): { name: string; kind: Heirloom['kind']; note: string } {
  const year = yearOfDay(x.day);
  const rng = roll(sim, `thing:${x.id}`);
  const paper = ['corruption', 'fraud', 'abuse_of_power', 'electoral_fraud', 'business_misconduct', 'negligence'].includes(x.kind);
  const all: { name: string; kind: Heirloom['kind']; note: string; ok: boolean }[] = [
    { name: `A letter from ${year}`, kind: 'other', note: 'It is signed. People signed things then.', ok: paper || year < 1990 },
    { name: `A page from a ledger, ${year}`, kind: 'book', note: 'Two columns that should agree, and an initial beside the place where they stop.', ok: paper && year < 2000 },
    { name: `A photograph from ${year}`, kind: 'other', note: 'Everybody in it is looking at the camera except one.', ok: !paper && year < 2005 },
    { name: `A cassette marked “${year}”`, kind: 'tape', note: 'Eleven minutes. The voices are quite clear after the second one.', ok: year >= 1970 && year < 2003 },
    { name: `An old phone from ${year}`, kind: 'other', note: 'It still charges. The messages are still in it.', ok: year >= 2001 },
    { name: `A memory stick from ${year}`, kind: 'other', note: 'One folder, with a name nobody would open.', ok: paper && year >= 2003 },
  ];
  return rng.pick(all.filter((t) => t.ok));
}

/** Something real that could leave a trace in a drawer: recent, serious, and you were there. */
export function sources(sim: Sim): Incident[] {
  const s = sim.state;
  const me = s.player.id;
  const had = new Set([...(s.echoes?.drawers ?? []), ...(s.heirlooms ?? []).flatMap((h) => (h.proof ? [h.proof.incidentId] : []))]);
  return (s.incidents ?? []).filter((x) => !had.has(x.id) && s.day - x.day > 30 && s.day - x.day < 900 && gravity(x) >= 3 && x.kind !== 'drugs' && !['tried', 'closed'].includes(x.status)
    && (x.offenderIds.includes(me) || x.witnessIds.includes(me) || x.victimIds.includes(me)) && x.offenderIds.some((id) => id !== me && s.npcs[id] && isAlive(s.npcs[id]!)));
}

export function leaveSomething(sim: Sim, x: Incident): Card {
  const s = sim.state;
  (echoesOf(sim).drawers ??= []).push(x.id);
  const thing = thingFor(sim, x);
  const them = pointsAt(sim, x) ?? alive(sim, x.offenderIds)[0]!;
  const item = createHeirloom(sim, { name: thing.name, kind: thing.kind, value: zero(s.player.money.currency), how: 'made', note: 'proof' });
  item.proof = { incidentId: x.id, note: thing.note, seen: s.player.id };
  const mine = myOwn(s, x);
  const card = systemCard(sim, `${PROOF_CARD}kept:${item.id}`, {
    title: thing.name, category: 'people', interrupt: 'people', significance: 4, roles: { shown: them.id },
    body: `You find it going through a coat for the cleaner’s. ${thing.note} It is about ${yearOfDay(x.day)}: “${deed(x)}.” ${fullName(them)} is in it, plain as day.${mine ? ' So are you, if anybody looks for long enough.' : ' Nobody else knows you have it.'}`,
    choices: [
      pick('hide', 'Put it where nobody will look', 'It may be worth having one day. It is safe from a search.'),
      pick('keep', 'Put it in the drawer', 'With the other things you do not throw away.'),
      pick('burn', 'Burn it', mine ? 'Then there is only what people remember.' : `Then ${them.firstName} has nothing to fear from you, and you have nothing on ${them.firstName}.`),
    ],
  });
  log(sim, { kind: 'milestone', title: thing.name, text: card.body, significance: 3, eventId: `${PROOF_CARD}kept`, threads: [x.id], npcIds: [them.id] });
  return card;
}

/** Something a parent kept, looked at properly for the first time. */
function found(sim: Sim, item: Heirloom, x: Incident): Card {
  const s = sim.state;
  item.proof!.seen = s.player.id;
  const from = item.provenance.at(-1)?.fromName ?? 'somebody in the family';
  const elder = (s.ancestors ?? []).find((a) => x.offenderIds.includes(a.id));
  const them = pointsAt(sim, x);
  const card = systemCard(sim, `${PROOF_CARD}found:${item.id}`, {
    title: 'At the back of the drawer', category: 'people', interrupt: 'people', significance: 4, roles: them ? { shown: them.id } : {},
    body: `It came to you with the rest of ${from}’s things, and you had not looked at it properly. ${item.name}. ${item.proof!.note} It is about ${yearOfDay(x.day)}: “${deed(x)}.” ${elder ? `${elder.name} did it, or helped to.` : `${from} knew, and never said.`}${them ? ` ${fullName(them)} was in it, and is still alive.` : ''}`,
    choices: [pick('hide', 'Put it somewhere better'), pick('keep', 'Put it back', 'You can decide another day.'), pick('burn', 'Burn it', `Whatever ${from} was keeping it for, that was then.`)],
  });
  log(sim, { kind: 'milestone', title: card.title, text: card.body, significance: 4, eventId: `${PROOF_CARD}found`, threads: [x.id], npcIds: them ? [them.id] : [] });
  return card;
}

export type ProofDeed = 'hide' | 'show' | 'police' | 'paper' | 'post' | 'burn';
export interface ProofChoice { id: ProofDeed; label: string; hint: string; why?: string }

/** What can be done with it today, and why not when it cannot. */
export function proofChoices(sim: Sim, h: Heirloom): ProofChoice[] {
  const s = sim.state;
  const x = proofIncident(s, h);
  if (!x || gone(h)) return [];
  const them = pointsAt(sim, x);
  const dead = them ? undefined : 'Nobody in it is alive.';
  const young = playerAge(sim) < 18 ? 'Not until you are eighteen.' : undefined;
  const inside = inPrison(sim) ? 'You cannot get at it from here.' : undefined;
  const heard = ['charged', 'tried', 'closed'].includes(x.status) ? 'That matter has been dealt with.' : undefined;
  const held = (s.echoes?.wrongs ?? []).find((w) => w.incidentId === x.id && w.who === 'them' && w.stage === 'inside');
  const shut = (...r: (string | undefined)[]) => { const why = inside ?? young ?? r.find(Boolean); return why ? { why } : {}; };
  return [
    { id: 'hide', label: h.proof!.hidden ? 'Put it back in the drawer' : 'Hide it', hint: h.proof!.hidden ? 'Nobody searching the house would find it now.' : 'A search would find it where it is.', ...(inside ? { why: inside } : {}) },
    { id: 'show', label: them ? `Show it to ${them.firstName}` : 'Show it to them', hint: `${them ? cap(he(them)) : 'They'} would pay about ${price(sim, 10)} for it to stay in the drawer. That is a crime, and ${them ? he(them) : 'they'} would remember it.`, ...shut(dead) },
    { id: 'police', label: 'Give it to the police', hint: 'It could put them in court.', ...shut(dead, heard, myOwn(s, x) ? 'You are in it too.' : undefined, tooLate(sim, x) ? 'It is too late for any court.' : undefined) },
    { id: 'paper', label: 'Sell it to a newspaper', hint: `About ${price(sim, 8)}. They will print it.`, ...shut(dead, myOwn(s, x) ? 'You are in it too.' : undefined) },
    ...(held ? [{ id: 'post' as const, label: 'Send it in without a name', hint: `It would get ${s.npcs[held.npcId]?.firstName ?? 'them'} out. It might also lead back to you.`, ...shut() }] : []),
    { id: 'burn', label: 'Burn it', hint: 'There is no getting it back. Somebody may see the smoke.', ...(inside ? { why: inside } : {}) },
  ];
}

const proofFrom = (sim: Sim, h: Heirloom, x: Incident, strength: number): Evidence => ({ id: newId(sim, 'ev'), kind: h.kind === 'tape' ? 'recording' : 'document', strength, heldBy: 'police', note: `${h.name}, kept since ${yearOfDay(x.day)}.` });

function burn(sim: Sim, h: Heirloom, x: Incident): string {
  const s = sim.state;
  recordHeirloomEvent(sim, h.id, 'lost', 'burnt');
  // Burning it is only a crime while somebody is looking for it, and only matters if somebody saw.
  const wanted = ['reported', 'investigating', 'charged'].includes(x.status);
  const near = living(sim).filter((n) => (n.bond === 'spouse' || n.bond === 'partner' || n.relation === 'child' || n.relation === 'sibling') && ageOf(n, s.day) >= 14);
  const rng = roll(sim, `burn:${h.id}`);
  const saw = near.length && rng.chance(0.22) ? rng.pick(near) : undefined;
  feel(sim, { stress: -6 });
  if (saw && wanted) {
    const done = fileIncident(sim, { kind: 'other', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], witnessIds: [saw.id], severity: 2, summary: `Something the police would have wanted to see, about ${yearOfDay(x.day)}, was burnt.`, evidence: [{ kind: 'witness', strength: 15, heldBy: saw.id, note: `${fullName(saw)} saw it go into the fire.` }] });
    done.status = 'unreported';
  }
  const text = `${rng.pick(['It curls, and goes brown, and is gone a good deal faster than it took to happen.', 'You do it in the sink, with the window open, and run the tap for longer than you need to.'])}${saw ? ` When you turn round, ${saw.firstName} is in the doorway, and has been for some time.` : ''}`;
  if (saw) remember(sim, saw.id, 'They saw you burn something, and you did not say what.', -2, 6);
  log(sim, { kind: 'event', title: `You burnt it`, text, significance: 3, eventId: `${PROOF_CARD}burnt`, threads: [x.id], ...(saw ? { npcIds: [saw.id] } : {}) });
  return text;
}

export function useProof(sim: Sim, itemId: string, what: ProofDeed): string {
  const s = sim.state;
  const h = proofsOf(sim).find((i) => i.id === itemId);
  const x = h && proofIncident(s, h);
  const open = h && proofChoices(sim, h).find((c) => c.id === what);
  if (!h || !x || !open) return 'You no longer have it.';
  if (open.why) return open.why;
  const them = pointsAt(sim, x);
  const rng = roll(sim, `${h.id}:${what}`);
  const write = (title: string, text: string, npcIds: string[] = them ? [them.id] : []): string => { log(sim, { kind: 'milestone', title, text, significance: 4, eventId: `${PROOF_CARD}${what}`, threads: [x.id], npcIds }); return text; };
  if (what === 'hide') { h.proof!.hidden = !h.proof!.hidden; return h.proof!.hidden ? 'You put it where you would never think of looking, and write down where, and then burn the note.' : 'You put it back in the drawer with the takeaway menus.'; }
  if (what === 'burn') return burn(sim, h, x);
  if (what === 'post') {
    recordHeirloomEvent(sim, h.id, 'lost', 'sent to the police');
    return freeWith(sim, x);
  }
  if (!them) return 'There is nobody left to show it to.';
  if (what === 'police') {
    recordHeirloomEvent(sim, h.id, 'lost', 'given to the police');
    x.evidence.push(proofFrom(sim, h, x, 60));
    x.status = 'reported';
    bond(sim, them.id, { grudge: 45, liking: -50 });
    remember(sim, them.id, 'You kept it all that time, and then you gave it to the police.', -5, 9);
    investigateIncident(sim, x.id);
    for (const n of alive(sim, x.victimIds)) bond(sim, n.id, { favour: 25, liking: 15 });
    return write(`You handed over ${h.name.charAt(0).toLowerCase()}${h.name.slice(1)}`, `The officer puts it in a clear bag, and writes the time on it, and asks why now. ${them.firstName} is charged within the week.`);
  }
  if (what === 'paper') {
    const sum = weeks(sim, 8);
    addMoney(sim, sum);
    recordHeirloomEvent(sim, h.id, 'sold', 'to a newspaper');
    x.evidence.push(proofFrom(sim, h, x, 35));
    if (x.status === 'unreported' && !tooLate(sim, x)) x.status = 'reported';
    bond(sim, them.id, { grudge: 50, liking: -60 });
    remember(sim, them.id, 'You sold them to a newspaper.', -5, 10);
    return write(`You sold ${fullName(them)} to a newspaper`, `They pay you ${price(sim, 8)} and send a motorcycle for it. On Sunday ${them.firstName} is on page five, looking the other way.`);
  }
  // Showing it to them.
  const pays = rng.chance(clamp(0.72 - them.grudge / 200, 0.3, 0.8));
  const told = !pays && rng.chance(0.55);
  fileIncident(sim, { kind: 'other', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], victimIds: [them.id], severity: 3, summary: `${fullName(them)} was asked for money to keep something quiet.`, evidence: [{ kind: 'witness', strength: told ? 40 : 10, heldBy: told ? 'police' : them.id, note: `${fullName(them)}, who was asked.` }] }).status = told ? 'reported' : 'unreported';
  bond(sim, them.id, { grudge: 40, liking: -45 });
  remember(sim, them.id, 'You put it on the table between you, and named a price.', -5, 10);
  if (pays) {
    addMoney(sim, weeks(sim, 10));
    recordHeirloomEvent(sim, h.id, 'event', `shown to ${fullName(them)}`);
    return write(`What ${them.firstName} paid`, `${them.firstName} looks at it for as long as it takes to understand it, and asks how much. You had thought you would enjoy the next part. ${cap(he(them))} counts it out twice, and asks if that is the only one.`);
  }
  return write(`${them.firstName} would not pay`, told ? `${them.firstName} reads it, and puts it down, and picks up the telephone in front of you. ${cap(he(them))} does not even turn ${his(them)} back.` : `${them.firstName} reads it, and hands it back. “Do what you like with it,” ${he(them)} says. “I have been waiting for somebody to.” It is the first time you have felt sorry for ${him(them)}.`);
}

export function resolveProof(sim: Sim, card: Card, choice: string): string {
  const h = proofsOf(sim).find((i) => i.id === card.eventId.split(':')[1]);
  const x = h && proofIncident(sim.state, h);
  if (!h || !x) return '';
  if (choice === 'burn') return burn(sim, h, x);
  if (choice === 'hide') { h.proof!.hidden = true; return 'You put it where nobody will look. For a week you cannot walk past the place without looking at it.'; }
  return 'You put it in the drawer, under the instructions for something you no longer own. It is on the Home page, under Life at home, if you want it.';
}

/** Who a named thing could be left to: the people closest to you. */
export const couldLeaveTo = (sim: Sim): Npc[] => living(sim).filter((n) => n.relation === 'child' || n.relation === 'sibling' || n.bond === 'spouse' || n.bond === 'partner' || (n.bond === 'friend' && n.relationship >= 40)).sort((a, b) => b.relationship - a.relationship).slice(0, 8);
export const leaveTo = (sim: Sim, itemId: string, npcId?: string): string => bequeathHeirloom(sim, itemId, npcId);

export function keepsakeMonthly(sim: Sim, busy: boolean): Card[] {
  const s = sim.state;
  if (busy || playerAge(sim) < 16 || inPrison(sim)) return [];
  const unseen = proofsOf(sim).find((h) => !gone(h) && h.proof!.seen !== s.player.id);
  const about = unseen && proofIncident(s, unseen);
  const rng = roll(sim, 'drawer');
  if (unseen && about && playerAge(sim) >= 18) return rng.chance(0.08) ? [found(sim, unseen, about)] : [];
  const last = proofsOf(sim).at(-1);
  if (last && s.day - last.since < YEARS_BETWEEN * 365.25) return [];
  if (!rng.chance(0.03)) return [];
  const list = sources(sim);
  return list.length ? [leaveSomething(sim, rng.pick(list))] : [];
}
