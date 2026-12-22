/**
 * Profile page model (B-LP-02): wishes instead of stat goals, the people who matter, rivals, and the short
 * "What's coming" line. Pure data so it can be tested without a DOM.
 */
import type { Game } from '../../engine/game';
import { estateValue } from '../../engine/annals';
import { formatMoney, fromMajor } from '../../engine/money';
import { footballIsMain } from '../../systems/footballPay';
import { careerById } from '../../data/careers';
import { PATH_IDS, PATH_LABELS, rankTitle, type PathId } from '../../paths/types';
import { isAlive, type Sim } from '../../engine/sim';
import type { Npc } from '../../engine/state';

export function wishLines(game: Game): string[] {
  const s = game.state;
  const p = s.player;
  const out: string[] = [];
  const job = p.job;
  const career = job && careerById(job.careerId);
  if (job && career && job.level < 2) out.push(`You would like to be made ${career.titles[job.level + 1]} before long.`);
  const football = p.football && !p.football.stopped ? p.football : undefined;
  if (football && footballIsMain(s)) out.push(`You would like to win something with ${football.club}.`);
  for (const id of PATH_IDS as readonly PathId[]) {
    const path = p.paths[id];
    if (!path.active) continue;
    const title = rankTitle(id, { ...path, rank: path.rank + 1 }, s.region);
    if (title) out.push(`You would like to make your name as ${title}.`);
    else out.push(`${PATH_LABELS[id].name}: you would like to move up.`);
  }
  const camp = s.politics?.campaign;
  if (camp) out.push(`You would like to win ${camp.district} at the polls.`);
  if (p.schooling && p.education.stage !== 'finished' && p.education.stage !== 'none') {
    out.push('You would like to do well at school this year.');
  }
  const estate = Number(estateValue(s).units) / 100;
  if (game.age >= 16) {
    const mark = [1e3, 1e4, 1e5, 1e6, 1e7, 1e8].find((m) => estate < m);
    if (mark) {
      const text = formatMoney(fromMajor(p.money.currency, mark), { date: s.day, style: 'compact' });
      out.push(`You would like to be worth ${text}.`);
    }
  }
  const housing = p.assets?.housing;
  if (housing?.tenure === 'mortgaged' && housing.homeValue.units > 0n) {
    out.push('You would like to own your home outright.');
  }
  return out.slice(0, 4);
}

function relationWord(n: Npc): string {
  if (n.relation === 'mother') return 'Mother';
  if (n.relation === 'father') return 'Father';
  if (n.relation === 'sibling') return n.sex === 'female' ? 'Sister' : 'Brother';
  if (n.relation === 'child') return n.sex === 'female' ? 'Daughter' : 'Son';
  if (n.relation === 'grandparent') return n.sex === 'female' ? 'Grandmother' : 'Grandfather';
  if (n.relation === 'grandchild') return n.sex === 'female' ? 'Granddaughter' : 'Grandson';
  if (n.relation === 'great_grandchild') return n.sex === 'female' ? 'Great-granddaughter' : 'Great-grandson';
  if (n.relation === 'descendant') return 'Descendant';
  if (n.bond === 'spouse') return n.sex === 'female' ? 'Wife' : 'Husband';
  if (n.bond === 'partner') return 'Partner';
  if (n.bond === 'ex_partner') return 'Former partner';
  if (n.bond === 'friend') return 'Friend';
  if (n.bond === 'family') return 'Relative';
  if (n.isBoss) return 'Boss';
  if (n.context === 'work') return 'Colleague';
  if (n.context === 'school') return 'From school';
  if (n.context === 'neighbourhood') return 'Neighbour';
  return 'Acquaintance';
}

export interface ProfilePerson {
  id: string;
  name: string;
  relation: string;
  feel: 'good' | 'neutral' | 'warn' | 'bad';
}

function feelTone(v: number): ProfilePerson['feel'] {
  return v >= 40 ? 'good' : v <= -25 ? 'bad' : v < 15 ? 'warn' : 'neutral';
}

/** 1 for the person you share your life with, so they always come first. */
const isPartner = (n: { bond: string }): number => (n.bond === 'spouse' || n.bond === 'partner' ? 1 : 0);

export function peopleWhoMatter(state: Game['state']): ProfilePerson[] {
  return Object.values(state.npcs)
    .filter((n) => isAlive(n) && (n.relation || n.bond !== 'acquaintance' || Math.abs(n.relationship) >= 20))
    .sort((a, b) => isPartner(b) - isPartner(a) || Math.abs(b.relationship) - Math.abs(a.relationship) || a.id.localeCompare(b.id))
    .slice(0, 5)
    .map((n) => ({
      id: n.id,
      name: `${n.firstName} ${n.surname}`,
      relation: relationWord(n),
      feel: feelTone(n.relationship),
    }));
}

export interface ProfileRival {
  id: string;
  name: string;
  line: string;
  tone: 'bad' | 'warn';
}

export function rivalsOf(sim: Sim): ProfileRival[] {
  return Object.values(sim.state.npcs)
    .filter((n) => isAlive(n) && (n.nemesis || n.grudge >= 25))
    .sort((a, b) => Number(b.nemesis) - Number(a.nemesis) || b.grudge - a.grudge)
    .slice(0, 3)
    .map((n) => ({
      id: n.id,
      name: `${n.firstName} ${n.surname}`,
      line: n.nemesis ? 'counts you as a nemesis' : n.grudge >= 50 ? 'holds a serious grudge' : 'bears a grudge',
      tone: n.nemesis ? 'bad' : 'warn',
    }));
}

export function comingLine(pending: readonly { title: string; dueDay: number }[], offers: readonly { title: string }[], day: number): string {
  if (pending[0]) {
    const days = Math.max(0, pending[0].dueDay - day);
    return `${pending[0].title} — ${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} away`}.`;
  }
  if (offers[0]) return `${offers[0].title}${offers.length > 1 ? ` and ${offers.length - 1} more` : ''}.`;
  return 'Nothing on the horizon just yet.';
}
