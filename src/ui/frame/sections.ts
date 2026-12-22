/**
 * The left rail (docs/UI_DESIGN.md): eight groups, each with its pages, each group with its accent colour. Pure data
 * and gating, so which pages a life can see is testable without a DOM. Page ids are the panel keys Play renders.
 */
import type { GameState } from '../../engine/state';

export type SectionId = 'feed' | 'you' | 'people' | 'work' | 'money' | 'public' | 'crime' | 'government' | 'world';

export type PageId =
  | 'feed' | 'inbox' | 'you' | 'log' | 'lifestyle' | 'health'
  | 'people' | 'family'
  | 'today' | 'clubs' | 'market' | 'doors' | 'career' | 'school' | 'fame' | 'phone' | 'social'
  | 'desk' | 'property' | 'business' | 'shop'
  | 'crime' | 'politics' | 'crown' | 'law' | 'spy' | 'war' | 'empire' | 'cases' | 'football' | 'service' | 'founder' | 'finance'
  | 'map' | 'world' | 'settings' | 'later' | 'custody' | 'help';

export interface PageDef {
  id: PageId;
  label: string;
}

export interface SectionDef {
  id: SectionId;
  label: string;
  /** One-letter-ish glyph for the collapsed rail. */
  glyph: string;
  pages: PageDef[];
}

export const SECTIONS: readonly SectionDef[] = [
  { id: 'feed', label: 'Feed', glyph: '◉', pages: [{ id: 'feed', label: 'This month' }, { id: 'inbox', label: 'Inbox' }] },
  { id: 'you', label: 'You', glyph: '◐', pages: [{ id: 'you', label: 'Profile' }, { id: 'log', label: 'Life story' }, { id: 'lifestyle', label: 'Lifestyle' }, { id: 'health', label: 'Health and mind' }] },
  { id: 'people', label: 'People', glyph: '❦', pages: [{ id: 'people', label: 'Your circle' }, { id: 'family', label: 'Love & family' }] },
  { id: 'work', label: 'Work & school', glyph: '▤', pages: [{ id: 'today', label: 'Today' }, { id: 'school', label: 'School' }, { id: 'clubs', label: 'Clubs' }, { id: 'football', label: 'Football' }, { id: 'career', label: 'Career' }, { id: 'service', label: 'Service & intelligence' }, { id: 'spy', label: 'Spy' }, { id: 'market', label: 'Job market' }, { id: 'doors', label: 'Doors' }] },
  { id: 'money', label: 'Money & home', glyph: '◈', pages: [{ id: 'desk', label: 'Accounts & post' }, { id: 'property', label: 'Home' }, { id: 'business', label: 'Business' }, { id: 'founder', label: 'Start a business' }, { id: 'finance', label: 'Finance' }, { id: 'empire', label: 'Empire' }, { id: 'shop', label: 'Shop' }] },
  { id: 'public', label: 'Public life', glyph: '✦', pages: [{ id: 'fame', label: 'Fame' }, { id: 'crown', label: 'The Crown' }, { id: 'phone', label: 'Phone' }, { id: 'social', label: 'Social' }] },
  { id: 'crime', label: 'Crime', glyph: '●', pages: [{ id: 'crime', label: 'Underworld' }] },
  { id: 'government', label: 'Government & law', glyph: '⚖', pages: [{ id: 'politics', label: 'Politics' }, { id: 'law', label: 'Law' }, { id: 'war', label: 'War' }, { id: 'cases', label: 'Cases' }] },
  { id: 'world', label: 'Explore', glyph: '◇', pages: [{ id: 'map', label: 'The city' }, { id: 'world', label: 'The world' }, { id: 'settings', label: 'Settings' }, { id: 'help', label: 'Help & glossary' }] },
];

export function sectionOf(page: PageId): SectionId {
  if (page === 'later') return 'you';
  if (page === 'custody') return 'you';
  return SECTIONS.find((s) => s.pages.some((p) => p.id === page))?.id ?? 'feed';
}

export interface Visibility {
  /** Pages the life cannot use yet (early life), from engine/earlyLife.ts. */
  later: readonly PageId[];
  imprisoned: boolean;
  /** Work & school pages this life can reach (frame/workMenu.ts). Absent = all of them. */
  work?: readonly PageId[];
}

/**
 * Which pages a life can see right now. Football, Service, Founder and Finance appear once the life has them; early-life pages wait under
 * "Later in life"; prison narrows everything to custody, people, the story and the post.
 */
export function visiblePages(s: GameState, v: Visibility): Set<PageId> {
  if (v.imprisoned) return new Set<PageId>(['feed', 'inbox', 'custody', 'people', 'log', 'desk', 'settings']);
  const out = new Set<PageId>();
  const track = (id: string) => Boolean((s.notable?.tracks as Record<string, { active?: boolean } | undefined> | undefined)?.[id]?.active);
  // Same gates the old tab strip used: these four only exist once the life has them; everything else is a door.
  const gated: Partial<Record<PageId, boolean>> = {
    founder: track('founder'),
    finance: track('finance'),
  };
  for (const sec of SECTIONS) {
    for (const page of sec.pages) {
      if (v.later.includes(page.id)) continue;
      if (gated[page.id] === false) continue;
      if (sec.id === 'work' && v.work && !v.work.includes(page.id)) continue;
      out.add(page.id);
    }
  }
  if (!s.phone) out.delete('phone');
  if (!s.phone && !s.shop?.owned.some((id) => id === 'laptop' || id === 'tablet')) out.delete('social');
  if (v.later.length) out.add('later');
  return out;
}

/** The sections that have at least one visible page, in rail order. */
export function visibleSections(pages: Set<PageId>, work?: readonly PageDef[]): SectionDef[] {
  return SECTIONS.map((s) => ({ ...s, pages: s.id === 'work' && work ? [...work] : s.pages }))
    .map((s) => ({ ...s, pages: s.pages.filter((p) => pages.has(p.id)) })).filter((s) => s.pages.length > 0);
}
