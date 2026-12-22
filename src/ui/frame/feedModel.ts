/**
 * The home feed (docs/UI_DESIGN.md): your life as an inbox. Pure: builds the list from the life log, the post, the
 * world's headlines and cross-system ripples, newest first, each tagged with the section it belongs to and the page
 * it opens. No DOM, so it is tested headlessly.
 */
import { ymdFromDay, type Day } from '../../engine/calendar';
import type { GameState, LogShift } from '../../engine/state';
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

/** Everything on the feed, newest first, at most `limit` items. */
export function buildFeed(s: GameState, limit = 40): FeedItem[] {
  const out: FeedItem[] = [];
  s.log.slice(-limit).forEach((l, i) => {
    if (l.kind === 'system' && l.significance <= 1) return;
    const turning = l.significance >= 4;
    out.push({
      id: `log-${l.day}-${i}`,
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
    });
  });
  for (const c of s.inbox.slice(-limit)) {
    out.push({
      id: `post-${c.id}`,
      day: c.day,
      kind: 'letter',
      title: c.subject,
      text: c.body,
      section: 'feed',
      page: 'inbox',
      label: `${LETTER_LABEL[c.kind] ?? 'Post'} from ${c.sender}`,
      unread: !c.read,
    });
  }
  (s.headlines ?? []).slice(-12).forEach((h, i) => {
    out.push({ id: `news-${h.day}-${i}`, day: h.day, kind: 'news', title: h.title, text: h.text, section: 'world', page: 'world', label: h.kind === 'counterfactual' ? 'The paper, this time' : 'In the news' });
  });
  (s.ripples ?? []).slice(-12).forEach((r, i) => {
    const where = RIPPLE_SECTION[r.from] ?? { section: 'you' as SectionId, page: 'log' as PageId };
    out.push({ id: `ripple-${r.day}-${i}`, day: r.day, kind: 'ripple', title: r.title, text: r.text, section: where.section, page: where.page, label: 'Knock-on' });
  });
  // Newest first; on the same day keep turning points and letters ahead of routine moments.
  const weight: Record<FeedKind, number> = { turning: 0, letter: 1, ripple: 2, moment: 3, news: 4 };
  return out.sort((a, b) => b.day - a.day || weight[a.kind] - weight[b.kind]).slice(0, limit);
}

/** A short "3 weeks ago" style label for a feed item, relative to today. */
export function sinceLabel(day: Day, today: Day): string {
  const d = Math.max(0, today - day);
  if (d === 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  if (d < 31) return `${Math.round(d / 7)} week${Math.round(d / 7) === 1 ? '' : 's'} ago`;
  if (d < 365) return `${Math.round(d / 30.4)} month${Math.round(d / 30.4) === 1 ? '' : 's'} ago`;
  const y = Math.floor(d / 365.25);
  return `${y} year${y === 1 ? '' : 's'} ago`;
}
