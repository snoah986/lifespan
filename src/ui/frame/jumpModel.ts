/** What the jump box finds. */
import { SECTIONS, sectionOf, type PageId } from './sections';

/** Other words people use for a page. */
const ALSO: Partial<Record<PageId, string>> = {
  feed: 'inbox news today month home letters post email bills mail past events', you: 'me stats character', log: 'diary history chapters past', health: 'doctor illness therapy drinking mind',
  people: 'friends family contacts enemies', family: 'partner husband wife children dating marriage love', today: 'week time hours', school: 'exams university teacher', clubs: 'music drama sport',
  football: 'match club training team', career: 'job boss work raise', service: 'army navy soldier spy', market: 'jobs vacancies apply', desk: 'savings pension debt wage bank', property: 'house flat rent mortgage furniture move letting',
  business: 'company shares invest', shop: 'buy phone clothes car present', fame: 'press interviews public', studio: 'record film music artists', crown: 'king queen royal throne', phone: 'calls messages', social: 'posts followers verified',
  crime: 'crew street police', politics: 'election vote party minister war', law: 'lawyer barrister judge', cases: 'court trial charge', map: 'neighbourhood places', world: 'newspaper prices economy history', settings: 'save load quit sound', help: 'glossary words how', custody: 'prison cell parole', later: 'locked',
};

export interface JumpItem { page: PageId; label: string; section: string }

/** A page called that comes first, then pages that start with it, then pages known by that word. */
export function jumpResults(pages: readonly PageId[], labels: Partial<Record<string, string>>, query: string): JumpItem[] {
  const q = query.trim().toLowerCase();
  const items = pages.map((page) => ({ page, label: labels[page] ?? page, section: SECTIONS.find((s) => s.id === sectionOf(page))?.label ?? '' }));
  if (!q) return items;
  const rank = (i: JumpItem) => {
    const label = i.label.toLowerCase();
    if (label === q) return 0;
    if (label.startsWith(q)) return 1;
    if (label.split(/\W+/).some((w) => w.startsWith(q))) return 2;
    if (i.page.startsWith(q) || i.section.toLowerCase().startsWith(q)) return 2.5;
    return (ALSO[i.page] ?? '').split(' ').some((w) => w.startsWith(q)) ? 3 : label.includes(q) ? 4 : 9;
  };
  return items.map((i, at) => ({ i, at, r: rank(i) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || a.at - b.at).map((x) => x.i);
}
