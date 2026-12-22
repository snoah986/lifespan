/**
 * Doors other people open (docs/LIFE_PAGES_REDESIGN.md, A-LP-01). Now and then somebody who thinks well of the player
 * hears of a job and passes the name on. A door has a person behind it, closes after about three months, and is a job
 * without the interview. Turning one down is allowed; it may come round again years later.
 *
 * Offers draw on a private stream, so they never move another roll. Fit is hidden and never shown. Pure.
 */
import type { DoorRecord } from '../contracts/lifePages';
import { careerById, type CareerDef } from '../data/careers';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { log } from '../engine/events';
import { careerDoor } from '../engine/pipelines';
import { createRngSet } from '../engine/rng';
import { ageOf, clamp, fullName, isAlive, playerAge, withArticle, write, type Sim } from '../engine/sim';
import type { Npc } from '../engine/state';
import { eligibleCareers, retirementAge, startJob } from './career';
import { roomFor } from './week';

const MONTHLY_CHANCE = 0.05;
const OPEN_DAYS = 90;
const RETURN_DAYS = 3 * 365;
/** One you let slip comes round a little sooner. */
const MISSED_DAYS = 2 * 365;
/** Sport has its own way in. */
const NOT_BY_WORD_OF_MOUTH = ['athlete'];

const fit = (sim: Sim, c: CareerDef): number => {
  const a = sim.state.player.attributes;
  const mean = c.attributes.reduce((sum, id) => sum + (a[id] ?? 10), 0) / Math.max(1, c.attributes.length);
  return clamp(Math.round(mean * 5), 0, 100);
};

function openers(sim: Sim): Npc[] {
  return Object.values(sim.state.npcs)
    .filter((n) => isAlive(n) && n.relationship >= 30 && ageOf(n, sim.state.day) >= 20 && n.relation !== 'child')
    .sort((a, b) => a.id.localeCompare(b.id));
}

const looking = (sim: Sim): boolean => {
  const p = sim.state.player;
  const age = playerAge(sim);
  return !sim.state.ended && !p.retired && p.education.stage === 'finished' && age >= 16 && age < retirementAge(sim)
    && p.paths.crime.busy !== 'prison' && !sim.state.service?.active;
};

/** Once a month: close what has run out, and perhaps hear of something new. */
export function careerDoorsMonthly(sim: Sim, month: number): void {
  const s = sim.state;
  for (const d of s.doors ?? []) if (d.status === 'open' && (d.expiresDay <= s.day || !careerById(d.careerId))) {
    d.status = 'expired';
    d.returnsAfterDay = s.day + MISSED_DAYS;
  }
  if (!looking(sim) || (s.doors ?? []).some((d) => d.status === 'open')) return;
  const own: Sim = { ...sim, rng: createRngSet(`${s.seed}:doors:${month}`) };
  const rng = own.rng.npc;
  if (!rng.chance(s.player.job ? MONTHLY_CHANCE / 2 : MONTHLY_CHANCE)) return;
  const people = openers(sim);
  const past = s.doors ?? [];
  const jobs = eligibleCareers(sim).filter((c) =>
    c.id !== s.player.job?.careerId && !NOT_BY_WORD_OF_MOUTH.includes(c.id)
    && !past.some((d) => d.careerId === c.id && s.day < (d.returnsAfterDay ?? d.expiresDay)));
  if (!people.length || !jobs.length) return;
  // People recommend you for what you would be good at.
  const best = jobs.sort((a, b) => fit(sim, b) - fit(sim, a) || a.id.localeCompare(b.id)).slice(0, 4);
  const career = best[rng.int(0, best.length - 1)]!;
  const trade = people.filter((n) => n.occupation && career.titles.some((t) => t.toLowerCase() === n.occupation!.toLowerCase()));
  const from = trade.length ? trade : people;
  const opener = from[rng.int(0, from.length - 1)]!;
  const text = write(own, `{{@door_offer_${career.id}}}`);
  if (!text.trim()) return;
  const door: DoorRecord = {
    id: `door_${s.nextId++}`, careerId: career.id, openerNpcId: opener.id, reasonId: text, reasonRule: `door_offer_${career.id}`,
    openedDay: s.day, expiresDay: s.day + OPEN_DAYS, status: 'open', fitHidden: fit(sim, career),
  };
  s.doors = [...past, door];
  addCorrespondence(sim, { kind: correspondenceKind(sim), sender: fullName(opener), subject: 'I put your name forward', body: `${text} I said you would be good at it. They will hold it for a few weeks. It is on your Doors page.` });
}

export interface OfferedDoor {
  id: string;
  openerId: string;
  opener: string;
  title: string;
  text: string;
  daysLeft: number;
  /** Why it cannot be taken today. */
  blocked?: string;
}

/** The doors standing open now. */
export function offeredDoors(sim: Sim): OfferedDoor[] {
  const s = sim.state;
  return (s.doors ?? []).filter((d) => d.status === 'open' && d.expiresDay > s.day).flatMap((d) => {
    const career = careerById(d.careerId);
    const opener = s.npcs[d.openerNpcId];
    if (!career || !opener) return [];
    const open = eligibleCareers(sim).some((c) => c.id === career.id);
    const blocked = !looking(sim) ? 'Not something you could start now.' : !open ? 'They want something you do not have.' : roomFor(sim, 'job', { replaces: 'job' });
    return [{ id: d.id, openerId: opener.id, opener: fullName(opener), title: career.titles[careerDoor(sim, career).startLevel], text: d.reasonId ?? '', daysLeft: d.expiresDay - s.day, ...(blocked ? { blocked } : {}) }];
  });
}

/** Walk through: the job is yours, and the person who spoke up remembers that you did not waste it. */
export function takeDoor(sim: Sim, id: string): string {
  const s = sim.state;
  const offer = offeredDoors(sim).find((d) => d.id === id);
  const door = s.doors?.find((d) => d.id === id);
  if (!offer || !door) return 'That door has closed.';
  if (offer.blocked) return offer.blocked;
  door.status = 'taken';
  const opener = s.npcs[door.openerNpcId]!;
  opener.relationship = clamp(opener.relationship + 6, -100, 100);
  const text = startJob(sim, door.careerId);
  log(sim, { kind: 'system', title: 'A word in the right ear', text: `${opener.firstName} spoke up for you, and you started as ${withArticle(offer.title.toLowerCase())}.`, significance: 2, npcIds: [opener.id], eventId: 'career_door_taken' });
  return `You start as ${withArticle(offer.title.toLowerCase())}. ${text}`;
}

export function declineDoor(sim: Sim, id: string): string {
  const door = sim.state.doors?.find((d) => d.id === id && d.status === 'open');
  if (!door) return 'That door has closed.';
  door.status = 'declined';
  door.returnsAfterDay = sim.state.day + RETURN_DAYS;
  return `You say thank you, and no. ${sim.state.npcs[door.openerNpcId]?.firstName ?? 'They'} will not bring it up for a while.`;
}
