/**
 * The home feed (docs/UI_DESIGN.md): your life as an inbox. Pure: builds the list from the life log, the post, the
 * world's headlines and cross-system ripples, newest first, each tagged with the section it belongs to and the page
 * it opens. No DOM, so it is tested headlessly.
 */
import type { Day } from '../../engine/calendar';
import type { GameState } from '../../engine/state';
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
}

const RIPPLE_SECTION: Record<string, { section: SectionId; page: PageId }> = {
  justice: { section: 'paths', page: 'cases' },
  business: { section: 'money', page: 'business' },
  fame: { section: 'work', page: 'fame' },
  politics: { section: 'paths', page: 'politics' },
  money: { section: 'money', page: 'desk' },
  career: { section: 'work', page: 'career' },
  crime: { section: 'paths', page: 'crime' },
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
    });
  });
  for (const c of s.inbox.slice(-limit)) {
    out.push({
      id: `post-${c.id}`,
      day: c.day,
      kind: 'letter',
      title: c.subject,
      text: c.body,
      section: 'money',
      page: 'desk',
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
