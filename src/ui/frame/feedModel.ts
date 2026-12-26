/**
 * The home feed (docs/UI_DESIGN.md): your life as an inbox. Pure: builds the list from the life log, the post, the
 * world's headlines and cross-system ripples, newest first, each tagged with the section it belongs to and the page
 * it opens. No DOM, so it is tested headlessly.
 */
import { ymdFromDay, type Day } from '../../engine/calendar';
import { followUps } from '../../content/followUps';
import type { LoadedContent } from '../../content/parse';
import type { GameState, LogShift } from '../../engine/state';
import { refLinks, type InboxLink } from '../inboxModel';
import type { PageId, SectionId } from './sections';

export type FeedKind = 'moment' | 'turning' | 'letter' | 'news' | 'ripple';

export interface FeedItem {
  id: string;
  day: Day;
  kind: FeedKind;
  title: string;
  text: string;
  /** Where the item belongs, for its colour. */
  section: SectionId;
  /** The page that deals with it, if any. */
  page?: PageId;
  /** Small label above the title ("Letter from HMRC", "In the news"). */
  label: string;
  unread?: boolean;
  /** Player age when it happened (log entries only). */
  age?: number;
  npcIds?: string[];
  /** The content event behind it, for its category and picture. */
  eventId?: string;
  /** For decisions: what you chose and what came of it, apart from the set-up in `text`. */
  choice?: string;
  outcome?: string;
  /** What the choice changed (decisions logged since the redesign). */
  shift?: LogShift;
  /** Ids of the earlier things that caused this one (NPC memories). */
  causes?: string[];
  /** The case, war, company or place it was about. */
  links?: InboxLink[];
  /** The letter behind it, for marking it read. */
  mailId?: string;
  /** The regular household account. */
  bill?: boolean;
  /** It mattered enough for a full card. */
  weighty?: boolean;
  /** Older copies of the same small thing, folded into this one. */
  repeats?: FeedItem[];
}

/**
 * Split a logged decision into its set-up, the choice and the outcome. New entries carry them apart; older saves only
 * have "set-up — Choice. Outcome", so read that shape back.
 */
export function splitDecision(text: string, choice?: string, outcome?: string): { setup: string; choice?: string; outcome?: string } {
  if (choice !== undefined) {
    const marker = ` — ${choice}. `;
    const at = text.indexOf(marker);
    return { setup: at >= 0 ? text.slice(0, at) : text, choice, outcome };
  }
  const dash = text.indexOf(' — ');
  if (dash < 0) return { setup: text };
  const rest = text.slice(dash + 3);
  const stop = rest.indexOf('. ');
  if (stop < 0 || stop > 90) return { setup: text };
  return { setup: text.slice(0, dash), choice: rest.slice(0, stop), outcome: rest.slice(stop + 2) };
}

export interface FeedGroup {
  label: string;
  items: FeedItem[];
}

/** Break the feed into stretches of time: today, this month, then month by month, then year by year. */
export function groupFeed(items: FeedItem[], today: Day): FeedGroup[] {
  const groups: FeedGroup[] = [];
  const month = (d: Day) => {
    const { year, month: m } = ymdFromDay(d);
    return { y: year, m: m - 1 };
  };
  const now = month(today);
  const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // First pass: today, this month, then calendar months for the last year, then whole years.
  const raw: (FeedGroup & { y: number; m?: number })[] = [];
  for (const item of items) {
    const at = month(item.day);
    const recent = at.y === now.y || now.y * 12 + now.m - (at.y * 12 + at.m) < 6;
    const label = item.day === today ? 'Today' : at.y === now.y && at.m === now.m ? 'Earlier this month' : recent ? `${NAMES[at.m]} ${at.y}` : String(at.y);
    const last = raw[raw.length - 1];
    if (last?.label === label) last.items.push(item);
    else raw.push({ label, items: [item], y: at.y, m: recent && label !== 'Today' && label !== 'Earlier this month' ? at.m : undefined });
  }
  // Second pass: a quiet life should not get a heading per item, so thin months in the same year run together
  // ("May to August 2019") until the stretch holds a few things.
  for (const g of raw) {
    const last = groups[groups.length - 1] as (FeedGroup & { y: number; m?: number; from?: number }) | undefined;
    if (last && g.m !== undefined && last.m !== undefined && last.y === g.y && (last.items.length < 3 || g.items.length < 2)) {
      last.items.push(...g.items);
      last.from = g.m;
      last.label = `${NAMES[g.m]} to ${NAMES[last.m]} ${g.y}`;
    } else groups.push({ ...g });
  }
  return groups.map(({ label, items: list }) => ({ label, items: list }));
}

const RIPPLE_SECTION: Record<string, { section: SectionId; page: PageId }> = {
  justice: { section: 'government', page: 'cases' },
  business: { section: 'money', page: 'business' },
  fame: { section: 'public', page: 'fame' },
  politics: { section: 'government', page: 'politics' },
  money: { section: 'money', page: 'desk' },
  career: { section: 'work', page: 'career' },
  crime: { section: 'crime', page: 'crime' },
};

const LETTER_LABEL: Record<string, string> = { letter: 'Letter', bill: 'Bill', job_notice: 'Job notice', email: 'Email' };

/** Where a letter's business is dealt with, by who wrote it. */
export function letterPage(sender: string): PageId | undefined {
  if (/household account|tax|hmrc|irs|finanzamt|bank|solicitor/i.test(sender)) return 'desk';
  if (/landlord/i.test(sender)) return 'property';
  if (/personnel|careers? office|human resources/i.test(sender)) return 'career';
  if (/youth development|scout/i.test(sender)) return 'football';
  if (/register office/i.test(sender)) return 'family';
  return undefined;
}

/** Did a choice change enough to deserve a card of its own? */
function moved(sh: LogShift | undefined): boolean {
  if (!sh) return false;
  return Math.abs(sh.happiness ?? 0) >= 8 || Math.abs(sh.health ?? 0) >= 6 || Math.abs(sh.stress ?? 0) >= 10 || (sh.bonds ?? []).some((b) => Math.abs(b.delta) >= 10);
}

/** Everything on the feed, newest first, at most `limit` items. Ids never change, so a kept moment stays kept. */
export function buildFeed(s: GameState, limit = 40): FeedItem[] {
  const out: FeedItem[] = [];
  const used = new Map<string, number>();
  const stable = (base: string) => {
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };
  // What an action touched (a case, a war, a company) is kept with its result; the log has the story of it.
  const actions = new Map((s.actions?.inbox ?? []).map((a) => [`${a.day}:${a.title}`, a]));
  const logStart = s.log.length - limit;
  s.log.forEach((l, i) => {
    const id = stable(`log-${l.day}-${l.eventId ?? l.title}`);
    const action = actions.get(`${l.day}:${l.title}`);
    if (action) actions.delete(`${l.day}:${l.title}`);
    if (i < logStart || (l.kind === 'system' && l.significance <= 1)) return;
    const turning = l.significance >= 4;
    const links = action ? refLinks(s, action.refs).filter((x) => x.kind !== 'person') : [];
    out.push({
      id,
      day: l.day,
      kind: l.kind === 'history' ? 'news' : turning ? 'turning' : 'moment',
      title: l.title,
      text: l.text,
      section: l.kind === 'history' ? 'world' : l.npcIds?.length ? 'people' : 'you',
      page: l.kind === 'history' ? 'world' : 'log',
      label: l.kind === 'history' ? 'In the news' : l.kind === 'karma' ? 'From the past' : turning ? 'Turning point' : l.kind === 'milestone' ? 'Milestone' : `Age ${l.age}`,
      age: l.age,
      npcIds: l.npcIds,
      eventId: l.eventId,
      choice: l.choice,
      outcome: l.outcome,
      shift: l.shift,
      causes: l.causes,
      ...(links.length ? { links } : {}),
      weighty: l.kind !== 'history' && (l.significance >= 3 || l.kind === 'karma' || moved(l.shift)),
    });
  });
  // An action result the log never told (rare) still belongs to the life.
  for (const a of [...actions.values()].slice(-limit)) {
    const links = refLinks(s, a.refs);
    out.push({ id: `act-${a.id}`, day: a.day, kind: a.importance >= 5 ? 'turning' : 'moment', title: a.title, text: a.text, section: 'you', page: 'log', label: 'What came of it', npcIds: a.refs.npcIds.filter((id) => s.npcs[id]), links: links.filter((x) => x.kind !== 'person'), weighty: a.importance >= 3 });
  }
  for (const c of s.inbox.slice(-limit)) {
    out.push({
      id: `post-${c.id}`,
      mailId: c.id,
      day: c.day,
      kind: 'letter',
      title: c.subject,
      text: c.body,
      section: 'feed',
      page: letterPage(c.sender),
      label: `${LETTER_LABEL[c.kind] ?? 'Post'} from ${c.sender}`,
      unread: !c.read && !/^Household account/.test(c.sender),
      ...(/^Household account/.test(c.sender) ? { bill: true } : {}),
    });
  }
  // The economy turns over and over; a headline that keeps coming back is background.
  const titles = new Map<string, number>();
  for (const h of s.headlines ?? []) titles.set(h.title, (titles.get(h.title) ?? 0) + 1);
  for (const h of (s.headlines ?? []).filter((x) => x.day >= s.player.birthDay || !s.player.flags.includes('later_life')).slice(-limit)) {
    out.push({ id: stable(`news-${h.day}-${h.title}`), day: h.day, kind: 'news', title: h.title, text: h.text, section: 'world', page: 'world', label: h.kind === 'counterfactual' ? 'The paper, this time' : 'In the news', weighty: titles.get(h.title) === 1 });
  }
  for (const r of (s.ripples ?? []).slice(-limit)) {
    const where = RIPPLE_SECTION[r.from] ?? { section: 'you' as SectionId, page: 'log' as PageId };
    out.push({ id: stable(`ripple-${r.day}-${r.title}`), day: r.day, kind: 'ripple', title: r.title, text: r.text, section: where.section, page: where.page, label: 'Knock-on' });
  }
  // Newest first; on the same day keep turning points and letters ahead of routine moments.
  const weight: Record<FeedKind, number> = { turning: 0, letter: 1, ripple: 2, moment: 3, news: 4 };
  return out.sort((a, b) => b.day - a.day || weight[a.kind] - weight[b.kind]).slice(0, limit);
}

/** Bills run together, and so do small things with the same name, so a stretch of time says each thing once. */
export function foldRepeats(items: FeedItem[], big: (item: FeedItem) => boolean): FeedItem[] {
  const first = new Map<string, FeedItem>();
  const out: FeedItem[] = [];
  for (const item of items) {
    const key = item.bill ? 'bill' : `${item.kind}:${item.title}`;
    const seen = big(item) ? undefined : first.get(key);
    if (seen) {
      (seen.repeats ??= []).push(item);
      if (item.unread) seen.unread = true;
      continue;
    }
    const own = { ...item };
    if (!big(item)) first.set(key, own);
    out.push(own);
  }
  return out;
}

export interface FeedYear { things: number; turning: number; people: number }

/** A year in numbers, counted from the feed itself, so it always agrees with the feed beside it. */
export function feedYear(items: readonly FeedItem[], year: number): FeedYear {
  const of = items.filter((i) => ymdFromDay(i.day).year === year);
  return { things: of.length, turning: of.filter((i) => i.kind === 'turning').length, people: new Set(of.flatMap((i) => i.npcIds ?? [])).size };
}

export interface FeedChain {
  /** Earlier things this came from, and later things that came of it. */
  from: Map<string, string[]>;
  to: Map<string, string[]>;
}

/**
 * What led to what. Two true links only: somebody remembered what you did (the entry's causes), or an event set a later
 * one going (its follow-up). Nothing is guessed from dates.
 */
export function feedChain(s: GameState, content: LoadedContent, items: readonly FeedItem[]): FeedChain {
  const from = new Map<string, string[]>();
  const to = new Map<string, string[]>();
  const join = (early: FeedItem, late: FeedItem) => {
    if (early.id === late.id || (from.get(late.id) ?? []).includes(early.id)) return;
    from.set(late.id, [...(from.get(late.id) ?? []), early.id]);
    to.set(early.id, [...(to.get(early.id) ?? []), late.id]);
  };
  const lived = items.filter((i) => i.eventId || i.npcIds?.length);
  const parents = followUps(content);
  const memories = new Map(s.memory.map((m) => [m.id, m]));
  for (const item of lived) {
    for (const id of item.causes ?? []) {
      const memory = memories.get(id);
      const early = memory && lived.find((x) => x.day === memory.day && x.id !== item.id && x.npcIds?.includes(memory.npcId));
      if (early) join(early, item);
    }
    const before = item.eventId ? parents.get(item.eventId) : undefined;
    // Newest first, so the first match at or before this day is the one that set it going.
    const early = before && lived.find((x) => x.day <= item.day && x.id !== item.id && x.eventId && before.has(x.eventId));
    if (early) join(early, item);
  }
  return { from, to };
}

/** A short "3 weeks ago" style label for a feed item, relative to today. */
export function sinceLabel(day: Day, today: Day): string {
  const d = Math.max(0, today - day);
  if (d === 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  if (d < 31) return `${Math.round(d / 7)} week${Math.round(d / 7) === 1 ? '' : 's'} ago`;
  if (d < 365) return `${Math.round(d / 30.4)} month${Math.round(d / 30.4) === 1 ? '' : 's'} ago`;
  const y = Math.max(1, Math.floor(d / 365.25));
  return `${y} year${y === 1 ? '' : 's'} ago`;
}
