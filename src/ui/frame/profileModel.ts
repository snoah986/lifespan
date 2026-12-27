/**
 * Profile page model (B-LP-02): wishes, rivals and what is on its way. Pure data so it can be tested without a DOM.
 */
import { occupationLine } from '../../systems/week';
import type { Game } from '../../engine/game';
import { footballIsMain } from '../../systems/footballPay';
import { careerById } from '../../data/careers';
import { PATH_IDS } from '../../paths/types';
import { isAlive, type Sim } from '../../engine/sim';

/** What this person would like, from the life they actually have. People first, then work, then a front door. */
export function wishLines(game: Game): string[] {
  const s = game.state;
  const p = s.player;
  const out: string[] = [];
  const kin = Object.values(s.npcs).filter(isAlive);
  const say = (what: string) => out.push(`You would like to ${what}.`);
  const abroad = p.birthplace && p.birthplace.city !== s.city;
  const mother = kin.find((n) => n.relation === 'mother');
  const father = kin.find((n) => n.relation === 'father');
  if (abroad && (mother ?? father)) say(`see your ${mother ? 'mother' : 'father'} again`);
  const cold = kin.filter((n) => n.relation && n.relationship < 10).sort((a, b) => a.relationship - b.relationship)[0];
  if (cold && game.age >= 12) say(`put things right with ${cold.firstName}`);
  const partner = kin.find((n) => n.bond === 'spouse' || n.bond === 'partner');
  if (partner && (s.partner?.strain ?? 0) > 50) say(`have one evening with ${partner.firstName} without a row`);
  if (partner?.bond === 'partner' && partner.relationship >= 50 && game.age >= 21) say(`marry ${partner.firstName}`);
  if (!partner && game.age >= 25 && game.age < 60) say('meet somebody');
  if (game.age >= 14 && !kin.some((n) => n.bond === 'friend')) say('have a friend to ring');
  if (p.schooling && p.education.stage !== 'finished' && p.education.stage !== 'none') say(game.age < 11 ? 'be picked first, once' : 'do well at school this year');
  const football = p.football && !p.football.stopped ? p.football : undefined;
  if (football && footballIsMain(s)) say(`win something with ${football.club}`);
  const camp = s.politics?.campaign;
  if (camp) say(`win ${camp.district} at the polls`);
  const career = p.job && careerById(p.job.careerId);
  if (p.job && career && p.job.level < 2) say(`be made ${career.titles[p.job.level + 1]!.toLowerCase()} before long`);
  if (!p.job && game.age >= 18 && game.age < 65 && p.education.stage === 'finished' && !p.retired && !football && !PATH_IDS.some((id) => p.paths[id].active) && !occupationLine(game.sim)) say('find work');
  const housing = p.assets?.housing;
  if (housing?.tenure === 'mortgaged') say('own your home outright');
  else if (housing?.tenure === 'renting' && game.age >= 25) say('have a front door that is yours');
  if (p.health < 45) say('feel well again');
  if (out.length === 0) say(game.age < 6 ? 'stay up late' : 'have nothing change for a while');
  return out.slice(0, 3);
}

export interface ProfileRival {
  id: string;
  name: string;
  line: string;
  tone: 'bad' | 'warn';
}

export function rivalsOf(sim: Sim): ProfileRival[] {
  return Object.values(sim.state.npcs)
    .filter((n) => isAlive(n) && (n.nemesis || n.grudge >= 10))
    .sort((a, b) => Number(b.nemesis) - Number(a.nemesis) || b.grudge - a.grudge)
    .slice(0, 3)
    .map((n) => ({
      id: n.id,
      name: `${n.firstName} ${n.surname}`,
      line: n.nemesis ? 'has made you their business' : n.grudge >= 16 ? 'has not forgiven you' : 'remembers what you did',
      tone: n.nemesis ? 'bad' : 'warn',
    }));
}

/** Something already on its way, or nothing. */
export function comingLine(pending: readonly { title: string; dueDay: number }[], day: number): string {
  const next = pending[0];
  if (!next) return '';
  const days = Math.max(0, next.dueDay - day);
  return `${next.title}, ${days === 0 ? 'today' : days < 45 ? `in ${days} day${days === 1 ? '' : 's'}` : `in about ${Math.round(days / 30)} months`}.`;
}
