/**
 * The left rail (docs/UI_DESIGN.md): eight groups, each with its pages, each group with its accent colour. Pure data
 * and gating, so which pages a life can see is testable without a DOM. Page ids are the panel keys Play renders.
 */
import { yearOfDay } from '../../engine/calendar';
import { ageOf } from '../../engine/sim';
import type { GameState } from '../../engine/state';

export type SectionId = 'feed' | 'you' | 'people' | 'work' | 'money' | 'public' | 'crime' | 'government' | 'world';

export type PageId =
  | 'feed' | 'you' | 'log' | 'health'
  | 'people' | 'family'
  | 'today' | 'clubs' | 'market' | 'career' | 'school' | 'fame' | 'phone' | 'social'
  | 'desk' | 'property' | 'business' | 'shop'
  | 'crime' | 'politics' | 'crown' | 'law' | 'war' | 'cases' | 'claims' | 'football' | 'sport' | 'service' | 'studio'
  | 'out' | 'map' | 'world' | 'settings' | 'later' | 'custody' | 'help';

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
  { id: 'feed', label: 'Feed', glyph: '◉', pages: [{ id: 'feed', label: 'Your life' }] },
  { id: 'you', label: 'You', glyph: '◐', pages: [{ id: 'you', label: 'Profile' }, { id: 'log', label: 'Life story' }, { id: 'health', label: 'Health and mind' }] },
  { id: 'people', label: 'People', glyph: '❦', pages: [{ id: 'people', label: 'Your circle' }, { id: 'family', label: 'Love & family' }] },
  { id: 'work', label: 'Work & school', glyph: '▤', pages: [{ id: 'today', label: 'Today' }, { id: 'school', label: 'School' }, { id: 'clubs', label: 'Clubs' }, { id: 'football', label: 'Football' }, { id: 'sport', label: 'Sport' }, { id: 'career', label: 'Career' }, { id: 'service', label: 'Service & intelligence' }, { id: 'market', label: 'Job market' }] },
  { id: 'money', label: 'Money & home', glyph: '◈', pages: [{ id: 'desk', label: 'Money' }, { id: 'property', label: 'Home' }, { id: 'business', label: 'Business' }, { id: 'shop', label: 'Shop' }] },
  { id: 'public', label: 'Public life', glyph: '✦', pages: [{ id: 'fame', label: 'Fame' }, { id: 'studio', label: 'Label & studio' }, { id: 'crown', label: 'The Crown' }, { id: 'phone', label: 'Phone' }, { id: 'social', label: 'Social' }] },
  { id: 'crime', label: 'Crime', glyph: '●', pages: [{ id: 'crime', label: 'Underworld' }] },
  { id: 'government', label: 'Government & law', glyph: '⚖', pages: [{ id: 'politics', label: 'Politics' }, { id: 'law', label: 'Law' }, { id: 'cases', label: 'Your case' }, { id: 'claims', label: 'Claims & courts' }] },
  { id: 'world', label: 'Explore', glyph: '◇', pages: [{ id: 'out', label: 'Out and about' }, { id: 'map', label: 'The city' }, { id: 'world', label: 'The world' }, { id: 'settings', label: 'Settings' }, { id: 'help', label: 'Help & glossary' }] },
];

export function sectionOf(page: PageId): SectionId {
  // War is a tab on the Politics page, not a line in the menu.
  if (page === 'war') return 'government';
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
 * Which pages a life can see right now. Label & studio opens at 18; early-life pages wait under
 * "Later in life"; prison narrows everything to custody, people, the story and the post.
 */
export function visiblePages(s: GameState, v: Visibility): Set<PageId> {
  if (v.imprisoned) return new Set<PageId>(['feed', 'custody', 'people', 'log', 'desk', 'property', 'settings']);
  const out = new Set<PageId>();
  const adult = ageOf(s.player, s.day) >= 18;
  const gated: Partial<Record<PageId, boolean>> = {
    studio: adult,
  };
  for (const sec of SECTIONS) {
    for (const page of sec.pages) {
      if (v.later.includes(page.id)) continue;
      if (gated[page.id] === false) continue;
      if (sec.id === 'work' && v.work && !v.work.includes(page.id)) continue;
      out.add(page.id);
    }
  }
  if (out.has('politics')) out.add('war');
  if (!s.phone) out.delete('phone');
  if (!canGoOnline(s)) out.delete('social');
  if (v.later.length) out.add('later');
  return out;
}

/** There is somewhere to go online (1985: the first boards) and something to do it with, or an account already. */
function canGoOnline(s: GameState): boolean {
  if (s.social?.accounts.length) return true;
  if (yearOfDay(s.day) < 1985) return false;
  return Boolean(s.phone && /smartphone|keyboard/.test(s.phone.deviceId)) || Boolean(s.shop?.owned.some((id) => id === 'laptop' || id === 'tablet'));
}

/** Pages a life can open but does not need in the menu: found under Job market until they are part of it. */
export function quietPages(s: GameState): Set<PageId> {
  const out = new Set<PageId>();
  if (!s.studio?.active) out.add('studio');
  if (!s.royalty?.active) out.add('crown');
  if (!s.law?.active && s.player.job?.careerId !== 'lawyer') out.add('law');
  if (!(s.justiceLedger ?? []).some((c) => (c.status === 'charged' || c.status === 'investigating') && c.perpetratorIds.includes(s.player.id)) && !s.echoes?.cold.length && !s.echoes?.stories?.length && !s.echoes?.wrongs?.length && !s.echoes?.inquiries?.length) out.add('cases');
  if (ageOf(s.player, s.day) < 16) out.add('claims');
  return out;
}

/** The sections that have at least one visible page, in rail order. */
export function visibleSections(pages: Set<PageId>, work?: readonly PageDef[], quiet?: ReadonlySet<PageId>): SectionDef[] {
  return SECTIONS.map((s) => ({ ...s, pages: s.id === 'work' && work ? [...work] : s.pages }))
    .map((s) => ({ ...s, pages: s.pages.filter((p) => pages.has(p.id) && !quiet?.has(p.id)) })).filter((s) => s.pages.length > 0);
}
