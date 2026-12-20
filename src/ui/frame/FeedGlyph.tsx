/**
 * A picture for each kind of feed item, so the feed reads at a glance: a heart for romance, a briefcase for work, a
 * newspaper for the news. Line drawings on a 24-unit grid, coloured by the item's section.
 */
import type { SectionId } from './sections';

export type GlyphId =
  | 'family' | 'romance' | 'friends' | 'school' | 'work' | 'money' | 'home' | 'health' | 'crime' | 'law' | 'news'
  | 'street' | 'leisure' | 'travel' | 'politics' | 'fame' | 'past' | 'legacy' | 'service' | 'letter' | 'milestone'
  | 'knock' | 'daily';

const BY_CATEGORY: Record<string, GlyphId> = {
  family: 'family', childhood: 'family', dating_family: 'romance', romance: 'romance', friendship: 'friends',
  school: 'school', youth_education: 'school', work: 'work', career_fame: 'fame', money: 'money', finance_shocks: 'money',
  housing: 'home', property_economy: 'home', health: 'health', health_vices: 'health', crime: 'crime', crime_street: 'crime',
  crew_memory: 'crime', legal_prison: 'law', history: 'news', neighbourhood: 'street', leisure: 'leisure',
  lifestyle_vip_parties: 'leisure', travel_relocation: 'travel', politics: 'politics', military: 'service',
  celebrity: 'fame', karma: 'past', nemesis: 'past', legacy: 'legacy', endgame_legacy: 'legacy', discrimination: 'law',
  wildcard_shock: 'knock', daily: 'daily',
};

const SECTION_OF: Record<GlyphId, SectionId> = {
  family: 'people', romance: 'people', friends: 'people', school: 'you', work: 'work', money: 'money', home: 'money',
  health: 'you', crime: 'crime', law: 'government', news: 'world', street: 'world', leisure: 'you', travel: 'world',
  politics: 'government', fame: 'public', past: 'people', legacy: 'people', service: 'work', letter: 'money', milestone: 'you',
  knock: 'you', daily: 'you',
};

export function glyphFor(category: string | undefined, fallback: GlyphId): GlyphId {
  return (category && BY_CATEGORY[category]) || (category?.startsWith('daily') ? 'daily' : fallback);
}

export function glyphSection(g: GlyphId): SectionId {
  return SECTION_OF[g];
}

const LABEL: Record<GlyphId, string> = {
  family: 'Family', romance: 'Love', friends: 'Friends', school: 'School', work: 'Work', money: 'Money', home: 'Home',
  health: 'Health', crime: 'The street', law: 'The law', news: 'The world', street: 'Neighbourhood', leisure: 'Time off',
  travel: 'Moving', politics: 'Politics', fame: 'Fame', past: 'From the past', legacy: 'Legacy', service: 'Service',
  letter: 'Post', milestone: 'Milestone', knock: 'Out of nowhere', daily: 'Day to day',
};

export function glyphLabel(g: GlyphId): string {
  return LABEL[g];
}

const PATHS: Record<GlyphId, string> = {
  family: 'M3 11l9-7 9 7M5 10v10h14V10M12 20v-5M9.5 13.5c0-1.4 2.5-2.6 2.5-.5 0-2.1 2.5-.9 2.5.5S12 17 12 17s-2.5-2.1-2.5-3.5',
  romance: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10C19.5 15.4 12 20 12 20z',
  friends: 'M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM15.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.5-6 5.5-6s5.5 2.7 5.5 6M10 20c0-3.3 2.5-6 5.5-6S21 16.7 21 20',
  school: 'M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5zM12 6v13.5',
  work: 'M4 8h16v11H4zM9 8V5.5h6V8M4 13h16',
  money: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 8.5c-.6-.9-1.7-1.5-3-1.5-1.9 0-3 1-3 2.3 0 3.2 6 1.7 6 4.9 0 1.3-1.2 2.3-3 2.3-1.4 0-2.5-.6-3.1-1.6M12 5.5v13',
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  health: 'M3 12h4l2-5 3 10 2.5-7 1.5 2H21',
  crime: 'M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zM9 12l2 2 4-4',
  law: 'M12 4v16M7 20h10M5 7h14M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z',
  news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 8.5h7M7 12h7M7 15.5h4',
  street: 'M7 21V8M7 8c0-2.8 2-4.5 4.5-4.5S16 5 16 7M14 7h4l-1 3h-2zM4 21h16',
  leisure: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  travel: 'M3 14l18-7-5 13-3-5-5-1zM13 15l8-8',
  politics: 'M3 9l9-5 9 5M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20.5h18',
  fame: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  past: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4M12 8v4l3 2',
  legacy: 'M12 21v-6M12 15c-4 0-7-2.6-7-6a5 5 0 0 1 4-4.9A4 4 0 0 1 16 5a4.5 4.5 0 0 1 3 7c-.9 1.8-3.6 3-7 3z',
  service: 'M5 4l7 4 7-4M5 10l7 4 7-4M5 16l7 4 7-4',
  letter: 'M3 6h18v12H3zM3 6l9 7 9-7',
  milestone: 'M5 21V4M5 4h11l-2 4 2 4H5',
  knock: 'M13 2L5 13h6l-1 9 8-11h-6z',
  daily: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
};

export function FeedGlyph({ glyph, size = 26 }: { glyph: GlyphId; size?: number }) {
  return (
    <svg className="feed-glyph-svg" viewBox="0 0 24 24" width={size} height={size} aria-hidden fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[glyph]} />
    </svg>
  );
}
