/**
 * What the other people in the household do for a living. A partner has a job of their own, with a real wage for it, from
 * the day you meet; grown children find work the same way. Worked out from the person alone, never from a gameplay stream.
 */
import { payShare } from '../data/pay';
import { yearOfDay } from '../engine/calendar';
import { createRng } from '../engine/rng';
import { ageOf, personSeed, type Sim } from '../engine/sim';
import { money, multiply, type Money } from '../engine/money';
import type { Npc, PartnerState } from '../engine/state';
import { CAREERS } from '../data/careers';
import { partnerOf } from './dating';

export interface NpcWork {
  title: string;
  /** Full-time pay, in weeks of average earnings. */
  pay: number;
}

const PATH_JOBS: Partial<Record<NonNullable<Npc['lifePath']>, readonly string[]>> = {
  academic: ['teacher', 'doctor', 'lawyer', 'engineer', 'analyst', 'programmer'],
  football: ['coach', 'electrician', 'mechanic'],
  mma: ['coach', 'bus_driver', 'electrician'],
  music: ['producer', 'teacher', 'journalist'],
};

/** A job that existed that year, fitting how old and how bookish they are. */
export function workFor(sim: Sim, n: Npc): NpcWork {
  const age = ageOf(n, sim.state.day);
  const year = yearOfDay(sim.state.day);
  const where = { country: sim.state.country, city: sim.state.city, year };
  const rng = createRng(`${sim.state.seed}:work:${personSeed(n)}`, 'npc');
  const rung = (rng.next() + Math.max(0, age - 24) / 14) | 0;
  const known = n.occupation && CAREERS.find((c) => c.titles.some((t) => t.toLowerCase() === n.occupation!.toLowerCase()));
  if (n.occupation) {
    const status = { commoner: 0.9, comfortable: 1.4, wealthy: 2.5, celebrity: 4, royalty: 0 }[n.socialStatus ?? 'commoner'];
    return { title: n.occupation, pay: known ? payShare(known.id, known.titles.findIndex((t) => t.toLowerCase() === n.occupation!.toLowerCase()) as 0 | 1 | 2, where) : status };
  }
  const books = n.attributes.intelligence >= 13 ? 3 : n.attributes.intelligence >= 10 ? 2 : 1;
  const open = CAREERS.filter((c) => c.id !== 'athlete' && age >= c.minAge && c.qualification <= books && (c.years?.from ?? 0) <= year && (c.years?.to ?? 9999) >= year);
  const leaning = open.filter((c) => n.lifePath && PATH_JOBS[n.lifePath]?.includes(c.id));
  const job = rng.pick(leaning.length ? leaning : open);
  const level = Math.min(2, rung) as 0 | 1 | 2;
  return { title: job.titles[level].toLowerCase(), pay: payShare(job.id, level, where) };
}

/** How many married women went out to work, roughly, by decade. Men nearly all did. */
function worksOutside(year: number): number {
  return year < 1960 ? 0.35 : year < 1970 ? 0.45 : year < 1980 ? 0.55 : year < 1990 ? 0.65 : year < 2005 ? 0.72 : 0.8;
}

/** The partner's work as it stands: what was settled, or what it would be if nobody has asked yet. */
export function partnerJob(sim: Sim, partner: Npc): NonNullable<PartnerState['work']> {
  const kept = sim.state.partner?.npcId === partner.id ? sim.state.partner.work : undefined;
  if (kept) return ageOf(partner, sim.state.day) >= 66 && kept.status !== 'home' ? { ...kept, status: 'retired' } : kept;
  const work = workFor(sim, partner);
  const rng = createRng(`${sim.state.seed}:works:${personSeed(partner)}`, 'npc');
  const outside = partner.sex !== 'female' || rng.chance(worksOutside(yearOfDay(sim.state.day)));
  return { ...work, status: ageOf(partner, sim.state.day) >= 66 ? 'retired' : outside ? 'full' : 'home' };
}

const SHARE = { full: 1, part: 0.55, home: 0, retired: 0 } as const;

export function partnerWage(sim: Sim, partner: Npc): Money {
  const s = sim.state;
  const awe = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
  const job = partnerJob(sim, partner);
  if (ageOf(partner, s.day) < 18) return money(awe.currency, 0n);
  return multiply(awe, job.status === 'retired' ? 0.25 : job.pay * SHARE[job.status]);
}

/** What reaches the household from the partner's wage: most of it from one account, their half of the bills from two. */
export function partnerWeeklyIncome(sim: Sim): Money {
  const partner = partnerOf(sim);
  const p = sim.state.partner;
  if (!partner || (partner.bond !== 'spouse' && !(p?.living === 'together' && (p.npcId ?? partner.id) === partner.id))) return money(sim.state.player.money.currency, 0n);
  return multiply(partnerWage(sim, partner), p?.finances === 'joint' ? 0.75 : 0.45);
}
