/**
 * The life in chapters (docs/LIFE_PAGES_REDESIGN.md, A-LP-02). A chapter opens when the life changes shape: school,
 * a first wage, a uniform, a child, a cell. Its title is written once and kept; its summary is put together only from
 * things that happened between its first and last day, so it can never claim something the life did not contain.
 *
 * Titles draw on a private stream, so telling the story never moves a gameplay roll. Pure.
 */
import type { ChapterRecord } from '../contracts/lifePages';
import { careerById } from '../data/careers';
import { dayFromYmd, yearOfDay, yearsBetween, type Day } from './calendar';
import { formatMoney } from './money';
import { createRngSet } from './rng';
import { ageOf, isAlive, withArticle, write, type Sim } from './sim';
import type { GameState, LogEntry, Npc } from './state';

export type ChapterTheme =
  | 'childhood' | 'school' | 'study' | 'first_job' | 'work' | 'between' | 'football' | 'service' | 'fame' | 'crime' | 'prison'
  | 'politics' | 'business' | 'law' | 'family' | 'later';

/** A chapter lasts at least this long, so a busy year does not become five of them. */
const MIN_DAYS = 730;
/** How many moments a chapter is remembered by. */
const KEY_MOMENTS = 5;
/** These open at once: the life has plainly changed. */
const ABRUPT: readonly ChapterTheme[] = ['school', 'study', 'first_job', 'prison', 'later', 'service'];

const themeOf = (chapter: ChapterRecord): ChapterTheme => chapter.titleRule.replace('chapter_title_', '') as ChapterTheme;

const hasYoungChild = (s: GameState): boolean =>
  Object.values(s.npcs).some((n) => n.relation === 'child' && isAlive(n) && ageOf(n, s.day) < 16);

/** What the life is mostly about today. */
export function currentTheme(s: GameState): ChapterTheme {
  const p = s.player;
  const age = ageOf(p, s.day);
  if (p.paths.crime.busy === 'prison') return 'prison';
  const stage = p.education.stage;
  if (age < 18 && stage !== 'finished') return stage === 'none' ? 'childhood' : 'school';
  if (p.retired) return 'later';
  if (s.service?.active || p.paths.military.active || p.paths.intelligence.active) return 'service';
  if (p.office || s.politics?.office || s.politics?.regime) return 'politics';
  if (p.paths.crime.active) return 'crime';
  if (p.football && p.football.tier === 4 && !p.football.stopped) return 'football';
  if (p.paths.fame.active) return 'fame';
  if (s.law?.active) return 'law';
  if ((s.business?.companies ?? []).some((c) => c.playerManaged && c.status !== 'exited')) return 'business';
  if (stage !== 'finished') return 'study';
  if (hasYoungChild(s)) return 'family';
  if (p.job) return (s.chapters ?? []).some((c) => ['first_job', 'work'].includes(themeOf(c))) ? 'work' : 'first_job';
  return 'between';
}

function open(sim: Sim, theme: ChapterTheme, fromDay: Day): ChapterRecord {
  const s = sim.state;
  const id = `ch_${s.player.id}_${(s.chapters ?? []).length + 1}`;
  const told: Sim = { ...sim, rng: createRngSet(`${s.seed}:${id}`) };
  const age = Math.max(0, yearsBetween(s.player.birthDay, fromDay));
  return { id, fromAge: age, toAge: age, fromDay, titleRule: `chapter_title_${theme}`, summaryRule: `chapter_summary_${theme}`, title: write(told, `{{@chapter_title_${theme}}}`), keyIds: [] };
}

const momentId = (l: LogEntry): string => `${l.day}:${l.eventId ?? l.title}`;

/** The biggest moments between two days, in the order they happened. */
export function keyMoments(s: GameState, from: Day, to: Day): LogEntry[] {
  return s.log
    .filter((l) => l.day >= from && l.day < to && l.kind !== 'history' && l.significance >= 3)
    .sort((a, b) => b.significance - a.significance || a.day - b.day)
    .slice(0, KEY_MOMENTS)
    .sort((a, b) => a.day - b.day);
}

const list = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

const LOST: Partial<Record<NonNullable<Npc['relation']>, string>> = { mother: 'your mother', father: 'your father' };

/** Two to four plain sentences, every one of them true. */
export function chapterSummary(s: GameState, from: Day, to: Day, closed = true): string {
  const p = s.player;
  const within = (day: Day | undefined): boolean => day !== undefined && day >= from && day < to;
  const people = Object.values(s.npcs);
  const out: string[] = [];

  const start = Math.max(0, yearsBetween(p.birthDay, from));
  const end = Math.max(0, yearsBetween(p.birthDay, Math.min(to, s.day)));
  if (from <= p.birthDay) out.push(`You were born in ${yearOfDay(p.birthDay)}${closed ? '' : `, and you are ${end}`}.`);
  else out.push(closed ? (start === end ? `You were ${start}.` : `You were ${start} when it began and ${end} when it was over.`) : start === end ? `You are ${end}.` : `It began when you were ${start}. You are ${end} now.`);

  const born = people.filter((n) => n.relation === 'child' && within(n.birthDay)).map((n) => n.firstName);
  if (born.length) out.push(`${list(born)} ${born.length === 1 ? 'was' : 'were'} born.`);
  const lost = people
    .filter((n) => within(n.deathDay) && (n.relation || n.bond === 'spouse' || n.bond === 'partner' || n.relationship >= 40))
    .map((n) => LOST[n.relation ?? 'sibling'] ?? n.firstName);
  if (lost.length) out.push(`You lost ${lost.length > 3 ? `${list(lost.slice(0, 2))}, and ${lost.length - 2} others` : list(lost)}.`);
  if (!closed && p.job && !born.length) out.push(`You work as ${withArticle(careerById(p.job.careerId)?.titles[p.job.level].toLowerCase() ?? 'worker')}.`);

  const years = (s.annals ?? []).filter((a) => a.day >= from && a.day < to);
  const first = years[0];
  const last = years.at(-1);
  if (first && last && last.day - first.day >= MIN_DAYS && start >= 16 && first.estate.currency === last.estate.currency) {
    const before = Number(first.estate.units);
    const after = Number(last.estate.units);
    if (after > Math.max(before, 0) * 1.5) out.push(`${closed ? 'You came out of it better off' : 'You are better off than when it began'}, with about ${formatMoney(last.estate, { date: last.day, style: 'compact' })} to your name.`);
    else if (after < before * 0.6) out.push(closed ? 'It cost you more than it paid.' : 'So far it has cost you more than it has paid.');
    const mood = years.reduce((sum, a) => sum + a.happiness, 0) / years.length;
    if (mood >= 70) out.push('You were happy, on the whole, and mostly noticed.');
    else if (mood < 38) out.push('They were not happy years.');
  }
  return out.join(' ');
}

function close(s: GameState, chapter: ChapterRecord, day: Day): void {
  chapter.toDay = day;
  chapter.toAge = Math.max(chapter.fromAge, yearsBetween(s.player.birthDay, day));
  chapter.summary = chapterSummary(s, chapter.fromDay, day);
  chapter.keyIds = keyMoments(s, chapter.fromDay, day).map(momentId);
}

/** A save from before chapters: childhood and school are known from the birthday; the rest starts from there. */
function backfill(sim: Sim): void {
  const s = sim.state;
  const p = s.player;
  const chapters: ChapterRecord[] = (s.chapters = []);
  const birthday = (age: number): Day => dayFromYmd(yearOfDay(p.birthDay) + age, 9, 1);
  const add = (theme: ChapterTheme, from: Day): void => {
    const before = chapters.at(-1);
    if (before) close(s, before, from);
    chapters.push(open(sim, theme, from));
  };
  // An heir starts as an adult, and their own childhood was lived in the last book.
  const begins = s.log[0]?.day ?? p.birthDay;
  if (begins > p.birthDay + 366) {
    add(currentTheme(s), begins);
    return;
  }
  add('childhood', p.birthDay);
  if (s.day > birthday(5) && p.education.stage !== 'none') add('school', birthday(5));
  if (p.education.stage === 'finished') {
    const left = Math.max(birthday(16), ...s.log.filter((l) => /leav.*school|left school/i.test(l.title)).map((l) => l.day));
    if (left < s.day) add(currentTheme(s), left);
  }
}

/** Once a month: turn the page if the life has changed shape. */
export function chaptersMonthly(sim: Sim): void {
  const s = sim.state;
  if (!s.chapters?.length) return backfill(sim);
  const now = s.chapters.at(-1)!;
  const theme = currentTheme(s);
  const was = themeOf(now);
  if (theme === was || (theme === 'work' && was === 'first_job')) return;
  if (s.day - now.fromDay < MIN_DAYS && !ABRUPT.includes(theme) && was !== 'prison') return;
  // A few weeks between two jobs is not a chapter.
  if (theme === 'between' && s.day - (s.log.filter((l) => l.title === 'New job').at(-1)?.day ?? now.fromDay) < 183) return;
  // Out of work for a season on the way to something is part of that something.
  if (was === 'between' && s.day - now.fromDay < 365) {
    s.chapters.pop();
    s.chapters.push(open(sim, theme, now.fromDay));
    return;
  }
  close(s, now, s.day);
  s.chapters.push(open(sim, theme, s.day));
}

/** The last page: closes the open chapter when the life ends. */
export function closeChapters(sim: Sim): void {
  if (!sim.state.chapters?.length) backfill(sim);
  const now = sim.state.chapters!.at(-1)!;
  if (now.toDay === undefined) close(sim.state, now, sim.state.day + 1);
}

export interface ChapterView {
  id: string;
  number: number;
  title: string;
  years: string;
  summary: string;
  current: boolean;
  moments: LogEntry[];
}

/** Every chapter, oldest first. The open one is told as it stands today. */
export function chapterViews(s: GameState): ChapterView[] {
  return (s.chapters ?? []).map((c, i) => {
    const to = c.toDay ?? s.day + 1;
    const from = yearOfDay(c.fromDay);
    const until = yearOfDay(Math.min(to, s.day));
    return {
      id: c.id,
      number: i + 1,
      title: c.title ?? 'Untitled',
      years: from === until ? String(from) : `${from}–${c.toDay === undefined ? 'now' : until}`,
      summary: c.summary ?? chapterSummary(s, c.fromDay, to, c.toDay !== undefined),
      current: c.toDay === undefined,
      moments: keyMoments(s, c.fromDay, to),
    };
  });
}
