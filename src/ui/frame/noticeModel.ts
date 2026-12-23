/**
 * What deserves a pop-up. Big things already stop the clock with a card; small things wait in the feed; what is left is
 * worth a word in the corner. Pure.
 */
import type { Waiting } from '../inboxModel';
import type { FeedItem } from './feedModel';
import type { PageId } from './sections';

export interface Notice {
  id: string;
  /** Small word above it: who it is from, or what it is about. */
  label: string;
  title: string;
  text?: string;
  tone: 'answer' | 'moment';
  /** Opens a page (something to answer) or the item in the feed. */
  page?: PageId;
  go: string;
}

export const MAX_NOTICES = 3;

/** Worth a pop-up, unless the player has just been shown it as a card. */
export function worthTelling(item: FeedItem, shown: ReadonlySet<string>): boolean {
  if (item.choice !== undefined || item.bill) return false;
  if (item.eventId && shown.has(item.eventId)) return false;
  if (item.kind === 'letter') return Boolean(item.unread);
  if (item.kind === 'ripple') return true;
  return Boolean(item.weighty) || item.label === 'Milestone';
}

/** New things since last time, the ones that want an answer first. `seen` grows to hold everything now known. */
export function newNotices(items: readonly FeedItem[], waiting: readonly Waiting[], seen: Set<string>, shown: ReadonlySet<string>): Notice[] {
  const out: Notice[] = [];
  for (const w of waiting) {
    const id = `wait-${w.id}`;
    if (!seen.has(id) && w.page !== 'feed') out.push({ id, label: 'Needs an answer', title: w.text, tone: 'answer', page: w.page, go: w.go });
    seen.add(id);
  }
  for (const item of items) {
    if (!seen.has(item.id) && worthTelling(item, shown)) out.push({ id: item.id, label: item.label, title: item.title, text: item.text, tone: 'moment', go: 'Read it' });
    seen.add(item.id);
  }
  return out;
}
