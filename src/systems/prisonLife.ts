/**
 * The people and the place inside: an invented prison with a name, whoever has the other bunk, and the officer who
 * runs the landing. Made once per sentence, from side rolls, so prison never shifts another roll. Pure.
 */
import { yearOfDay } from '../engine/calendar';
import { createRng } from '../engine/rng';
import { createNpc, isAlive, type Sim } from '../engine/sim';
import type { Npc } from '../engine/state';
import type { City } from '../world/historyTypes';

type Category = 'local' | 'regional' | 'high_security';

/** Invented places; none of these is a real prison. */
const PRISONS: Record<City, Record<Category, readonly string[]>> = {
  london: { local: ['Marsh Lane', 'Copper Mill Road'], regional: ['Thornfield', 'Saltmere'], high_security: ['Ravensmoor', 'Blackwater Heath'] },
  new_york: { local: ['the Tillary Street house', 'Hook Creek'], regional: ['Pine Hollow', 'Kessel Falls'], high_security: ['Stony Gap', 'Mount Harlow'] },
  berlin: { local: ['Haus Lindenufer', 'Spreeweg'], regional: ['Kieferngrund', 'Neuhagen Nord'], high_security: ['Steinwerder', 'Am Roten Luch'] },
};

/** Fill in who and where, once. Safe to call every month. */
export function settleInside(sim: Sim): void {
  const s = sim.state;
  const pr = s.player.paths.crime.prison;
  if (!pr) return;
  const rng = createRng(`${s.seed}:inside:${pr.startDay}:${s.day}`, 'npc');
  pr.name ??= createRng(`${s.seed}:prison:${pr.startDay}`, 'npc').pick(PRISONS[s.city][pr.facilityCategory]);
  const age = (lo: number, hi: number) => s.day - Math.round(rng.int(lo, hi) * 365.25 + rng.int(0, 300));
  const known = (id: string | undefined) => (id && s.npcs[id] && isAlive(s.npcs[id]!) ? s.npcs[id] : undefined);
  if (!known(pr.cellmateId)) pr.cellmateId = createNpc(sim, rng, { sex: s.player.sex, birthDay: age(21, 58), context: 'other', relationship: rng.int(-10, 25) }).id;
  if (!known(pr.officerId)) pr.officerId = createNpc(sim, rng, { birthDay: age(27, 57), context: 'work', occupation: 'prison officer', relationship: rng.int(-10, 12) }).id;
}

export interface InsideView {
  name: string;
  cellmate?: Npc;
  officer?: Npc;
  left: string;
  parole: string;
  safe: string;
  record: string;
  day: string;
}

const span = (months: number) => (months < 1 ? 'a few weeks' : months === 1 ? 'a month' : months < 24 ? `${months} months` : `${Math.floor(months / 12)} years${months % 12 >= 6 ? ' and a half' : ''}`);

export function insideView(sim: Sim): InsideView | undefined {
  const s = sim.state;
  const pr = s.player.paths.crime.prison;
  if (!pr) return undefined;
  const left = Math.max(0, pr.sentenceMonths - pr.monthsServed);
  const wait = pr.paroleEligibleMonth + (pr.paroleHearings ?? 0) * 6 - pr.monthsServed;
  const year = yearOfDay(s.day);
  const work = pr.prisonJob === 'kitchen' ? 'You peel, scrub and carry until two' : pr.prisonJob === 'library' ? 'You stamp books and mend the ones worth mending' : pr.prisonJob === 'workshop' ? 'You sew mailbags or pack boxes until three' : 'There is no work for you, so there is the ceiling';
  const evening = year < 1960 ? 'Lights go out at nine.' : year < 1995 ? 'One television between sixty people, and a vote on what is on.' : 'The door shuts at six. The television in the cell is company of a kind.';
  return {
    name: pr.name ?? 'the prison',
    cellmate: pr.cellmateId ? s.npcs[pr.cellmateId] : undefined,
    officer: pr.officerId ? s.npcs[pr.officerId] : undefined,
    left: `You have served ${span(pr.monthsServed)}. There ${left < 24 && left !== 1 && left >= 1 ? 'are' : left >= 24 ? 'are' : 'is'} ${span(left)} to go.`,
    parole: pr.sentenceMonths < 6 ? 'It is too short for parole. You will be let out on the day it says.' : wait > 0 ? `The parole board will see you in ${span(wait)}.` : 'The parole board will see you soon.',
    safe: pr.safety >= 65 ? 'Nobody is looking for you. You can sleep.' : pr.safety >= 40 ? 'You know which stairs not to use alone.' : 'You are not safe here. You sit with your back to a wall.',
    record: pr.behaviourRecord.infractions === 0 ? (pr.behaviour >= 65 ? 'The officers write nothing bad about you, and one of them has started writing something good.' : 'Nothing is written against you.') : pr.behaviourRecord.infractions < 3 ? 'There is a mark or two on your file.' : 'Your file is thick, and none of it helps.',
    day: `${year < 1996 && s.region === 'uk' ? 'The bucket goes out first.' : 'They count you before breakfast.'} ${work}. ${evening}`,
  };
}
