/**
 * The header every page opens with (docs/UI_DESIGN.md): the section's colour, a big title, one sentence on where
 * things stand, a row of facts in words (the number on hover) and, where people matter, their faces. Pure, so each
 * page's summary is tested headlessly. Only visible facts appear: no hidden traits (AGENTS.md invariant 6).
 */
import { cityName } from '../../world/countries';
import { frontPageHeadline } from '../../engine/anchors';
import { yearOfDay } from '../../engine/calendar';
import { estateValue } from '../../engine/annals';
import { formatMoney } from '../../engine/money';
import { ageOf, fullName, isAlive } from '../../engine/sim';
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
const STAGE: Record<string, string> = { none: 'Not yet at school', primary: 'Primary school', secondary: 'Secondary school', sixth_form: 'Sixth form', university: 'University', finished: 'Finished with school' };

/** The header for a page, or undefined for pages that have their own (the feed, the map, the paths). */
export function pageHero(s: GameState, page: PageId): PageHero | undefined {
  const p = s.player;
  const age = ageOf(p, s.day);
  const job = p.job;
  const career = job ? careerById(job.careerId) : undefined;
  const jobTitle = job && career ? career.titles[job.level] : undefined;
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
    case 'lifestyle':
      return {
        kicker: 'You',
        title: 'How you live',
        line: `${p.neighbourhood}, ${cityName(s.city)}. ${TENURE[p.assets?.housing.tenure ?? 'renting'] ?? 'Renting'}.`,
        facts: [word('stress', p.stress, 'Stress'), word('happiness', p.happiness, 'Mood'), money(s, 'In hand', p.money)],
        faces: [],
      };
    case 'people': {
      const sorted = [...people].filter((n) => n.bond !== 'acquaintance' || Math.abs(n.relationship) >= 20).sort(byFeeling);
      const warm = people.filter((n) => n.relationship >= 40).length;
      const cold = people.filter((n) => n.relationship <= -20).length;
      const family = people.filter((n) => n.relation !== undefined).length;
      const closest = [...people].sort((a, b) => b.relationship - a.relationship)[0];
      const coldest = [...people].sort((a, b) => a.relationship - b.relationship)[0];
      const lost = Object.values(s.npcs).filter((n) => !isAlive(n)).length;
      return {
        kicker: 'People',
        title: 'Your circle',
        line: `${count(people.length, 'person', 'people')} in your life, ${family} of them family. ${count(warm, 'thinks', 'think')} well of you; ${cold === 0 ? 'nobody holds a grudge you know of' : `${cold} ${cold === 1 ? "doesn't" : "don't"}`}.`,
        facts: [
          { label: 'Closest', value: closest ? name(closest) : 'no one yet', tone: 'good' },
          { label: 'Coolest towards you', value: coldest && coldest.relationship < 0 ? name(coldest) : 'no one', tone: coldest && coldest.relationship < 0 ? 'bad' : 'neutral' },
          { label: 'On your side', value: String(warm), tone: 'good' },
          { label: 'Lost', value: String(lost) },
        ],
        faces: sorted.slice(0, 10).map((n) => n.id),
      };
    }
    case 'family': {
      const partner = people.find((n) => n.bond === 'spouse') ?? people.find((n) => n.bond === 'partner');
      const kids = people.filter((n) => n.relation === 'child');
      const parents = Object.values(s.npcs).filter((n) => n.relation === 'mother' || n.relation === 'father');
      const parentsAlive = parents.filter((n) => isAlive(n)).length;
      return {
        kicker: 'People',
        title: 'Love & family',
        line: partner
          ? `${partner.bond === 'spouse' ? 'Married to' : 'With'} ${name(partner)}. ${kids.length ? `${count(kids.length, 'child', 'children')}.` : 'No children.'}`
          : `No one, for now. ${kids.length ? `${count(kids.length, 'child', 'children')}.` : ''}`.trim(),
        facts: [
          { label: partner?.bond === 'spouse' ? 'Spouse' : 'Partner', value: partner ? name(partner) : 'no one' },
          ...(partner ? [word('opinion', partner.relationship, 'How they feel')] : []),
          { label: 'Children', value: String(kids.length) },
          { label: 'Parents', value: parents.length === 0 ? 'unknown' : parentsAlive === parents.length ? 'both living' : parentsAlive === 0 ? 'both gone' : 'one living' },
        ],
        faces: [...(partner ? [partner.id] : []), ...kids.map((k) => k.id), ...parents.map((n) => n.id)].slice(0, 10),
      };
    }
    case 'career': {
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
          title: p.retired ? 'Retired' : 'Not working',
          line: p.retired ? 'The work is done. The days are yours.' : age < 16 ? 'Work is a few years off yet.' : 'No job at the moment. The listings are below.',
          facts: [money(s, 'In hand', p.money)],
          faces: colleagues.slice(0, 6).map((n) => n.id),
        };
      const boss = colleagues.find((n) => n.isBoss);
      const perf = Math.round(job.performance * 100);
      return {
        kicker: 'Work',
        title: jobTitle!,
        line: `${count(yearsSince(s, job.startDay), 'year')} in the job, ${count(yearsSince(s, job.levelSince), 'year')} at this grade.${boss ? ` ${name(boss)} is the boss.` : ''}`,
        facts: [
          { label: 'Grade', value: ['Junior', 'Senior', 'Top of the ladder'][job.level]! },
          word('level', perf, 'Going'),
          ...(boss ? [word('opinion', boss.relationship, 'The boss thinks you are')] : []),
          { label: 'Colleagues you know', value: String(colleagues.length) },
        ],
        faces: colleagues.slice(0, 8).map((n) => n.id),
      };
    }
    case 'school': {
      const e = p.education;
      const friends = people.filter((n) => n.context === 'school').sort(byFeeling);
      return {
        kicker: 'Work',
        title: STAGE[e.stage] ?? 'School',
        line: e.stage === 'finished' ? 'School is behind you now. What it left you is below.' : `${age}, and the timetable runs the week.`,
        facts: [
          { label: 'Stage', value: STAGE[e.stage] ?? e.stage },
          { label: 'Best so far', value: String(e.level).replace(/_/g, ' ') },
          ...(e.elevenPlus ? [{ label: 'Eleven-plus', value: e.elevenPlus, tone: e.elevenPlus === 'passed' ? ('good' as const) : ('bad' as const) }] : []),
          { label: 'School friends', value: String(friends.length) },
        ],
        faces: friends.slice(0, 8).map((n) => n.id),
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
    case 'desk': {
      const unread = s.inbox.filter((c) => !c.read).length;
      return {
        kicker: 'Money & home',
        title: 'Accounts & post',
        line: unread ? `${count(unread, 'letter')} waiting to be opened.` : 'The post is all read.',
        facts: [money(s, 'In hand', p.money), money(s, 'Worth', estateValue(s)), { label: 'Unread', value: String(unread), tone: unread > 20 ? 'warn' : 'neutral' }],
        faces: [],
      };
    }
    case 'inbox': {
      const results = s.actions?.inbox ?? [];
      const unreadResults = results.filter((i) => !i.read).length;
      const unreadLetters = s.inbox.filter((c) => !c.read).length;
      const waiting = unreadResults + unreadLetters;
      return {
        kicker: 'Inbox',
        title: 'What came back',
        line: results.length + s.inbox.length === 0 ? 'Nothing has arrived yet. Results from your actions and letters land here.' : waiting ? `${count(waiting, 'thing')} waiting to be read: ${count(unreadResults, 'action result')} and ${count(unreadLetters, 'letter')}.` : 'Everything is read. Your action results and letters stay here.',
        facts: [
          { label: 'New results', value: String(unreadResults), tone: unreadResults ? 'warn' : 'neutral' },
          { label: 'Unread letters', value: String(unreadLetters), tone: unreadLetters ? 'warn' : 'neutral' },
          { label: 'In all', value: String(results.length + s.inbox.length) },
        ],
        faces: [],
      };
    }
    case 'property': {
      const h = p.assets?.housing;
      const owned = s.property?.owned?.length ?? 0;
      return {
        kicker: 'Money & home',
        title: 'Home',
        line: `${p.neighbourhood}. ${TENURE[h?.tenure ?? 'renting']}${owned ? `, and ${count(owned, 'property', 'properties')} besides` : ''}.`,
        facts: [
          { label: 'Tenure', value: TENURE[h?.tenure ?? 'renting'] ?? 'Renting' },
          ...(h && h.tenure !== 'renting' ? [money(s, 'Home worth', h.homeValue), money(s, 'Still owed', h.mortgageBalance)] : []),
          { label: 'Other property', value: String(owned) },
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
    case 'world': {
      const latest = frontPageHeadline(s) ?? [...s.log].reverse().find((l) => l.kind === 'history' && l.day <= s.day);
      const bent = s.annals?.at(-1)?.divergences ?? 0;
      return {
        kicker: 'The world',
        title: `${cityName(s.city)}, ${yearOfDay(s.day)}`,
        line: latest ? `Latest: ${latest.title}.` : 'A quiet year in the papers.',
        facts: [
          { label: 'Year', value: String(yearOfDay(s.day)) },
          { label: 'History', value: bent ? `bent ${count(bent, 'time')}` : 'running as written', tone: bent ? 'warn' : 'neutral' },
        ],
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
