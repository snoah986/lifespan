/**
 * The header every page opens with (docs/UI_DESIGN.md): the section's colour, a big title, one sentence on where
 * things stand, a row of facts in words (the number on hover) and, where people matter, their faces. Pure, so each
 * page's summary is tested headlessly. Only visible facts appear: no hidden traits (AGENTS.md invariant 6).
 */
import { jobTitle as titleOf } from '../../data/bigJobs';
import { officeWage } from '../../systems/finance';
import { mainOffice, occupationLine } from '../../systems/week';
import { placeOf } from '../../systems/homeState';
import { cityName } from '../../world/countries';
import { frontPageHeadline } from '../../engine/anchors';
import { yearOfDay } from '../../engine/calendar';
import { stageLabel } from '../../engine/schooling';
import { estateValue } from '../../engine/worth';
import { formatMoney } from '../../engine/money';
import { ageOf, fullName, isAlive, type Sim } from '../../engine/sim';
import type { GameState, Npc } from '../../engine/state';
import { isKnown } from '../../systems/fameLayer';
import { careerById } from '../../data/careers';
import { footballIsMain, footballJob, footballWage } from '../../systems/footballPay';
import { stageWord } from '../kit';
import { relationLabel } from './dossier';
import type { PageId } from './sections';
import { statWord } from './words';

export interface HeroFact {
  label: string;
  value: string;
  tone?: 'good' | 'bad' | 'warn' | 'neutral';
  exact?: string;
}

export interface PageHero {
  kicker: string;
  title: string;
  line: string;
  facts: HeroFact[];
  /** People to show as faces, most important first. */
  faces: string[];
}

const living = (s: GameState) => Object.values(s.npcs).filter((n) => isAlive(n));
const byFeeling = (a: Npc, b: Npc) => Math.abs(b.relationship) - Math.abs(a.relationship) || a.id.localeCompare(b.id);
const name = (n: Npc) => `${n.firstName} ${n.surname}`;
const count = (n: number, one: string, many = `${one}s`) => `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`;

function word(scale: Parameters<typeof statWord>[0], value: number, label: string): HeroFact {
  const w = statWord(scale, value, label);
  return { label, value: w.word, tone: w.tone === 'good' ? 'good' : w.tone === 'bad' ? 'bad' : w.tone === 'warn' ? 'warn' : 'neutral', exact: w.exact };
}

function money(s: GameState, label: string, m: Parameters<typeof formatMoney>[0]): HeroFact {
  return { label, value: formatMoney(m, { date: s.day }), tone: m.units < 0n ? 'bad' : 'neutral' };
}

function yearsSince(s: GameState, day: number): number {
  return Math.max(0, Math.floor((s.day - day) / 365.25));
}

const TENURE: Record<string, string> = { renting: 'Renting', mortgaged: 'Buying, on a mortgage', owned: 'Owned outright' };

/** The header for a page, or undefined for pages that have their own (the feed, the map, the paths). */
export function pageHero(sim: Sim, page: PageId): PageHero | undefined {
  const s = sim.state;
  const p = s.player;
  const age = ageOf(p, s.day);
  const job = p.job;
  const career = job ? careerById(job.careerId) : undefined;
  const jobTitle = job && career ? titleOf(s) : undefined;
  const people = living(s);

  switch (page) {
    // 'you' opens with the portrait panel itself, so it needs no header.
    case 'log': {
      const told = s.log.filter((l) => l.kind !== 'history' && l.kind !== 'system');
      const turning = told.filter((l) => l.significance >= 4).length;
      const seen = new Map<string, number>();
      for (const l of told) for (const id of l.npcIds ?? []) seen.set(id, (seen.get(id) ?? 0) + 1);
      const most = [...seen.entries()].filter(([id]) => s.npcs[id]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      return {
        kicker: 'Life story',
        title: 'The story so far',
        line: `${count(told.length, 'thing')} on record across ${count(age, 'year')}, ${count(turning, 'turning point')} among them.`,
        facts: [
          { label: 'Years', value: String(age) },
          { label: 'Moments', value: String(told.length) },
          { label: 'Turning points', value: String(turning) },
          { label: 'In it most', value: most[0] ? name(s.npcs[most[0][0]]!) : 'no one yet' },
        ],
        faces: most.slice(0, 8).map(([id]) => id),
      };
    }
    case 'people': {
      const family = people.filter((n) => n.relation !== undefined).length;
      return {
        kicker: 'People',
        title: 'Your circle',
        line: family === 0 ? 'Friends, colleagues, and the ones who would rather not see you.' : 'Family, friends, and the ones who would rather not see you.',
        facts: [],
        faces: [],
      };
    }
    case 'family': {
      const partner = people.find((n) => n.bond === 'spouse') ?? people.find((n) => n.bond === 'partner');
      const kids = people.filter((n) => n.relation === 'child');
      const parents = Object.values(s.npcs).filter((n) => n.relation === 'mother' || n.relation === 'father');
      return {
        kicker: 'People',
        title: 'Love & family',
        line: partner
          ? `${partner.bond === 'spouse' ? 'Married to' : 'With'} ${name(partner)}. ${kids.length ? `${count(kids.length, 'child', 'children')}.` : 'No children.'}`
          : `No one, for now. ${kids.length ? `${count(kids.length, 'child', 'children')}.` : ''}`.trim(),
        facts: [],
        faces: [...(partner ? [partner.id] : []), ...kids.map((k) => k.id), ...parents.map((n) => n.id)].slice(0, 10),
      };
    }
    case 'career': {
      const seat = mainOffice(s);
      if (seat) return {
        kicker: 'Work',
        title: seat.title,
        line: `${seat.ruler ? 'In charge' : 'In office'} for ${count(yearsSince(s, seat.since), 'year')}. This is your main job.${jobTitle ? ` You are also still a ${jobTitle.toLowerCase()} on paper.` : ''}`,
        facts: seat.ruler ? [] : [money(s, 'A week, before tax', officeWage(sim))],
        faces: [],
      };
      const football = footballIsMain(s) ? footballJob(s) : undefined;
      if (football)
        return {
          kicker: 'Work',
          title: football.title,
          line: `Under contract at ${football.club} until ${football.until}.${jobTitle ? ` You also work as ${/^[aeiou]/i.test(jobTitle) ? 'an' : 'a'} ${jobTitle.toLowerCase()}, which pays less.` : ''}`,
          facts: [
            { label: 'Club', value: football.club },
            money(s, 'A week, before tax', footballWage(s)),
          ],
          faces: [],
        };
      const colleagues = people.filter((n) => n.context === 'work').sort((a, b) => Number(b.isBoss) - Number(a.isBoss) || byFeeling(a, b));
      if (!job || !career)
        return {
          kicker: 'Work',
          title: p.retired ? 'Retired' : occupationLine(sim) ?? 'Not working',
          line: p.retired ? 'The work is done. The days are yours.' : age < 16 ? 'Work is a few years off yet.' : occupationLine(sim) ? 'Nobody else’s payroll has you on it.' : 'No job at the moment.',
          facts: [money(s, 'In hand', p.money)],
          faces: colleagues.slice(0, 6).map((n) => n.id),
        };
      const boss = colleagues.find((n) => n.isBoss && n.metDay >= job.startDay) ?? colleagues.find((n) => n.isBoss);
      return {
        kicker: 'Work',
        title: jobTitle!,
        line: `${count(yearsSince(s, job.startDay), 'year')} in the job, ${count(yearsSince(s, job.levelSince), 'year')} at this grade.${boss ? ` ${name(boss)} is the boss.` : ''}`,
        facts: [],
        faces: [],
      };
    }
    case 'school': {
      const e = p.education;
      return {
        kicker: 'Work',
        title: e.stage === 'none' ? 'Not yet at school' : e.stage === 'finished' ? 'Finished with school' : stageLabel(sim),
        line: e.stage === 'finished' ? 'School is behind you now. What it left you is below.' : 'The timetable runs the week.',
        facts: [],
        faces: [],
      };
    }
    case 'fame': {
      const known = isKnown({ state: s });
      const running = (s.press?.scandals ?? []).filter((x) => x.stage !== 'gone' && x.stage !== 'fading').length;
      return {
        kicker: 'Public life',
        title: known ? 'People know who you are' : 'Fame',
        line: known ? (running ? 'And this month they have something to say about it.' : 'People who have never met you have opinions about you.') : 'Nobody outside your own street knows your name. Yet.',
        facts: [],
        faces: [],
      };
    }
    case 'desk':
      return { kicker: 'Money & home', title: 'Money', line: p.money.units < 0n ? 'You are overdrawn.' : 'What comes in, what goes out, and what you have put by.', facts: [money(s, 'In hand', p.money), money(s, 'Worth, all told', estateValue(sim))], faces: [] };
    case 'property': {
      const h = p.assets?.housing;
      const owned = s.property?.owned?.length ?? 0;
      const place = placeOf(s);
      const mine = place.status === 'own';
      return {
        kicker: 'Money & home',
        title: place.dwelling.address ? `${place.dwelling.address}, ${place.dwelling.area}` : place.title,
        line: `${place.dwelling.address ? `${place.title}. ` : ''}${place.line}`,
        facts: [
          ...(h && mine ? [money(s, 'Worth', h.homeValue)] : []),
          ...(h && mine && h.mortgageBalance.units > 0n ? [money(s, 'Still owed', h.mortgageBalance)] : []),
          ...(owned ? [{ label: 'Homes you let', value: String(owned) }] : []),
        ],
        faces: [],
      };
    }
    case 'business': {
      const companies = [
        ...(s.venture?.active ? [{ sector: 'start-up', name: s.venture.name }] : []),
        ...(s.business?.companies ?? []).filter((c) => c.status !== 'exited'),
      ];
      return {
        kicker: 'Money & home',
        title: 'Business',
        line: companies.length ? `${count(companies.length, 'company', 'companies')} with your name on the papers.` : 'Nothing with your name over the door. Yet.',
        facts: [{ label: 'Companies', value: String(companies.length) }, ...companies.slice(0, 3).map((c) => ({ label: c.sector.replace(/_/g, ' '), value: c.name }))],
        faces: [],
      };
    }
    default:
      return undefined;
  }
}

/** A person's caption under their face in a header. */
export function faceCaption(s: GameState, id: string): { name: string; relation: string; feel: ReturnType<typeof statWord> } | undefined {
  const n = s.npcs[id];
  if (!n) return undefined;
  return { name: n.firstName, relation: relationLabel(n), feel: statWord('opinion', n.relationship, 'Opinion') };
}
